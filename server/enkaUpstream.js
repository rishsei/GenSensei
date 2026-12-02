/**
 * Runtime-agnostic stateless Enka.Network proxy helper.
 * Works in Node 18+, Vercel Functions, Netlify Functions, and Cloudflare Pages Functions.
 */

const STORE_TTL_MS = 12 * 60 * 60 * 1000;
const UID_TTL_MS = 45 * 1000;

let storeCache = null;
let storeCachedAt = 0;
const uidCache = new Map();

function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

export async function getEnkaStoreMeta() {
  if (storeCache && Date.now() - storeCachedAt < STORE_TTL_MS) {
    return storeCache;
  }
  const headers = { "User-Agent": "GenShensei/1.0" };
  const [charsRes, locRes] = await Promise.all([
    fetchWithTimeout("https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/characters.json", { headers }),
    fetchWithTimeout("https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/loc.json", { headers }),
  ]);
  if (!charsRes.ok || !locRes.ok) {
    throw new Error("Could not fetch Enka character dictionary.");
  }
  const [charactersJson, locJson] = await Promise.all([charsRes.json(), locRes.json()]);
  storeCache = {
    characters: charactersJson,
    enLoc: locJson.en || {},
  };
  storeCachedAt = Date.now();
  return storeCache;
}

export async function fetchEnkaUidPayload(uidRaw) {
  const uid = String(uidRaw || "").trim();
  if (!/^\d{9,10}$/.test(uid)) {
    const err = new Error("Enter a valid 9- or 10-digit Genshin UID.");
    err.status = 400;
    throw err;
  }

  const hit = uidCache.get(uid);
  if (hit && Date.now() - hit.at < UID_TTL_MS) {
    return hit.payload;
  }

  const [enkaRes, storeMeta] = await Promise.all([
    fetchWithTimeout(`https://enka.network/api/uid/${uid}`, {
      headers: { "User-Agent": "GenShensei/1.0", Accept: "application/json" },
    }),
    getEnkaStoreMeta(),
  ]);

  if (enkaRes.status === 404) {
    const err = new Error(`UID ${uid} was not found on Enka.Network.`);
    err.status = 404;
    throw err;
  }
  if (enkaRes.status === 424 || enkaRes.status === 503) {
    const err = new Error("Genshin Impact server / Enka.Network is currently under maintenance.");
    err.status = 503;
    throw err;
  }
  if (enkaRes.status === 429) {
    const err = new Error("Enka.Network rate limit reached. Wait a minute and try again.");
    err.status = 429;
    throw err;
  }
  if (!enkaRes.ok) {
    const err = new Error(`Enka.Network returned HTTP ${enkaRes.status}.`);
    err.status = 502;
    throw err;
  }

  const enkaData = await enkaRes.json();
  const payload = { ok: true, uid, enkaData, storeMeta };
  uidCache.set(uid, { at: Date.now(), payload });
  if (uidCache.size > 200) {
    const firstKey = uidCache.keys().next().value;
    if (firstKey) uidCache.delete(firstKey);
  }
  return payload;
}
