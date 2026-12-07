/**
 * Serverless Friend Share Codec (#share=...)
 * -----------------------------------------
 * Encodes / decodes compact teams, character builds, or roster snapshots into
 * shareable URL hashes using native browser gzip CompressionStream + Base64URL.
 * Works on any host (Vercel, Netlify, Cloudflare Pages, GitHub Pages, Node).
 */

function toBase64Url(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gzipBytes(bytes) {
  if (typeof CompressionStream === "undefined") return null;
  const cs = new CompressionStream("gzip");
  const writer = cs.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function gunzipBytes(bytes) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser cannot decompress gzip share links.");
  }
  const ds = new DecompressionStream("gzip");
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export async function encodeShareToken(payload) {
  const json = JSON.stringify({ v: 1, ...payload });
  const rawBytes = new TextEncoder().encode(json);
  try {
    const gz = await gzipBytes(rawBytes);
    if (gz && gz.length < rawBytes.length) {
      return `gz.${toBase64Url(gz)}`;
    }
  } catch {
    // Fall back to plain base64url
  }
  return `raw.${toBase64Url(rawBytes)}`;
}

export async function decodeShareToken(hashOrToken) {
  const clean = String(hashOrToken || "").trim().replace(/^#?share=/, "");
  if (!clean) return null;
  const dot = clean.indexOf(".");
  if (dot < 0) return null;
  const mode = clean.slice(0, dot);
  const body = clean.slice(dot + 1);
  if (!body) return null;
  const bytes = fromBase64Url(body);
  const decoded = mode === "gz" ? await gunzipBytes(bytes) : bytes;
  const parsed = JSON.parse(new TextDecoder().decode(decoded));
  if (!parsed || typeof parsed !== "object" || !parsed.t) return null;
  return parsed;
}

export function getPublicShareBaseUrl() {
  if (typeof window === "undefined") return "https://gen-sensei.vercel.app/";
  const proto = window.location.protocol || "";
  const host = window.location.hostname || "";
  const isCapacitorNative =
    Boolean(window.Capacitor?.isNativePlatform?.()) ||
    proto === "capacitor:" ||
    proto === "file:" ||
    (host === "localhost" && proto === "https:");
  if (isCapacitorNative) return "https://gen-sensei.vercel.app/";
  return `${window.location.origin}${window.location.pathname}`;
}

export async function createShareUrl(payload) {
  const token = await encodeShareToken(payload);
  return `${getPublicShareBaseUrl()}#share=${token}`;
}

function compactCharEntry(entry) {
  if (!entry) return null;
  return {
    owned: true,
    level: entry.level || 90,
    ascension: entry.ascension ?? 6,
    constellation: entry.constellation ?? 0,
    talents: entry.talents || { na: 1, skill: 1, burst: 1 },
    weaponId: entry.weaponId || "",
    weaponLevel: entry.weaponLevel || 90,
    weaponRefinement: entry.weaponRefinement || 1,
    artifactSetId: entry.artifactSetId || "",
    artifactSet2Id: entry.artifactSet2Id || "",
    sandsStat: entry.sandsStat || "",
    gobletStat: entry.gobletStat || "",
    circletStat: entry.circletStat || "",
    stats: entry.stats || undefined,
  };
}

export function buildCharacterSharePayload({ characterId, entry, fromName = "Friend" }) {
  return {
    t: "char",
    fromName,
    id: characterId,
    build: compactCharEntry(entry) || { owned: false },
  };
}

export function buildTeamSharePayload({ label = "Shared Team", memberIds = [], slots = null, env = null, fromName = "Friend" }) {
  const ids = (slots ? slots.map((s) => s.characterId) : memberIds).filter(Boolean).slice(0, 4);
  const overrides = slots
    ? slots.map((s) => ({
        cid: s.characterId || "",
        ov: s.overrideConfig && Object.keys(s.overrideConfig).length > 0 ? s.overrideConfig : undefined,
      }))
    : undefined;
  return {
    t: "team",
    fromName,
    label,
    ids,
    overrides,
    env: env || undefined,
  };
}

export function buildRosterSharePayload({ userProfile, fromName = "Friend" }) {
  const compactOwned = {};
  for (const [cid, ent] of Object.entries(userProfile?.ownedCharacters || {})) {
    if (ent?.owned) compactOwned[cid] = compactCharEntry(ent);
  }
  return {
    t: "roster",
    fromName,
    whitelist: userProfile?.whitelist || [],
    wishlist: userProfile?.wishlist || [],
    blacklist: userProfile?.blacklist || [],
    savedTeams: (userProfile?.savedTeams || []).slice(0, 12),
    ownedCharacters: compactOwned,
  };
}
