/**
 * Deterministic Genshin Reaction & Team Rotation Damage Model
 * -----------------------------------------------------------
 * Computes both comparative Team DPS Index (for fast rankings) and
 * True In-Game Hit / Rotation DPS (`Non-Crit`, `CRIT`, `Avg Hit`, `Total / sec`)
 * backed strictly by scraped Lv.1-13 Talent Multipliers (`talentMultipliers`) & `statCalculator`.
 */
import { calculateCharacterStatsFromGear } from "./statCalculator.js";

export function detectPrimaryScaling(charData, build) {
  const blob = `${charData?.overview || ""} ${build?.statThresholds || ""}`.toLowerCase();
  if (blob.includes("hp-scaling") || blob.includes("hp scaling") || blob.includes("max hp")) {
    return "hp";
  }
  if (blob.includes("def-scaling") || blob.includes("def scaling")) {
    return "def";
  }
  if (
    blob.includes("em-scaling") ||
    blob.includes("elemental mastery-scaling") ||
    blob.includes("bloom dps") ||
    blob.includes("lunar-bloom")
  ) {
    return "em";
  }
  return "atk";
}

export function synthesizeTeamContext({ members = [], gameData, userProfile, encounter = null }) {
  const activeBuffs = [];
  const elemCounts = {};
  const memberIds = [];
  const memberSet = new Set();

  let flatAtk = 0;
  let pctAtk = 0;
  let pctHp = 0;
  let pctDef = 0;
  let bonusEm = 0;
  let critRateBonus = 0;
  let dmgBonusPct = 0;
  let resShredPct = 0;

  for (const m of members) {
    const cid = typeof m === "string" ? m : m?.characterId;
    if (!cid) continue;
    memberIds.push(cid);
    memberSet.add(cid);
    const ch = gameData?.characters?.[cid];
    if (ch?.element) {
      elemCounts[ch.element] = (elemCounts[ch.element] || 0) + 1;
    }

    const entry = userProfile?.ownedCharacters?.[cid];
    const art1 = entry?.artifactSetId || "";
    if (art1 === "viridescent-venerer") {
      resShredPct = Math.max(resShredPct, 40);
      activeBuffs.push("4pc VV (-40% PECH RES)");
    } else if (art1 === "deepwood-memories") {
      resShredPct = Math.max(resShredPct, 30);
      activeBuffs.push("4pc Deepwood (-30% Dendro RES)");
    } else if (art1 === "scroll-of-the-hero-of-cinder-city") {
      dmgBonusPct += 40;
      activeBuffs.push("4pc Cinder City (+40% DMG)");
    } else if (art1 === "noblesse-oblige") {
      pctAtk += 20;
      activeBuffs.push("4pc Noblesse (+20% ATK)");
    } else if (art1 === "tenacity-of-the-millelith") {
      pctAtk += 20;
      activeBuffs.push("4pc Tenacity (+20% ATK)");
    } else if (art1 === "instructor") {
      bonusEm += 120;
      activeBuffs.push("4pc Instructor (+120 EM)");
    }
  }

  // Elemental Resonances (4-unit party)
  if ((elemCounts.pyro || 0) >= 2) {
    pctAtk += 25;
    activeBuffs.push("Pyro Resonance (+25% ATK)");
  }
  if ((elemCounts.hydro || 0) >= 2) {
    pctHp += 25;
    activeBuffs.push("Hydro Resonance (+25% Max HP)");
  }
  if ((elemCounts.cryo || 0) >= 2) {
    critRateBonus += 15;
    activeBuffs.push("Cryo Resonance (+15% CRIT Rate)");
  }
  if ((elemCounts.geo || 0) >= 2) {
    dmgBonusPct += 15;
    resShredPct += 20;
    activeBuffs.push("Geo Resonance (+15% DMG / -20% Geo RES)");
  }
  if ((elemCounts.dendro || 0) >= 2) {
    bonusEm += 80;
    activeBuffs.push("Dendro Resonance (+80 EM)");
  }

  // Notable Kit Buffers across teammates
  if (memberSet.has("bennett")) {
    flatAtk += 950;
    activeBuffs.push("Bennett Burst (+950 ATK)");
  }
  if (memberSet.has("furina")) {
    dmgBonusPct += 65;
    activeBuffs.push("Furina Fanfare (+65% DMG)");
  }
  if (memberSet.has("kaedehara-kazuha")) {
    dmgBonusPct += 36;
    resShredPct = Math.max(resShredPct, 40);
    activeBuffs.push("Kazuha A4 (+36% Elem DMG)");
  }
  if (memberSet.has("xilonen")) {
    dmgBonusPct += 30;
    resShredPct += 36;
    activeBuffs.push("Xilonen Sample (-36% RES)");
  }
  if (memberSet.has("zhongli")) {
    resShredPct += 20;
    activeBuffs.push("Zhongli Jade Shield (-20% All RES)");
  }
  if (memberSet.has("nahida")) {
    bonusEm += 220;
    activeBuffs.push("Nahida Shrine (+220 EM)");
  }
  if (memberSet.has("citlali")) {
    resShredPct += 20;
    activeBuffs.push("Citlali (-20% Pyro/Hydro RES)");
  }
  if (memberSet.has("iansan")) {
    flatAtk += 650;
    activeBuffs.push("Iansan (+650 ATK)");
  }
  if (memberSet.has("chevreuse")) {
    resShredPct += 40;
    pctAtk += 40;
    activeBuffs.push("Chevreuse (-40% RES / +40% ATK)");
  }
  if (memberSet.has("nicole")) {
    flatAtk += 600;
    activeBuffs.push("Nicole (+ATK)");
  }
  if (memberSet.has("sucrose")) {
    bonusEm += 180;
    activeBuffs.push("Sucrose (+180 EM)");
  }

  return {
    memberIds,
    elemCounts,
    flatAtk,
    pctAtk,
    pctHp,
    pctDef,
    bonusEm,
    critRateBonus,
    dmgBonusPct,
    resShredPct,
    activeBuffs: [...new Set(activeBuffs)],
  };
}

