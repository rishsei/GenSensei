/**
 * Artifact Substat Roll-Value (RV%), Crit Value (CV), Domain & Strongbox ROI Grader
 * ---------------------------------------------------------------------------------
 * Evaluates individual GOOD artifacts using canonical 5★ max substat roll weights,
 * infers useful substats per character strictly from scraped build guides, and maps
 * weak/missing gear slots across Owned + Whitelisted characters to Domains, Strongbox
 * targets, and Sanctifying Elixir craft recommendations.
 */

const MAX_SUBSTAT_ROLL_5 = {
  critRate_: 3.89,
  critDMG_: 7.77,
  atk_: 5.83,
  hp_: 5.83,
  def_: 7.29,
  enerRech_: 6.48,
  eleMas: 23.31,
  hp: 298.75,
  atk: 19.45,
  def: 23.15,
};

const SUBSTAT_LABELS = {
  critRate_: "CRIT Rate",
  critDMG_: "CRIT DMG",
  atk_: "ATK%",
  hp_: "HP%",
  def_: "DEF%",
  enerRech_: "ER%",
  eleMas: "EM",
  hp: "Flat HP",
  atk: "Flat ATK",
  def: "Flat DEF",
};

// Known Genshin domain pair sharing (two 5★ sets sharing one domain)
const DOMAIN_GROUPS = [
  { name: "Denouement of Sin (Fontaine)", sets: ["marechaussee-hunter", "golden-troupe"] },
  { name: "Sanctum of Rainbow Spirits (Natlan)", sets: ["obsidian-codex", "scroll-of-the-hero-of-cinder-city"] },
  { name: "Momiji-Dyed Court (Inazuma)", sets: ["emblem-of-severed-fate", "shimenawas-reminiscence"] },
  { name: "Spire of Solitary Enlightenment (Sumeru)", sets: ["deepwood-memories", "gilded-dreams"] },
  { name: "Faded Theater (Petrichor)", sets: ["fragment-of-harmonic-whimsy", "unfinished-reverie"] },
  { name: "City of Gold (Desert)", sets: ["desert-pavilion-chronicle", "flower-of-paradise-lost"] },
  { name: "Waterfall Wen (Fontaine)", sets: ["nighttime-whispers-in-the-echoing-woods", "song-of-days-past"] },
  { name: "Derelict Masonry Dock (Natlan)", sets: ["long-nights-oath", "finale-of-the-deep-galleries"] },
  { name: "Frost-Moon Altar (Nod-Krai)", sets: ["night-of-the-skys-unveiling", "silken-moons-serenade"] },
  { name: "Valley of Remembrance (Mondstadt)", sets: ["viridescent-venerer", "maidens-beloved"] },
  { name: "Hidden Palace of Zhou Formula (Liyue)", sets: ["crimson-witch-of-flames", "lavawalker"] },
  { name: "Clear Pool and Mountain Cavern (Liyue)", sets: ["noblesse-oblige", "bloodstained-chivalry"] },
  { name: "Ridge Watch (Liyue)", sets: ["tenacity-of-the-millelith", "pale-flame"] },
  { name: "Slumbering Court (Inazuma)", sets: ["husk-of-opulent-dreams", "ocean-hued-clam"] },
];

