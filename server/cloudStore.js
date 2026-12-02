/**
 * GenSensei Cloud Auth & Profile Store (Username + PIN)
 * ----------------------------------------------------
 * Runtime-agnostic backend helper supporting:
 *   1. Vercel KV / Upstash Redis REST (`KV_REST_API_URL` + `KV_REST_API_TOKEN`,
 *      or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`)
 *   2. Optional local JSON directory (`options.localDir`) for Node self-hosting / dev verification
 *
 * Security:
 *   - Per-user 16-byte random salt + Node scrypt (N=16384, keylen=64) PIN hash
 *   - Constant-time hash & signature comparison via crypto.timingSafeEqual
 *   - Stateless HMAC-SHA256 bearer tokens (30-day TTL)
 *   - Per-account brute-force backoff after repeated wrong PIN attempts
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_PROFILE_BYTES = 2 * 1024 * 1024;
const MAX_FAILED_ATTEMPTS = 6;
const LOCKOUT_MS = 5 * 60 * 1000;
const LOCAL_DEV_FALLBACK_SECRET = "gensensei-local-dev-secret-change-in-prod";

function createHttpError(status, message, code = "ERROR") {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function getKvConfig() {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (url && token) return { url, token };
  return null;
}

function getSigningSecret(kv) {
  const raw =
    process.env.GENSENSEI_AUTH_SECRET ||
    kv?.token ||
    LOCAL_DEV_FALLBACK_SECRET;
  return crypto.createHash("sha256").update(`gensensei-token-v1:${raw}`).digest();
}

export function getCloudStatus(options = {}) {
  const kv = getKvConfig();
  if (kv) return { ok: true, configured: true, provider: "upstash-kv" };
  if (options.localDir) return { ok: true, configured: true, provider: "local-file" };
  return { ok: true, configured: false, provider: "none" };
}

function createStorageAdapter(options = {}) {
  const kv = getKvConfig();
  if (kv) {
    return {
      provider: "upstash-kv",
      kv,
      async getJson(key) {
        const res = await fetch(kv.url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${kv.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(["GET", key]),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || data?.error) {
          throw createHttpError(502, data?.error || "Cloud KV read failed", "KV_ERROR");
        }
        if (data?.result == null) return null;
        return typeof data.result === "string" ? JSON.parse(data.result) : data.result;
      },
      async setJson(key, value) {
        const res = await fetch(kv.url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${kv.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(["SET", key, JSON.stringify(value)]),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || data?.error) {
          throw createHttpError(502, data?.error || "Cloud KV write failed", "KV_ERROR");
        }
      },
    };
  }

  if (options.localDir) {
    const dir = options.localDir;
    fs.mkdirSync(dir, { recursive: true });
    const safeFile = (key) => path.join(dir, `${Buffer.from(key).toString("base64url")}.json`);
    return {
      provider: "local-file",
      kv: null,
      async getJson(key) {
        const fp = safeFile(key);
        if (!fs.existsSync(fp)) return null;
        return JSON.parse(fs.readFileSync(fp, "utf8"));
      },
      async setJson(key, value) {
        const fp = safeFile(key);
        const tmp = `${fp}.tmp-${process.pid}-${Date.now()}`;
        fs.writeFileSync(tmp, JSON.stringify(value), "utf8");
        fs.renameSync(tmp, fp);
      },
    };
  }

  throw createHttpError(
    503,
    "Cloud database is not configured on this deployment. Add Upstash Redis / Vercel KV integration (KV_REST_API_URL & KV_REST_API_TOKEN) in hosting settings.",
    "KV_NOT_CONFIGURED"
  );
}

export function normalizeUsername(raw) {
  const clean = String(raw || "").trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,24}$/.test(clean)) {
    throw createHttpError(
      400,
      "Username must be 3–24 characters using letters, numbers, '.', '_' or '-'.",
      "INVALID_USERNAME"
    );
  }
  return clean;
}

export function validatePin(raw) {
  const pin = String(raw ?? "").trim();
  if (pin.length < 4 || pin.length > 24) {
    throw createHttpError(400, "PIN must be 4–24 characters long.", "INVALID_PIN");
  }
  return pin;
}

function hashPin(pin, saltHex = crypto.randomBytes(16).toString("hex")) {
  const derived = crypto.scryptSync(pin, saltHex, 64).toString("hex");
  return { saltHex, hashHex: derived };
}

function verifyPin(pin, saltHex, expectedHex) {
  if (!saltHex || !expectedHex) return false;
  const candidate = crypto.scryptSync(pin, saltHex, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function signToken(username, tokenVersion, kv) {
  const payload = {
    u: username,
    v: tokenVersion || 1,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret(kv))
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyBearerToken(authHeader, kv) {
  const raw = String(authHeader || "");
  const match = raw.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) throw createHttpError(401, "Missing or invalid login session.", "UNAUTHORIZED");
  const [encoded, sig] = match[1].split(".");
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret(kv))
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw createHttpError(401, "Invalid login token signature.", "UNAUTHORIZED");
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw createHttpError(401, "Malformed session token.", "UNAUTHORIZED");
  }
  if (!payload?.u || !payload?.exp || Date.now() > payload.exp) {
    throw createHttpError(401, "Session expired. Please sign in again.", "SESSION_EXPIRED");
  }
  return payload;
}

const userKey = (username) => `gensensei:user:${username}`;
const profileKey = (username) => `gensensei:profile:${username}`;

function sanitizeProfilePayload(rawProfile) {
  if (!rawProfile || typeof rawProfile !== "object" || Array.isArray(rawProfile)) {
    throw createHttpError(400, "Invalid profile payload.", "INVALID_PROFILE");
  }
  const serialized = JSON.stringify(rawProfile);
  if (Buffer.byteLength(serialized, "utf8") > MAX_PROFILE_BYTES) {
    throw createHttpError(413, "Profile exceeds 2 MB cloud storage limit.", "PROFILE_TOO_LARGE");
  }
  return {
    ...rawProfile,
    updatedAt: rawProfile.updatedAt || new Date().toISOString(),
  };
}

export async function registerCloudAccount({ username, pin, initialProfile = null }, options = {}) {
  const cleanUser = normalizeUsername(username);
  const cleanPin = validatePin(pin);
  const store = createStorageAdapter(options);

  const existing = await store.getJson(userKey(cleanUser));
  if (existing) {
    throw createHttpError(409, `Username "${cleanUser}" is already registered. Try Sign In instead.`, "USERNAME_TAKEN");
  }

  const { saltHex, hashHex } = hashPin(cleanPin);
  const now = new Date().toISOString();
  const userRecord = {
    username: cleanUser,
    salt: saltHex,
    pinHash: hashHex,
    tokenVersion: 1,
    failedAttempts: 0,
    lockedUntil: 0,
    createdAt: now,
    updatedAt: now,
  };

  const profileData = initialProfile ? sanitizeProfilePayload(initialProfile) : { version: 1, updatedAt: now };
  await store.setJson(userKey(cleanUser), userRecord);
  await store.setJson(profileKey(cleanUser), {
    username: cleanUser,
    updatedAt: now,
    profile: profileData,
  });

  const token = signToken(cleanUser, userRecord.tokenVersion, store.kv);
  return {
    ok: true,
    username: cleanUser,
    token,
    updatedAt: now,
    profile: profileData,
    provider: store.provider,
  };
}

export async function loginCloudAccount({ username, pin }, options = {}) {
  const cleanUser = normalizeUsername(username);
  const cleanPin = validatePin(pin);
  const store = createStorageAdapter(options);

  const userRecord = await store.getJson(userKey(cleanUser));
  if (!userRecord) {
    throw createHttpError(401, "Invalid username or PIN.", "INVALID_CREDENTIALS");
  }

  if (userRecord.lockedUntil && Date.now() < userRecord.lockedUntil) {
    const mins = Math.max(1, Math.ceil((userRecord.lockedUntil - Date.now()) / 60000));
    throw createHttpError(429, `Too many failed attempts. Try again in ${mins} minute(s).`, "LOCKED");
  }

  const valid = verifyPin(cleanPin, userRecord.salt, userRecord.pinHash);
  if (!valid) {
    const attempts = Number(userRecord.failedAttempts || 0) + 1;
    const lockedUntil = attempts >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0;
    await store.setJson(userKey(cleanUser), {
      ...userRecord,
      failedAttempts: lockedUntil ? 0 : attempts,
      lockedUntil,
    });
    throw createHttpError(401, "Invalid username or PIN.", "INVALID_CREDENTIALS");
  }

  if (userRecord.failedAttempts || userRecord.lockedUntil) {
    await store.setJson(userKey(cleanUser), {
      ...userRecord,
      failedAttempts: 0,
      lockedUntil: 0,
    });
  }

  const storedProfile = await store.getJson(profileKey(cleanUser));
  const token = signToken(cleanUser, userRecord.tokenVersion || 1, store.kv);
  return {
    ok: true,
    username: cleanUser,
    token,
    updatedAt: storedProfile?.updatedAt || userRecord.updatedAt || null,
    profile: storedProfile?.profile || null,
    provider: store.provider,
  };
}

export async function getCloudProfile(authHeader, options = {}) {
  const store = createStorageAdapter(options);
  const claims = verifyBearerToken(authHeader, store.kv);
  const userRecord = await store.getJson(userKey(claims.u));
  if (!userRecord || (userRecord.tokenVersion || 1) !== (claims.v || 1)) {
    throw createHttpError(401, "Session is no longer valid. Please sign in again.", "UNAUTHORIZED");
  }
  const stored = await store.getJson(profileKey(claims.u));
  return {
    ok: true,
    username: claims.u,
    updatedAt: stored?.updatedAt || userRecord.updatedAt || null,
    profile: stored?.profile || null,
    provider: store.provider,
  };
}

export async function saveCloudProfile(authHeader, profilePayload, options = {}) {
  const store = createStorageAdapter(options);
  const claims = verifyBearerToken(authHeader, store.kv);
  const userRecord = await store.getJson(userKey(claims.u));
  if (!userRecord || (userRecord.tokenVersion || 1) !== (claims.v || 1)) {
    throw createHttpError(401, "Session is no longer valid. Please sign in again.", "UNAUTHORIZED");
  }
  const now = new Date().toISOString();
  const cleanProfile = {
    ...sanitizeProfilePayload(profilePayload),
    updatedAt: now,
  };
  await store.setJson(profileKey(claims.u), {
    username: claims.u,
    updatedAt: now,
    profile: cleanProfile,
  });
  return {
    ok: true,
    username: claims.u,
    updatedAt: now,
    profile: cleanProfile,
    provider: store.provider,
  };
}
