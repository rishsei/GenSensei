/**
 * Client-side Enka.Network Showcase -> GenSensei Profile Mapper
 * Runs 100% in the visitor's browser on JSON returned from the stateless /api/enka proxy.
 */

const ENKA_PROP_TO_GOOD = {
  FIGHT_PROP_HP: "hp",
  FIGHT_PROP_HP_PERCENT: "hp_",
  FIGHT_PROP_ATTACK: "atk",
  FIGHT_PROP_ATTACK_PERCENT: "atk_",
  FIGHT_PROP_DEFENSE: "def",
  FIGHT_PROP_DEFENSE_PERCENT: "def_",
  FIGHT_PROP_ELEMENT_MASTERY: "eleMas",
  FIGHT_PROP_CHARGE_EFFICIENCY: "enerRech_",
  FIGHT_PROP_CRITICAL: "critRate_",
  FIGHT_PROP_CRITICAL_HURT: "critDMG_",
  FIGHT_PROP_HEAL_ADD: "heal_",
  FIGHT_PROP_PHYSICAL_ADD_HURT: "physical_dmg_",
  FIGHT_PROP_FIRE_ADD_HURT: "pyro_dmg_",
  FIGHT_PROP_WATER_ADD_HURT: "hydro_dmg_",
  FIGHT_PROP_ELEC_ADD_HURT: "electro_dmg_",
  FIGHT_PROP_ICE_ADD_HURT: "cryo_dmg_",
  FIGHT_PROP_WIND_ADD_HURT: "anemo_dmg_",
  FIGHT_PROP_ROCK_ADD_HURT: "geo_dmg_",
  FIGHT_PROP_GRASS_ADD_HURT: "dendro_dmg_",
};

const ENKA_SLOT_TO_GOOD = {
  EQUIP_BRACER: "flower",
  EQUIP_NECKLACE: "plume",
  EQUIP_SHOES: "sands",
  EQUIP_RING: "goblet",
  EQUIP_DRESS: "circlet",
};

