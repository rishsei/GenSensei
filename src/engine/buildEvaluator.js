// Deterministic multi-build & artifact-constraint quality evaluator
// Strictly backed by scraped GenshinTrack, KeqingMains, and Game8 data

function getRoleFromLabel(label) {
  const l = (label || "").toLowerCase();
  if (l.includes("support") || l.includes("healer") || l.includes("shield") || l.includes("buffer")) return "support";
  if (l.includes("sub") || l.includes("off-field")) return "sub-dps";
  return "main-dps";
}

function getEffectiveTalentMaxAndBonus(charData, userEntry, slot) {
  const rarity = Number(charData?.rarity) || 5;
  const constellation = Number(userEntry?.constellation) || 0;
  const tBonuses = charData?.talentConstellationBonuses || {};

  let constBonus = 0;
  if (slot === "skill" || slot === "burst") {
    if (constellation >= 3 && tBonuses.c3Slot === slot) constBonus = 3;
    else if (constellation >= 5 && tBonuses.c5Slot === slot) constBonus = 3;
    else if (rarity === 4 && constellation >= 6) constBonus = 3;
  }

  // Talent level suggestion rules:
  // - Never suggest Lv. 10 (crowning)
  // - 5-star: suggest up to Lv. 9 max
  // - 4-star non-C6: suggest up to base Lv. 9 max
  // - 4-star C6: suggest up to Lv. 12 effective (base 9 + 3) for Skill/Burst, Lv. 9 for NA
  const baseCap = 9;
  const maxSuggestedEffective = rarity === 4 && constellation >= 6 && constBonus > 0 ? 12 : baseCap;

  return { constBonus, baseCap, maxSuggestedEffective };
}

function isTalentPrioritized(build, slot, rawRec) {
  if (rawRec >= 6) return true;
  const prio = Array.isArray(build?.talentPriority) ? build.talentPriority : [];
  const labelMap = { na: "normal attack", skill: "elemental skill", burst: "elemental burst" };
  const target = labelMap[slot];
  // Check top 2 priority slots if explicitly high
  const idx = prio.findIndex((p) => String(p).toLowerCase().includes(target));
  return idx !== -1 && idx <= 1 && rawRec >= 5;
}