function getReactionMultiplier({ elem, elemCounts, em }) {
  const ampEmBonus = 1 + (2.78 * em) / (em + 1400);
  const transEmBonus = 1 + (5 * em) / (em + 1200);
  const hasPyro = (elemCounts.pyro || 0) > 0;
  const hasHydro = (elemCounts.hydro || 0) > 0;
  const hasCryo = (elemCounts.cryo || 0) > 0;
  const hasElectro = (elemCounts.electro || 0) > 0;
  const hasDendro = (elemCounts.dendro || 0) > 0;

  // Pyro carry in Hydro = 1.5x Vape, Cryo = 2.0x Melt
  if (elem === "pyro" && hasHydro) return { label: "Vaporize", mult: 1.42 * ampEmBonus };
  if (elem === "pyro" && hasCryo) return { label: "Melt", mult: 1.6 * ampEmBonus };
  if (elem === "hydro" && hasPyro) return { label: "Fwd Vaporize", mult: 1.55 * ampEmBonus };
  if (elem === "cryo" && hasPyro) return { label: "Rev Melt", mult: 1.42 * ampEmBonus };
  if ((elem === "electro" || elem === "dendro") && hasElectro && hasDendro) {
    return { label: hasHydro ? "Quickbloom" : "Catalyze", mult: 1 + 0.38 * transEmBonus };
  }
  if (hasHydro && hasDendro) return { label: "Bloom", mult: 1 + 0.36 * transEmBonus };
  return { label: "Raw Element", mult: 1.0 };
}

function calcResMultiplier(baseRes = 10, shred = 0) {
  const net = (baseRes - shred) / 100;
  if (net < 0) return 1 - net / 2;
  if (net >= 0.75) return 1 / (4 * net + 1);
  return 1 - net;
}

export function computeCharacterTeamDamage({
  charData,
  userEntry,
  evalRes = null,
  stats = {},
  teamContext = null,
  gameData = null,
}) {
  if (!charData || !userEntry?.owned) {
    return { dmgProxy: 0, reaction: "Unowned" };
  }
  const build = evalRes?.primaryBuild || charData.builds?.[0] || {};
  const scaling = detectPrimaryScaling(charData, build);
  const ctx = teamContext || {
    elemCounts: { [charData.element]: 1 },
    flatAtk: 0,
    pctAtk: 0,
    pctHp: 0,
    pctDef: 0,
    bonusEm: 0,
    critRateBonus: 0,
    dmgBonusPct: 0,
    resShredPct: 0,
  };

  const baseAtkStat = Number(stats.atk) || 1400;
  const baseHpStat = Number(stats.hp) || 16000;
  const baseDefStat = Number(stats.def) || 850;
  const totalEm = (Number(stats.em) || 0) + ctx.bonusEm;

  const effAtk = baseAtkStat * (1 + ctx.pctAtk / 100) + ctx.flatAtk;
  const effHp = baseHpStat * (1 + ctx.pctHp / 100);
  const effDef = baseDefStat * (1 + ctx.pctDef / 100);

  const lvMult = 0.45 + 0.55 * (Math.min(90, Number(userEntry.level) || 1) / 90);
  const t = userEntry.talents || { na: 1, skill: 1, burst: 1 };
  const topTalent = Math.max(Number(t.na) || 1, Number(t.skill) || 1, Number(t.burst) || 1);
  const talentMult = 0.52 + 0.48 * (Math.min(12, topTalent) / 9);

  // Weapon fit + refinement bonus
  const wRank = (build.weaponOptions || []).findIndex((w) => w.weaponId === userEntry.weaponId);
  const weaponFitMult =
    wRank === 0 ? 1.14 : wRank === 1 ? 1.08 : wRank === 2 ? 1.03 : userEntry.weaponId ? 0.96 : 0.72;
  const refMult = 1 + (Math.max(1, Number(userEntry.weaponRefinement) || 1) - 1) * 0.032;

  // Goblet + Set DMG%
  const gobletBonus = `${userEntry.gobletStat || ""}`.toLowerCase().includes("dmg bonus") ? 46.6 : 0;
  let erScalingBonus = 0;
  if (userEntry.artifactSetId === "emblem-of-severed-fate" && (!userEntry.artifactSet2Id || userEntry.artifactSet2Id === userEntry.artifactSetId)) {
    erScalingBonus = Math.min(75, Math.round((Number(stats.er) || 100) * 0.25));
  }
  const dmgMult = 1 + (gobletBonus + ctx.dmgBonusPct + erScalingBonus) / 100;

  // CRIT multiplier (Kokomi cannot crit cleanly)
  const noCrit =
    charData.id === "sangonomiya-kokomi" || `${charData.overview || ""}`.toLowerCase().includes("cannot crit");
  const rawCr = Number(evalRes?.effectiveStats?.critRate ?? stats.critRate) || 5;
  const cr = noCrit ? 0 : Math.min(100, Math.max(5, rawCr + ctx.critRateBonus)) / 100;
  const cd = noCrit ? 0 : Math.max(50, Number(stats.critDmg) || 50) / 100;
  const critMult = 1 + cr * cd;

  // Base scaling pool
  const statPool =
    scaling === "hp"
      ? effHp / 1000
      : scaling === "def"
      ? effDef / 80
      : scaling === "em"
      ? 12 + totalEm / 35
      : effAtk / 100;

  // For pure EM/Swirl/Hyperbloom supports or hybrids keep slight stat floor
  const rx = getReactionMultiplier({
    elem: charData.element,
    elemCounts: ctx.elemCounts,
    em: totalEm,
  });
  const resMult = calcResMultiplier(10, ctx.resShredPct);

  const roleWeight =
    (charData.roles || []).includes("main-dps")
      ? 1.0
      : (charData.roles || []).includes("sub-dps")
      ? 0.68
      : 0.35;

  const dmgProxy = statPool * lvMult * talentMult * weaponFitMult * refMult * dmgMult * critMult * rx.mult * resMult * roleWeight;
  return {
    dmgProxy: Math.round(dmgProxy * 10) / 10,
    reaction: rx.label,
    critMult: Math.round(critMult * 100) / 100,
    scaling,
  };
}