export function inferDesiredSubstats(charData, build) {
  const b0 = build || charData?.builds?.[0] || {};
  const list = (b0.artifactOptions?.[0]?.subStats || []).map((s) => String(s).toLowerCase());
  const blob = `${charData?.overview || ""} ${b0.statThresholds || ""} ${list.join(" ")}`.toLowerCase();
  const weights = {
    critRate_: 0,
    critDMG_: 0,
    atk_: 0,
    hp_: 0,
    def_: 0,
    enerRech_: 0.3,
    eleMas: 0,
  };

  const noCrit = charData?.id === "sangonomiya-kokomi" || blob.includes("cannot crit");
  if (!noCrit && (list.some((s) => s.includes("crit")) || blob.includes("crit rate") || (charData?.roles || []).includes("main-dps"))) {
    weights.critRate_ = 1.0;
    weights.critDMG_ = 1.0;
  }
  if (blob.includes("hp%") || blob.includes("max hp") || blob.includes("hp-scaling")) weights.hp_ = 0.9;
  if (blob.includes("def%") || blob.includes("def-scaling") || list.includes("def%")) weights.def_ = 0.9;
  if (blob.includes("atk%") || blob.includes("atk-scaling") || list.some((s) => s.includes("atk"))) {
    if (weights.hp_ < 0.5 && weights.def_ < 0.5) weights.atk_ = 0.85;
  }
  if (list.some((s) => s.includes("em") || s.includes("elemental mastery")) || blob.includes("elemental mastery") || blob.includes("vaporize") || blob.includes("melt") || blob.includes("bloom")) {
    weights.eleMas = blob.includes("em-scaling") || blob.includes("hyperbloom") || blob.includes("lunar-bloom") ? 1.0 : 0.78;
  }
  if (list.some((s) => s.includes("er") || s.includes("energy recharge")) || blob.includes("energy recharge")) {
    weights.enerRech_ = 0.85;
  }

  // Fallback if guide had zero explicit weights
  if (!Object.values(weights).some((v) => v >= 0.7)) {
    weights.critRate_ = 1.0;
    weights.critDMG_ = 1.0;
    weights.atk_ = 0.8;
    weights.enerRech_ = 0.6;
  }
  return weights;
}

export function gradeArtifactPiece(piece, charData, build) {
  if (!piece) return { cv: 0, rvPct: 0, grade: "Missing", usefulStats: [] };
  const weights = inferDesiredSubstats(charData, build);
  let cr = 0;
  let cd = 0;
  let weightedRolls = 0;
  let usefulCount = 0;
  const substatDetails = [];

  for (const sub of piece.substats || []) {
    const val = Number(sub.value) || 0;
    const maxRoll = MAX_SUBSTAT_ROLL_5[sub.key] || 1;
    const rollCount = val / maxRoll;
    if (sub.key === "critRate_") cr += val;
    if (sub.key === "critDMG_") cd += val;

    const w = weights[sub.key] || 0;
    if (w > 0) {
      weightedRolls += rollCount * w;
      usefulCount += 1;
    }
    substatDetails.push({
      key: sub.key,
      label: SUBSTAT_LABELS[sub.key] || sub.key,
      value: val,
      rolls: Math.round(rollCount * 10) / 10,
      useful: w >= 0.5,
    });
  }

  // Account for good main stat on Sands/Goblet/Circlet too
  const cv = Math.round((cr * 2 + cd) * 10) / 10;
  // Max realistic 5* artifact has ~9 total rolls -> scale percentage against ~6.5 weighted useful rolls (~100% RV = 1 roll scale per 100%)
  const rvPct = Math.round(weightedRolls * 100);

  let grade = "Replace";
  if (rvPct >= 620 || cv >= 40) grade = "SS";
  else if (rvPct >= 500 || cv >= 32) grade = "S";
  else if (rvPct >= 380 || cv >= 22) grade = "A";
  else if (rvPct >= 260) grade = "B";
  else grade = "C";

  return {
    cv,
    rvPct,
    grade,
    usefulCount,
    substatDetails,
  };
}

export function resolveArtifactDomainName(setId, artifactObj) {
  const found = DOMAIN_GROUPS.find((d) => d.sets.includes(setId));
  if (found) return found.name;
  const srcs = artifactObj?.sources || [];
  if (srcs.includes("Strongbox") && srcs.length === 1) return "Artifact Strongbox / Weekly Boss";
  return `${artifactObj?.name || setId} Domain`;
}