export function evaluateSingleBuild(charData, userEntry, build, gameData = null, minReadyScore = 70) {
  if (!userEntry || !userEntry.owned) {
    return {
      buildId: build?.id || "default",
      buildLabel: build?.label || "Standard",
      role: getRoleFromLabel(build?.label),
      score: 0,
      status: "Unowned",
      gaps: [],
      constraints: [],
      effectiveStats: {},
      breakdown: { level: 0, talents: 0, equipment: 0, stats: 0 },
      build,
    };
  }

  const gaps = [];
  const constraints = [];

  // 1. Level Score (20 pts)
  const recLevel = Math.min(90, build?.recLevel || 90);
  const level = Number(userEntry.level) || 1;
  const levelScore = Math.min(20, Math.round((level / recLevel) * 20));
  if (level < recLevel - (build?.level90Matters ? 4 : 10)) {
    gaps.push(`Level ${level} → ${recLevel}${build?.level90Matters ? " (Lv.90 matters)" : ""}`);
  }

  // 2. Talents Score (20 pts) — strictly obeys Lv.9 (5★) / Lv.12 (C6 4★) / priority-only caps
  const t = userEntry.talents || { na: 1, skill: 1, burst: 1 };
  const talentMeta = [
    ["na", "Normal Attack", Number(t.na) || 1, build?.talentNormalRec || 1],
    ["skill", "Skill", Number(t.skill) || 1, build?.talentSkillRec || 8],
    ["burst", "Burst", Number(t.burst) || 1, build?.talentBurstRec || 8],
  ];

  const prioritizedChecks = [];
  for (const [slot, label, enteredVal, rawRec] of talentMeta) {
    if (!isTalentPrioritized(build, slot, rawRec)) continue;
    const { constBonus, baseCap, maxSuggestedEffective } = getEffectiveTalentMaxAndBonus(charData, userEntry, slot);
    const targetBase = Math.min(baseCap, rawRec);
    // If GOOD imported base level (<=10) on C6 4★, compute effective level = base + constBonus (unless user already typed 11/12 directly)
    const effectiveCur =
      constBonus > 0 && enteredVal <= 10 ? enteredVal + constBonus : enteredVal;
    const effectiveTarget =
      maxSuggestedEffective === 12 ? Math.min(12, targetBase + 3) : targetBase;

    if (effectiveCur < effectiveTarget - (maxSuggestedEffective === 12 ? 1 : 1)) {
      if (constBonus > 0 && enteredVal <= 10 && maxSuggestedEffective === 12) {
        gaps.push(`${label} Lv.${effectiveCur} (Base ${enteredVal}+${constBonus}) → ${effectiveTarget}`);
      } else {
        gaps.push(`${label} Lv.${effectiveCur} → ${effectiveTarget}`);
      }
    }
    prioritizedChecks.push(Math.min(1, effectiveCur / Math.max(1, effectiveTarget)));
  }

  const talentScore =
    prioritizedChecks.length > 0
      ? Math.round((prioritizedChecks.reduce((a, b) => a + b, 0) / prioritizedChecks.length) * 20)
      : 20;

  // 3. Equipment Fit Score (25 pts: 12 weapon + 13 artifacts)
  let weaponScore = 0;
  const wLvl = Number(userEntry.weaponLevel) || 1;
  weaponScore += Math.min(8, Math.round((wLvl / 90) * 8));
  if (wLvl < 80) gaps.push(`Weapon Lv.${wLvl} → 90`);

  const recWeapons = build?.weaponOptions || [];
  const equippedWId = userEntry.weaponId || "";
  if (equippedWId && recWeapons.some((w) => w.weaponId === equippedWId)) {
    const rank = recWeapons.findIndex((w) => w.weaponId === equippedWId);
    weaponScore += rank <= 1 ? 4 : 3;
  } else if (equippedWId) {
    weaponScore += 2;
  } else {
    gaps.push("No weapon assigned");
  }

  let artScore = 0;
  const recArts = build?.artifactOptions || [];
  const art1 = userEntry.artifactSetId || "";
  const art2 = userEntry.artifactSet2Id || "";
  const isFourPiece = Boolean(art1 && (!art2 || art2 === art1));
  const artSet1Obj = gameData?.artifacts?.[art1] || null;
  const artSet2Obj = gameData?.artifacts?.[art2] || null;

  if (art1) {
    const matched = recArts.some(
      (a) => a.setId === art1 || (a.setId2 && (a.setId2 === art2 || a.setId2 === art1))
    );
    artScore += matched ? 7 : 4;
    if (!matched && recArts[0]?.setName) {
      gaps.push(`Recommended set: ${recArts[0].setName}`);
    }
  } else {
    gaps.push("No artifact set selected");
  }

  const topArt = recArts[0];
  if (topArt) {
    let msMatches = 0;
    let msTotal = 0;
    const checks = [
      ["Sands", userEntry.sandsStat, topArt.sandsStat],
      ["Goblet", userEntry.gobletStat, topArt.gobletStat],
      ["Circlet", userEntry.circletStat, topArt.circletStat],
    ];
    for (const [slot, userStat, recStat] of checks) {
      if (!recStat) continue;
      msTotal += 1;
      if (userStat && recStat.toLowerCase().includes(userStat.toLowerCase().replace(" bonus", ""))) {
        msMatches += 1;
      } else if (userStat) {
        gaps.push(`${slot}: ${userStat} (Rec: ${recStat})`);
      }
    }
    artScore += msTotal > 0 ? Math.round((msMatches / msTotal) * 6) : 6;
  } else {
    artScore += 6;
  }

  const equipScore = Math.min(25, weaponScore + artScore);

  // 4. Artifact-Aware Stats Benchmark Score (35 pts)
  const targets =
    build?.parsedStatTargets && Object.keys(build.parsedStatTargets).length
      ? build.parsedStatTargets
      : charData?.statTargets || {};
  const userStats = userEntry.stats || {};
  const thresholdText = (build?.statThresholds || "").toLowerCase();

  // Check equipped 4pc artifact conditional stat modifiers from scraped gameData
  const mech4pc = isFourPiece ? (artSet1Obj?.fourPieceMechanics || {}) : {};
  const setCritBonus = Number(mech4pc.critRateBonus) || 0;
  const setDefBonusPct = Number(mech4pc.defPctBonus) || 0;
  const setAtkBonusPct = Number(mech4pc.atkPctBonus) || 0;

  // Detect if guide's statThresholds already assumed a CRIT-rate 4pc set
  let guideAlreadyAssumedCritSet = false;
  if (
    artSet1Obj &&
    setCritBonus > 0 &&
    (thresholdText.includes(artSet1Obj.name.toLowerCase()) ||
      /before (?:his|her|their|the) set(?:'s)? \d+% crit rate/i.test(thresholdText))
  ) {
    guideAlreadyAssumedCritSet = true;
  }

  if (setCritBonus > 0 && artSet1Obj) {
    constraints.push(mech4pc.critRateNote || `4pc ${artSet1Obj.name} grants +${setCritBonus}% CRIT Rate`);
  }
  if (mech4pc.erScaling && artSet1Obj) {
    constraints.push(mech4pc.erNote || `4pc ${artSet1Obj.name} scales Burst DMG with ER`);
  }
  if (setDefBonusPct > 0 && artSet1Obj) {
    constraints.push(`4pc ${artSet1Obj.name} adds up to +${setDefBonusPct}% DEF`);
  }
  if (mech4pc.emBonusNote && artSet1Obj) {
    constraints.push(`${artSet1Obj.name}: ${mech4pc.emBonusNote}`);
  }
  if (artSet2Obj && artSet2Obj.twoPieceBonus) {
    constraints.push(`2pc ${artSet2Obj.name}: ${artSet2Obj.twoPiece}`);
  }

  const sheetCR = Number(userStats.critRate) || 0;
  const effectiveCR = sheetCR > 0 ? Math.round((sheetCR + setCritBonus) * 10) / 10 : 0;
  let overcapPenalty = 0;

  if (sheetCR > 0 && setCritBonus > 0 && effectiveCR > 105) {
    overcapPenalty = Math.min(8, Math.round((effectiveCR - 100) * 0.25));
    const recSheetMax = Math.max(5, Math.round(100 - setCritBonus));
    const warn = `CRIT Rate overcap: ${sheetCR}% + ${setCritBonus}% (${artSet1Obj?.name}) = ${effectiveCR}% (keep sheet ≤ ${recSheetMax}%)`;
    constraints.push(warn);
    gaps.push(warn);
  }

    // Check if guide explicitly discounted CRIT Rate for a specific 4pc CRIT set, yet user is NOT wearing a CRIT set
  let missedAssumedCritSetBoost = 0;
  if (!setCritBonus && recArts[0]?.setId) {
    const recArtObj = gameData?.artifacts?.[recArts[0].setId];
    const recCrit = Number(recArtObj?.fourPieceMechanics?.critRateBonus) || 0;
    if (
      recCrit > 0 &&
      (thresholdText.includes((recArtObj?.name || "").toLowerCase()) ||
        /before (?:his|her|their|the) set(?:'s)? \d+% crit rate/i.test(thresholdText))
    ) {
      missedAssumedCritSetBoost = Math.round(recCrit * 0.65);
      constraints.push(`Guide assumes ${recArtObj.name} (+${recCrit}% CR); without it you need more sheet CRIT Rate`);
    }
  }

  const statChecks = [
    ["critRate", "CRIT Rate", "%"],
    ["critDmg", "CRIT DMG", "%"],
    ["er", "Energy Recharge", "%"],
    ["em", "Elemental Mastery", ""],
    ["hp", "HP", ""],
    ["atk", "ATK", ""],
    ["def", "DEF", ""],
  ];

  const evaluatedRatios = [];
  let hasAnyEnteredStat = false;
  for (const [key, label, unit] of statChecks) {
    const rawVal = Number(userStats[key]);
    if (rawVal > 0) hasAnyEnteredStat = true;

    let tgt = targets[key];
    // Emblem 4pc raises practical ER expectation if guide ER wasn't parsed high
    if (key === "er" && mech4pc.erScaling && (!tgt || tgt.min < 155)) {
      tgt = { min: 160, max: 200 };
    }

    if (tgt && tgt.min > 0) {
      if (rawVal > 0) {
        if (key === "critRate") {
          let adjustedMin = tgt.min + missedAssumedCritSetBoost;
          let compareVal = rawVal;
          if (setCritBonus > 0) {
            if (guideAlreadyAssumedCritSet) {
              // Guide target already subtracted the set bonus (e.g. Zibai 60-70% sheet target)
              compareVal = rawVal;
              adjustedMin = tgt.min;
            } else {
              // Guide target is standard sheet CR (~70-80%), so compare Effective CR (Sheet + Set CR)
              compareVal = effectiveCR;
              adjustedMin = Math.max(tgt.min, 75);
            }
          }
          const ratio = Math.min(1.06, compareVal / adjustedMin);
          evaluatedRatios.push(Math.min(1, ratio));
          if (compareVal < adjustedMin * 0.92) {
            const needSheet = setCritBonus > 0 && !guideAlreadyAssumedCritSet
              ? Math.max(5, Math.round(adjustedMin - setCritBonus))
              : adjustedMin;
            gaps.push(
              setCritBonus > 0 && !guideAlreadyAssumedCritSet
                ? `Effective CRIT Rate ${effectiveCR}% (Sheet ${rawVal}% + ${setCritBonus}% set; need ≥${needSheet}% sheet)`
                : `${label} ${rawVal}${unit} (Target: ${needSheet}${tgt.max > needSheet ? `–${tgt.max}` : ""}${unit})`
            );
          }
        } else {
          const ratio = Math.min(1.06, rawVal / tgt.min);
          evaluatedRatios.push(Math.min(1, ratio));
          if (rawVal < tgt.min * 0.92) {
            gaps.push(`${label} ${rawVal}${unit} (Target: ${tgt.min}${tgt.max > tgt.min ? `–${tgt.max}` : ""}${unit})`);
          }
        }
      } else {
        evaluatedRatios.push(0);
      }
    }
  }

  let statsScore = 0;
  if (evaluatedRatios.length > 0 && hasAnyEnteredStat) {
    statsScore = Math.max(
      0,
      Math.round((evaluatedRatios.reduce((a, b) => a + b, 0) / evaluatedRatios.length) * 35) - overcapPenalty
    );
  } else if (hasAnyEnteredStat) {
    statsScore = Math.max(0, 26 - overcapPenalty);
  } else if (userEntry.manualRating !== null && userEntry.manualRating !== undefined && userEntry.manualRating !== "") {
    statsScore = Math.round((Math.min(100, Math.max(0, Number(userEntry.manualRating))) / 100) * 35);
  } else {
    gaps.push("Enter stats, import GOOD JSON, or set manual rating");
  }

  let totalScore = Math.min(100, Math.max(0, levelScore + talentScore + equipScore + statsScore));

  if (
    userEntry.useManualRating &&
    userEntry.manualRating !== null &&
    userEntry.manualRating !== undefined &&
    userEntry.manualRating !== ""
  ) {
    totalScore = Math.min(100, Math.max(0, Math.round(Number(userEntry.manualRating))));
  }

  let status = "Unbuilt";
  if (totalScore >= minReadyScore) status = "Ready";
  else if (totalScore >= 45) status = "Usable";
  else if (level > 1 || totalScore > 0) status = "Underbuilt";

  return {
    buildId: build?.id || "default",
    buildLabel: build?.label || "Standard",
    role: getRoleFromLabel(build?.label),
    score: totalScore,
    status,
    gaps: [...new Set(gaps)].slice(0, 6),
    constraints,
    effectiveStats: {
      critRate: effectiveCR || sheetCR,
      setCritBonus,
    },
    breakdown: {
      level: levelScore,
      talents: talentScore,
      equipment: equipScore,
      stats: statsScore,
    },
    build,
  };
}

export function evaluateCharacterBuild(charData, userEntry, minReadyScore = 70, gameData = null) {
  const builds = charData?.builds?.length ? charData.builds : [{ id: "default", label: "Standard" }];
  if (!userEntry || !userEntry.owned) {
    return {
      score: 0,
      status: "Unowned",
      gaps: [],
      constraints: [],
      effectiveStats: {},
      breakdown: { level: 0, talents: 0, equipment: 0, stats: 0 },
      primaryBuild: builds[0] || null,
      buildEvaluations: builds.map((b) => evaluateSingleBuild(charData, userEntry, b, gameData, minReadyScore)),
    };
  }

  const buildEvaluations = builds.map((b) =>
    evaluateSingleBuild(charData, userEntry, b, gameData, minReadyScore)
  );

  // Pick user-selected build if specified, otherwise the highest-scoring build
  const selectedEval = userEntry.selectedBuildId
    ? buildEvaluations.find((e) => e.buildId === userEntry.selectedBuildId)
    : null;
  const bestEval = [...buildEvaluations].sort((a, b) => b.score - a.score)[0];
  const primary = selectedEval || bestEval || buildEvaluations[0];

  return {
    score: primary.score,
    status: primary.status,
    gaps: primary.gaps,
    constraints: primary.constraints,
    effectiveStats: primary.effectiveStats,
    breakdown: primary.breakdown,
    primaryBuild: primary.build,
    bestBuildScore: bestEval?.score ?? primary.score,
    buildEvaluations,
  };
}