export function estimateTeamRotationDamage({ members = [], gameData, userProfile, encounter = null }) {
  const ctx = synthesizeTeamContext({ members, gameData, userProfile, encounter });
  let teamDpsScore = 0;
  const memberBreakdown = [];

  for (const m of members) {
    const cid = typeof m === "string" ? m : m?.characterId;
    const ch = gameData?.characters?.[cid];
    const entry = userProfile?.ownedCharacters?.[cid];
    if (!ch || !entry?.owned) {
      memberBreakdown.push({ characterId: cid, name: ch?.name || cid, dmgProxy: 0, reaction: "Missing" });
      continue;
    }
    const res = computeCharacterTeamDamage({
      charData: ch,
      userEntry: entry,
      evalRes: m.eval || null,
      stats: entry.stats || {},
      teamContext: ctx,
      gameData,
    });
    teamDpsScore += res.dmgProxy;
    memberBreakdown.push({
      characterId: cid,
      name: ch.name,
      dmgProxy: res.dmgProxy,
      reaction: res.reaction,
    });
  }

  return {
    teamDpsScore: Math.round(teamDpsScore * 10) / 10,
    memberBreakdown,
    activeBuffs: ctx.activeBuffs,
    erAlerts: computeTeamErAlerts({ members, gameData, userProfile, encounter }),
  };
}

export function estimateTeamErRequirement({
  charData,
  members = [],
  gameData,
  userProfile,
  isZeroEnergyMode = false,
}) {
  const entry = userProfile?.ownedCharacters?.[charData?.id];
  const baseTarget = charData?.statTargets?.er || { min: 115, max: 135 };
  const baseMin = Number(baseTarget.min) || 115;
  const baseMax = Number(baseTarget.max) || Math.max(baseMin, baseMin + 15);

  let reduction = 0;
  const notes = [];
  let sameElCount = 0;
  let favoniusCount = 0;
  let electroCount = 0;

  for (const m of members) {
    const mid = typeof m === "string" ? m : m?.characterId;
    if (!mid) continue;
    const mc = gameData?.characters?.[mid];
    const mEntry = userProfile?.ownedCharacters?.[mid];
    if (mc?.element === "electro") electroCount += 1;
    if (mid !== charData?.id) {
      if (mc?.element && mc.element === charData?.element) sameElCount += 1;
      const mWep = mEntry?.weaponId ? gameData?.weapons?.[mEntry.weaponId]?.name || "" : "";
      if (/favonius/i.test(mWep)) favoniusCount += 1;
      if (mid === "raiden-shogun") {
        reduction += 20;
        notes.push("Raiden battery (-20% ER)");
      }
    }
  }

  if (sameElCount >= 1) {
    const red = sameElCount >= 2 ? 22 : 12;
    reduction += red;
    notes.push(`${sameElCount}× same-element battery (-${red}% ER)`);
  }
  if (favoniusCount > 0) {
    const red = Math.min(24, favoniusCount * 12);
    reduction += red;
    notes.push(`${favoniusCount}× Favonius (-${red}% ER)`);
  }
  if (electroCount >= 2) {
    reduction += 8;
    notes.push("Electro Resonance (-8% ER)");
  }

  let zeroEnergyPenalty = 0;
  if (isZeroEnergyMode && baseMin >= 135) {
    zeroEnergyPenalty = 18;
    notes.push("0-Energy opening (+18% ER needed)");
  }

  const adjMin = Math.max(100, Math.round(baseMin - reduction + zeroEnergyPenalty));
  const adjMax = Math.max(adjMin + 10, Math.round(baseMax - reduction + zeroEnergyPenalty));
  const currentEr = Math.round((Number(entry?.stats?.er) || 100) * 10) / 10;

  return {
    currentEr,
    adjMin,
    adjMax,
    isShort: Boolean(entry?.owned && currentEr < adjMin - 4 && baseMin >= 130),
    deficit: Math.max(0, Math.round(adjMin - currentEr)),
    notes,
  };
}

function computeTeamErAlerts({ members = [], gameData, userProfile, encounter = null }) {
  const isZeroEnergyMode = /stygian/i.test(encounter?.name || "");
  const alerts = [];
  for (const m of members) {
    const mid = typeof m === "string" ? m : m?.characterId;
    const ch = gameData?.characters?.[mid];
    if (!ch) continue;
    const erInfo = estimateTeamErRequirement({
      charData: ch,
      members,
      gameData,
      userProfile,
      isZeroEnergyMode,
    });
    if (erInfo.isShort) {
      alerts.push({
        characterId: ch.id,
        name: ch.name,
        currentEr: erInfo.currentEr,
        targetEr: erInfo.adjMin,
        deficit: erInfo.deficit,
        notes: erInfo.notes,
      });
    }
  }
  return alerts;
}