export function computeDomainEfficiencyPlan(gameData, userProfile) {
  const whitelist = new Set(userProfile?.whitelist || []);
  const blacklist = new Set(userProfile?.blacklist || []);
  const artifactsDb = gameData?.artifacts || {};

  const setNeedsMap = new Map();
  const elixirCandidates = [];

  for (const ch of Object.values(gameData?.characters || {})) {
    if (blacklist.has(ch.id)) continue;
    const entry = userProfile?.ownedCharacters?.[ch.id];
    const isOwned = Boolean(entry?.owned);
    const isWl = whitelist.has(ch.id);
    if (!isOwned && !isWl) continue;

    const build = (entry?.selectedBuildId && (ch.builds || []).find((b) => b.id === entry.selectedBuildId)) || ch.builds?.[0];
    const topArtOpt = build?.artifactOptions?.[0];
    if (!topArtOpt?.setId) continue;

    const targetSetId = topArtOpt.setId;
    const setObj = artifactsDb[targetSetId];
    if (!setObj) continue;

    const pieces = isOwned ? entry.goodArtifacts || [] : [];
    const graded = pieces.map((p) => ({ piece: p, ...gradeArtifactPiece(p, ch, build) }));
    const onSetCount = pieces.filter((p) => p.setId === targetSetId).length;
    const weakPieces = graded.filter((g) => g.rvPct < 340);
    const missingSet = isOwned && onSetCount < (topArtOpt.setId2 ? 2 : 4);
    const needsScore = (isWl ? 2.2 : 1.0) * ((missingSet ? 3 : 0.8) + weakPieces.length * 0.7);

    const bucket = setNeedsMap.get(targetSetId) || {
      setId: targetSetId,
      artifact: setObj,
      domainName: resolveArtifactDomainName(targetSetId, setObj),
      isStrongbox: (setObj.sources || []).some((s) => /strongbox/i.test(s)),
      characters: [],
      priorityScore: 0,
    };

    bucket.priorityScore += needsScore;
    bucket.characters.push({
      character: ch,
      isOwned,
      isWhitelisted: isWl,
      onSetCount,
      weakSlotCount: weakPieces.length,
      avgRv: graded.length ? Math.round(graded.reduce((a, g) => a + g.rvPct, 0) / graded.length) : 0,
    });
    setNeedsMap.set(targetSetId, bucket);

    // Sanctifying Elixir recommendation: owned unit missing on-set DMG Goblet / CRIT Circlet / Sands or very low RV on those slots
    if (isOwned && !topArtOpt.setId2) {
      for (const [slot, recStat] of [
        ["goblet", topArtOpt.gobletStat],
        ["circlet", topArtOpt.circletStat],
        ["sands", topArtOpt.sandsStat],
      ]) {
        if (!recStat) continue;
        const elixirCost = slot === "goblet" ? 4 : slot === "circlet" ? 3 : 2;
        const p = pieces.find((x) => x.slotKey === slot);
        const g = p ? gradeArtifactPiece(p, ch, build) : null;
        const isOffSet = !p || p.setId !== targetSetId;
        if (!p || (isOffSet && onSetCount === 3) || (g && g.rvPct < 240)) {
          elixirCandidates.push({
            character: ch,
            setId: targetSetId,
            setName: setObj.name,
            slot,
            elixirCost,
            recommendedMainStat: recStat,
            isWhitelisted: isWl,
            reason: !p
              ? `Missing ${slot} completely`
              : isOffSet && onSetCount === 3
              ? `On-set ${slot} completes 4pc ${setObj.name}`
              : `Equipped ${slot} has low ${g.rvPct}% RV`,
            weight: (isWl ? 35 : 15) + (slot === "goblet" ? 20 : slot === "circlet" ? 15 : 10) + (onSetCount === 3 ? 25 : 0),
          });
        }
      }
    }
  }

  // Group into Artifact Domains (pair sets sharing one domain)
  const domainMap = new Map();
  for (const sItem of setNeedsMap.values()) {
    const dKey = sItem.domainName;
    const dBucket = domainMap.get(dKey) || {
      domainName: dKey,
      sets: [],
      totalScore: 0,
      uniqueCharIds: new Set(),
      whitelistedCount: 0,
    };
    dBucket.sets.push(sItem);
    dBucket.totalScore += sItem.priorityScore;
    for (const c of sItem.characters) {
      dBucket.uniqueCharIds.add(c.character.id);
      if (c.isWhitelisted) dBucket.whitelistedCount += 1;
    }
    domainMap.set(dKey, dBucket);
  }

  const domainTargets = [...domainMap.values()]
    .map((d) => ({
      ...d,
      characterCount: d.uniqueCharIds.size,
      uniqueCharIds: undefined,
      totalScore: Math.round(d.totalScore * 10) / 10,
    }))
    .sort((a, b) => b.totalScore - a.totalScore || b.whitelistedCount - a.whitelistedCount);

  const strongboxTargets = [...setNeedsMap.values()]
    .filter((s) => s.isStrongbox)
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 8);

  elixirCandidates.sort((a, b) => b.weight - a.weight);

  return {
    domainTargets: domainTargets.slice(0, 10),
    strongboxTargets,
    elixirRecommendations: elixirCandidates.slice(0, 8),
  };
}

