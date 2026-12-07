/**
 * GenSensei Browser Vault Storage Adapter
 * ----------------------------------------
 * Privacy-first per-visitor persistence using IndexedDB (`gensensei_vault_db`)
 * with localStorage fallback so friends visiting your online website never
 * overwrite each other's builds, rosters, or profiles.
 *
 * Also probes stateless `/api/enka` so Live UID Showcase Sync works automatically
 * on Vercel, Netlify, Cloudflare Pages, and Node web servers.
 */
import { mapEnkaShowcaseToProfile } from "./enkaMapper.js";

export const DEFAULT_USER_PROFILE = {
  version: 1,
  updatedAt: null,
  preferences: {
    nonEndgameWhitelistBonus: 12,
    minReadyScore: 70,
    farmingCompletedIds: [],
    farmingOverrides: {},
    lastUid: "",
    sanctifyingElixir: 0,
    dustOfEnlightenment: 0,
  },
  pullBudget: {
    primogems: 0,
    fates: 0,
    charPity: 0,
    guaranteed: false,
    weaponPity: 0,
  },
  ownedCharacters: {},
  artifactInventory: [],
  weaponInventory: [],
  materialInventory: {},
  buildPresets: {},
  whitelist: [],
  blacklist: [],
  wishlist: [],
  savedTeams: [],
};

const IDB_NAME = "gensensei_vault_db";
const IDB_STORE = "kv";
const PROFILE_KEY = "user_profile";
const PROFILES_REG_KEY = "profiles_registry";
const BACKUPS_KEY = "backups";
const CLOUD_SESSION_KEY = "gensensei_cloud_session";
export const CLOUD_VAULT_FORMAT = "GENSENSEI_VAULT_V2";

let enkaProxyAvailable = false;
let activeBrowserProfileId = "default";