const ENKA_STAT_LABELS = {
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

const ENKA_TRAVELER_ELEM = {
  Wind: "traveler-anemo",
  Rock: "traveler-geo",
  Electric: "traveler-electro",
  Grass: "traveler-dendro",
  Water: "traveler-hydro",
  Fire: "traveler-pyro",
  Ice: "traveler-cryo",
  Anemo: "traveler-anemo",
  Geo: "traveler-geo",
  Electro: "traveler-electro",
  Dendro: "traveler-dendro",
  Hydro: "traveler-hydro",
  Pyro: "traveler-pyro",
  Cryo: "traveler-cryo",
};

function normSlug(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

export function mapEnkaShowcaseToProfile({ enkaData, storeMeta, gameData, userProfile, uid }) {
  const list = enkaData?.avatarInfoList || [];
  if (!list.length) {
    throw new Error(
      "No characters visible in this UID showcase (enable Character Showcase & Show Character Details in-game)."
    );
  }

  const charLookup = {};
  for (const [cid, ch] of Object.entries(gameData?.characters || {})) {
    charLookup[normSlug(cid)] = cid;
    charLookup[normSlug(ch.name)] = cid;
  }
  const weaponLookup = {};
  for (const [wid, w] of Object.entries(gameData?.weapons || {})) {
    weaponLookup[normSlug(wid)] = wid;
    weaponLookup[normSlug(w.name)] = wid;
  }
  const artLookup = {};
  for (const [aid, a] of Object.entries(gameData?.artifacts || {})) {
    artLookup[normSlug(aid)] = aid;
    artLookup[normSlug(a.name)] = aid;
  }

  const nextOwned = { ...(userProfile?.ownedCharacters || {}) };
  const updatedNames = [];
  const diffs = [];
  let addedCount = 0;
  let updatedExistingCount = 0;

  for (const av of list) {
    const key1 = `${av.avatarId}-${av.skillDepotId}`;
    const meta = storeMeta?.characters?.[key1] || storeMeta?.characters?.[String(av.avatarId)] || null;
    if (!meta) continue;
    let cid = null;
    const rawName = storeMeta?.enLoc?.[String(meta.NameTextMapHash)] || "";
    if (normSlug(rawName) === "traveler" && meta.Element) {
      cid = ENKA_TRAVELER_ELEM[meta.Element] || null;
    } else {
      cid = charLookup[normSlug(rawName)] || null;
    }
    if (!cid) continue;

    const lv = Number(av.propMap?.["4001"]?.val) || 1;
    const asc = av.propMap?.["1002"]?.val !== undefined ? Number(av.propMap["1002"].val) : null;
    const cons = (av.talentIdList || []).length;
    const skillOrder = meta.SkillOrder || [];
    const skillLevels = av.skillLevelMap || {};
    const naLv = skillLevels[String(skillOrder[0])] || 1;
    const skillLv = skillLevels[String(skillOrder[1])] || 1;
    const burstLv = skillLevels[String(skillOrder[2])] || 1;

    let weaponId = nextOwned[cid]?.weaponId || "";
    let weaponLevel = 1;
    let weaponRefinement = 1;
    const goodArtifacts = [];

    for (const eq of av.equipList || []) {
      const flat = eq.flat || {};
      if (flat.itemType === "ITEM_WEAPON") {
        const wName = storeMeta?.enLoc?.[String(flat.nameTextMapHash)] || "";
        weaponId = weaponLookup[normSlug(wName)] || weaponId;
        weaponLevel = Number(eq.weapon?.level) || 1;
        const aff = Object.values(eq.weapon?.affixMap || {})[0];
        weaponRefinement = aff !== undefined ? Number(aff) + 1 : 1;
      } else if (flat.itemType === "ITEM_RELIQUARY") {
        const slotKey = ENKA_SLOT_TO_GOOD[flat.equipType];
        if (!slotKey) continue;
        const setName = storeMeta?.enLoc?.[String(flat.setNameTextMapHash)] || "";
        const setId = artLookup[normSlug(setName)] || null;
        const mainStatKey = ENKA_PROP_TO_GOOD[flat.reliquaryMainstat?.mainPropId] || "";
        const substats = (flat.reliquarySubstats || [])
          .map((sub) => ({
            key: ENKA_PROP_TO_GOOD[sub.appendPropId] || sub.appendPropId,
            value: Number(sub.statValue) || 0,
          }))
          .filter((s) => s.key);
        goodArtifacts.push({
          id: `enka_${av.avatarId}_${eq.itemId || goodArtifacts.length}`,
          slotKey,
          setKey: setName,
          setId,
          rarity: Number(flat.rankLevel) || 5,
          level: Math.max(0, (Number(eq.reliquary?.level) || 21) - 1),
          mainStatKey,
          substats,
        });
      }
    }

    const setCounts = {};
    let sandsStat = "";
    let gobletStat = "";
    let circletStat = "";
    for (const a of goodArtifacts) {
      if (a.setId) setCounts[a.setId] = (setCounts[a.setId] || 0) + 1;
      if (a.slotKey === "sands") sandsStat = ENKA_STAT_LABELS[a.mainStatKey] || a.mainStatKey;
      if (a.slotKey === "goblet") gobletStat = ENKA_STAT_LABELS[a.mainStatKey] || a.mainStatKey;
      if (a.slotKey === "circlet") circletStat = ENKA_STAT_LABELS[a.mainStatKey] || a.mainStatKey;
    }
    const sortedSets = Object.entries(setCounts).sort((a, b) => b[1] - a[1]);

    const fpm = av.fightPropMap || {};
    const stats = {
      hp: Math.round(Number(fpm["2000"]) || 0),
      atk: Math.round(Number(fpm["2001"]) || 0),
      def: Math.round(Number(fpm["2002"]) || 0),
      em: Math.round(Number(fpm["28"]) || 0),
      critRate: Math.round((Number(fpm["20"]) || 0) * 1000) / 10,
      critDmg: Math.round((Number(fpm["22"]) || 0) * 1000) / 10,
      er: Math.round((Number(fpm["23"]) || 1) * 1000) / 10,
    };

    const prev = nextOwned[cid] || {};
    if (prev.owned) updatedExistingCount += 1;
    else addedCount += 1;
    const charName = gameData.characters?.[cid]?.name || cid;
    const changeNotes = [];
    if (!prev.owned) {
      changeNotes.push(`Newly unlocked (Lv.${lv} C${cons})`);
    } else {
      if ((prev.level || 1) !== lv) changeNotes.push(`Lv.${prev.level || 1}→${lv}`);
      if ((prev.constellation ?? 0) !== cons) changeNotes.push(`C${prev.constellation ?? 0}→C${cons}`);
      if (prev.weaponId !== weaponId && weaponId) {
        changeNotes.push(`Weapon → ${gameData.weapons?.[weaponId]?.name || weaponId}`);
      }
      if (Math.abs((prev.stats?.critRate || 0) - stats.critRate) >= 0.4) {
        changeNotes.push(`CR ${prev.stats?.critRate || 0}%→${stats.critRate}%`);
      }
      if (Math.abs((prev.stats?.critDmg || 0) - stats.critDmg) >= 0.8) {
        changeNotes.push(`CD ${prev.stats?.critDmg || 0}%→${stats.critDmg}%`);
      }
      if (Math.abs((prev.stats?.er || 100) - stats.er) >= 1) {
        changeNotes.push(`ER ${prev.stats?.er || 100}%→${stats.er}%`);
      }
    }

    nextOwned[cid] = {
      ...prev,
      owned: true,
      level: lv,
      ascension: asc,
      constellation: cons,
      talents: { na: naLv, skill: skillLv, burst: burstLv },
      weaponId,
      weaponLevel,
      weaponRefinement,
      artifactSetId: sortedSets[0]?.[0] || "",
      artifactSet2Id: sortedSets[1]?.[1] >= 2 ? sortedSets[1][0] : "",
      sandsStat,
      gobletStat,
      circletStat,
      goodArtifacts,
      stats,
      statsSource: "enka-showcase",
    };
    updatedNames.push(charName);
    diffs.push({ name: charName, changes: changeNotes.length ? changeNotes : ["Synced Showcase (unchanged)"] });
  }

  const totalOwned = Object.values(nextOwned).filter((c) => c?.owned).length;

  return {
    nextProfile: {
      ...userProfile,
      ownedCharacters: nextOwned,
      preferences: { ...(userProfile?.preferences || {}), lastUid: uid },
    },
    syncedUid: uid,
    nickname: enkaData?.playerInfo?.nickname || "",
    ar: enkaData?.playerInfo?.level || null,
    updatedCount: updatedNames.length,
    addedCount,
    updatedExistingCount,
    totalOwned,
    updatedNames,
    diffs,
  };
}