/**
 * Flags high-potential equipped 5★ Lv.20 pieces whose useful base substats rolled poorly,
 * making them top candidates for Dust of Enlightenment substat reshaping.
 */
export function rankDustOfEnlightenmentCandidates(gameData, userProfile) {
  const whitelist = new Set(userProfile?.whitelist || []);
  const blacklist = new Set(userProfile?.blacklist || []);
  const out = [];

  for (const [cid, entry] of Object.entries(userProfile?.ownedCharacters || {})) {
    if (!entry?.owned || blacklist.has(cid)) continue;
    const ch = gameData?.characters?.[cid];
    if (!ch || !entry.goodArtifacts?.length) continue;
    const build = (entry.selectedBuildId && (ch.builds || []).find((b) => b.id === entry.selectedBuildId)) || ch.builds?.[0];
    const isWl = whitelist.has(cid);

    for (const p of entry.goodArtifacts) {
      if ((p.rarity || 5) < 5 || (p.level || 0) < 20) continue;
      const g = gradeArtifactPiece(p, ch, build);
      const hasDoubleCrit =
        g.substatDetails.some((s) => s.key === "critRate_" && s.useful) &&
        g.substatDetails.some((s) => s.key === "critDMG_" && s.useful);
      // High upside when 2+ desired substats exist (or double CRIT) yet rolled <= 380% RV
      if (g.usefulCount >= 2 && g.rvPct < 395) {
        const upsideWeight =
          (isWl ? 30 : 10) +
          (hasDoubleCrit ? 35 : 0) +
          (["goblet", "sands", "circlet"].includes(p.slotKey) ? 18 : 6) +
          Math.max(0, Math.round((420 - g.rvPct) / 10));
        out.push({
          character: ch,
          piece: p,
          setName: gameData?.artifacts?.[p.setId]?.name || p.setKey || "Artifact",
          gradeInfo: g,
          hasDoubleCrit,
          upsideWeight,
          reason: hasDoubleCrit
            ? `Double CRIT lines, currently rolled ${g.rvPct}% RV (CV ${g.cv}) — strong reroll ceiling.`
            : `${g.usefulCount} desired lines rolled only ${g.rvPct}% RV — high upside on reshape.`,
        });
      }
    }
  }

  out.sort((a, b) => b.upsideWeight - a.upsideWeight);
  return out.slice(0, 12);
}

/**
 * Evaluates unequipped inventory artifacts for Vault Keep vs Strongbox Fodder sorting.
 */
export function analyzeArtifactVault(gameData, userProfile) {
  const bag = userProfile?.artifactInventory || [];
  if (!bag.length) return { items: [], keepCount: 0, fodderCount: 0 };

  // Build quick map of setId -> sample character needing that set
  const setToChar = new Map();
  for (const ch of Object.values(gameData?.characters || {})) {
    const b0 = ch.builds?.[0];
    for (const opt of b0?.artifactOptions || []) {
      if (opt.setId && !setToChar.has(opt.setId)) setToChar.set(opt.setId, { ch, build: b0 });
      if (opt.setId2 && !setToChar.has(opt.setId2)) setToChar.set(opt.setId2, { ch, build: b0 });
    }
  }

  let keepCount = 0;
  let fodderCount = 0;
  const items = bag.map((piece, idx) => {
    const fit = setToChar.get(piece.setId);
    const gradeInfo = gradeArtifactPiece(piece, fit?.ch || null, fit?.build || null);
    const isElementGoblet = piece.slotKey === "goblet" && /_dmg_|eleMas/i.test(piece.mainStatKey || "");
    const isCritCirclet = piece.slotKey === "circlet" && /critRate_|critDMG_/i.test(piece.mainStatKey || "");

    let recommendation = "Lock Candidate";
    let badgeClass = "badge-usable";
    if ((piece.rarity || 5) < 5) {
      recommendation = "Fodder (<5★)";
      badgeClass = "badge-blacklist";
      fodderCount += 1;
    } else if (gradeInfo.grade === "SS" || gradeInfo.grade === "S" || (isElementGoblet && gradeInfo.cv >= 18)) {
      recommendation = "Keep / Gem";
      badgeClass = "badge-ready";
      keepCount += 1;
    } else if (gradeInfo.grade === "A" || isCritCirclet || isElementGoblet || gradeInfo.cv >= 16) {
      recommendation = "Lock Candidate";
      badgeClass = "badge-gold";
      keepCount += 1;
    } else if ((piece.level || 0) >= 12 && gradeInfo.rvPct < 240 && gradeInfo.cv < 12) {
      recommendation = "Strongbox Fodder";
      badgeClass = "badge-blacklist";
      fodderCount += 1;
    } else if (gradeInfo.usefulCount <= 1 && (piece.level || 0) === 0 && !isElementGoblet && !isCritCirclet) {
      recommendation = "Strongbox Fodder";
      badgeClass = "badge-blacklist";
      fodderCount += 1;
    } else {
      keepCount += 1;
    }

    return {
      id: piece.id || `vault-${idx}`,
      piece,
      setName: gameData?.artifacts?.[piece.setId]?.name || piece.setKey || "Artifact",
      bestHolderChar: fit?.ch || null,
      gradeInfo,
      recommendation,
      badgeClass,
    };
  });

  items.sort((a, b) => b.gradeInfo.rvPct - a.gradeInfo.rvPct || b.gradeInfo.cv - a.gradeInfo.cv);
  return { items, keepCount, fodderCount };
}