function idbProfileKey(id = activeBrowserProfileId) {
  return !id || id === "default" ? PROFILE_KEY : `user_profile_${id}`;
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(`gensensei_${key}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}

async function idbSet(key, val) {
  try {
    const db = await openIdb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      localStorage.setItem(`gensensei_${key}`, JSON.stringify(val));
    } catch {
      // Ignore quota errors
    }
  }
}

async function idbDel(key) {
  try {
    const db = await openIdb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IDB delete error
  }
  try {
    localStorage.removeItem(`gensensei_${key}`);
  } catch {
    // Ignore fallback delete error
  }
}

export function normalizeProfileShape(parsed) {
  const src = parsed && typeof parsed === "object" ? parsed : {};
  return {
    ...DEFAULT_USER_PROFILE,
    ...src,
    preferences: {
      ...DEFAULT_USER_PROFILE.preferences,
      ...(src.preferences || {}),
      farmingCompletedIds: Array.isArray(src.preferences?.farmingCompletedIds)
        ? src.preferences.farmingCompletedIds
        : [],
      farmingOverrides:
        src.preferences?.farmingOverrides && typeof src.preferences.farmingOverrides === "object"
          ? src.preferences.farmingOverrides
          : {},
    },
    pullBudget: {
      ...DEFAULT_USER_PROFILE.pullBudget,
      ...(src.pullBudget || {}),
    },
    ownedCharacters: src.ownedCharacters && typeof src.ownedCharacters === "object" ? src.ownedCharacters : {},
    artifactInventory: Array.isArray(src.artifactInventory) ? src.artifactInventory : [],
    weaponInventory: Array.isArray(src.weaponInventory) ? src.weaponInventory : [],
    materialInventory:
      src.materialInventory && typeof src.materialInventory === "object" && !Array.isArray(src.materialInventory)
        ? src.materialInventory
        : {},
    buildPresets:
      src.buildPresets && typeof src.buildPresets === "object" && !Array.isArray(src.buildPresets)
        ? src.buildPresets
        : {},
    whitelist: Array.isArray(src.whitelist) ? src.whitelist : [],
    blacklist: Array.isArray(src.blacklist) ? src.blacklist : [],
    wishlist: Array.isArray(src.wishlist) ? src.wishlist : [],
    savedTeams: Array.isArray(src.savedTeams) ? src.savedTeams : [],
  };
}

export function isCelestiaProfileJson(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  if (parsed.format === "GOOD" || Array.isArray(parsed.characters)) return false;
  return Boolean(
    (parsed.ownedCharacters && typeof parsed.ownedCharacters === "object" && !Array.isArray(parsed.ownedCharacters)) ||
    Array.isArray(parsed.whitelist) ||
    Array.isArray(parsed.wishlist) ||
    Array.isArray(parsed.blacklist) ||
    (parsed.pullBudget && typeof parsed.pullBudget === "object")
  );
}

export function getStorageMode() {
  return enkaProxyAvailable ? "web-proxy" : "browser";
}

export function isEnkaProxyReady() {
  return enkaProxyAvailable;
}

export async function listProfiles() {
  const reg = (await idbGet(PROFILES_REG_KEY)) || { activeId: "default", profiles: [{ id: "default", name: "Main Account" }] };
  activeBrowserProfileId = reg.activeId || "default";
  const summaries = [];
  for (const m of reg.profiles || [{ id: "default", name: "Main Account" }]) {
    const p = normalizeProfileShape((await idbGet(idbProfileKey(m.id))) || DEFAULT_USER_PROFILE);
    summaries.push({
      id: m.id,
      name: m.name,
      ownedCount: Object.values(p.ownedCharacters || {}).filter((c) => c?.owned).length,
      updatedAt: p.updatedAt,
    });
  }
  return { activeId: activeBrowserProfileId, profiles: summaries };
}

export async function selectProfile(id) {
  const reg = (await idbGet(PROFILES_REG_KEY)) || { activeId: "default", profiles: [{ id: "default", name: "Main Account" }] };
  if (!(reg.profiles || []).some((p) => p.id === id)) throw new Error("Profile not found");
  reg.activeId = id;
  activeBrowserProfileId = id;
  await idbSet(PROFILES_REG_KEY, reg);
  const loaded = normalizeProfileShape((await idbGet(idbProfileKey(id))) || DEFAULT_USER_PROFILE);
  const summary = await listProfiles();
  if (getCloudSession()?.token) {
    scheduleAutoCloudPush();
  }
  return { ...summary, userProfile: loaded };
}

export async function createProfile({ name = "Friend Account", cloneCurrent = false, initialProfile = null } = {}) {
  const cleanName = String(name || "Friend Account").trim().slice(0, 40) || "Friend Account";
  const reg = (await idbGet(PROFILES_REG_KEY)) || { activeId: "default", profiles: [{ id: "default", name: "Main Account" }] };
  const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "profile";
  let newId = baseSlug;
  let suffix = 2;
  while (newId === "default" || reg.profiles.some((p) => p.id === newId)) {
    newId = `${baseSlug}-${suffix++}`;
  }
  const cur = initialProfile
    ? normalizeProfileShape({ ...initialProfile, updatedAt: new Date().toISOString() })
    : cloneCurrent
    ? normalizeProfileShape((await idbGet(idbProfileKey())) || DEFAULT_USER_PROFILE)
    : normalizeProfileShape({ ...DEFAULT_USER_PROFILE, updatedAt: new Date().toISOString() });
  await idbSet(idbProfileKey(newId), cur);
  reg.profiles.push({ id: newId, name: cleanName });
  reg.activeId = newId;
  activeBrowserProfileId = newId;
  await idbSet(PROFILES_REG_KEY, reg);
  const summary = await listProfiles();
  if (getCloudSession()?.token) {
    scheduleAutoCloudPush();
  }
  return { ...summary, userProfile: cur };
}

export async function renameProfile(id, newName) {
  const clean = String(newName || "").trim();
  if (!clean) throw new Error("Profile name cannot be empty");
  const reg = (await idbGet(PROFILES_REG_KEY)) || { activeId: "default", profiles: [{ id: "default", name: "Main Account" }] };
  reg.profiles = reg.profiles.map((p) => (p.id === id ? { ...p, name: clean } : p));
  await idbSet(PROFILES_REG_KEY, reg);
  const summary = await listProfiles();
  if (getCloudSession()?.token) {
    scheduleAutoCloudPush();
  }
  return summary;
}

export async function deleteProfile(id) {
  if (!id || id === "default") throw new Error("Main Account cannot be deleted");
  const reg = (await idbGet(PROFILES_REG_KEY)) || { activeId: "default", profiles: [{ id: "default", name: "Main Account" }] };
  reg.profiles = reg.profiles.filter((p) => p.id !== id);
  if (reg.activeId === id) reg.activeId = "default";
  activeBrowserProfileId = reg.activeId;
  await idbSet(PROFILES_REG_KEY, reg);
  await idbDel(idbProfileKey(id));
  const loaded = normalizeProfileShape((await idbGet(idbProfileKey())) || DEFAULT_USER_PROFILE);
  const summary = await listProfiles();
  if (getCloudSession()?.token) {
    scheduleAutoCloudPush();
  }
  return { ...summary, userProfile: loaded };
}

async function probeEnkaAvailability() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1600);
  try {
    const res = await fetch("/api/enka?ping=1", { cache: "no-store", signal: controller.signal });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data?.ok) {
        enkaProxyAvailable = true;
        return true;
      }
    }
  } catch {
    // Pure static mode without API route
  } finally {
    clearTimeout(timer);
  }
  enkaProxyAvailable = false;
  return false;
}

export async function loadAppBootstrap() {
  const buildTag = typeof __APP_BUILD_ID__ !== "undefined" ? __APP_BUILD_ID__ : "";
  const qs = buildTag ? `?v=${encodeURIComponent(buildTag)}` : "";
  let gameData = null;
  for (const cand of ["./data/game_data.json", "/data/game_data.json", "./game_data.json"]) {
    try {
      const r = await fetch(`${cand}${qs}`, { cache: "no-cache" });
      if (r.ok) {
        gameData = await r.json();
        break;
      }
    } catch {
      // Try next static candidate
    }
  }
  if (!gameData) throw new Error("Unable to load public/data/game_data.json.");
  gameData.talentMultipliers = {};
  for (const tmCand of ["./data/talent_multipliers.json", "/data/talent_multipliers.json"]) {
    try {
      const tr = await fetch(`${tmCand}${qs}`, { cache: "no-cache" });
      if (tr.ok) {
        const tm = await tr.json();
        gameData.talentMultipliers = tm?.characters || {};
        break;
      }
    } catch {
      // Optional multipliers fallback
    }
  }

  const [hasProxy, profileState] = await Promise.all([
    probeEnkaAvailability(),
    listProfiles(),
  ]);
  const stored = await idbGet(idbProfileKey(profileState.activeId));
  const userProfile = normalizeProfileShape(stored || DEFAULT_USER_PROFILE);
  return { mode: hasProxy ? "web-proxy" : "browser", gameData, userProfile, profileState };
}

export async function saveUserProfile(profile, { forceBackup = false, reason = "auto", skipCloud = false } = {}) {
  const payload = normalizeProfileShape({
    ...profile,
    updatedAt: new Date().toISOString(),
  });
  if (forceBackup) {
    await createProfileSnapshot(reason, payload);
  }
  await idbSet(idbProfileKey(), payload);
  if (!skipCloud && getCloudSession()?.token) {
    scheduleAutoCloudPush(payload);
  }
  return payload;
}

export async function resetUserProfile(scope = "all") {
  const current = normalizeProfileShape((await idbGet(idbProfileKey())) || DEFAULT_USER_PROFILE);
  await createProfileSnapshot("pre-reset", current);
  const next = applyScopedReset(current, scope);
  await idbSet(idbProfileKey(), next);
  if (getCloudSession()?.token) {
    scheduleAutoCloudPush(next);
  }
  return { resetScope: scope, backupCreated: true, userProfile: next };
}

export function applyScopedReset(current, scope = "all") {
  if (scope === "roster") {
    return normalizeProfileShape({
      ...current,
      ownedCharacters: {},
      artifactInventory: [],
      weaponInventory: [],
      materialInventory: {},
      buildPresets: {},
      updatedAt: new Date().toISOString(),
    });
  }
  if (scope === "lists") {
    return normalizeProfileShape({
      ...current,
      whitelist: [],
      blacklist: [],
      wishlist: [],
      savedTeams: [],
      updatedAt: new Date().toISOString(),
    });
  }
  if (scope === "preferences") {
    return normalizeProfileShape({
      ...current,
      preferences: { ...DEFAULT_USER_PROFILE.preferences },
      pullBudget: { ...DEFAULT_USER_PROFILE.pullBudget },
      updatedAt: new Date().toISOString(),
    });
  }
  return normalizeProfileShape({
    ...DEFAULT_USER_PROFILE,
    updatedAt: new Date().toISOString(),
  });
}

export async function listProfileBackups() {
  const list = (await idbGet(BACKUPS_KEY)) || [];
  return list.map(({ name, createdAt, sizeBytes, ownedCount }) => ({
    name,
    createdAt,
    sizeBytes,
    ownedCount,
  }));
}

export async function createProfileSnapshot(reason = "manual", profileOverride = null) {
  const profile = normalizeProfileShape(profileOverride || (await idbGet(idbProfileKey())) || DEFAULT_USER_PROFILE);
  const existing = (await idbGet(BACKUPS_KEY)) || [];
  const rawJson = JSON.stringify(profile);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const snap = {
    name: `gensensei_${stamp}_${reason}.json`,
    createdAt: new Date().toISOString(),
    sizeBytes: rawJson.length,
    ownedCount: Object.values(profile.ownedCharacters || {}).filter((c) => c?.owned).length,
    payload: profile,
  };
  const next = [snap, ...existing].slice(0, 10);
  await idbSet(BACKUPS_KEY, next);
  return {
    created: snap.name,
    backups: next.map(({ name, createdAt, sizeBytes, ownedCount }) => ({ name, createdAt, sizeBytes, ownedCount })),
  };
}

export async function restoreProfileSnapshot(name) {
  const list = (await idbGet(BACKUPS_KEY)) || [];
  const found = list.find((b) => b.name === name);
  if (!found) throw new Error("Snapshot not found in browser storage");
  const cur = normalizeProfileShape((await idbGet(idbProfileKey())) || DEFAULT_USER_PROFILE);
  await createProfileSnapshot("pre-restore", cur);
  const next = normalizeProfileShape(found.payload);
  await idbSet(idbProfileKey(), next);
  if (getCloudSession()?.token) {
    scheduleAutoCloudPush(next);
  }
  return {
    restored: name,
    userProfile: next,
    backups: await listProfileBackups(),
  };
}

export async function syncUidShowcase(uid, gameData = null, currentProfile = null) {
  const cleanUid = String(uid || "").trim();
  if (!/^\d{9,10}$/.test(cleanUid)) {
    throw new Error("Enter a valid 9- or 10-digit Genshin UID.");
  }
  const resp = await fetch(`/api/enka?uid=${encodeURIComponent(cleanUid)}`, { cache: "no-store" });
  const ctype = String(resp.headers.get("content-type") || "");
  if (resp.status === 404 && !ctype.includes("application/json")) {
    throw new Error(
      "Live UID Sync API route (/api/enka) is not active on this static host. Deploy via Vercel, Netlify, Cloudflare Pages, or Node server — or use Import GOOD .json."
    );
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `UID sync failed (HTTP ${resp.status})`);
  }
  alkaProxySet();
  const baseProfile = normalizeProfileShape(currentProfile || (await idbGet(idbProfileKey())) || DEFAULT_USER_PROFILE);
  const mapped = mapEnkaShowcaseToProfile({
    enkaData: data.enkaData,
    storeMeta: data.storeMeta,
    gameData,
    userProfile: baseProfile,
    uid: cleanUid,
  });
  const saved = await saveUserProfile(mapped.nextProfile, { forceBackup: true, reason: "pre-enka-sync" });
  return {
    syncedUid: mapped.syncedUid,
    nickname: mapped.nickname,
    ar: mapped.ar,
    updatedCount: mapped.updatedCount,
    addedCount: mapped.addedCount,
    updatedExistingCount: mapped.updatedExistingCount,
    totalOwned: mapped.totalOwned,
    updatedNames: mapped.updatedNames,
    diffs: mapped.diffs,
    userProfile: saved,
  };
}

/**
 * Incrementally merge an incoming GenSensei / CELESTIA profile backup onto the
 * existing profile: preserves previous owned characters, adds new characters,
 * and updates characters present in both payloads.
 */
export function mergeUserProfiles(existingProfile, incomingProfile) {
  const cur = normalizeProfileShape(existingProfile);
  const inc = normalizeProfileShape(incomingProfile);

  const mergedOwned = { ...cur.ownedCharacters };
  let addedChars = 0;
  let updatedChars = 0;
  for (const [cid, incEntry] of Object.entries(inc.ownedCharacters || {})) {
    if (!incEntry) continue;
    const prev = mergedOwned[cid];
    if (prev?.owned) updatedChars += 1;
    else if (incEntry.owned) addedChars += 1;
    mergedOwned[cid] = {
      ...(prev || {}),
      ...incEntry,
      owned: Boolean((prev && prev.owned) || incEntry.owned),
      talents: {
        ...(prev?.talents || {}),
        ...(incEntry.talents || {}),
      },
      stats:
        incEntry.stats && Object.keys(incEntry.stats).length > 0
          ? incEntry.stats
          : (prev?.stats || {}),
      goodArtifacts:
        Array.isArray(incEntry.goodArtifacts) && incEntry.goodArtifacts.length > 0
          ? incEntry.goodArtifacts
          : (prev?.goodArtifacts || []),
    };
  }

  const bl = Array.from(new Set([...(cur.blacklist || []), ...(inc.blacklist || [])]));
  const blSet = new Set(bl);
  const wl = Array.from(new Set([...(cur.whitelist || []), ...(inc.whitelist || [])])).filter((id) => !blSet.has(id));
  const wish = Array.from(new Set([...(cur.wishlist || []), ...(inc.wishlist || [])])).filter((id) => !blSet.has(id));

  const seenTeamKeys = new Set();
  const savedTeams = [];
  for (const t of [...(cur.savedTeams || []), ...(inc.savedTeams || [])]) {
    if (!t) continue;
    const key = t.id || t.name;
    if (seenTeamKeys.has(key)) continue;
    seenTeamKeys.add(key);
    savedTeams.push(t);
  }

  const totalOwned = Object.values(mergedOwned).filter((c) => c?.owned).length;
  const merged = normalizeProfileShape({
    ...cur,
    preferences: {
      ...cur.preferences,
      ...inc.preferences,
      lastUid: inc.preferences?.lastUid || cur.preferences?.lastUid || "",
      farmingCompletedIds: Array.from(
        new Set([...(cur.preferences?.farmingCompletedIds || []), ...(inc.preferences?.farmingCompletedIds || [])])
      ),
      farmingOverrides: {
        ...(cur.preferences?.farmingOverrides || {}),
        ...(inc.preferences?.farmingOverrides || {}),
      },
    },
    pullBudget:
      (inc.pullBudget?.primogems || inc.pullBudget?.fates || inc.pullBudget?.charPity)
        ? inc.pullBudget
        : cur.pullBudget,
    ownedCharacters: mergedOwned,
    artifactInventory:
      (inc.artifactInventory || []).length > 0 ? inc.artifactInventory : cur.artifactInventory,
    weaponInventory:
      (inc.weaponInventory || []).length > 0 ? inc.weaponInventory : cur.weaponInventory,
    materialInventory: {
      ...(cur.materialInventory || {}),
      ...(inc.materialInventory || {}),
    },
    buildPresets: {
      ...(cur.buildPresets || {}),
      ...(inc.buildPresets || {}),
    },
    whitelist: wl,
    blacklist: bl,
    wishlist: wish,
    savedTeams,
  });

  return { merged, addedChars, updatedChars, totalOwned };
}

function alkaProxySet() {
  enkaProxyAvailable = true;
}

export function getCloudSession() {
  try {
    const raw = localStorage.getItem(CLOUD_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.token && parsed.username ? parsed : null;
  } catch {
    return null;
  }
}

export function setCloudSession(session) {
  try {
    if (!session) {
      localStorage.removeItem(CLOUD_SESSION_KEY);
      return null;
    }
    const clean = {
      username: String(session.username || "").trim().toLowerCase(),
      token: String(session.token || ""),
      updatedAt: session.updatedAt || null,
      provider: session.provider || "cloud",
    };
    localStorage.setItem(CLOUD_SESSION_KEY, JSON.stringify(clean));
    return clean;
  } catch {
    return session || null;
  }
}

let autoCloudPushTimer = null;

export function clearAutoCloudPush() {
  if (autoCloudPushTimer) {
    clearTimeout(autoCloudPushTimer);
    autoCloudPushTimer = null;
  }
}

export function scheduleAutoCloudPush(profile) {
  clearAutoCloudPush();
  if (typeof window === "undefined" || !getCloudSession()?.token) return;
  autoCloudPushTimer = setTimeout(async () => {
    autoCloudPushTimer = null;
    try {
      const res = await pushCloudProfileClient(profile);
      window.dispatchEvent(new CustomEvent("gensensei:cloud-synced", { detail: { ok: true, session: res.session } }));
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent("gensensei:cloud-synced", { detail: { ok: false, error: err.message, session: getCloudSession() } })
      );
    }
  }, 700);
}

export function clearCloudSession() {
  clearAutoCloudPush();
  try {
    localStorage.removeItem(CLOUD_SESSION_KEY);
  } catch {
    // Ignore storage error
  }
  return null;
}

export function hasMeaningfulProfileData(profile) {
  const p = profile || {};
  const hasChars = Object.values(p.ownedCharacters || {}).some((c) => Boolean(c?.owned));
  return Boolean(
    hasChars ||
      (p.whitelist && p.whitelist.length > 0) ||
      (p.blacklist && p.blacklist.length > 0) ||
      (p.wishlist && p.wishlist.length > 0) ||
      (p.savedTeams && p.savedTeams.length > 0)
  );
}

export function unpackCloudVaultPayload(raw) {
  if (raw && typeof raw === "object" && raw.format === CLOUD_VAULT_FORMAT && raw.profileData && typeof raw.profileData === "object") {
    const seen = new Set();
    const profiles = [];
    for (const entry of Array.isArray(raw.profiles) ? raw.profiles : []) {
      const id = String(entry?.id || "").trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      profiles.push({
        id,
        name: String(entry?.name || (id === "default" ? "Main Account" : id)).trim().slice(0, 40) || id,
      });
    }
    if (!seen.has("default")) {
      profiles.unshift({ id: "default", name: "Main Account" });
    }
    const profileData = {};
    for (const p of profiles) {
      profileData[p.id] = normalizeProfileShape(raw.profileData[p.id] || DEFAULT_USER_PROFILE);
    }
    const activeId = profiles.some((p) => p.id === raw.activeId) ? raw.activeId : "default";
    return {
      format: CLOUD_VAULT_FORMAT,
      updatedAt: raw.updatedAt || profileData[activeId]?.updatedAt || null,
      activeId,
      profiles,
      profileData,
    };
  }

  // Backward compatible with single-profile JSON (e.g. legacy accounts like furina_main)
  const single = normalizeProfileShape(raw || DEFAULT_USER_PROFILE);
  return {
    format: CLOUD_VAULT_FORMAT,
    updatedAt: single.updatedAt || null,
    activeId: "default",
    profiles: [{ id: "default", name: "Main Account" }],
    profileData: { default: single },
  };
}

export async function buildLocalCloudVaultPayload(activeProfileOverride = null) {
  const reg = (await idbGet(PROFILES_REG_KEY)) || { activeId: "default", profiles: [{ id: "default", name: "Main Account" }] };
  const profiles = Array.isArray(reg.profiles) && reg.profiles.length
    ? reg.profiles.map((m) => ({ id: m.id, name: m.name }))
    : [{ id: "default", name: "Main Account" }];
  if (!profiles.some((p) => p.id === "default")) {
    profiles.unshift({ id: "default", name: "Main Account" });
  }
  const activeId = profiles.some((p) => p.id === reg.activeId) ? reg.activeId : "default";
  const profileData = {};
  for (const m of profiles) {
    if (m.id === activeId && activeProfileOverride) {
      profileData[m.id] = normalizeProfileShape(activeProfileOverride);
    } else {
      profileData[m.id] = normalizeProfileShape((await idbGet(idbProfileKey(m.id))) || DEFAULT_USER_PROFILE);
    }
  }
  return {
    format: CLOUD_VAULT_FORMAT,
    updatedAt: new Date().toISOString(),
    activeId,
    profiles,
    profileData,
  };
}

export async function applyCloudVaultToIdb(rawVault) {
  const vault = unpackCloudVaultPayload(rawVault);
  const prevReg = (await idbGet(PROFILES_REG_KEY)) || { activeId: "default", profiles: [] };
  const nextIds = new Set(vault.profiles.map((p) => p.id));
  for (const old of prevReg.profiles || []) {
    if (old?.id && old.id !== "default" && !nextIds.has(old.id)) {
      await idbDel(idbProfileKey(old.id));
    }
  }
  for (const p of vault.profiles) {
    await idbSet(idbProfileKey(p.id), vault.profileData[p.id] || normalizeProfileShape(DEFAULT_USER_PROFILE));
  }
  await idbSet(PROFILES_REG_KEY, { activeId: vault.activeId, profiles: vault.profiles });
  activeBrowserProfileId = vault.activeId;
  const profileState = await listProfiles();
  const userProfile = vault.profileData[vault.activeId] || normalizeProfileShape(DEFAULT_USER_PROFILE);
  return { vault, profileState, userProfile };
}

function hasMeaningfulVaultData(vault) {
  return Object.values(vault?.profileData || {}).some((p) => hasMeaningfulProfileData(p));
}

function mergeLocalVaultIntoCloudVault(cloudVault, localVault) {
  const merged = unpackCloudVaultPayload(cloudVault);
  const local = unpackCloudVaultPayload(localVault);

  const cloudActive = merged.profileData[merged.activeId] || normalizeProfileShape(DEFAULT_USER_PROFILE);
  const localActive = local.profileData[local.activeId] || normalizeProfileShape(DEFAULT_USER_PROFILE);
  if (hasMeaningfulProfileData(localActive)) {
    merged.profileData[merged.activeId] = mergeUserProfiles(cloudActive, localActive).merged;
  }

  for (const lp of local.profiles) {
    if (lp.id === local.activeId) continue;
    const lpData = local.profileData[lp.id];
    if (!hasMeaningfulProfileData(lpData)) continue;
    let targetId = lp.id;
    let suffix = 2;
    while (merged.profiles.some((p) => p.id === targetId)) {
      targetId = `${lp.id}-${suffix++}`;
    }
    merged.profiles.push({ id: targetId, name: lp.name });
    merged.profileData[targetId] = normalizeProfileShape(lpData);
  }
  merged.updatedAt = new Date().toISOString();
  return merged;
}

export async function probeCloudStatus() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch("/api/cloud-auth?ping=1", { cache: "no-store", signal: controller.signal });
    const data = await res.json().catch(() => null);
    if (res.ok && data) return data;
  } catch {
    // Ignore network / static host
  } finally {
    clearTimeout(timer);
  }
  return { ok: false, configured: false, provider: "none" };
}

export async function registerCloudAccountClient({ username, pin, includeLocal = true }) {
  const initialVault = includeLocal
    ? await buildLocalCloudVaultPayload()
    : {
        format: CLOUD_VAULT_FORMAT,
        updatedAt: new Date().toISOString(),
        activeId: "default",
        profiles: [{ id: "default", name: "Main Account" }],
        profileData: { default: normalizeProfileShape({ ...DEFAULT_USER_PROFILE, updatedAt: new Date().toISOString() }) },
      };

  const resp = await fetch("/api/cloud-auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      action: "register",
      username,
      pin,
      initialProfile: initialVault,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Registration failed (HTTP ${resp.status})`);
  }

  const { profileState, userProfile } = await applyCloudVaultToIdb(data.profile || initialVault);
  const session = setCloudSession({
    username: data.username,
    token: data.token,
    updatedAt: data.updatedAt,
    provider: data.provider,
  });
  return { session, userProfile, profileState };
}