export function analyzeSubstatSensitivity({
  charData,
  userEntry,
  stats = {},
  evalRes = null,
  teamContext = null,
  gameData = null,
}) {
  if (!charData || !userEntry?.owned) return null;
  const build = evalRes?.primaryBuild || charData.builds?.[0] || {};
  const scaling = detectPrimaryScaling(charData, build);
  const base = computeCharacterTeamDamage({ charData, userEntry, evalRes, stats, teamContext, gameData });
  if (!base.dmgProxy || base.dmgProxy <= 0) return null;

  const noCrit =
    charData.id === "sangonomiya-kokomi" || `${charData.overview || ""}`.toLowerCase().includes("cannot crit");

  const candidates = [];
  if (!noCrit) {
    candidates.push({
      stat: "CRIT Rate (+3.3%)",
      delta: { ...stats, critRate: (Number(stats.critRate) || 5) + 3.3 },
    });
    candidates.push({
      stat: "CRIT DMG (+6.6%)",
      delta: { ...stats, critDmg: (Number(stats.critDmg) || 50) + 6.6 },
    });
  }
  if (scaling === "atk") {
    const baseAtkApprox = Number(charData.stats?.lv90?.ATK || 280) + 560;
    candidates.push({
      stat: "ATK% (+5.0%)",
      delta: { ...stats, atk: (Number(stats.atk) || 1400) + baseAtkApprox * 0.05 },
    });
  } else if (scaling === "hp") {
    const baseHpApprox = Number(charData.stats?.lv90?.HP || 12500);
    candidates.push({
      stat: "HP% (+5.0%)",
      delta: { ...stats, hp: (Number(stats.hp) || 16000) + baseHpApprox * 0.05 },
    });
  } else if (scaling === "def") {
    const baseDefApprox = Number(charData.stats?.lv90?.DEF || 780);
    candidates.push({
      stat: "DEF% (+6.2%)",
      delta: { ...stats, def: (Number(stats.def) || 850) + baseDefApprox * 0.062 },
    });
  }
  candidates.push({
    stat: "Elemental Mastery (+20)",
    delta: { ...stats, em: (Number(stats.em) || 0) + 20 },
  });

  const gains = candidates
    .map((c) => {
      const next = computeCharacterTeamDamage({
        charData,
        userEntry,
        evalRes,
        stats: c.delta,
        teamContext,
        gameData,
      });
      const pctGain = Math.round(((next.dmgProxy - base.dmgProxy) / base.dmgProxy) * 1000) / 10;
      return { stat: c.stat, pctGain };
    })
    .filter((g) => g.pctGain > 0.05)
    .sort((a, b) => b.pctGain - a.pctGain);

  return {
    scaling: scaling.toUpperCase(),
    reaction: base.reaction,
    topGains: gains,
  };
}

// =========================================================================
// TRUE IN-GAME HIT DAMAGE & ROTATION DPS CALCULATOR (TALENT MULTIPLIER ENGINE)
// =========================================================================

const TRANSFORMATIVE_LV_MULT = 1446.8534; // Official Genshin Lv.90 transformative base curve

export function calcEnemyDefMult(charLv = 90, enemyLv = 90, defShredPct = 0, defIgnorePct = 0) {
  const c = (Number(charLv) || 90) + 100;
  const e = ((Number(enemyLv) || 90) + 100) * Math.max(0, 1 - defShredPct / 100) * Math.max(0, 1 - defIgnorePct / 100);
  return c / (c + e);
}

