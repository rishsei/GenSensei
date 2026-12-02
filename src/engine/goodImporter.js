// Parses standard GOOD (.json / .good) scanner exports into the personal user profile
// Imports stats directly if present in GOOD JSON, or calculates them deterministically from Character + Weapon + Artifacts
import { calculateCharacterStatsFromGear } from "./statCalculator.js";

function normalizeKey(str) {
  return (str || "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const GOOD_CHAR_MAP = {
  traveleranemo: "traveler-anemo",
  travelergeo: "traveler-geo",
  travelerelectro: "traveler-electro",
  travelerdendro: "traveler-dendro",
  travelerhydro: "traveler-hydro",
  travelerpyro: "traveler-pyro",
  travelercryo: "traveler-cryo",
  kaedeharakazuha: "kaedehara-kazuha",
  kamisatoayaka: "kamisato-ayaka",
  kamisatoayato: "kamisato-ayato",
  aratakiitto: "arataki-itto",
  raidenshogun: "raiden-shogun",
  sangonomiyakokomi: "sangonomiya-kokomi",
  kujousara: "kujou-sara",
  kukishinobu: "kuki-shinobu",
  shikanoinheizou: "shikanoin-heizou",
  yaemiko: "yae-miko",
  yunjin: "yun-jin",
  hutao: "hu-tao",
  lanyan: "lan-yan",
  yumemizukimizuki: "yumemizuki-mizuki",
};

const STAT_LABEL_MAP = {
  hp_: "HP%",
  atk_: "ATK%",
  def_: "DEF%",
  eleMas: "Elemental Mastery",
  enerRech_: "Energy Recharge",
  critRate_: "CRIT Rate",
  critDMG_: "CRIT DMG",
  heal_: "Healing Bonus",
  physical_dmg_: "Physical DMG Bonus",
  pyro_dmg_: "Pyro DMG Bonus",
  hydro_dmg_: "Hydro DMG Bonus",
  electro_dmg_: "Electro DMG Bonus",
  cryo_dmg_: "Cryo DMG Bonus",
  anemo_dmg_: "Anemo DMG Bonus",
  geo_dmg_: "Geo DMG Bonus",
  dendro_dmg_: "Dendro DMG Bonus",
};

function extractExplicitGoodStats(gc) {
  const s = gc?.stats;
  if (!s || typeof s !== "object") return null;
  const out = {};
  const mapPairs = [
    ["hp", ["hp", "HP", "maxHp"]],
    ["atk", ["atk", "ATK"]],
    ["def", ["def", "DEF"]],
    ["em", ["em", "eleMas", "elementalMastery", "EM"]],
    ["critRate", ["critRate", "critRate_", "CRITRate"]],
    ["critDmg", ["critDmg", "critDMG", "critDMG_", "CRITDMG"]],
    ["er", ["er", "enerRech", "enerRech_", "energyRecharge", "ER"]],
  ];
  let found = 0;
  for (const [dest, aliases] of mapPairs) {
    for (const a of aliases) {
      if (s[a] !== undefined && s[a] !== null && s[a] !== "") {
        let val = Number(s[a]);
        if (Number.isFinite(val)) {
          // Handle decimal ratios (e.g. 0.72 -> 72%) if under 5 for % stats
          if ((dest === "critRate" || dest === "critDmg" || dest === "er") && val > 0 && val <= 4) {
            val = Math.round(val * 1000) / 10;
          }
          out[dest] = val;
          found += 1;
          break;
        }
      }
    }
  }
  return found >= 3 ? out : null;
}

export function importGoodJson(goodObj, gameData, currentOwned) {
  const charLookup = {};
  for (const [cid, ch] of Object.entries(gameData.characters || {})) {
    charLookup[cid.replace(/-/g, "")] = cid;
    charLookup[normalizeKey(ch.name).replace(/-/g, "")] = cid;
  }

  const weaponLookup = {};
  for (const [wid, w] of Object.entries(gameData.weapons || {})) {
    weaponLookup[wid.replace(/-/g, "")] = wid;
    weaponLookup[normalizeKey(w.name).replace(/-/g, "")] = wid;
  }

  const artLookup = {};
  for (const [aid, a] of Object.entries(gameData.artifacts || {})) {
    artLookup[aid.replace(/-/g, "")] = aid;
    artLookup[normalizeKey(a.name).replace(/-/g, "")] = aid;
  }

  const travelerTargets = (goodObj.characters || [])
    .map((c) => {
      const cl = (c.key || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      return GOOD_CHAR_MAP[cl] || charLookup[cl] || null;
    })
    .filter((id) => id && id.startsWith("traveler-"));

  const resolveCharList = (k) => {
    const clean = (k || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (clean === "traveler" && travelerTargets.length > 0) {
      return travelerTargets;
    }
    const single = GOOD_CHAR_MAP[clean] || charLookup[clean] || null;
    return single ? [single] : [];
  };
  const resolveSetId = (setKey) =>
    artLookup[(setKey || "").toLowerCase().replace(/[^a-z0-9]/g, "")] || null;

  const nextOwned = { ...(currentOwned || {}) };
  let importedChars = 0;
  let addedChars = 0;
  let updatedChars = 0;
  let calculatedCount = 0;
  let directStatsCount = 0;
  const hasWeaponsArray = Array.isArray(goodObj.weapons) && goodObj.weapons.length > 0;
  const hasArtifactsArray = Array.isArray(goodObj.artifacts) && goodObj.artifacts.length > 0;
  const hasMaterialsObj = Boolean(goodObj.materials && typeof goodObj.materials === "object" && Object.keys(goodObj.materials).length > 0);

  const weaponsByChar = {};
  const weaponInventory = [];
  let weaponSeq = 0;
  for (const gw of goodObj.weapons || []) {
    weaponSeq += 1;
    const wid = weaponLookup[(gw.key || "").toLowerCase().replace(/[^a-z0-9]/g, "")] || "";
    const cids = resolveCharList(gw.location);
    if (wid) {
      const wData = gameData.weapons?.[wid];
      const wRarity = wData?.rarity ?? gw.rarity ?? 4;
      if (wRarity >= 4) {
        weaponInventory.push({
          id: `gw_${weaponSeq}`,
          weaponId: wid,
          key: gw.key,
          rarity: wRarity,
          level: gw.level || 1,
          ascension: gw.ascension ?? null,
          refinement: gw.refinement || 1,
          location: cids[0] || "",
          locked: Boolean(gw.lock),
        });
      }
    }
    if (!cids.length) continue;
    for (const cid of cids) {
      weaponsByChar[cid] = {
        weaponId: wid,
        level: gw.level || 1,
        ascension: gw.ascension,
        refinement: gw.refinement || 1,
      };
    }
  }

  const materialInventory = {};
  if (goodObj.materials && typeof goodObj.materials === "object") {
    for (const [mKey, mQty] of Object.entries(goodObj.materials)) {
      const qty = Number(mQty) || 0;
      if (qty > 0) {
        materialInventory[normalizeKey(mKey).replace(/-/g, "")] = qty;
      }
    }
  }

  const artsByChar = {};
  const artifactInventory = [];
  let artSeq = 0;
  for (const ga of goodObj.artifacts || []) {
    artSeq += 1;
    const enrichedArt = {
      id: `ga_${artSeq}`,
      slotKey: ga.slotKey,
      setKey: ga.setKey,
      setId: resolveSetId(ga.setKey),
      rarity: ga.rarity ?? 5,
      level: ga.level ?? 20,
      mainStatKey: ga.mainStatKey,
      substats: ga.substats || [],
      location: ga.location || "",
    };
    const cids = resolveCharList(ga.location);
    if (!cids.length) {
      if ((enrichedArt.rarity ?? 5) >= 4) {
        artifactInventory.push(enrichedArt);
      }
      continue;
    }
    for (const cid of cids) {
      artsByChar[cid] = artsByChar[cid] || [];
      artsByChar[cid].push(enrichedArt);
    }
  }

  for (const gc of goodObj.characters || []) {
    const cid = resolveCharList(gc.key)[0];
    if (!cid) continue;
    importedChars += 1;
    const prev = nextOwned[cid] || {};
    if (prev.owned) updatedChars += 1;
    else addedChars += 1;
    const charData = gameData.characters?.[cid];
    const wEntry = weaponsByChar[cid];
    const rawArtList = artsByChar[cid] || [];
    const artList = hasArtifactsArray
      ? (rawArtList.length > 0 || prev.statsSource === "good-direct" || prev.statsSource === "calculated-from-gear"
          ? rawArtList
          : (prev.goodArtifacts || []))
      : (prev.goodArtifacts || []);

    const entry = {
      ...prev,
      owned: true,
      level: gc.level || prev.level || 1,
      ascension: gc.ascension ?? prev.ascension ?? null,
      constellation: gc.constellation ?? prev.constellation ?? 0,
      talents: {
        na: gc.talent?.auto || prev.talents?.na || 1,
        skill: gc.talent?.skill || prev.talents?.skill || 1,
        burst: gc.talent?.burst || prev.talents?.burst || 1,
      },
      weaponId: wEntry ? wEntry.weaponId : (prev.weaponId || ""),
      weaponLevel: wEntry ? wEntry.level : (prev.weaponLevel || 1),
      weaponRefinement: wEntry ? wEntry.refinement : (prev.weaponRefinement || 1),
      goodArtifacts: artList.map((a) => ({
        id: a.id,
        slotKey: a.slotKey,
        setKey: a.setKey,
        setId: a.setId,
        rarity: a.rarity ?? 5,
        level: a.level ?? 20,
        mainStatKey: a.mainStatKey,
        substats: a.substats || [],
      })),
    };

    // Derive Artifact Set 1/2 & Sands/Goblet/Circlet main stats
    if (artList.length > 0) {
      const setCounts = {};
      for (const a of artList) {
        if (a.setId) setCounts[a.setId] = (setCounts[a.setId] || 0) + 1;
        if (a.slotKey === "sands") entry.sandsStat = STAT_LABEL_MAP[a.mainStatKey] || a.mainStatKey;
        if (a.slotKey === "goblet") entry.gobletStat = STAT_LABEL_MAP[a.mainStatKey] || a.mainStatKey;
        if (a.slotKey === "circlet") entry.circletStat = STAT_LABEL_MAP[a.mainStatKey] || a.mainStatKey;
      }
      const sortedSets = Object.entries(setCounts).sort((a, b) => b[1] - a[1]);
      if (sortedSets[0]) entry.artifactSetId = sortedSets[0][0];
      if (sortedSets[1] && sortedSets[1][1] >= 2) {
        entry.artifactSet2Id = sortedSets[1][0];
      } else {
        entry.artifactSet2Id = "";
      }
    }

    // Stats: use explicit GOOD stats if present, otherwise calculate from Character + Weapon + Artifacts
    const explicitStats = extractExplicitGoodStats(gc);
    if (explicitStats) {
      entry.stats = explicitStats;
      entry.statsSource = "good-direct";
      directStatsCount += 1;
    } else {
      const weaponData = entry.weaponId ? gameData.weapons?.[entry.weaponId] : null;
      entry.stats = calculateCharacterStatsFromGear({
        charData,
        level: entry.level,
        ascension: entry.ascension,
        weaponData,
        weaponLevel: entry.weaponLevel,
        artifacts: entry.goodArtifacts,
        gameData,
        resolveSetId,
      });
      entry.statsSource = "calculated-from-gear";
      calculatedCount += 1;
    }

    nextOwned[cid] = entry;
  }

  const totalOwned = Object.values(nextOwned).filter((c) => c?.owned).length;

  return {
    nextOwned,
    artifactInventory,
    weaponInventory,
    materialInventory,
    hasWeaponsArray,
    hasArtifactsArray,
    hasMaterialsObj,
    importedChars,
    addedChars,
    updatedChars,
    totalOwned,
    importedWeapons: weaponInventory.length,
    importedMaterials: Object.keys(materialInventory).length,
    calculatedCount,
    directStatsCount,
  };
}
