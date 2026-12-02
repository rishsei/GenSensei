/**
 * Shared UI display formatters for CELESTIA.
 * Ensures internal GOOD stat keys, role slugs, and source tags never leak raw to users.
 */

const GOOD_STAT_DISPLAY = {
  critRate_: "CRIT Rate",
  critDMG_: "CRIT DMG",
  atk_: "ATK%",
  hp_: "HP%",
  def_: "DEF%",
  enerRech_: "ER%",
  eleMas: "EM",
  heal_: "Healing Bonus",
  physical_dmg_: "Physical DMG%",
  pyro_dmg_: "Pyro DMG%",
  hydro_dmg_: "Hydro DMG%",
  electro_dmg_: "Electro DMG%",
  cryo_dmg_: "Cryo DMG%",
  anemo_dmg_: "Anemo DMG%",
  geo_dmg_: "Geo DMG%",
  dendro_dmg_: "Dendro DMG%",
  hp: "Flat HP",
  atk: "Flat ATK",
  def: "Flat DEF",
};

const ROLE_DISPLAY = {
  "main-dps": "Main DPS",
  "sub-dps": "Sub-DPS",
  support: "Support",
  healer: "Healer",
  shielder: "Shielder",
  buffer: "Buffer",
  flex: "Flex",
};

const SOURCE_DISPLAY = {
  genshintrack: "GenshinTrack",
  keqingmains: "KeqingMains",
  game8: "Game8",
};

export function formatGoodStatKey(key) {
  if (!key) return "";
  if (GOOD_STAT_DISPLAY[key]) return GOOD_STAT_DISPLAY[key];
  const s = String(key);
  if (s.endsWith("_dmg_")) {
    const el = s.slice(0, -5);
    return `${el.charAt(0).toUpperCase()}${el.slice(1)} DMG%`;
  }
  if (s.endsWith("_")) {
    return `${s.slice(0, -1).toUpperCase()}%`;
  }
  return s;
}

export function formatRoleLabel(role) {
  if (!role) return "";
  const key = String(role).toLowerCase().trim();
  return ROLE_DISPLAY[key] || role.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

export function formatSourceLabel(src) {
  if (!src) return "";
  const key = String(src).toLowerCase().trim();
  return SOURCE_DISPLAY[key] || src;
}

export function formatPassiveBullets(text) {
  if (!text) return "";
  return String(text)
    .replace(/\s*•\s*/g, "\n• ")
    .replace(/^\n+/, "")
    .trim();
}