const GOOD_MAIN_LABELS = {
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

/**
 * Rates a character's artifact build out of 5.0★ strictly by:
 * - Recommended Set fit (0 - 1.5★)
 * - Sands / Goblet / Circlet Main Stats vs build guide (0 - 1.5★)
 * - Substat quality / Roll Value % (GOOD JSON) or entered stats vs guide thresholds (0 - 2.0★)
 */
export function evaluateCharacterArtifactStars(charData, userEntry, gameData) {
  const builds = charData?.builds || [];
  const build =
    (userEntry?.selectedBuildId && builds.find((b) => b.id === userEntry.selectedBuildId)) ||
    builds[0] ||
    {};
  const recArts = build.artifactOptions || [];
  const artifactsDb = gameData?.artifacts || {};
  const pieces = Array.isArray(userEntry?.goodArtifacts) ? userEntry.goodArtifacts : [];

  // Derive equipped set(s) manually or from GOOD pieces
  let art1 = userEntry?.artifactSetId || "";
  let art2 = userEntry?.artifactSet2Id || "";
  if (!art1 && pieces.length > 0) {
    const setCounts = new Map();
    for (const p of pieces) {
      if (p.setId) setCounts.set(p.setId, (setCounts.get(p.setId) || 0) + 1);
    }
    const sortedSets = [...setCounts.entries()].sort((a, b) => b[1] - a[1]);
    if (sortedSets[0]?.[1] >= 2) art1 = sortedSets[0][0];
    if (sortedSets[1]?.[1] >= 2 && sortedSets[0][1] < 4) art2 = sortedSets[1][0];
  }

  const isFourPiece = Boolean(art1 && (!art2 || art2 === art1));
  const artSet1Obj = artifactsDb[art1] || null;
  const artSet2Obj = artifactsDb[art2] || null;

  // 1. Recommended Set Score (0 - 1.5★)
  let setStars = 0;
  let matchedOpt = recArts[0] || null;
  if (art1) {
    const exactIdx = recArts.findIndex((a) =>
      a.setId2
        ? (a.setId === art1 && a.setId2 === art2) || (a.setId === art2 && a.setId2 === art1)
        : isFourPiece && a.setId === art1
    );
    const partialIdx = recArts.findIndex((a) => a.setId === art1 || a.setId2 === art1 || a.setId === art2);
    if (exactIdx === 0) {
      setStars = 1.5;
      matchedOpt = recArts[0];
    } else if (exactIdx > 0) {
      setStars = 1.3;
      matchedOpt = recArts[exactIdx];
    } else if (partialIdx >= 0) {
      setStars = 0.85;
      matchedOpt = recArts[partialIdx];
    } else {
      setStars = 0.4;
    }
  }

  // 2. Main Stats Score (0 - 1.5★; 0.5★ per Sands/Goblet/Circlet match)
  const goodMainMap = {};
  for (const p of pieces) {
    if (p?.slotKey && p?.mainStatKey) {
      goodMainMap[p.slotKey] = GOOD_MAIN_LABELS[p.mainStatKey] || p.mainStatKey;
    }
  }
  const sands = userEntry?.sandsStat || goodMainMap.sands || "";
  const goblet = userEntry?.gobletStat || goodMainMap.goblet || "";
  const circlet = userEntry?.circletStat || goodMainMap.circlet || "";

  let mainMatches = 0;
  let mainTotal = 0;
  const missingMains = [];
  if (matchedOpt) {
    for (const [slotLabel, userVal, recVal] of [
      ["Sands", sands, matchedOpt.sandsStat],
      ["Goblet", goblet, matchedOpt.gobletStat],
      ["Circlet", circlet, matchedOpt.circletStat],
    ]) {
      if (!recVal) continue;
      mainTotal += 1;
      if (userVal && recVal.toLowerCase().includes(userVal.toLowerCase().replace(" bonus", ""))) {
        mainMatches += 1;
      } else {
        missingMains.push(`${slotLabel}: ${recVal}`);
      }
    }
  } else {
    if (sands) mainMatches += 1;
    if (goblet) mainMatches += 1;
    if (circlet) mainMatches += 1;
    mainTotal = 3;
  }
  const mainStars = mainTotal > 0 ? Math.round((mainMatches / mainTotal) * 1.5 * 10) / 10 : 1.5;

  // 3. Substats Score (0 - 2.0★)
  const desiredWeights = inferDesiredSubstats(charData, build);
  const pieceGrades = pieces.map((p) => ({
    slotKey: p.slotKey,
    level: Number(p.level) || 0,
    rarity: Number(p.rarity) || 5,
    setId: p.setId || "",
    ...gradeArtifactPiece(p, charData, build),
  }));

  let subStars = 0;
  let subSource = "none";
  let avgRv = 0;
  let weakestSlot = null;

  if (pieceGrades.length > 0) {
    subSource = "good";
    const countFrac = Math.min(1, pieceGrades.length / 5);
    const avgLv = pieceGrades.reduce((s, g) => s + g.level, 0) / pieceGrades.length;
    const lvFrac = Math.min(1, avgLv / 20);
    const totalRv = pieceGrades.reduce((s, g) => s + g.rvPct, 0);
    avgRv = Math.round(totalRv / pieceGrades.length);
    const wantsCrit = (desiredWeights.critRate_ || 0) >= 0.7;
    const rvCeiling = wantsCrit ? 2250 : 1550;
    const rvFrac = Math.min(1, totalRv / rvCeiling);
    subStars = Math.round(countFrac * (0.35 * lvFrac + 0.65 * rvFrac) * 2.0 * 10) / 10;

    const weakest = [...pieceGrades].sort((a, b) => a.rvPct - b.rvPct)[0];
    if (weakest && weakest.rvPct < 360) {
      weakestSlot = { slotKey: weakest.slotKey, rvPct: weakest.rvPct, grade: weakest.grade };
    }
  } else {
    // Evaluate sheet stats vs guide targets cleanly
    const uStats = userEntry?.stats || {};
    const hasAnyStat = ["atk", "hp", "def", "em", "er", "critRate", "critDmg"].some((k) => Number(uStats[k]) > 0);
    if (hasAnyStat) {
      subSource = "sheet";
      const targets =
        build?.parsedStatTargets && Object.keys(build.parsedStatTargets).length
          ? build.parsedStatTargets
          : charData?.statTargets || {};
      const setCritBonus = isFourPiece ? Number(artSet1Obj?.fourPieceMechanics?.critRateBonus) || 0 : 0;
      const statPairs = [
        ["critRate", Number(uStats.critRate || 0) + (Number(uStats.critRate || 0) > 0 ? setCritBonus : 0), desiredWeights.critRate_],
        ["critDmg", Number(uStats.critDmg || 0), desiredWeights.critDmg_],
        ["er", Number(uStats.er || 0), desiredWeights.enerRech_],
        ["em", Number(uStats.em || 0), desiredWeights.eleMas],
        ["hp", Number(uStats.hp || 0), desiredWeights.hp_],
        ["atk", Number(uStats.atk || 0), desiredWeights.atk_],
        ["def", Number(uStats.def || 0), desiredWeights.def_],
      ];
      let wSum = 0;
      let wTot = 0;
      for (const [k, val, dw] of statPairs) {
        const tgtMin = Number(targets?.[k]?.min || 0);
        if (!(tgtMin > 0) || (k === "critRate" || k === "critDmg") && (dw || 0) < 0.5) continue;
        const weight = Math.max(0.5, Number(dw) || 0.7);
        const ratio = Math.min(1.05, Math.max(0, val / tgtMin));
        wSum += Math.min(1, ratio) * weight;
        wTot += weight;
      }
      const statFrac = wTot > 0 ? wSum / wTot : 0.68;
      subStars = Math.round(statFrac * 1.9 * 10) / 10;
    }
  }

  const stars = Math.max(0, Math.min(5, Math.round((setStars + mainStars + subStars) * 10) / 10));
  let tierLabel = "Ungeared";
  if (stars >= 4.5) tierLabel = "Min-Maxed";
  else if (stars >= 3.5) tierLabel = "Strong";
  else if (stars >= 2.5) tierLabel = "Work in Progress";
  else if (stars >= 1.0) tierLabel = "Starter";

  const recSetId = recArts[0]?.setId || "";
  const recSetObj = artifactsDb[recSetId] || null;
  const domainName = recSetId ? resolveArtifactDomainName(recSetId, recSetObj) : "Artifact Domain";
  const isStrongbox = (recSetObj?.sources || []).some((s) => /strongbox/i.test(s));

  let nextAction = "Artifacts well-tuned for this build.";
  if (setStars < 1.3 && recSetObj) {
    nextAction = `Farm ${isStrongbox ? `${domainName} / Strongbox` : domainName} for ${recSetObj.name}.`;
  } else if (missingMains.length > 0) {
    nextAction = `Target main stats: ${missingMains.slice(0, 2).join(" · ")}.`;
  } else if (weakestSlot) {
    nextAction = `Upgrade ${weakestSlot.slotKey.toUpperCase()} piece (currently ${weakestSlot.grade} · ${weakestSlot.rvPct}% RV).`;
  } else if (subSource === "none") {
    nextAction = "Enter sheet stats or import GOOD artifacts to grade substat rolls.";
  } else if (stars < 4.5) {
    nextAction = `Push higher CRIT/desired substat rolls in ${domainName}${isStrongbox ? " or Strongbox" : ""}.`;
  }

  return {
    stars,
    setStars,
    mainStars,
    subStars,
    tierLabel,
    subSource,
    avgRv,
    pieceCount: pieceGrades.length,
    pieceGrades,
    weakestSlot,
    equippedSetName:
      artSet1Obj
        ? artSet2Obj
          ? `2pc ${artSet1Obj.name} + 2pc ${artSet2Obj.name}`
          : artSet1Obj.name
        : "No Set",
    recommendedSetName: recArts[0]?.setName
      ? recArts[0].setName2
        ? `2pc ${recArts[0].setName} + 2pc ${recArts[0].setName2}`
        : recArts[0].setName
      : "Flexible",
    missingMains,
    domainName,
    isStrongbox,
    nextAction,
  };
}

export function buildAccountArtifactProgression(gameData, userProfile, { includeAllOwned = false } = {}) {
  const whitelist = new Set(userProfile?.whitelist || []);
  const blacklist = new Set(userProfile?.blacklist || []);
  const rows = [];

  for (const ch of Object.values(gameData?.characters || {})) {
    if (blacklist.has(ch.id)) continue;
    const entry = userProfile?.ownedCharacters?.[ch.id];
    if (!entry?.owned) continue;
    const isWhitelisted = whitelist.has(ch.id);
    if (!includeAllOwned && !isWhitelisted) continue;

    const artEval = evaluateCharacterArtifactStars(ch, entry, gameData);
    rows.push({
      character: ch,
      entry,
      isWhitelisted,
      artEval,
    });
  }

  rows.sort((a, b) => a.artEval.stars - b.artEval.stars || a.character.name.localeCompare(b.character.name));
  return rows;
}