export async function loginCloudAccountClient({ username, pin, mergeLocal = false }) {
  const resp = await fetch("/api/cloud-auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      action: "login",
      username,
      pin,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Sign in failed (HTTP ${resp.status})`);
  }

  const localVault = await buildLocalCloudVaultPayload();
  if (hasMeaningfulProfileData(localVault.profileData[localVault.activeId])) {
    await createProfileSnapshot("pre-cloud-signin", localVault.profileData[localVault.activeId]);
  }

  const cloudVault = unpackCloudVaultPayload(data.profile || DEFAULT_USER_PROFILE);
  const shouldMerge = mergeLocal && hasMeaningfulVaultData(localVault);
  const nextVault = shouldMerge ? mergeLocalVaultIntoCloudVault(cloudVault, localVault) : cloudVault;
  let updatedAt = data.updatedAt || nextVault.updatedAt || new Date().toISOString();

  const { profileState, userProfile } = await applyCloudVaultToIdb(nextVault);
  const session = setCloudSession({
    username: data.username,
    token: data.token,
    updatedAt,
    provider: data.provider,
  });

  if (shouldMerge) {
    const pushed = await pushCloudProfileClient(userProfile);
    updatedAt = pushed.updatedAt || updatedAt;
  }

  return { session: getCloudSession() || session, userProfile, profileState };
}

export async function pushCloudProfileClient(activeProfileOverride = null) {
  const session = getCloudSession();
  if (!session?.token) throw new Error("Not signed in to a cloud account.");
  const vaultPayload = await buildLocalCloudVaultPayload(activeProfileOverride);

  const resp = await fetch("/api/cloud-profile", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`,
    },
    cache: "no-store",
    body: JSON.stringify({ profile: vaultPayload }),
  });
  const data = await resp.json().catch(() => ({}));
  if (resp.status === 401) {
    clearCloudSession();
    throw new Error(data.error || "Session expired. Please sign in again.");
  }
  if (!resp.ok) {
    throw new Error(data.error || `Cloud sync upload failed (HTTP ${resp.status})`);
  }
  const updatedSession = setCloudSession({
    ...session,
    updatedAt: data.updatedAt || new Date().toISOString(),
    provider: data.provider || session.provider,
  });
  return { ...data, session: updatedSession };
}

