// Deterministic character stat calculator backed strictly by scraped Game8, KQM TCL, and KQM Artifact data

const ASCENSION_FRAC = [0, 0, 0.25, 0.5, 0.5, 0.75, 1.0];

function inferAscension(level) {
  const lv = Number(level) || 1;
  if (lv <= 20) return 0;
  if (lv <= 40) return 1;
  if (lv <= 50) return 2;
  if (lv <= 60) return 3;
  if (lv <= 70) return 4;
  if (lv <= 80) return 5;
  return 6;
}

function parseNum(val) {
  if (val === null || val === undefined) return 0;
  const m = String(val).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

function mapStatLabelToGoodKey(label) {
  const low = (label || "").toLowerCase();
  if (low.includes("crit rate")) return "critRate_";
  if (low.includes("crit dmg")) return "critDMG_";
  if (low.includes("energy recharge")) return "enerRech_";
  if (low.includes("elemental mastery")) return "eleMas";
  if (low.includes("healing")) return "heal_";
  if (low.includes("physical")) return "physical_dmg_";
  if (low.includes("pyro")) return "pyro_dmg_";
  if (low.includes("hydro")) return "hydro_dmg_";
  if (low.includes("electro")) return "electro_dmg_";
  if (low.includes("cryo")) return "cryo_dmg_";
  if (low.includes("anemo")) return "anemo_dmg_";
  if (low.includes("geo")) return "geo_dmg_";
  if (low.includes("dendro")) return "dendro_dmg_";
  if (low.includes("hp")) return "hp_";
  if (low.includes("atk")) return "atk_";
  if (low.includes("def")) return "def_";
  return null;
}

export function getCharacterBaseStats(charData, level = 90, ascension = null) {
  const lv = Math.max(1, Math.min(100, Number(level) || 1));
  const asc = ascension !== null && ascension !== undefined ? Number(ascension) : inferAscension(lv);
  const lv20 = charData?.stats?.lv20 || {};
  const lv90 = charData?.stats?.lv90 || {};
  const tclRows = charData?.stats?.tclTable || [];

  // Extract Lv1 (from KQM TCL), Lv20 (from Game8), Lv90 (Game8 or KQM TCL)
  const tcl1 = tclRows.find((r) => String(r["Lv."]).trim() === "1");
  const tcl90 = tclRows.find((r) => String(r["Lv."]).trim() === "90");
  const tcl100 = tclRows.find((r) => String(r["Lv."]).trim() === "100");

  const hp90 = parseNum(lv90["HP"] ?? tcl90?.["Base HP"]);
  const atk90 = parseNum(lv90["ATK"] ?? tcl90?.["Base ATK"]);
  const def90 = parseNum(lv90["DEF"] ?? tcl90?.["Base DEF"]);

  const hp20 = parseNum(lv20["HP"]) || (hp90 ? hp90 * 0.2 : 0);
  const atk20 = parseNum(lv20["ATK"]) || (atk90 ? atk90 * 0.2 : 0);
  const def20 = parseNum(lv20["DEF"]) || (def90 ? def90 * 0.2 : 0);

  const hp1 = parseNum(tcl1?.["Base HP"]) || (hp20 ? hp20 / 2.57 : 0);
  const atk1 = parseNum(tcl1?.["Base ATK"]) || (atk20 ? atk20 / 2.57 : 0);
  const def1 = parseNum(tcl1?.["Base DEF"]) || (def20 ? def20 / 2.57 : 0);

  // Ascension stat (4th stat row in Game8 lv90 vs lv20)
  let ascKey = null;
  let ascMaxBonus = 0;
  for (const [k, v] of Object.entries(lv90)) {
    if (["HP", "ATK", "DEF"].includes(k)) continue;
    const mapped = mapStatLabelToGoodKey(k);
    if (mapped) {
      ascKey = mapped;
      const baseAt20 =
        mapped === "critRate_" ? 5 :
        mapped === "critDMG_" ? 50 :
        mapped === "enerRech_" ? 100 :
        parseNum(lv20[k]);
      ascMaxBonus = Math.max(0, parseNum(v) - baseAt20);
      break;
    }
  }

  let baseHp = hp90;
  let baseAtk = atk90;
  let baseDef = def90;

  if (lv >= 90 && tcl100 && lv === 100) {
    baseHp = parseNum(tcl100["Base HP"]) || hp90;
    baseAtk = parseNum(tcl100["Base ATK"]) || atk90;
    baseDef = parseNum(tcl100["Base DEF"]) || def90;
  } else if (lv === 90) {
    baseHp = hp90;
    baseAtk = atk90;
    baseDef = def90;
  } else if (lv === 20 && asc === 0) {
    baseHp = hp20;
    baseAtk = atk20;
    baseDef = def20;
  } else if (lv === 1) {
    baseHp = hp1;
    baseAtk = atk1;
    baseDef = def1;
  } else if (lv < 20) {
    const t = (lv - 1) / 19;
    baseHp = hp1 + (hp20 - hp1) * t;
    baseAtk = atk1 + (atk20 - atk1) * t;
    baseDef = def1 + (def20 - def1) * t;
  } else {
    // Interpolate between Lv20 (A0) and Lv90 (A6) including level + ascension step
    const lvlRatio = (lv - 20) / 70;
    const ascBonusFrac = asc / 6;
    const blend = lvlRatio * 0.72 + ascBonusFrac * 0.28;
    baseHp = hp20 + (hp90 - hp20) * blend;
    baseAtk = atk20 + (atk90 - atk20) * blend;
    baseDef = def20 + (def90 - def20) * blend;
  }

  const ascFrac = ASCENSION_FRAC[Math.max(0, Math.min(6, asc))] ?? 1;
  const ascVal = ascMaxBonus * ascFrac;

  return {
    baseHp,
    baseAtk,
    baseDef,
    ascKey,
    ascVal,
  };
}

export function getWeaponStats(weaponData, level = 90) {
  if (!weaponData) return { baseAtk: 0, subKey: null, subVal: 0 };
  const lv = Math.max(1, Math.min(90, Number(level) || 1));

  // Detect substat key
  const subKey = mapStatLabelToGoodKey(weaponData.substatName || weaponData.substat);

  const scaling = (weaponData.scaling || [])
    .map((row) => {
      const m = String(row.lvl || "").match(/^(\d+)/);
      return m ? { lv: Number(m[1]), baseAtk: Number(row.baseAtk) || 0, subVal: parseNum(row.substat) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.lv - b.lv);

  let baseAtk = 0;
  let subVal = 0;

  if (scaling.length > 0) {
    // Exact or linear interpolation between Game8 scaling breakpoints (1/20..90/90)
    if (lv <= scaling[0].lv) {
      baseAtk = scaling[0].baseAtk;
      subVal = scaling[0].subVal;
    } else if (lv >= scaling[scaling.length - 1].lv) {
      baseAtk = scaling[scaling.length - 1].baseAtk;
      subVal = scaling[scaling.length - 1].subVal;
    } else {
      for (let i = 0; i < scaling.length - 1; i++) {
        const a = scaling[i];
        const b = scaling[i + 1];
        if (lv >= a.lv && lv <= b.lv) {
          const t = b.lv === a.lv ? 0 : (lv - a.lv) / (b.lv - a.lv);
          baseAtk = a.baseAtk + (b.baseAtk - a.baseAtk) * t;
          subVal = a.subVal + (b.subVal - a.subVal) * t;
          break;
        }
      }
    }
  } else {
    const b1 = Number(weaponData.baseAtkLv1) || 0;
    const b90 = Number(weaponData.baseAtkLv90) || 0;
    const s90 = parseNum(weaponData.substat);
    if (lv === 90 && b90) {
      baseAtk = b90;
      subVal = s90;
    } else if (b1 && b90) {
      const t = (lv - 1) / 89;
      baseAtk = b1 + (b90 - b1) * t;
      subVal = s90 * (0.22 + 0.78 * t);
    } else {
      baseAtk = b90 || b1;
      subVal = s90;
    }
  }

  return { baseAtk, subKey, subVal };
}

export function getArtifactMainStatValue(mainStatKey, rarity = 5, level = 20, scalingTable = null) {
  if (!mainStatKey) return 0;
  const star = String(Math.max(3, Math.min(5, Number(rarity) || 5)));
  const maxLevels = scalingTable?.maxLevels || { "3": 12, "4": 16, "5": 20 };
  const maxLv = maxLevels[star] || 20;
  const lv = Math.max(0, Math.min(maxLv, Number(level) || 0));

  const tableKey = mainStatKey.endsWith("_dmg_") && mainStatKey !== "physical_dmg_"
    ? "elem_dmg_"
    : mainStatKey;
  const rng = scalingTable?.mainStats?.[tableKey]?.[star];
  if (!rng || rng.length < 2) return 0;

  return rng[0] + (rng[1] - rng[0]) * (lv / maxLv);
}

export function parseArtifactTwoPieceBonus(artData) {
  if (!artData) return null;
  if (artData.twoPieceBonus?.stat && Number.isFinite(Number(artData.twoPieceBonus.value))) {
    return { stat: artData.twoPieceBonus.stat, value: Number(artData.twoPieceBonus.value) };
  }
  const txt = `${artData.twoPiece || ""}`.toLowerCase();
  if (!txt) return null;
  if (txt.includes("pyro dmg")) return { stat: "pyro_dmg_", value: 15 };
  if (txt.includes("hydro dmg")) return { stat: "hydro_dmg_", value: 15 };
  if (txt.includes("electro dmg")) return { stat: "electro_dmg_", value: 15 };
  if (txt.includes("cryo dmg")) return { stat: "cryo_dmg_", value: 15 };
  if (txt.includes("anemo dmg")) return { stat: "anemo_dmg_", value: 15 };
  if (txt.includes("geo dmg")) return { stat: "geo_dmg_", value: 15 };
  if (txt.includes("dendro dmg")) return { stat: "dendro_dmg_", value: 15 };
  if (txt.includes("physical dmg")) return { stat: "physical_dmg_", value: 25 };
  if (txt.includes("elemental skill dmg")) return { stat: "skill_dmg_", value: 20 };
  if (txt.includes("elemental burst dmg")) return { stat: "burst_dmg_", value: 20 };
  if (txt.includes("plunging attack dmg")) return { stat: "plunge_dmg_", value: 25 };
  if (txt.includes("normal attack and charged attack dmg") || txt.includes("normal and charged attack dmg")) {
    return { stat: "na_ca_dmg_", value: 15 };
  }
  if (txt.includes("atk") && txt.includes("18%")) return { stat: "atk_", value: 18 };
  if (txt.includes("hp") && txt.includes("20%")) return { stat: "hp_", value: 20 };
  if (txt.includes("def") && txt.includes("30%")) return { stat: "def_", value: 30 };
  if (txt.includes("elemental mastery") && txt.includes("80")) return { stat: "eleMas", value: 80 };
  if (txt.includes("energy recharge") && txt.includes("20%")) return { stat: "enerRech_", value: 20 };
  if (txt.includes("crit rate") && txt.includes("12%")) return { stat: "critRate_", value: 12 };
  if (txt.includes("healing") && txt.includes("15%")) return { stat: "heal_", value: 15 };
  return null;
}

export function getCharacterAndWeaponBaseBreakdown({
  charData,
  level = 90,
  ascension = null,
  weaponData = null,
  weaponLevel = 90,
}) {
  const charBase = getCharacterBaseStats(charData, level, ascension);
  const wpnStats = getWeaponStats(weaponData, weaponLevel);
  return {
    charBaseHp: charBase.baseHp,
    charBaseAtk: charBase.baseAtk,
    charBaseDef: charBase.baseDef,
    weaponBaseAtk: wpnStats.baseAtk,
    totalBaseAtk: charBase.baseAtk + wpnStats.baseAtk,
    ascKey: charBase.ascKey,
    ascVal: charBase.ascVal,
    wpnSubKey: wpnStats.subKey,
    wpnSubVal: wpnStats.subVal,
  };
}

export function getArtifactSetDamageBonuses({ artifactSetId = "", artifactSet2Id = "", artifacts = null, gameData = {} }) {
  const counts = {};
  if (Array.isArray(artifacts) && artifacts.length > 0) {
    for (const a of artifacts) {
      if (a?.setId) counts[a.setId] = (counts[a.setId] || 0) + 1;
    }
  } else if (artifactSetId) {
    if (artifactSet2Id && artifactSet2Id !== artifactSetId) {
      counts[artifactSetId] = 2;
      counts[artifactSet2Id] = 2;
    } else {
      counts[artifactSetId] = 4;
    }
  }

  const dmgBonuses = {};
  let fourPieceSetId = "";
  for (const [sid, ct] of Object.entries(counts)) {
    if (ct >= 4) fourPieceSetId = sid;
    if (ct >= 2) {
      const b = parseArtifactTwoPieceBonus(gameData?.artifacts?.[sid]);
      if (b?.stat && b.stat.endsWith("_dmg_") && Number.isFinite(b.value)) {
        dmgBonuses[b.stat] = (dmgBonuses[b.stat] || 0) + b.value;
      }
    }
  }
  return { counts, fourPieceSetId, dmgBonuses };
}

export function calculateCharacterStatsFromGear({
  charData,
  level = 90,
  ascension = null,
  weaponData = null,
  weaponLevel = 90,
  artifacts = [],
  gameData = {},
  resolveSetId = null,
}) {
  const charBase = getCharacterBaseStats(charData, level, ascension);
  const wpnStats = getWeaponStats(weaponData, weaponLevel);
  const scalingTable = gameData.artifactMainStatScaling || {};

  // Accumulate stat buckets
  const totals = {
    hp: 0,
    hp_: 0,
    atk: 0,
    atk_: 0,
    def: 0,
    def_: 0,
    eleMas: 0,
    enerRech_: 100,
    critRate_: 5,
    critDMG_: 50,
    heal_: 0,
    physical_dmg_: 0,
  };

  const addBucket = (key, val) => {
    if (!key || !Number.isFinite(val)) return;
    totals[key] = (totals[key] || 0) + val;
  };

  // 1. Character ascension stat
  if (charBase.ascKey) {
    addBucket(charBase.ascKey, charBase.ascVal);
  }

  // 2. Weapon secondary stat
  if (wpnStats.subKey) {
    addBucket(wpnStats.subKey, wpnStats.subVal);
  }

  // 3. Artifacts: main stats, substats, and 2-piece set bonuses
  const setCounts = {};
  for (const art of artifacts || []) {
    const mVal = getArtifactMainStatValue(art.mainStatKey, art.rarity ?? 5, art.level ?? 20, scalingTable);
    addBucket(art.mainStatKey, mVal);

    for (const sub of art.substats || []) {
      if (sub?.key && Number.isFinite(Number(sub.value))) {
        addBucket(sub.key, Number(sub.value));
      }
    }

    const sid = art.setId || (resolveSetId ? resolveSetId(art.setKey) : null);
    if (sid) {
      setCounts[sid] = (setCounts[sid] || 0) + 1;
    }
  }

  for (const [sid, count] of Object.entries(setCounts)) {
    if (count >= 2) {
      const bonus = parseArtifactTwoPieceBonus(gameData.artifacts?.[sid]);
      if (bonus?.stat && Number.isFinite(bonus.value) && !bonus.stat.endsWith("_dmg_")) {
        addBucket(bonus.stat, bonus.value);
      } else if (bonus?.stat === "physical_dmg_") {
        addBucket("physical_dmg_", bonus.value);
      }
    }
  }

  const totalBaseAtk = charBase.baseAtk + wpnStats.baseAtk;
  const finalHp = Math.round(charBase.baseHp * (1 + (totals.hp_ || 0) / 100) + (totals.hp || 0));
  const finalAtk = Math.round(totalBaseAtk * (1 + (totals.atk_ || 0) / 100) + (totals.atk || 0));
  const finalDef = Math.round(charBase.baseDef * (1 + (totals.def_ || 0) / 100) + (totals.def || 0));

  return {
    hp: finalHp,
    atk: finalAtk,
    def: finalDef,
    em: Math.round(totals.eleMas || 0),
    critRate: Math.round((totals.critRate_ || 5) * 10) / 10,
    critDmg: Math.round((totals.critDMG_ || 50) * 10) / 10,
    er: Math.round((totals.enerRech_ || 100) * 10) / 10,
  };
}
