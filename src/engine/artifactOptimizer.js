/**
 * Deterministic Equipped + Inventory Artifact Swap Optimizer
 * --------------------------------------------------------
 * Compares candidate artifact moves for a character across:
 *   1. Unequipped leveled artifacts in `userProfile.artifactInventory`
 *   2. Currently equipped artifacts on other owned characters (pairwise swaps)
 *
 * Strictly evaluates stats via `calculateCharacterStatsFromGear` and build constraints
 * via `evaluateCharacterBuild`, factoring CRIT Rate overcap, ER requirements, set 2pc/4pc
 * activation, and team damage proxy impact for both swapped characters.
 */

import { calculateCharacterStatsFromGear } from "./statCalculator.js";
import { evaluateCharacterBuild } from "./buildEvaluator.js";
import { computeCharacterTeamDamage, synthesizeTeamContext } from "./damageEngine.js";
import { gradeArtifactPiece } from "./artifactGrader.js";

const SLOTS = ["flower", "plume", "sands", "goblet", "circlet"];
const STAT_LABEL_MAP = {
  hp: "Flat HP",
  hp_: "HP%",
  atk: "Flat ATK",
  atk_: "ATK%",
  def: "Flat DEF",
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

function summarizeSetIds(artifacts) {
  const counts = {};
  const entry = { artifactSetId: "", artifactSet2Id: "" };
  for (const a of artifacts || []) {
    if (a?.setId) counts[a.setId] = (counts[a.setId] || 0) + 1;
    if (a?.slotKey === "sands") entry.sandsStat = STAT_LABEL_MAP[a.mainStatKey] || a.mainStatKey || "";
    if (a?.slotKey === "goblet") entry.gobletStat = STAT_LABEL_MAP[a.mainStatKey] || a.mainStatKey || "";
    if (a?.slotKey === "circlet") entry.circletStat = STAT_LABEL_MAP[a.mainStatKey] || a.mainStatKey || "";
  }
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (sorted[0]) entry.artifactSetId = sorted[0][0];
  if (sorted[1] && sorted[1][1] >= 2) entry.artifactSet2Id = sorted[1][0];
  return entry;
}

function estimateDamageProxy(charData, evalRes, stats) {
  const noCrit = charData?.id === "sangonomiya-kokomi" || `${charData?.overview || ""}`.toLowerCase().includes("cannot crit");
  const effCr = noCrit ? 0 : Math.min(100, Math.max(5, Number(evalRes?.effectiveStats?.critRate ?? stats?.critRate) || 5)) / 100;
  const cd = Math.max(50, Number(stats?.critDmg) || 50) / 100;
  const critMult = 1 + effCr * cd;
  const blob = `${charData?.overview || ""} ${charData?.builds?.[0]?.statThresholds || ""}`.toLowerCase();
  const base =
    blob.includes("hp%") || blob.includes("max hp")
      ? (Number(stats?.hp) || 15000) / 1000
      : blob.includes("def%") || blob.includes("def ")
      ? (Number(stats?.def) || 800) / 80
      : blob.includes("elemental mastery") || blob.includes("hyperbloom")
      ? (Number(stats?.em) || 100) / 40
      : (Number(stats?.atk) || 1400) / 100;
  return base * critMult;
}

function simulateLoadout({ charData, baseEntry, nextArtifacts, gameData, minReadyScore, teamContext = null }) {
  const setMeta = summarizeSetIds(nextArtifacts);
  const wData = baseEntry.weaponId ? gameData.weapons?.[baseEntry.weaponId] : null;
  const nextStats = calculateCharacterStatsFromGear({
    charData,
    level: baseEntry.level || 90,
    ascension: baseEntry.ascension ?? null,
    weaponData: wData,
    weaponLevel: baseEntry.weaponLevel || 90,
    artifacts: nextArtifacts,
    gameData,
  });
  const simulatedEntry = {
    ...baseEntry,
    ...setMeta,
    stats: nextStats,
    goodArtifacts: nextArtifacts,
  };
  const ev = evaluateCharacterBuild(charData, simulatedEntry, minReadyScore, gameData);
  const dmgRes = computeCharacterTeamDamage({
    charData,
    userEntry: simulatedEntry,
    evalRes: ev,
    stats: nextStats,
    teamContext,
    gameData,
  });
  return { simulatedEntry, evalRes: ev, stats: nextStats, dmgProxy: dmgRes.dmgProxy, reaction: dmgRes.reaction };
}

export function findArtifactSwaps({
  targetCharId,
  gameData,
  userProfile,
  teamMemberIds = [],
  includeEquippedSwaps = true,
  limit = 8,
}) {
  const targetChar = gameData?.characters?.[targetCharId];
  const targetEntry = userProfile?.ownedCharacters?.[targetCharId];
  if (!targetChar || !targetEntry?.owned || !(targetEntry.goodArtifacts?.length > 0)) {
    return { supported: false, swaps: [], reason: "Import GOOD JSON artifacts for this character to evaluate exact piece swaps." };
  }

  const minReadyScore = userProfile.preferences?.minReadyScore || 70;
  const teamSet = new Set(teamMemberIds || []);
  const whitelist = new Set(userProfile.whitelist || []);

  const beforeTarget = simulateLoadout({
    charData: targetChar,
    baseEntry: targetEntry,
    nextArtifacts: targetEntry.goodArtifacts,
    gameData,
    minReadyScore,
  });

  const targetBySlot = {};
  for (const a of targetEntry.goodArtifacts) {
    if (a?.slotKey) targetBySlot[a.slotKey] = a;
  }

  const candidates = [];

  // 1. Bag (unequipped inventory) replacements
  const bag = (userProfile.artifactInventory || []).filter((a) => (a.rarity ?? 5) >= 4 && (a.level ?? 0) >= 16);
  for (const bagPiece of bag) {
    if (!SLOTS.includes(bagPiece.slotKey)) continue;
    const currentPiece = targetBySlot[bagPiece.slotKey] || null;
    if (currentPiece && currentPiece.id && currentPiece.id === bagPiece.id) continue;

    const nextTargetArts = [
      ...targetEntry.goodArtifacts.filter((a) => a.slotKey !== bagPiece.slotKey),
      bagPiece,
    ];
    const afterTarget = simulateLoadout({
      charData: targetChar,
      baseEntry: targetEntry,
      nextArtifacts: nextTargetArts,
      gameData,
      minReadyScore,
    });

    const scoreGain = afterTarget.evalRes.score - beforeTarget.evalRes.score;
    const dmgPctGain = beforeTarget.dmgProxy > 0 ? ((afterTarget.dmgProxy - beforeTarget.dmgProxy) / beforeTarget.dmgProxy) * 100 : 0;
    if (scoreGain >= 0 && (scoreGain >= 1 || dmgPctGain >= 4)) {
      candidates.push({
        id: `bag-${bagPiece.slotKey}-${bagPiece.id}`,
        kind: "bag",
        slotKey: bagPiece.slotKey,
        incomingPiece: bagPiece,
        outgoingPiece: currentPiece,
        partnerCharId: null,
        partnerName: "Unequipped Inventory",
        scoreGain,
        dmgPctGain: Math.round(dmgPctGain * 10) / 10,
        partnerScoreDelta: 0,
        partnerDmgPctDelta: 0,
        netScore: Math.round((scoreGain * 1.4 + dmgPctGain * 0.8) * 10) / 10,
        targetBefore: beforeTarget,
        targetAfter: afterTarget,
        partnerBefore: null,
        partnerAfter: null,
      });
    }
  }

  // 2. Pairwise swaps with other owned characters' equipped artifacts
  if (includeEquippedSwaps) {
    for (const [otherCid, otherEntry] of Object.entries(userProfile.ownedCharacters || {})) {
      if (otherCid === targetCharId || !otherEntry?.owned || !(otherEntry.goodArtifacts?.length > 0)) continue;
      const otherChar = gameData.characters?.[otherCid];
      if (!otherChar) continue;

      const beforePartner = simulateLoadout({
        charData: otherChar,
        baseEntry: otherEntry,
        nextArtifacts: otherEntry.goodArtifacts,
        gameData,
        minReadyScore,
      });

      const partnerInTeam = teamSet.has(otherCid);
      const partnerPriority = partnerInTeam ? 1.0 : whitelist.has(otherCid) ? 0.65 : 0.35;

      for (const pPiece of otherEntry.goodArtifacts) {
        if (!SLOTS.includes(pPiece.slotKey)) continue;
        const tPiece = targetBySlot[pPiece.slotKey] || null;

        const nextTargetArts = [
          ...targetEntry.goodArtifacts.filter((a) => a.slotKey !== pPiece.slotKey),
          pPiece,
        ];
        const nextPartnerArts = [
          ...otherEntry.goodArtifacts.filter((a) => a.slotKey !== pPiece.slotKey),
          ...(tPiece ? [tPiece] : []),
        ];

        const afterTarget = simulateLoadout({
          charData: targetChar,
          baseEntry: targetEntry,
          nextArtifacts: nextTargetArts,
          gameData,
          minReadyScore,
        });
        const afterPartner = simulateLoadout({
          charData: otherChar,
          baseEntry: otherEntry,
          nextArtifacts: nextPartnerArts,
          gameData,
          minReadyScore,
        });

        const scoreGain = afterTarget.evalRes.score - beforeTarget.evalRes.score;
        const dmgPctGain = beforeTarget.dmgProxy > 0 ? ((afterTarget.dmgProxy - beforeTarget.dmgProxy) / beforeTarget.dmgProxy) * 100 : 0;
        const partnerScoreDelta = afterPartner.evalRes.score - beforePartner.evalRes.score;
        const partnerDmgPctDelta = beforePartner.dmgProxy > 0 ? ((afterPartner.dmgProxy - beforePartner.dmgProxy) / beforePartner.dmgProxy) * 100 : 0;

        // Weighted net value: strongly rewards improving the target carry/teammate while avoiding crippling active teammates
        const netScore =
          scoreGain * 1.3 +
          dmgPctGain * 0.7 +
          partnerScoreDelta * partnerPriority +
          partnerDmgPctDelta * (partnerPriority * 0.4);

        const hurtsTeamFloor = partnerInTeam && afterPartner.evalRes.score < minReadyScore && partnerScoreDelta < -5;
        if (scoreGain >= 0 && (scoreGain >= 1 || dmgPctGain >= 4) && netScore > 1.5 && !hurtsTeamFloor) {
          candidates.push({
            id: `swap-${otherCid}-${pPiece.slotKey}-${pPiece.id || pPiece.setKey || "slot"}`,
            kind: "swap",
            slotKey: pPiece.slotKey,
            incomingPiece: pPiece,
            outgoingPiece: tPiece,
            partnerCharId: otherCid,
            partnerName: otherChar.name,
            partnerInTeam,
            scoreGain,
            dmgPctGain: Math.round(dmgPctGain * 10) / 10,
            partnerScoreDelta,
            partnerDmgPctDelta: Math.round(partnerDmgPctDelta * 10) / 10,
            netScore: Math.round(netScore * 10) / 10,
            targetBefore: beforeTarget,
            targetAfter: afterTarget,
            partnerBefore: beforePartner,
            partnerAfter: afterPartner,
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.netScore - a.netScore);
  return {
    supported: true,
    beforeTarget,
    swaps: candidates.slice(0, limit),
  };
}

export function applyArtifactSwapToProfile(userProfile, targetCharId, swap, gameData) {
  const nextProfile = {
    ...userProfile,
    ownedCharacters: { ...(userProfile.ownedCharacters || {}) },
    artifactInventory: [...(userProfile.artifactInventory || [])],
  };

  const targetEntry = nextProfile.ownedCharacters[targetCharId];
  if (!targetEntry || !swap?.incomingPiece) return userProfile;

  const incoming = { ...swap.incomingPiece, location: targetCharId };
  const outgoing = swap.outgoingPiece ? { ...swap.outgoingPiece } : null;

  const targetArts = [
    ...(targetEntry.goodArtifacts || []).filter((a) => a.slotKey !== swap.slotKey),
    incoming,
  ];
  const tMeta = summarizeSetIds(targetArts);
  const tChar = gameData.characters?.[targetCharId];
  const tStats = calculateCharacterStatsFromGear({
    charData: tChar,
    level: targetEntry.level || 90,
    ascension: targetEntry.ascension ?? null,
    weaponData: targetEntry.weaponId ? gameData.weapons?.[targetEntry.weaponId] : null,
    weaponLevel: targetEntry.weaponLevel || 90,
    artifacts: targetArts,
    gameData,
  });

  nextProfile.ownedCharacters[targetCharId] = {
    ...targetEntry,
    ...tMeta,
    goodArtifacts: targetArts,
    stats: tStats,
    statsSource: "calculated-from-swap",
  };

  if (swap.kind === "bag") {
    nextProfile.artifactInventory = nextProfile.artifactInventory.filter((a) => a.id !== incoming.id);
    if (outgoing) {
      outgoing.location = "";
      nextProfile.artifactInventory.push(outgoing);
    }
  } else if (swap.kind === "swap" && swap.partnerCharId) {
    const pEntry = nextProfile.ownedCharacters[swap.partnerCharId];
    const pChar = gameData.characters?.[swap.partnerCharId];
    if (pEntry) {
      const partnerArts = [
        ...(pEntry.goodArtifacts || []).filter((a) => a.slotKey !== swap.slotKey),
        ...(outgoing ? [{ ...outgoing, location: swap.partnerCharId }] : []),
      ];
      const pMeta = summarizeSetIds(partnerArts);
      const pStats = calculateCharacterStatsFromGear({
        charData: pChar,
        level: pEntry.level || 90,
        ascension: pEntry.ascension ?? null,
        weaponData: pEntry.weaponId ? gameData.weapons?.[pEntry.weaponId] : null,
        weaponLevel: pEntry.weaponLevel || 90,
        artifacts: partnerArts,
        gameData,
      });
      nextProfile.ownedCharacters[swap.partnerCharId] = {
        ...pEntry,
        ...pMeta,
        goodArtifacts: partnerArts,
        stats: pStats,
        statsSource: "calculated-from-swap",
      };
    }
  }

  return nextProfile;
}

function getSlotPieceScore(piece, charData, build, targetSetId, currentSetId) {
  const g = gradeArtifactPiece(piece, charData, build);
  const isTopSet = piece.setId && (piece.setId === targetSetId || piece.setId === currentSetId);
  const b0 = build?.artifactOptions?.[0] || {};
  let mainBonus = 0;
  const label = STAT_LABEL_MAP[piece.mainStatKey] || "";
  if (piece.slotKey === "sands" && b0.sandsStat && b0.sandsStat.toLowerCase().includes(label.toLowerCase().replace(" bonus", ""))) mainBonus = 180;
  if (piece.slotKey === "goblet" && b0.gobletStat && b0.gobletStat.toLowerCase().includes(label.toLowerCase().replace(" bonus", ""))) mainBonus = 220;
  if (piece.slotKey === "circlet" && b0.circletStat && b0.circletStat.toLowerCase().includes(label.toLowerCase().replace(" bonus", ""))) mainBonus = 200;
  return g.rvPct + (isTopSet ? 260 : 0) + mainBonus + (piece.level || 0) * 4;
}

/**
 * Full 5-Piece Loadout Optimizer (Flower + Plume + Sands + Goblet + Circlet)
 * Searches top slot candidates across equipped pieces + bag (+ optional non-locked teammates)
 * to discover multi-slot 4pc/2+2 upgrades missed by single-slot pairwise swaps.
 */
export function solveFivePieceLoadout({
  targetCharId,
  gameData,
  userProfile,
  lockedPieceIds = new Set(),
  teamMemberIds = [],
  includeOtherEquipped = false,
}) {
  const targetChar = gameData?.characters?.[targetCharId];
  const targetEntry = userProfile?.ownedCharacters?.[targetCharId];
  if (!targetChar || !targetEntry?.owned) {
    return { supported: false, reason: "Mark character as Owned first." };
  }

  const minReadyScore = userProfile.preferences?.minReadyScore || 70;
  const primaryBuild =
    (targetEntry.selectedBuildId && (targetChar.builds || []).find((b) => b.id === targetEntry.selectedBuildId)) ||
    targetChar.builds?.[0] ||
    {};
  const targetSetId = primaryBuild.artifactOptions?.[0]?.setId || "";
  const teamContext =
    teamMemberIds.length > 0 ? synthesizeTeamContext({ members: teamMemberIds, gameData, userProfile }) : null;

  const beforeTarget = simulateLoadout({
    charData: targetChar,
    baseEntry: targetEntry,
    nextArtifacts: targetEntry.goodArtifacts || [],
    gameData,
    minReadyScore,
    teamContext,
  });

  // Collect candidate pool per slot
  const poolBySlot = { flower: [], plume: [], sands: [], goblet: [], circlet: [] };
  const seenPieceIds = new Set();

  const pushCandidate = (piece, sourceKind, ownerCharId = null, ownerName = "Inventory") => {
    if (!piece || !SLOTS.includes(piece.slotKey)) return;
    if ((piece.rarity ?? 5) < 4 || (piece.level ?? 0) < 12) return;
    const pid = piece.id || `${sourceKind}_${piece.slotKey}_${piece.setId}_${piece.mainStatKey}`;
    if (seenPieceIds.has(pid)) return;
    if (sourceKind !== "self" && lockedPieceIds.has(pid)) return;
    seenPieceIds.add(pid);
    poolBySlot[piece.slotKey].push({
      piece: { ...piece, id: pid },
      sourceKind,
      ownerCharId,
      ownerName,
      preScore: getSlotPieceScore(piece, targetChar, primaryBuild, targetSetId, targetEntry.artifactSetId),
    });
  };

  for (const a of targetEntry.goodArtifacts || []) {
    pushCandidate(a, "self", targetCharId, targetChar.name);
  }
  for (const bagP of userProfile.artifactInventory || []) {
    pushCandidate(bagP, "bag", null, "Inventory");
  }
  if (includeOtherEquipped) {
    for (const [cid, ent] of Object.entries(userProfile.ownedCharacters || {})) {
      if (cid === targetCharId || !ent?.owned) continue;
      const cName = gameData.characters?.[cid]?.name || cid;
      for (const a of ent.goodArtifacts || []) {
        pushCandidate(a, "other", cid, cName);
      }
    }
  }

  // Keep top 4 candidates per slot (ensuring current equipped slot piece is always included)
  const topBySlot = {};
  for (const sl of SLOTS) {
    const arr = poolBySlot[sl];
    arr.sort((a, b) => (a.sourceKind === "self" ? 1 : 0) * 50 + b.preScore - ((b.sourceKind === "self" ? 1 : 0) * 50 + a.preScore));
    const currentSelf = arr.find((x) => x.sourceKind === "self");
    const picked = arr.slice(0, 4);
    if (currentSelf && !picked.includes(currentSelf)) {
      picked[picked.length - 1] = currentSelf;
    }
    topBySlot[sl] = picked.length > 0 ? picked : [null];
  }

  let best = null;
  let bestCombScore = -Infinity;

  for (const f of topBySlot.flower) {
    for (const p of topBySlot.plume) {
      for (const s of topBySlot.sands) {
        for (const g of topBySlot.goblet) {
          for (const c of topBySlot.circlet) {
            const combo = [f, p, s, g, c].filter(Boolean);
            if (!combo.length) continue;
            const arts = combo.map((x) => x.piece);
            const sim = simulateLoadout({
              charData: targetChar,
              baseEntry: targetEntry,
              nextArtifacts: arts,
              gameData,
              minReadyScore,
              teamContext,
            });
            const dmgGainPct =
              beforeTarget.dmgProxy > 0 ? ((sim.dmgProxy - beforeTarget.dmgProxy) / beforeTarget.dmgProxy) * 100 : sim.dmgProxy;
            const scoreDiff = sim.evalRes.score - beforeTarget.evalRes.score;
            const transferPenalty = combo.filter((x) => x.sourceKind === "other").length * 2.5;
            const rankMetric = scoreDiff * 2.2 + dmgGainPct * 0.9 - transferPenalty;
            if (rankMetric > bestCombScore) {
              bestCombScore = rankMetric;
              best = { combo, sim, scoreDiff, dmgGainPct: Math.round(dmgGainPct * 10) / 10 };
            }
          }
        }
      }
    }
  }

  if (!best) {
    return { supported: false, reason: "No leveled GOOD artifacts available to optimize." };
  }

  const moves = best.combo
    .filter((item) => item.sourceKind !== "self")
    .map((item) => ({
      slotKey: item.piece.slotKey,
      incomingPiece: item.piece,
      sourceKind: item.sourceKind,
      ownerCharId: item.ownerCharId,
      ownerName: item.ownerName,
    }));

  return {
    supported: true,
    beforeTarget,
    bestTarget: best.sim,
    selectedPieces: best.combo.map((x) => x.piece),
    moves,
    improved: best.scoreDiff > 0 || best.dmgGainPct > 1.5,
    scoreGain: best.scoreDiff,
    dmgPctGain: best.dmgGainPct,
    usedPieceIds: best.combo.map((x) => x.piece.id),
  };
}

export function applyFivePieceLoadoutToProfile(userProfile, targetCharId, selectedPieces, gameData) {
  if (!selectedPieces?.length) return userProfile;
  const nextProfile = {
    ...userProfile,
    ownedCharacters: { ...(userProfile.ownedCharacters || {}) },
    artifactInventory: [...(userProfile.artifactInventory || [])],
  };

  const targetEntry = nextProfile.ownedCharacters[targetCharId];
  if (!targetEntry) return userProfile;

  const incomingIds = new Set(selectedPieces.map((p) => p.id));
  const displacedSelf = (targetEntry.goodArtifacts || []).filter((p) => !incomingIds.has(p.id));

  // Remove selected pieces from inventory & other owned characters
  nextProfile.artifactInventory = nextProfile.artifactInventory.filter((p) => !incomingIds.has(p.id));
  for (const [cid, ent] of Object.entries(nextProfile.ownedCharacters)) {
    if (cid === targetCharId || !ent?.goodArtifacts?.length) continue;
    const removed = ent.goodArtifacts.filter((p) => incomingIds.has(p.id));
    if (removed.length > 0) {
      const kept = ent.goodArtifacts.filter((p) => !incomingIds.has(p.id));
      const pMeta = summarizeSetIds(kept);
      const pChar = gameData.characters?.[cid];
      nextProfile.ownedCharacters[cid] = {
        ...ent,
        ...pMeta,
        goodArtifacts: kept,
        stats: calculateCharacterStatsFromGear({
          charData: pChar,
          level: ent.level || 90,
          ascension: ent.ascension ?? null,
          weaponData: ent.weaponId ? gameData.weapons?.[ent.weaponId] : null,
          weaponLevel: ent.weaponLevel || 90,
          artifacts: kept,
          gameData,
        }),
        statsSource: "calculated-from-solver",
      };
    }
  }

  for (const dp of displacedSelf) {
    nextProfile.artifactInventory.push({ ...dp, location: "" });
  }

  const nextTargetArts = selectedPieces.map((p) => ({ ...p, location: targetCharId }));
  const tMeta = summarizeSetIds(nextTargetArts);
  const tChar = gameData.characters?.[targetCharId];
  nextProfile.ownedCharacters[targetCharId] = {
    ...targetEntry,
    ...tMeta,
    goodArtifacts: nextTargetArts,
    stats: calculateCharacterStatsFromGear({
      charData: tChar,
      level: targetEntry.level || 90,
      ascension: targetEntry.ascension ?? null,
      weaponData: targetEntry.weaponId ? gameData.weapons?.[targetEntry.weaponId] : null,
      weaponLevel: targetEntry.weaponLevel || 90,
      artifacts: nextTargetArts,
      gameData,
    }),
    statsSource: "calculated-from-solver",
  };

  return nextProfile;
}

/**
 * Solves non-overlapping 5-piece artifact allocations across multi-team pairings
 * (e.g., Spiral Abyss Halves 1 & 2, or Stygian Stages 1..3), ordering carries first
 * so later teams never steal artifacts assigned to higher-priority teammates.
 */
export function solveMultiTeamLoadouts({ teamSets = [], gameData, userProfile }) {
  const lockedPieceIds = new Set();
  const weaponUsedBy = new Map();
  const allocations = [];
  const weaponConflicts = [];

  const membersOrdered = [];
  for (const side of teamSets) {
    const tids = (side.team?.members || []).map((m) => m.characterId);
    for (const m of side.team?.members || []) {
      const ch = gameData.characters?.[m.characterId];
      const isCarry = (ch?.roles || []).includes("main-dps") || m.role === "main-dps";
      membersOrdered.push({
        sideLabel: side.label,
        characterId: m.characterId,
        charName: ch?.name || m.characterId,
        teamIds: tids,
        prio: isCarry ? 0 : (ch?.roles || []).includes("sub-dps") ? 1 : 2,
      });
    }
  }
  membersOrdered.sort((a, b) => a.prio - b.prio);

  for (const item of membersOrdered) {
    const ent = userProfile.ownedCharacters?.[item.characterId];
    if (ent?.weaponId) {
      const prevOwner = weaponUsedBy.get(ent.weaponId);
      if (prevOwner && prevOwner.characterId !== item.characterId) {
        const wName = gameData.weapons?.[ent.weaponId]?.name || ent.weaponId;
        weaponConflicts.push({
          weaponName: wName,
          first: `${prevOwner.charName} (${prevOwner.sideLabel})`,
          second: `${item.charName} (${item.sideLabel})`,
        });
      } else {
        weaponUsedBy.set(ent.weaponId, item);
      }
    }

    const res = solveFivePieceLoadout({
      targetCharId: item.characterId,
      gameData,
      userProfile,
      lockedPieceIds,
      teamMemberIds: item.teamIds,
      includeOtherEquipped: true,
    });
    if (res.supported) {
      for (const pid of res.usedPieceIds || []) lockedPieceIds.add(pid);
    }
    allocations.push({
      ...item,
      solver: res,
    });
  }

  return { allocations, weaponConflicts };
}

/**
 * Recommends Weapon Swaps from GOOD weaponInventory (bag or other characters)
 */
export function findWeaponSwaps({ targetCharId, gameData, userProfile, includeEquippedSwaps = true }) {
  const targetChar = gameData?.characters?.[targetCharId];
  const targetEntry = userProfile?.ownedCharacters?.[targetCharId];
  if (!targetChar || !targetEntry?.owned) {
    return { supported: false, swaps: [] };
  }
  const build =
    (targetEntry.selectedBuildId && (targetChar.builds || []).find((b) => b.id === targetEntry.selectedBuildId)) ||
    targetChar.builds?.[0] ||
    {};
  const opts = build.weaponOptions || [];
  const curIdx = opts.findIndex((w) => w.weaponId === targetEntry.weaponId);
  const curRank = curIdx === -1 ? 99 : curIdx + 1;
  const minReadyScore = userProfile.preferences?.minReadyScore || 70;

  const beforeRes = simulateLoadout({
    charData: targetChar,
    baseEntry: targetEntry,
    nextArtifacts: targetEntry.goodArtifacts || [],
    gameData,
    minReadyScore,
  });

  const bagWeapons = userProfile.weaponInventory || [];
  const swaps = [];
  const seen = new Set();

  for (const bw of bagWeapons) {
    const wObj = gameData.weapons?.[bw.weaponId];
    if (!wObj || wObj.type !== targetChar.weaponType) continue;
    if (bw.weaponId === targetEntry.weaponId) continue;
    if (!includeEquippedSwaps && bw.location) continue;
    const rankIdx = opts.findIndex((o) => o.weaponId === bw.weaponId);
    const guideRank = rankIdx === -1 ? 99 : rankIdx + 1;
    if (guideRank >= curRank && curRank <= 4) continue;

    const k = `${bw.weaponId}-${bw.location || "bag"}`;
    if (seen.has(k)) continue;
    seen.add(k);

    const nextEntry = {
      ...targetEntry,
      weaponId: bw.weaponId,
      weaponLevel: bw.level || 90,
      weaponRefinement: bw.refinement || 1,
    };
    const afterRes = simulateLoadout({
      charData: targetChar,
      baseEntry: nextEntry,
      nextArtifacts: targetEntry.goodArtifacts || [],
      gameData,
      minReadyScore,
    });
    const dmgPctGain = beforeRes.dmgProxy > 0 ? Math.round(((afterRes.dmgProxy - beforeRes.dmgProxy) / beforeRes.dmgProxy) * 1000) / 10 : 0;
    const scoreGain = afterRes.evalRes.score - beforeRes.evalRes.score;
    if (guideRank < curRank || dmgPctGain > 2 || scoreGain > 0) {
      swaps.push({
        id: k,
        weapon: wObj,
        bagItem: bw,
        guideRank: guideRank < 99 ? `#${guideRank}` : "Stat Stick",
        sourceName: bw.location ? gameData.characters?.[bw.location]?.name || bw.location : "Unequipped Bag",
        scoreGain,
        dmgPctGain,
      });
    }
  }

  swaps.sort((a, b) => b.scoreGain * 2 + b.dmgPctGain - (a.scoreGain * 2 + a.dmgPctGain));
  return { supported: true, swaps: swaps.slice(0, 6) };
}

export function applyWeaponSwapToProfile(userProfile, targetCharId, swap, gameData) {
  if (!swap?.weapon?.id) return userProfile;
  const nextProfile = {
    ...userProfile,
    ownedCharacters: { ...(userProfile.ownedCharacters || {}) },
    weaponInventory: [...(userProfile.weaponInventory || [])],
  };
  const targetEntry = nextProfile.ownedCharacters[targetCharId];
  if (!targetEntry) return userProfile;

  const partnerId = swap.bagItem?.location || "";
  const prevTargetWeaponId = targetEntry.weaponId;
  const prevTargetWeaponLv = targetEntry.weaponLevel || 1;
  const prevTargetWeaponRef = targetEntry.weaponRefinement || 1;

  nextProfile.ownedCharacters[targetCharId] = {
    ...targetEntry,
    weaponId: swap.weapon.id,
    weaponLevel: swap.bagItem?.level || 90,
    weaponRefinement: swap.bagItem?.refinement || 1,
  };

  if (partnerId && nextProfile.ownedCharacters[partnerId]) {
    nextProfile.ownedCharacters[partnerId] = {
      ...nextProfile.ownedCharacters[partnerId],
      weaponId: prevTargetWeaponId || "",
      weaponLevel: prevTargetWeaponLv,
      weaponRefinement: prevTargetWeaponRef,
    };
  }

  nextProfile.weaponInventory = nextProfile.weaponInventory.map((w) => {
    if (w.id && swap.bagItem?.id && w.id === swap.bagItem.id) {
      return { ...w, location: targetCharId };
    }
    if (prevTargetWeaponId && w.weaponId === prevTargetWeaponId && w.location === targetCharId) {
      return { ...w, location: partnerId || "" };
    }
    return w;
  });

  return nextProfile;
}

export function applyBuildPresetToProfile(userProfile, targetCharId, preset, gameData) {
  if (!preset || !userProfile?.ownedCharacters?.[targetCharId]) return userProfile;
  let nextProfile = { ...userProfile };

  // 1. Gather requested artifacts by ID from bag + other owned characters
  const wantedIds = new Set(preset.artifactIds || []);
  if (wantedIds.size > 0) {
    const found = [];
    for (const p of nextProfile.artifactInventory || []) {
      if (wantedIds.has(p.id)) found.push(p);
    }
    for (const ent of Object.values(nextProfile.ownedCharacters || {})) {
      for (const p of ent?.goodArtifacts || []) {
        if (wantedIds.has(p.id)) found.push(p);
      }
    }
    if (found.length > 0) {
      nextProfile = applyFivePieceLoadoutToProfile(nextProfile, targetCharId, found, gameData);
    }
  }

  // 2. Equip preset weapon cleanly (swapping from bag/holder if tracked in weaponInventory)
  const targetEntry = nextProfile.ownedCharacters?.[targetCharId];
  if (targetEntry && preset.weaponId) {
    const bagMatch = (nextProfile.weaponInventory || []).find((w) => w.weaponId === preset.weaponId);
    if (bagMatch && targetEntry.weaponId !== preset.weaponId) {
      nextProfile = applyWeaponSwapToProfile(
        nextProfile,
        targetCharId,
        {
          weapon: gameData?.weapons?.[preset.weaponId] || { id: preset.weaponId },
          bagItem: bagMatch,
        },
        gameData
      );
    }
  }

  // 3. Ensure build, level, talents, artifacts, and weapon metadata stay in sync and recalculate stats
  const finalTarget = { ...(nextProfile.ownedCharacters?.[targetCharId] || {}) };
  if (preset.selectedBuildId) finalTarget.selectedBuildId = preset.selectedBuildId;
  if (preset.level !== undefined) finalTarget.level = Number(preset.level) || finalTarget.level || 90;
  if (preset.constellation !== undefined) finalTarget.constellation = Number(preset.constellation) || 0;
  if (preset.talents) finalTarget.talents = { ...(finalTarget.talents || {}), ...preset.talents };
  if (preset.artifactSetId !== undefined) finalTarget.artifactSetId = preset.artifactSetId;
  if (preset.artifactSet2Id !== undefined) finalTarget.artifactSet2Id = preset.artifactSet2Id;
  if (preset.sandsStat !== undefined) finalTarget.sandsStat = preset.sandsStat;
  if (preset.gobletStat !== undefined) finalTarget.gobletStat = preset.gobletStat;
  if (preset.circletStat !== undefined) finalTarget.circletStat = preset.circletStat;
  if (preset.weaponId) {
    finalTarget.weaponId = preset.weaponId;
    finalTarget.weaponLevel = preset.weaponLevel ?? finalTarget.weaponLevel ?? 90;
    finalTarget.weaponRefinement = preset.weaponRefinement ?? finalTarget.weaponRefinement ?? 1;
  }
  const tChar = gameData?.characters?.[targetCharId];
  const hasGoodPieces = (finalTarget.goodArtifacts || []).length > 0;
  if (hasGoodPieces && tChar) {
    finalTarget.stats = calculateCharacterStatsFromGear({
      charData: tChar,
      level: finalTarget.level || 90,
      ascension: finalTarget.ascension ?? null,
      weaponData: finalTarget.weaponId ? gameData?.weapons?.[finalTarget.weaponId] : null,
      weaponLevel: finalTarget.weaponLevel || 90,
      artifacts: finalTarget.goodArtifacts || [],
      gameData,
    });
    finalTarget.statsSource = "calculated-from-preset";
  } else if (preset.stats) {
    finalTarget.stats = { ...preset.stats };
  } else if (tChar) {
    finalTarget.stats = calculateCharacterStatsFromGear({
      charData: tChar,
      level: finalTarget.level || 90,
      ascension: finalTarget.ascension ?? null,
      weaponData: finalTarget.weaponId ? gameData?.weapons?.[finalTarget.weaponId] : null,
      weaponLevel: finalTarget.weaponLevel || 90,
      artifacts: finalTarget.goodArtifacts || [],
      gameData,
    });
    finalTarget.statsSource = "calculated-from-preset";
  }

  return {
    ...nextProfile,
    ownedCharacters: {
      ...(nextProfile.ownedCharacters || {}),
      [targetCharId]: finalTarget,
    },
  };
}