export async function pullCloudProfileClient({ applyToLocal = true } = {}) {
  const session = getCloudSession();
  if (!session?.token) throw new Error("Not signed in to a cloud account.");

  const resp = await fetch("/api/cloud-profile", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${session.token}`,
    },
    cache: "no-store",
  });
  const data = await resp.json().catch(() => ({}));
  if (resp.status === 401) {
    clearCloudSession();
    throw new Error(data.error || "Session expired. Please sign in again.");
  }
  if (!resp.ok) {
    throw new Error(data.error || `Cloud sync download failed (HTTP ${resp.status})`);
  }

  const vault = unpackCloudVaultPayload(data.profile || DEFAULT_USER_PROFILE);
  let profileState;
  let userProfile;
  if (applyToLocal) {
    const applied = await applyCloudVaultToIdb(vault);
    profileState = applied.profileState;
    userProfile = applied.userProfile;
  } else {
    profileState = { activeId: vault.activeId, profiles: vault.profiles };
    userProfile = vault.profileData[vault.activeId];
  }

  const updatedSession = setCloudSession({
    ...session,
    updatedAt: data.updatedAt || vault.updatedAt || session.updatedAt,
    provider: data.provider || session.provider,
  });
  return { session: updatedSession, vault, userProfile, profileState, updatedAt: data.updatedAt };
}