export function resolveBossElementRes(bossObj, elem = "pyro", fallbackBaseRes = 10) {
  const resMap = bossObj?.tclResistances;
  if (!resMap || typeof resMap !== "object") return Number(fallbackBaseRes) || 10;
  const cap = String(elem || "pyro").charAt(0).toUpperCase() + String(elem || "pyro").slice(1).toLowerCase();
  const raw = resMap[cap] ?? resMap[elem];
  if (!raw) return Number(fallbackBaseRes) || 10;
  const parsed = Number(String(raw).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : Number(fallbackBaseRes) || 10;
}

const STAT_LABEL_TO_MAIN_KEY = {
  "HP%": "hp_",
  "ATK%": "atk_",
  "DEF%": "def_",
  "Elemental Mastery": "eleMas",
  "Energy Recharge": "enerRech_",
  "CRIT Rate": "critRate_",
  "CRIT DMG": "critDMG_",
  "Healing Bonus": "heal_",
  "Physical DMG Bonus": "physical_dmg_",
  "Pyro DMG Bonus": "pyro_dmg_",
  "Hydro DMG Bonus": "hydro_dmg_",
  "Electro DMG Bonus": "electro_dmg_",
  "Cryo DMG Bonus": "cryo_dmg_",
  "Anemo DMG Bonus": "anemo_dmg_",
  "Geo DMG Bonus": "geo_dmg_",
  "Dendro DMG Bonus": "dendro_dmg_",
};

function resolveWeaponDmgBonusPct(weaponData, refinement = 1) {
  const pas = `${weaponData?.passive || ""}`.toLowerCase();
  const rScale = 1 + (Math.max(1, Number(refinement) || 1) - 1) * 0.25;
  let bonus = 0;
  if (/(?:all elemental|elemental dmg bonus|normal attack|skill and elemental burst|charged attack dmg)/.test(pas)) {
    const m = pas.match(/increases?\s+[^.]{0,45}?dmg\s+(?:dealt\s+)?by\s+(\d+(?:\.\d+)?)%/i);
    if (m) bonus = Math.min(56, Number(m[1]) * rScale);
    else bonus = Math.round(24 * rScale);
  }
  return Math.round(bonus * 10) / 10;
}

export function resolveSandboxMemberState({ characterId, gameData, userProfile, overrideConfig = null }) {
  const ch = gameData?.characters?.[characterId];
  if (!ch) return null;
  const entry = userProfile?.ownedCharacters?.[characterId];
  const isOwned = Boolean(entry?.owned);
  const ov = overrideConfig || {};
  const primaryBuild =
    (entry?.selectedBuildId && (ch.builds || []).find((b) => b.id === entry.selectedBuildId)) ||
    ch.builds?.[0] ||
    {};

  const level = Math.min(90, Math.max(1, Number(ov.level ?? (isOwned ? entry.level : 90)) || 90));
  const constellation = Math.min(6, Math.max(0, Number(ov.constellation ?? (isOwned ? entry.constellation : 0)) || 0));
  const weaponId = ov.weaponId ?? (isOwned && entry.weaponId ? entry.weaponId : primaryBuild.weaponOptions?.[0]?.weaponId || "");
  const weaponData = weaponId ? gameData.weapons?.[weaponId] || null : null;
  const weaponLevel = Math.min(90, Math.max(1, Number(ov.weaponLevel ?? (isOwned ? entry.weaponLevel : 90)) || 90));
  const weaponRefinement = Math.min(5, Math.max(1, Number(ov.weaponRefinement ?? (isOwned ? entry.weaponRefinement : 1)) || 1));
  const artifactSetId = ov.artifactSetId ?? (isOwned ? entry.artifactSetId : primaryBuild.artifactOptions?.[0]?.setId || "");
  const artifactSet2Id = ov.artifactSet2Id ?? (isOwned ? entry.artifactSet2Id : primaryBuild.artifactOptions?.[0]?.setId2 || "");
  const gobletStat = isOwned && entry.gobletStat ? entry.gobletStat : primaryBuild.artifactOptions?.[0]?.gobletStat?.split(" or ")[0] || "";

  const baseNa = Number(ov.naLv ?? (isOwned ? entry.talents?.na : primaryBuild.talentNormalRec || 8)) || 8;
  const baseSkill = Number(ov.skillLv ?? (isOwned ? entry.talents?.skill : primaryBuild.talentSkillRec || 8)) || 8;
  const baseBurst = Number(ov.burstLv ?? (isOwned ? entry.talents?.burst : primaryBuild.talentBurstRec || 8)) || 8;

  const tBonuses = ch.talentConstellationBonuses || {};
  const bonusNa = 0;
  const bonusSkill = (constellation >= 3 && tBonuses.c3Slot === "skill") || (constellation >= 5 && tBonuses.c5Slot === "skill") ? 3 : 0;
  const bonusBurst = (constellation >= 3 && tBonuses.c3Slot === "burst") || (constellation >= 5 && tBonuses.c5Slot === "burst") ? 3 : 0;

  // Stat calculation: use exact stored stats if owned & unmodified; recalculate cleanly if overridden or unowned
  let stats = entry?.stats || {};
  const hasStatOverride =
    !isOwned ||
    !stats?.atk ||
    ov.level !== undefined ||
    (ov.weaponId !== undefined && ov.weaponId !== entry?.weaponId) ||
    (ov.weaponLevel !== undefined && ov.weaponLevel !== entry?.weaponLevel);

  if (hasStatOverride) {
    let synthArts = entry?.goodArtifacts?.length ? entry.goodArtifacts : null;
    if (!synthArts) {
      const a0 = primaryBuild.artifactOptions?.[0] || {};
      const sandsKey = STAT_LABEL_TO_MAIN_KEY[a0.sandsStat?.split(" or ")[0]] || "atk_";
      const gobletKey = STAT_LABEL_TO_MAIN_KEY[gobletStat] || `${ch.element || "pyro"}_dmg_`;
      const circletKey = STAT_LABEL_TO_MAIN_KEY[a0.circletStat?.split(" or ")[0]] || "critRate_";
      // Baseline KQM 20-substat template across 5 pieces
      const standardSubs = [
        { key: "critRate_", value: 7.0 },
        { key: "critDMG_", value: 14.0 },
        { key: sandsKey === "enerRech_" ? "eleMas" : "enerRech_", value: 11.0 },
      ];
      synthArts = [
        { slotKey: "flower", setId: artifactSetId, rarity: 5, level: 20, mainStatKey: "hp", substats: standardSubs },
        { slotKey: "plume", setId: artifactSetId, rarity: 5, level: 20, mainStatKey: "atk", substats: standardSubs },
        { slotKey: "sands", setId: artifactSet2Id || artifactSetId, rarity: 5, level: 20, mainStatKey: sandsKey, substats: standardSubs },
        { slotKey: "goblet", setId: artifactSet2Id || artifactSetId, rarity: 5, level: 20, mainStatKey: gobletKey, substats: standardSubs },
        { slotKey: "circlet", setId: artifactSetId, rarity: 5, level: 20, mainStatKey: circletKey, substats: [{ key: "critDMG_", value: 14.0 }, { key: "atk_", value: 10.0 }] },
      ];
    }
    stats = calculateCharacterStatsFromGear({
      charData: ch,
      level,
      ascension: null,
      weaponData,
      weaponLevel,
      artifacts: synthArts,
      gameData,
    });
  }

  return {
    characterId,
    charData: ch,
    isOwned,
    primaryBuild,
    level,
    constellation,
    weaponId,
    weaponData,
    weaponLevel,
    weaponRefinement,
    artifactSetId,
    artifactSet2Id,
    gobletStat,
    stats,
    talents: {
      na: baseNa,
      skill: baseSkill,
      burst: baseBurst,
    },
    effectiveTalents: {
      na: Math.min(13, Math.max(1, baseNa + bonusNa)),
      skill: Math.min(13, Math.max(1, baseSkill + bonusSkill)),
      burst: Math.min(13, Math.max(1, baseBurst + bonusBurst)),
    },
  };
}

function getAmplifyingReactionFactor(reactionMode, charElem, em) {
  const ampEmBonus = 1 + (2.78 * em) / (em + 1400);
  if (reactionMode === "vaporize") {
    const base = charElem === "hydro" ? 2.0 : charElem === "pyro" ? 1.5 : 1.0;
    return base > 1 ? { mult: base * ampEmBonus, label: base === 2.0 ? "2.0x Fwd Vape" : "1.5x Rev Vape" } : { mult: 1.0, label: "" };
  }
  if (reactionMode === "melt") {
    const base = charElem === "pyro" ? 2.0 : charElem === "cryo" ? 1.5 : 1.0;
    return base > 1 ? { mult: base * ampEmBonus, label: base === 2.0 ? "2.0x Fwd Melt" : "1.5x Rev Melt" } : { mult: 1.0, label: "" };
  }
  return { mult: 1.0, label: "" };
}

export function calcTalentLineHitDamage({
  memberState,
  line,
  slotKey = "skill",
  reactionMode = "none",
  teamContext = null,
  extraBuffs = {},
  enemyLv = 90,
  enemyResPct = 10,
}) {
  if (!memberState || !line?.terms?.length) {
    return { nonCritDmg: 0, critDmg: 0, avgDmg: 0, talentLv: 1, reactionLabel: "" };
  }
  const ch = memberState.charData;
  const ctx = teamContext || { flatAtk: 0, pctAtk: 0, pctHp: 0, pctDef: 0, bonusEm: 0, critRateBonus: 0, dmgBonusPct: 0, resShredPct: 0 };
  const s = memberState.stats || {};
  const eb = extraBuffs || {};

  const talentLv = memberState.effectiveTalents?.[slotKey] || 8;
  const baseAtkStat = Number(s.atk) || 1400;
  const baseHpStat = Number(s.hp) || 16000;
  const baseDefStat = Number(s.def) || 850;
  const effAtk = baseAtkStat * (1 + (ctx.pctAtk + (eb.pctAtk || 0)) / 100) + ctx.flatAtk + (eb.flatAtk || 0);
  const effHp = baseHpStat * (1 + (ctx.pctHp + (eb.pctHp || 0)) / 100);
  const effDef = baseDefStat * (1 + (ctx.pctDef + (eb.pctDef || 0)) / 100);
  const totalEm = (Number(s.em) || 0) + ctx.bonusEm + (eb.bonusEm || 0);

  let rawSkillDmg = 0;
  const pctLabels = [];
  for (const term of line.terms) {
    const lvRatio = Number(term.levels?.[String(talentLv)] ?? term.levels?.["9"] ?? term.levels?.["8"] ?? 0);
    const statVal =
      term.stat === "hp" ? effHp : term.stat === "def" ? effDef : term.stat === "em" ? totalEm : effAtk;
    const hits = Number(term.hits) || 1;
    rawSkillDmg += statVal * lvRatio * hits;
    pctLabels.push(`${(lvRatio * 100).toFixed(1)}%${hits > 1 ? `×${hits}` : ""} ${term.stat.toUpperCase()}`);
  }

  // Additive Quicken (Aggravate / Spread) flat bonus
  let flatAdditiveBonus = 0;
  let quickenLabel = "";
  const lvScale = Math.min(1, (memberState.level || 90) / 90);
  const transEmBonus = 1 + (5 * totalEm) / (totalEm + 1200);
  if (reactionMode === "aggravate" && ch.element === "electro") {
    flatAdditiveBonus = TRANSFORMATIVE_LV_MULT * lvScale * 1.15 * transEmBonus;
    quickenLabel = "Aggravate";
  } else if (reactionMode === "spread" && ch.element === "dendro") {
    flatAdditiveBonus = TRANSFORMATIVE_LV_MULT * lvScale * 1.25 * transEmBonus;
    quickenLabel = "Spread";
  }

  const isPhysLine =
    slotKey === "na" &&
    ch.weaponType !== "catalyst" &&
    !/charged attack|equitable|blossom|spiritbreath|surging blade/i.test(line.label || "") &&
    !/infus|converting|override|bond of life|nightsoul/i.test(ch.overview || "") &&
    !(ch.weaponType === "bow" && /aimed/i.test(line.label || ""));

  const gobletLow = (memberState.gobletStat || "").toLowerCase();
  const gobletMatch = isPhysLine
    ? gobletLow.includes("physical") ? 58.3 : 0
    : gobletLow.includes("dmg bonus") && !gobletLow.includes("physical") ? 46.6 : 0;

  let setDmgBonus = 0;
  const a1 = memberState.artifactSetId || "";
  if (a1 === "emblem-of-severed-fate" && slotKey === "burst" && !memberState.artifactSet2Id) {
    setDmgBonus += Math.min(75, Math.round((Number(s.er) || 100) * 0.25));
  } else if (a1 === "golden-troupe" && slotKey === "skill" && !memberState.artifactSet2Id) {
    setDmgBonus += 70;
  } else if (a1 === "marechaussee-hunter" && !memberState.artifactSet2Id && slotKey === "na") {
    setDmgBonus += 15;
  } else if (a1 === "fragment-of-harmonic-whimsy" && !memberState.artifactSet2Id) {
    setDmgBonus += 54;
  } else if (a1 === "obsidian-codex" && !memberState.artifactSet2Id) {
    setDmgBonus += 15;
  }

  const wpnBonus = resolveWeaponDmgBonusPct(memberState.weaponData, memberState.weaponRefinement);
  const dmgMult = 1 + (gobletMatch + setDmgBonus + wpnBonus + ctx.dmgBonusPct + (eb.dmgBonusPct || 0)) / 100;

  const noCrit =
    ch.id === "sangonomiya-kokomi" || `${ch.overview || ""}`.toLowerCase().includes("cannot crit");
  const setCrBonus =
    (a1 === "marechaussee-hunter" && !memberState.artifactSet2Id ? 36 : 0) +
    (a1 === "obsidian-codex" && !memberState.artifactSet2Id ? 40 : 0);
  const cr = noCrit ? 0 : Math.min(1, Math.max(0.05, ((Number(s.critRate) || 5) + setCrBonus + ctx.critRateBonus + (eb.critRateBonus || 0)) / 100));
  const cd = noCrit ? 0 : Math.max(0.5, (Number(s.critDmg) || 50) / 100);

  const defMult = calcEnemyDefMult(memberState.level, enemyLv, eb.defShredPct || 0, 0);
  const resMult = calcResMultiplier(enemyResPct, ctx.resShredPct + (eb.resShredPct || 0));
  const amp = getAmplifyingReactionFactor(reactionMode, ch.element, totalEm);

  const nonCritDmg = Math.round((rawSkillDmg + flatAdditiveBonus) * dmgMult * defMult * resMult * amp.mult);
  const critDmg = Math.round(nonCritDmg * (1 + cd));
  const avgDmg = Math.round(nonCritDmg * (1 + cr * cd));

  return {
    nonCritDmg,
    critDmg,
    avgDmg,
    talentLv,
    formulaSummary: pctLabels.join(" + "),
    reactionLabel: amp.label || quickenLabel,
    isPhysLine,
  };
}

export function buildDefaultRotationForMember(charData, talentEntry, teamElemCounts = {}) {
  const slots = talentEntry?.slots || {};
  const roles = charData?.roles || [];
  const isCarry = roles.includes("main-dps");
  const isSub = roles.includes("sub-dps");
  const charEl = charData?.element || "";
  const linesOut = [];

  const canVape =
    (charEl === "pyro" && (teamElemCounts.hydro || 0) > 0) ||
    (charEl === "hydro" && isCarry && (teamElemCounts.pyro || 0) > 0);
  const canMelt =
    (charEl === "pyro" && (teamElemCounts.cryo || 0) > 0) ||
    (charEl === "cryo" && isCarry && (teamElemCounts.pyro || 0) > 0);
  const canQuicken =
    (charEl === "electro" && (teamElemCounts.dendro || 0) > 0) ||
    (charEl === "dendro" && (teamElemCounts.electro || 0) > 0);
  const defaultRx =
    canVape ? "vaporize" : canMelt ? "melt" : canQuicken ? (charEl === "electro" ? "aggravate" : "spread") : "none";

  for (const slotKey of ["na", "skill", "burst"]) {
    const slotLines = slots[slotKey]?.lines || [];
    for (let i = 0; i < slotLines.length; i++) {
      const ln = slotLines[i];
      const lbl = ln.label || "";
      let defaultHits = 0;

      if (slotKey === "na" && isCarry) {
        if (/equitable judgment/i.test(lbl)) defaultHits = 16;
        else if (/charged/i.test(lbl) && ["catalyst", "bow", "claymore"].includes(charData.weaponType) && i <= 5) defaultHits = 4;
        else if (/1-hit|2-hit|3-hit/i.test(lbl)) defaultHits = 5;
        else if (/4-hit/i.test(lbl)) defaultHits = 3;
      } else if (slotKey === "skill") {
        if (/gentilhomme|chevalmarin|crabaletta|oz|coordinated|turret|bloom|stele|mirror|pulse/i.test(lbl)) {
          defaultHits = isCarry ? 6 : 8;
        } else if (i === 0) {
          defaultHits = isSub || !isCarry ? 2 : 1;
        }
      } else if (slotKey === "burst") {
        if (/exquisite throw|pyronado|lightning|coordinated|single-instance|bolt|dot/i.test(lbl)) {
          defaultHits = 10;
        } else if (i === 0) {
          defaultHits = 1;
        } else if (isCarry && /1-hit|2-hit|3-hit|slashing|additional/i.test(lbl)) {
          defaultHits = 5;
        }
      }

      const canElementalNa =
        charData.weaponType === "catalyst" ||
        /infus|converting|override|bond of life|nightsoul|equitable|charged/i.test(`${charData.overview} ${lbl}`);

      linesOut.push({
        key: `${slotKey}:${ln.id || i}`,
        slotKey,
        line: ln,
        hits: defaultHits,
        // For carry NAs with standard 3-hit ICD, vape/melt applies cleanly to key hits (e.g. N1 / N4) rather than inflating every hit
        reactionMode:
          defaultHits <= 0
            ? "none"
            : slotKey !== "na"
            ? defaultRx
            : canElementalNa && (/1-hit|4-hit|charged|equitable/i.test(lbl) || defaultRx === "aggravate" || defaultRx === "spread")
            ? defaultRx
            : "none",
      });
    }
  }

  return linesOut;
}

export function computeTrueTeamDamage({
  slots = [], // [{ characterId, overrideConfig, customHits: { [lineKey]: n }, customReactions: { [lineKey]: mode } }]
  gameData,
  userProfile,
  enemyLv = 90,
  bossId = "",
  baseResPct = 10,
  durationSec = 20,
  extraBuffs = {},
}) {
  const validSlots = slots.filter((s) => s?.characterId && gameData?.characters?.[s.characterId]);
  const memberIds = validSlots.map((s) => s.characterId);
  const bossObj = bossId ? gameData?.bosses?.[bossId] || null : null;

  // Build synthetic profile overlay with slot weapon/artifact overrides so synthesizeTeamContext reads updated Resonance & 4pc sets!
  const overlayProfile = {
    ...userProfile,
    ownedCharacters: { ...(userProfile?.ownedCharacters || {}) },
  };
  const memberStates = validSlots.map((s) => {
    const st = resolveSandboxMemberState({
      characterId: s.characterId,
      gameData,
      userProfile,
      overrideConfig: s.overrideConfig,
    });
    if (st) {
      overlayProfile.ownedCharacters[s.characterId] = {
        ...(overlayProfile.ownedCharacters[s.characterId] || {}),
        owned: true,
        weaponId: st.weaponId,
        artifactSetId: st.artifactSetId,
        artifactSet2Id: st.artifactSet2Id,
        stats: st.stats,
      };
    }
    return { slotSpec: s, state: st };
  });

  const teamCtx = synthesizeTeamContext({
    members: memberIds,
    gameData,
    userProfile: overlayProfile,
    encounter: null,
  });
  const activeBuffs = [...teamCtx.activeBuffs];
  if (extraBuffs?.ttds) {
    teamCtx.pctAtk += 48;
    activeBuffs.push("TTDS (+48% ATK)");
  }
  if (extraBuffs?.abyssCard) {
    teamCtx.critRateBonus += 8;
    teamCtx.dmgBonusPct += 20;
    activeBuffs.push("Abyss Blessings (+8% CR / +20% DMG)");
  }

  const dur = Math.max(10, Math.min(40, Number(durationSec) || 20));
  const memberResults = [];
  let totalTeamDamage = 0;

  for (const { slotSpec, state } of memberStates) {
    if (!state) continue;
    const tEntry = gameData?.talentMultipliers?.[state.characterId];
    const rotLines = buildDefaultRotationForMember(state.charData, tEntry, teamCtx.elemCounts);

    const enemyRes = resolveBossElementRes(bossObj, state.charData.element, baseResPct);
    const physRes = resolveBossElementRes(bossObj, "physical", baseResPct);

    let memberTotalDmg = 0;
    const lineBreakdown = [];

    for (const rl of rotLines) {
      const hits =
        slotSpec.customHits?.[rl.key] !== undefined ? Math.max(0, Number(slotSpec.customHits[rl.key]) || 0) : rl.hits;
      const rxMode = slotSpec.customReactions?.[rl.key] ?? rl.reactionMode;
      const dmg = calcTalentLineHitDamage({
        memberState: state,
        line: rl.line,
        slotKey: rl.slotKey,
        reactionMode: rxMode,
        teamContext: teamCtx,
        extraBuffs,
        enemyLv,
        enemyResPct: rl.slotKey === "na" && state.charData.weaponType !== "catalyst" && !/equitable|bond/i.test(`${state.charData.overview} ${rl.line.label}`) ? physRes : enemyRes,
      });
      const subTotal = dmg.avgDmg * hits;
      memberTotalDmg += subTotal;
      lineBreakdown.push({
        key: rl.key,
        slotKey: rl.slotKey,
        label: rl.line.label,
        hits,
        reactionMode: rxMode,
        ...dmg,
        rotationSubtotal: subTotal,
      });
    }

    // Add Transformative Reaction bonus procs cleanly when team triggers Swirl or Hyperbloom/Bloom
    let transformativeDmg = 0;
    let transformativeLabel = "";
    const chEl = state.charData.element;
    const totEm = (Number(state.stats?.em) || 0) + teamCtx.bonusEm + (extraBuffs.bonusEm || 0);
    const transMult = 1 + (16 * totEm) / (totEm + 2000);
    const lvScale = Math.min(1, (state.level || 90) / 90);
    if (chEl === "anemo" && ((teamCtx.elemCounts.pyro || 0) + (teamCtx.elemCounts.hydro || 0) + (teamCtx.elemCounts.electro || 0) + (teamCtx.elemCounts.cryo || 0) > 0)) {
      const resM = calcResMultiplier(baseResPct, teamCtx.resShredPct);
      transformativeDmg = Math.round(TRANSFORMATIVE_LV_MULT * lvScale * 0.6 * transMult * resM * 6);
      transformativeLabel = "6× Swirl Procs";
    } else if (chEl === "electro" && (teamCtx.elemCounts.hydro || 0) > 0 && (teamCtx.elemCounts.dendro || 0) > 0 && totEm >= 250) {
      const resM = calcResMultiplier(resolveBossElementRes(bossObj, "dendro", baseResPct), teamCtx.resShredPct);
      transformativeDmg = Math.round(TRANSFORMATIVE_LV_MULT * lvScale * 3.0 * transMult * resM * 10);
      transformativeLabel = "10× Hyperbloom";
    }
    memberTotalDmg += transformativeDmg;
    totalTeamDamage += memberTotalDmg;

    memberResults.push({
      characterId: state.characterId,
      state,
      memberTotalDmg: Math.round(memberTotalDmg),
      memberDps: Math.round(memberTotalDmg / dur),
      transformativeDmg,
      transformativeLabel,
      lineBreakdown,
      erInfo: estimateTeamErRequirement({
        charData: state.charData,
        members: memberIds,
        gameData,
        userProfile: overlayProfile,
        isZeroEnergyMode: false,
      }),
    });
  }

  for (const mr of memberResults) {
    mr.sharePct = totalTeamDamage > 0 ? Math.round((mr.memberTotalDmg / totalTeamDamage) * 1000) / 10 : 0;
  }

  return {
    totalTeamDamage: Math.round(totalTeamDamage),
    teamDps: Math.round(totalTeamDamage / dur),
    durationSec: dur,
    enemyLv,
    bossName: bossObj?.name || "Custom Enemy Target",
    activeBuffs: [...new Set(activeBuffs)],
    members: memberResults,
    hasMultipliers: Object.keys(gameData?.talentMultipliers || {}).length > 0,
  };
}
