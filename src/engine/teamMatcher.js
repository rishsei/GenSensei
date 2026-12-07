// Mechanics-first encounter & team recommender backed strictly by scraped Game8, GenshinTrack, and KQM data
import { evaluateCharacterBuild } from "./buildEvaluator.js";
import { estimateTeamRotationDamage } from "./damageEngine.js";

const TIER_WEIGHT = {
  SS: 16,
  "S+": 14,
  S: 12,
  "A+": 9,
  A: 7,
  B: 4,
  C: 2,
  D: 1,
};

function bestCharTierWeight(charData) {
  const tiers = charData?.tierRatings || {};
  let best = 5;
  for (const val of Object.values(tiers)) {
    const w = TIER_WEIGHT[val];
    if (w && w > best) best = w;
  }
  return best;
}

function getSlotBuildEval(evalObj, slotRole) {
  const list = evalObj?.buildEvaluations || [];
  if (list.length <= 1) return evalObj;
  const roleMatch = list.find((e) => e.role === slotRole);
  return roleMatch || evalObj;
}

function buildTeamPool(gameData, encounter, userProfile = null) {
  const pool = [];
  const seenKeys = new Set();

  const addCandidate = (membersIds, meta) => {
    const valid = membersIds.filter((id) => Boolean(gameData.characters[id]));
    if (valid.length < 3) return;
    const key = [...valid].sort().join("|");
    if (seenKeys.has(key)) {
      const existing = pool.find((p) => p.key === key);
      if (existing && meta.isEncounterSpecific) {
        existing.isEncounterSpecific = true;
        existing.encounterReasons.push(...(meta.encounterReasons || []));
      }
      return;
    }
    seenKeys.add(key);
    pool.push({
      key,
      id: meta.id || key,
      name: meta.name,
      archetype: meta.archetype || "Team",
      tierTag: meta.tierTag || "Meta",
      source: meta.source || "scraped",
      notes: meta.notes || null,
      isCustom: Boolean(meta.isCustom),
      isEncounterSpecific: Boolean(meta.isEncounterSpecific),
      encounterReasons: [...(meta.encounterReasons || [])],
      members: valid.map((cid, idx) => ({
        characterId: cid,
        role: meta.roles?.[idx] || gameData.characters[cid]?.roles?.[0] || "flex",
      })),
    });
  };

  for (const st of userProfile?.savedTeams || []) {
    if (Array.isArray(st?.memberIds) && st.memberIds.length >= 3) {
      addCandidate(st.memberIds, {
        id: st.id || `custom-${st.name}`,
        name: `${st.name} (Custom Preset)`,
        archetype: st.archetype || "Custom",
        tierTag: "Custom",
        source: "saved",
        isCustom: true,
        isEncounterSpecific: false,
      });
    }
  }

  if (encounter) {
    if (Array.isArray(encounter.recommendedParties)) {
      encounter.recommendedParties.forEach((party, idx) => {
        addCandidate(party, {
          id: `enc-party-${idx}`,
          name: `${encounter.name} Recommended Party #${idx + 1}`,
          archetype: encounter.type || "Boss Counter",
          tierTag: "Boss Counter",
          source: "game8",
          isEncounterSpecific: true,
          encounterReasons: [`Directly recommended party for ${encounter.name} on Game8`],
        });
      });
    }
    if (Array.isArray(encounter.sampleTeamIds)) {
      encounter.sampleTeamIds.forEach((party, idx) => {
        addCandidate(party, {
          id: `eg-party-${idx}`,
          name: `${encounter.name} Sample Team #${idx + 1}`,
          archetype: encounter.mode || "Endgame Clear",
          tierTag: "Endgame Clear",
          source: "game8",
          isEncounterSpecific: true,
          encounterReasons: [`Sample clear team for ${encounter.name} on Game8`],
        });
      });
    }
  }

  for (const t of gameData.teams || []) {
    addCandidate(
      (t.members || []).map((m) => m.characterId),
      {
        id: t.id,
        name: t.name,
        archetype: t.archetype,
        tierTag: t.tierTag,
        source: t.source,
        notes: t.notes,
        roles: (t.members || []).map((m) => m.role),
        isEncounterSpecific: false,
      }
    );
  }

  return pool;
}

function scoreTeamForEncounter(
  team,
  gameData,
  evalMap,
  userProfile,
  encounter,
  { sortMode = "ready", overrideMechanics = null } = {}
) {
  const whitelist = new Set(userProfile.whitelist || []);
  const blacklist = new Set(userProfile.blacklist || []);
  const wishlist = new Set(userProfile.wishlist || []);
  const isEndgame = Boolean(encounter?.isEndgame);
  const whitelistBonusPerChar = isEndgame
    ? 0
    : Number(userProfile.preferences?.nonEndgameWhitelistBonus ?? 12);

  const recCharIds = new Set(
    (encounter?.recommendedCharacters || [])
      .map((c) => c.id)
      .filter(Boolean)
      .concat(encounter?.recommendedCharacterIds || [])
  );

  const mech = overrideMechanics || encounter?.mechanics || {};
  const immuneElems = new Set((mech.immuneElements || encounter?.immuneElements || []).map((e) => e.toLowerCase()));
  const highResElems = new Set((mech.highResistanceElements || encounter?.highResistanceElements || []).map((e) => e.toLowerCase()));
  const avoidElems = new Set((mech.avoidElements || []).map((e) => e.toLowerCase()));
  const requiredAnyElems = new Set((mech.requiredAnyElements || []).map((e) => e.toLowerCase()));
  const favoredElems = new Set((mech.favoredElements || encounter?.recommendedElements || []).map((e) => e.toLowerCase()));
  const requiredTheaterElems = new Set(
    (encounter?.elementRequirements || []).map((e) => e.toLowerCase())
  );

  let ownedCount = 0;
  let readyOrUsableCount = 0;
  let hasWishlist = false;
  let hasBlacklist = false;
  let whitelistCount = 0;
  let metaScore = 0;
  let buildScoreSum = 0;
  let encounterFitScore = 0;
  let favoredElemBonusTotal = 0;
  const reasons = [...team.encounterReasons];
  const warnings = [];
  const memberDetails = [];

  const teamElements = new Set();
  const teamWeapons = new Set();
  const teamTraits = new Set();

  for (const mem of team.members) {
    const cid = mem.characterId;
    const cData = gameData.characters[cid];
    const uEntry = userProfile.ownedCharacters?.[cid];
    const baseEval = evalMap[cid] || evaluateCharacterBuild(cData, uEntry, userProfile.preferences?.minReadyScore || 70, gameData);
    const slotEval = getSlotBuildEval(baseEval, mem.role);

    const isOwned = Boolean(uEntry?.owned);
    const isBlacklisted = blacklist.has(cid);
    const isWhitelisted = whitelist.has(cid);
    const isWishlisted = wishlist.has(cid);

    if (isOwned) ownedCount += 1;
    if (slotEval.status === "Ready" || slotEval.status === "Usable") readyOrUsableCount += 1;
    if (isBlacklisted) hasBlacklist = true;
    if (isWhitelisted) whitelistCount += 1;
    if (isWishlisted && !isOwned) hasWishlist = true;

    metaScore += bestCharTierWeight(cData);
    buildScoreSum += slotEval.score;

    const el = (cData?.element || "").toLowerCase();
    const wt = (cData?.weaponType || "").toLowerCase();
    if (el) teamElements.add(el);
    if (wt) teamWeapons.add(wt);
    for (const tr of cData?.traits || []) teamTraits.add(tr);

    if (recCharIds.has(cid)) {
      encounterFitScore += 18;
      reasons.push(`${cData?.name} is directly recommended for ${encounter.name}`);
    }

    if (immuneElems.has(el)) {
      if (mem.role === "main-dps") {
        encounterFitScore -= 95;
        warnings.push(`Blocked: ${encounter.name} is immune to ${el.toUpperCase()} (${cData?.name})`);
      } else if (mem.role === "sub-dps") {
        encounterFitScore -= 35;
        warnings.push(`${cData?.name} (${el.toUpperCase()}) deals zero damage due to immunity`);
      } else {
        encounterFitScore -= 12;
      }
    } else if (highResElems.has(el) || avoidElems.has(el)) {
      if (mem.role === "main-dps") {
        encounterFitScore -= 45;
        warnings.push(`${cData?.name} (${el.toUpperCase()}) faces high resistance / counter mechanic`);
      } else {
        encounterFitScore -= 15;
      }
    }

    if (favoredElems.has(el) && favoredElemBonusTotal < 18) {
      const add = Math.min(18 - favoredElemBonusTotal, mem.role === "main-dps" ? 12 : 8);
      encounterFitScore += add;
      favoredElemBonusTotal += add;
    }

    if (requiredTheaterElems.size > 0 && !requiredTheaterElems.has(el)) {
      encounterFitScore -= 65;
      warnings.push(`${cData?.name} (${el.toUpperCase()}) violates Imaginarium Theater element restriction`);
    }

    memberDetails.push({
      characterId: cid,
      role: mem.role,
      character: cData,
      isOwned,
      isWhitelisted,
      isBlacklisted,
      isWishlisted,
      eval: {
        ...slotEval,
        buildEvaluations: baseEval.buildEvaluations,
      },
    });
  }

  // Boss Mechanics Gates (strictly from scraped Game8 How to Beat / KQM TCL data)
  if (requiredAnyElems.size > 0) {
    const matchedCounter = [...requiredAnyElems].filter((el) => teamElements.has(el));
    if (matchedCounter.length > 0) {
      encounterFitScore += 30;
      reasons.push(`Counters boss mechanic with ${matchedCounter.map((e) => e.toUpperCase()).join(" / ")}`);
    } else {
      encounterFitScore -= 85;
      warnings.push(`Missing required element (${[...requiredAnyElems].map((e) => e.toUpperCase()).join(" / ")})`);
    }
  }

  if (mech.needsBowOrRanged) {
    if (teamWeapons.has("bow") || teamWeapons.has("catalyst")) {
      encounterFitScore += 22;
      reasons.push("Has Bow/Ranged unit for weakspots / airborne phases");
    } else {
      encounterFitScore -= 45;
      warnings.push("No Bow/Ranged unit for boss weakspots or flying phases");
    }
  }

  if (mech.needsShielder) {
    if (teamTraits.has("shielder")) {
      encounterFitScore += 25;
      reasons.push("Includes Shielder for boss mechanic");
    } else {
      encounterFitScore -= 40;
      warnings.push("Boss mechanics strongly favor bringing a Shielder");
    }
  }

  if (mech.needsHealer) {
    if (teamTraits.has("healer")) {
      encounterFitScore += 18;
      reasons.push("Includes Healer for boss sustain/corrosion");
    } else {
      encounterFitScore -= 30;
      warnings.push("Boss mechanics favor a Healer");
    }
  }

  if (mech.needsNightsoul) {
    if (teamTraits.has("nightsoul")) {
      encounterFitScore += 24;
      reasons.push("Uses Nightsoul mechanics for Void Ward");
    } else {
      encounterFitScore -= 32;
      warnings.push("Lacks Nightsoul attacks favored against Void Ward");
    }
  }

  if (mech.needsLunar && teamTraits.has("lunar")) {
    encounterFitScore += 22;
    reasons.push("Includes Lunar Reaction synergy");
  }

  // General sustain bonus
  if (teamTraits.has("healer") || teamTraits.has("shielder")) {
    encounterFitScore += 5;
  }

  // Non-endgame whitelist bonus
  const whitelistBonus = !isEndgame ? whitelistCount * whitelistBonusPerChar : 0;
  if (whitelistBonus > 0) {
    reasons.push(`+${whitelistBonus} non-endgame priority bonus (${whitelistCount} whitelisted)`);
  }

  const avgBuild = team.members.length ? buildScoreSum / team.members.length : 0;
  const partyBonusReady = team.isEncounterSpecific ? 18 + 37 * (avgBuild / 100) : 0;
  const partyBonusStrict = team.isEncounterSpecific ? 55 : 0;

  const theoreticalScore = Math.round(
    encounterFitScore + partyBonusStrict + metaScore * 0.45 + (isEndgame ? 0 : whitelistBonus * 0.35)
  );
  const availableScore =
    sortMode === "counter"
      ? Math.round(encounterFitScore + partyBonusStrict + avgBuild * 0.45 + metaScore * 0.35 + whitelistBonus)
      : Math.round(encounterFitScore + partyBonusReady + avgBuild * 0.95 + metaScore * 0.35 + whitelistBonus);

  return {
    ...team,
    members: memberDetails,
    ownedCount,
    readyOrUsableCount,
    hasWishlist,
    hasBlacklist,
    whitelistCount,
    whitelistBonus,
    encounterFitScore,
    avgBuildScore: Math.round(avgBuild),
    theoreticalScore,
    availableScore,
    reasons: [...new Set(reasons)].slice(0, 5),
    warnings: [...new Set(warnings)].slice(0, 4),
  };
}

function findDisjointEndgameSets(sectionCandidates, scoreKey = "availableScore", maxSets = 4) {
  // sectionCandidates: [{ label, enemies, teams: [...] }, ...] (2 halves or 3 stages)
  if (!sectionCandidates.length) return [];
  const topPools = sectionCandidates.map((s) => ({
    ...s,
    teams: s.teams.slice(0, 28),
  }));

  const results = [];
  const dfs = (depth, usedChars, chosen, scoreSum) => {
    if (depth === topPools.length) {
      results.push({ teams: chosen, combinedScore: Math.round(scoreSum) });
      return;
    }
    const pool = topPools[depth].teams;
    let pickedAtLevel = 0;
    for (const t of pool) {
      const ids = t.members.map((m) => m.characterId);
      if (ids.some((id) => usedChars.has(id))) continue;
      const nextUsed = new Set(usedChars);
      ids.forEach((id) => nextUsed.add(id));
      dfs(
        depth + 1,
        nextUsed,
        [...chosen, { label: topPools[depth].label, enemies: topPools[depth].enemies || [], team: t }],
        scoreSum + (t[scoreKey] || 0)
      );
      pickedAtLevel += 1;
      if (pickedAtLevel >= 6 && results.length >= maxSets * 3) break;
    }
  };

  dfs(0, new Set(), [], 0);
  results.sort((a, b) => b.combinedScore - a.combinedScore);
  // Keep distinct team combinations
  const unique = [];
  const seenSig = new Set();
  for (const r of results) {
    const sig = r.teams.map((x) => x.team.key).join("::");
    if (seenSig.has(sig)) continue;
    seenSig.add(sig);
    unique.push(r);
    if (unique.length >= maxSets) break;
  }
  return unique;
}

export function analyzeEncounter(gameData, userProfile, encounter, { sortMode = "ready" } = {}) {
  if (!gameData || !encounter) {
    return {
      availableTeams: [],
      bestOverall: null,
      bestNonBlacklisted: null,
      wishlistTeams: [],
      upgradeTargets: [],
      multiTeamSets: [],
      theoreticalMultiTeamSets: [],
    };
  }

  const minReadyScore = userProfile.preferences?.minReadyScore || 70;
  const evalMap = {};
  for (const [cid, cData] of Object.entries(gameData.characters || {})) {
    evalMap[cid] = evaluateCharacterBuild(cData, userProfile.ownedCharacters?.[cid], minReadyScore, gameData);
  }

  const pool = buildTeamPool(gameData, encounter, userProfile);
  const scored = pool.map((team) => scoreTeamForEncounter(team, gameData, evalMap, userProfile, encounter, { sortMode }));

  const fullyOwned = scored
    .filter((t) => t.ownedCount === t.members.length)
    .sort((a, b) => b.availableScore - a.availableScore);

  const availableTeams = fullyOwned.slice(0, 12).map((team) => ({
    ...team,
    damageEstimate: estimateTeamRotationDamage({ members: team.members, gameData, userProfile, encounter }),
  }));

  const bestOverallList = [...scored].sort((a, b) => b.theoreticalScore - a.theoreticalScore);
  const bestOverall = bestOverallList[0] || null;
  const bestNonBlacklisted = bestOverallList.find((t) => !t.hasBlacklist) || bestOverall;

  // Disjoint multi-team pairings for Spiral Abyss halves / Stygian Onslaught stages
  let multiTeamSets = [];
  let theoreticalMultiTeamSets = [];
  if (encounter.isEndgame) {
    const sectionSpecs = [];
    if (encounter.halfMechanics && Object.keys(encounter.halfMechanics).length >= 2) {
      for (const hLabel of ["First Half", "Second Half"]) {
        if (encounter.halfMechanics[hLabel]) {
          sectionSpecs.push({
            label: hLabel,
            enemies: encounter.halfMechanics[hLabel].enemies || [],
            mechanics: encounter.halfMechanics[hLabel].mechanics,
          });
        }
      }
    } else if (encounter.stageMechanics && Object.keys(encounter.stageMechanics).length >= 2) {
      for (const [sLabel, sVal] of Object.entries(encounter.stageMechanics)) {
        sectionSpecs.push({
          label: sLabel,
          enemies: sVal.enemies || [],
          mechanics: sVal.mechanics,
        });
      }
    }

    if (sectionSpecs.length >= 2) {
      const ownedBySection = [];
      const theoBySection = [];
      for (const spec of sectionSpecs) {
        const secScored = pool.map((team) =>
          scoreTeamForEncounter(team, gameData, evalMap, userProfile, encounter, {
            sortMode,
            overrideMechanics: spec.mechanics,
          })
        );
        ownedBySection.push({
          label: spec.label,
          enemies: spec.enemies,
          teams: secScored
            .filter((t) => t.ownedCount === t.members.length)
            .sort((a, b) => b.availableScore - a.availableScore),
        });
        theoBySection.push({
          label: spec.label,
          enemies: spec.enemies,
          teams: secScored
            .filter((t) => !t.hasBlacklist)
            .sort((a, b) => b.theoreticalScore - a.theoreticalScore),
        });
      }
      multiTeamSets = findDisjointEndgameSets(ownedBySection, "availableScore", 4);
      theoreticalMultiTeamSets = findDisjointEndgameSets(theoBySection, "theoreticalScore", 2);
    }
  }

  const wishlistTeams = scored
    .filter((t) => t.hasWishlist && !t.hasBlacklist)
    .sort((a, b) => {
      const scoreA = a.ownedCount * 18 + a.theoreticalScore;
      const scoreB = b.ownedCount * 18 + b.theoreticalScore;
      return scoreB - scoreA;
    })
    .slice(0, 8);

  const blacklist = new Set(userProfile.blacklist || []);
  const recMap = new Map();
  const addTarget = (cid, reason, priorityBonus = 0) => {
    if (!cid || blacklist.has(cid) || !gameData.characters[cid]) return;
    const ev = evalMap[cid];
    if (ev.status === "Ready") return;
    const prev = recMap.get(cid);
    const weight = (ev.status === "Unowned" ? 1 : 2) * 10 + bestCharTierWeight(gameData.characters[cid]) + priorityBonus;
    if (!prev || weight > prev.weight) {
      recMap.set(cid, {
        character: gameData.characters[cid],
        eval: ev,
        reason,
        weight,
        isWishlisted: (userProfile.wishlist || []).includes(cid),
      });
    }
  };

  for (const rc of encounter.recommendedCharacters || []) {
    if (rc.id) addTarget(rc.id, rc.note || `Recommended for ${encounter.name}`, 18);
  }
  for (const cid of encounter.recommendedCharacterIds || []) {
    addTarget(cid, `Recommended character for ${encounter.name}`, 16);
  }
  if (bestNonBlacklisted) {
    for (const m of bestNonBlacklisted.members) {
      if (!m.isOwned) {
        addTarget(m.characterId, `Missing from Best Team (${bestNonBlacklisted.name})`, 14);
      } else if (m.eval.status !== "Ready") {
        addTarget(m.characterId, `Needs build upgrades for Best Team (${bestNonBlacklisted.name})`, 14);
      }
    }
  }

  const upgradeTargets = [...recMap.values()]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 12);

  return {
    availableTeams,
    bestOverall,
    bestNonBlacklisted,
    wishlistTeams,
    upgradeTargets,
    multiTeamSets,
    theoreticalMultiTeamSets,
  };
}

const META_WISHLIST_WEIGHT = {
  SS: 100,
  "S+": 86,
  S: 72,
  "A+": 56,
  A: 42,
  B: 25,
  C: 12,
  D: 6,
};

/**
 * Analyzes Imaginarium Theater season element quotas against the user's owned roster
 */
export function analyzeImaginariumTheater(gameData, userProfile, encounter) {
  if (!encounter || !/imaginarium/i.test(encounter.name || "")) return null;
  const reqElems = (encounter.elementRequirements || []).map((e) => String(e).toLowerCase());
  if (!reqElems.length) return null;

  const blacklist = new Set(userProfile?.blacklist || []);
  const eligibleReady = [];
  const almostEligible = [];
  const elementBreakdown = Object.fromEntries(reqElems.map((el) => [el, { ready: 0, almost: 0 }]));
  let mainDpsCount = 0;
  let offFieldCount = 0;
  let sustainCount = 0;

  for (const ch of Object.values(gameData?.characters || {})) {
    if (blacklist.has(ch.id)) continue;
    const entry = userProfile?.ownedCharacters?.[ch.id];
    if (!entry?.owned) continue;
    const el = String(ch.element || "").toLowerCase();
    if (!reqElems.includes(el)) continue;
    const lv = Number(entry.level) || 1;
    const roles = ch.roles || [];
    const traits = ch.traits || [];
    const isCarry = roles.includes("main-dps");
    const isSustain = roles.includes("healer") || roles.includes("shielder") || traits.includes("healer") || traits.includes("shielder");
    const isOffField = roles.includes("sub-dps") || roles.includes("support") || traits.includes("off-field");

    if (lv >= 70) {
      if (elementBreakdown[el]) elementBreakdown[el].ready += 1;
      if (isCarry) mainDpsCount += 1;
      if (isOffField) offFieldCount += 1;
      if (isSustain) sustainCount += 1;
      eligibleReady.push({
        character: ch,
        level: lv,
        constellation: entry.constellation ?? 0,
        roleTag: isCarry ? "Main DPS" : isSustain ? "Sustain" : "Off-Field / Support",
      });
    } else {
      if (elementBreakdown[el]) elementBreakdown[el].almost += 1;
      almostEligible.push({ character: ch, level: lv, gapLevels: 70 - lv });
    }
  }

  eligibleReady.sort((a, b) => b.level - a.level || a.character.name.localeCompare(b.character.name));
  almostEligible.sort((a, b) => b.level - a.level || a.character.name.localeCompare(b.character.name));

  const roleWarnings = [];
  if (eligibleReady.length >= 12 && sustainCount < 3) {
    roleWarnings.push(`Low sustain depth: only ${sustainCount} Healer/Shielders at Lv.70+ (aim for 3+ across 10 Acts).`);
  }
  if (eligibleReady.length >= 12 && offFieldCount < 6) {
    roleWarnings.push(`Low off-field/support depth (${offFieldCount}): heavy Main-DPS tilt can stall later Acts.`);
  }
  for (const el of reqElems) {
    if ((elementBreakdown[el]?.ready || 0) <= 3 && (elementBreakdown[el]?.almost || 0) > 0) {
      roleWarnings.push(`Thin ${el.toUpperCase()} roster (${elementBreakdown[el].ready} ready) — consider raising your <Lv.70 ${el.toUpperCase()} units.`);
    }
  }

  return {
    requiredElements: reqElems,
    eligibleReady,
    almostEligible,
    elementBreakdown,
    roleBalance: { mainDpsCount, offFieldCount, sustainCount },
    roleWarnings,
    thresholds: [
      { mode: "Easy", min: 8, met: eligibleReady.length >= 8 },
      { mode: "Normal", min: 12, met: eligibleReady.length >= 12 },
      { mode: "Hard", min: 16, met: eligibleReady.length >= 16 },
      { mode: "Visionary", min: 22, met: eligibleReady.length >= 22 },
      { mode: "Lunar Mode", min: 28, met: eligibleReady.length >= 28 },
    ],
  };
}

/**
 * Strict 5-Star Whitelist BiS Weapon Priority & Worthiness
 * --------------------------------------------------------
 * 1. Evaluates 5-Star Whitelisted characters ONLY (excluding Traveler & Blacklist).
 * 2. Considers strictly each character's #1 BiS 5-Star weapon.
 * 3. Excludes any 5-Star BiS weapon the user ALREADY owns (equipped or in GOOD weaponInventory).
 * 4. Prioritizes powerful signature weapons where the character currently LACKS a good
 *    alternate weapon (no top-3 guide weapon / no strong 5* alt owned or in bag),
 *    while flagging scraped C1 > R1 / F2P competition notes.
 */
export function rankWhitelistFiveStarWeapons(gameData, userProfile) {
  const blacklist = new Set(userProfile?.blacklist || []);
  const whitelist = (userProfile?.whitelist || []).filter((cid) => !blacklist.has(cid));
  const ownedChars = userProfile?.ownedCharacters || {};
  const bagWeapons = userProfile?.weaponInventory || [];

  // Track ALL owned weapons on the account (equipped + unequipped GOOD bag)
  const ownedWeaponIds = new Set();
  const ownedByType = new Map();
  for (const [cid, entry] of Object.entries(ownedChars)) {
    if (!entry?.owned || !entry?.weaponId) continue;
    ownedWeaponIds.add(entry.weaponId);
    const w = gameData?.weapons?.[entry.weaponId];
    if (w) {
      const list = ownedByType.get(w.type) || [];
      list.push({ weapon: w, holderId: cid, holderName: gameData?.characters?.[cid]?.name || cid, refinement: entry.weaponRefinement || 1, inBag: false });
      ownedByType.set(w.type, list);
    }
  }
  for (const bw of bagWeapons) {
    if (!bw?.weaponId) continue;
    ownedWeaponIds.add(bw.weaponId);
    const w = gameData?.weapons?.[bw.weaponId];
    if (w) {
      const list = ownedByType.get(w.type) || [];
      list.push({ weapon: w, holderId: bw.location || "", holderName: bw.location ? (gameData?.characters?.[bw.location]?.name || bw.location) : "Bag", refinement: bw.refinement || 1, inBag: !bw.location });
      ownedByType.set(w.type, list);
    }
  }

  const weaponMap = new Map();
  const excludedAlreadyOwned = [];
  const noFiveStarBiSNeeded = [];

  for (const cid of whitelist) {
    const ch = gameData?.characters?.[cid];
    // Strict filter: 5-Star Whitelisted characters ONLY
    if (!ch || ch.rarity !== 5 || cid.startsWith("traveler-")) continue;

    const { bestTierLabel, bestMetaWeight, bestRole } = getBestCharTierInfo(ch);
    const entry = ownedChars[cid];
    const isOwned = Boolean(entry?.owned);
    const primaryBuild =
      (entry?.selectedBuildId && (ch.builds || []).find((b) => b.id === entry.selectedBuildId)) ||
      ch.builds?.[0] ||
      {};
    const opts = primaryBuild.weaponOptions || [];
    const topOpt = opts[0];

    // Must have an actual 5* #1 BiS recommendation
    const topRarity = (topOpt?.weaponId && gameData?.weapons?.[topOpt.weaponId]?.rarity) || topOpt?.rarity || 0;
    if (!topOpt || topRarity !== 5 || ((Number(topOpt.priority) || 99) > 1 && topOpt.role !== "bis")) {
      noFiveStarBiSNeeded.push({
        character: ch,
        metaTier: bestTierLabel,
        bestMetaWeight,
        topFourStar: topOpt?.name || null,
        isOwned,
      });
      continue;
    }

    const bisWid = topOpt.weaponId;
    const bisWeapon = gameData?.weapons?.[bisWid] || {
      id: bisWid,
      name: topOpt.name,
      rarity: 5,
      type: topOpt.type || ch.weaponType,
      imageUrl: topOpt.imageUrl,
      substat: topOpt.substat,
    };

    // Exclude any 5* BiS weapon the user already owns anywhere on the account
    if (ownedWeaponIds.has(bisWid)) {
      excludedAlreadyOwned.push({
        weapon: bisWeapon,
        character: ch,
        metaTier: bestTierLabel,
      });
      continue;
    }

    // Check what good alternate weapon exists for this character (currently equipped OR unequipped bag alternative)
    const equippedWId = isOwned ? entry?.weaponId || "" : "";
    const equippedWData = equippedWId ? gameData?.weapons?.[equippedWId] : null;
    const equippedRankIdx = equippedWId ? opts.findIndex((o) => o.weaponId === equippedWId) : -1;

    const matchingOwned = (ownedByType.get(ch.weaponType) || []).filter((ow) => ow.weapon.id !== bisWid);
    let bestAlt = null;
    if (equippedRankIdx !== -1 && equippedRankIdx <= 3) {
      bestAlt = {
        weapon: equippedWData,
        source: "Equipped",
        rankNum: equippedRankIdx + 1,
        isStrongAlt: equippedWData?.rarity === 5 || equippedRankIdx <= 2,
      };
    } else {
      // Check unequipped or transferable strong alternate in guide weaponOptions (priority #2-#4)
      for (let i = 1; i < opts.length && i <= 3; i += 1) {
        const matchBag = matchingOwned.find((ow) => ow.weapon.id === opts[i].weaponId);
        if (matchBag) {
          bestAlt = {
            weapon: matchBag.weapon,
            source: matchBag.inBag ? "Unequipped Bag" : `On ${matchBag.holderName}`,
            rankNum: i + 1,
            isStrongAlt: matchBag.weapon.rarity === 5 || (i <= 2 && matchBag.inBag),
          };
          break;
        }
      }
      // Or any non-BiS 5* weapon of matching type on account/equipped
      if (!bestAlt && equippedWData?.rarity === 5) {
        bestAlt = { weapon: equippedWData, source: "Equipped 5★", rankNum: 5, isStrongAlt: true };
      }
    }

    const lacksGoodAlt = !bestAlt || !bestAlt.isStrongAlt;
    const noteLow = (topOpt.note || "").toLowerCase();
    const cautionHit =
      /(?:better investment|more important than|never be prioritized over|is better than .*signature|nearly identical to c0r1|only if.*er|meets.*energy recharge)/i.test(noteLow);

    const bucket = weaponMap.get(bisWid) || {
      weapon: bisWeapon,
      users: [],
      maxMetaWeight: 0,
      hasNoGoodAltUser: false,
      hasCautionNote: false,
    };

    bucket.users.push({
      character: ch,
      isOwned,
      metaTier: bestTierLabel,
      bestMetaWeight,
      bestRole,
      buildLabel: primaryBuild.label || "Standard",
      note: topOpt.note || "",
      cautionHit,
      equippedWeaponName: equippedWData?.name || (isOwned ? "None" : "Unowned"),
      bestAlt,
      lacksGoodAlt,
    });
    if (bestMetaWeight > bucket.maxMetaWeight) bucket.maxMetaWeight = bestMetaWeight;
    if (lacksGoodAlt) bucket.hasNoGoodAltUser = true;
    if (cautionHit) bucket.hasCautionNote = true;
    weaponMap.set(bisWid, bucket);
  }

  const rankedWeapons = [...weaponMap.values()].map((entry) => {
    entry.users.sort((a, b) => (a.lacksGoodAlt === b.lacksGoodAlt ? b.bestMetaWeight - a.bestMetaWeight : a.lacksGoodAlt ? -1 : 1));
    const topUser = entry.users[0];
    const noAltUsers = entry.users.filter((u) => u.lacksGoodAlt).length;
    const multiCharBonus = Math.min(28, (entry.users.length - 1) * 18);
    const missingAltBoost = entry.hasNoGoodAltUser ? 36 : -14;
    const ownedCharBonus = entry.users.some((u) => u.isOwned) ? 14 : 0;
    const cautionPenalty = entry.hasCautionNote ? -20 : 0;

    const priorityScore = Math.max(
      10,
      Math.round(entry.maxMetaWeight * 0.9 + 30 + multiCharBonus + missingAltBoost + ownedCharBonus + cautionPenalty)
    );

    let worthLabel = "Good 5★ BiS Upgrade";
    let worthBadgeClass = "badge-gold";
    if (entry.hasCautionNote && !entry.hasNoGoodAltUser) {
      worthLabel = "Skip / C1 Preferred (Has Alt)";
      worthBadgeClass = "badge-unbuilt";
    } else if (entry.hasCautionNote) {
      worthLabel = "Check C1 / F2P Option First";
      worthBadgeClass = "badge-underbuilt";
    } else if (entry.hasNoGoodAltUser && entry.maxMetaWeight >= 72) {
      worthLabel = "Top Priority (Powerful BiS · No Strong Alt)";
      worthBadgeClass = "badge-ready";
    } else if (entry.hasNoGoodAltUser) {
      worthLabel = "High Need (No Strong Alt)";
      worthBadgeClass = "badge-ready";
    } else {
      worthLabel = "Optional BiS (Has Good Alt)";
      worthBadgeClass = "badge-usable";
    }

    const summaryParts = [];
    if (topUser) summaryParts.push(`#1 BiS for ${topUser.character.name} (${topUser.metaTier})`);
    if (entry.users.length > 1) summaryParts.push(`Shared BiS for ${entry.users.length} Whitelisted 5★`);
    if (noAltUsers > 0) summaryParts.push(`${noAltUsers} lacking strong alternate weapon`);
    else if (topUser?.bestAlt) summaryParts.push(`Already have good alt: ${topUser.bestAlt.weapon?.name}`);

    return {
      weapon: entry.weapon,
      users: entry.users,
      worthLabel,
      worthBadgeClass,
      priorityScore,
      hasNoGoodAltUser: entry.hasNoGoodAltUser,
      summary: summaryParts.join(" · "),
    };
  });

  rankedWeapons.sort((a, b) => b.priorityScore - a.priorityScore || a.weapon.name.localeCompare(b.weapon.name));
  noFiveStarBiSNeeded.sort((a, b) => b.bestMetaWeight - a.bestMetaWeight || a.character.name.localeCompare(b.character.name));

  return {
    rankedWeapons: rankedWeapons.map((w, idx) => ({ ...w, rank: idx + 1 })),
    excludedAlreadyOwned,
    noFiveStarNeeded: noFiveStarBiSNeeded,
  };
}

/**
 * Unifies Pull Budget (Primogems + Fates + Pity) with Meta Wishlist Units,
 * High-Value Constellations, and Missing Unowned 5★ BiS Weapons into one Roadmap.
 */
export function computePullRoadmap(gameData, userProfile) {
  const budget = userProfile?.pullBudget || {};
  const primos = Number(budget.primogems) || 0;
  const fates = Number(budget.fates) || 0;
  const charPity = Math.min(89, Math.max(0, Number(budget.charPity) || 0));
  const guaranteed = Boolean(budget.guaranteed);
  const weaponPity = Math.min(79, Math.max(0, Number(budget.weaponPity) || 0));

  const totalWishes = Math.floor(primos / 160) + fates;
  const charSoftNeeded = Math.max(0, 77 - charPity);
  const charHardNeeded = Math.max(0, 90 - charPity);
  const guaranteedLimitedFiveStars =
    totalWishes + charPity >= (guaranteed ? 78 : 155)
      ? guaranteed
        ? 1 + Math.floor(Math.max(0, totalWishes - charSoftNeeded) / 115)
        : 1 + Math.floor(Math.max(0, totalWishes + charPity - 155) / 115)
      : 0;
  // Expected limited 5★ average (~62.5 pulls per 5★, 1.5× per featured if starting on 50/50)
  const expectedFirstNeed = Math.max(1, (guaranteed ? 62.5 : 93.75) - charPity);
  const effectivePool = totalWishes + charPity;
  const avgLimitedFiveStars =
    effectivePool >= expectedFirstNeed
      ? Math.round((1 + Math.max(0, effectivePool - expectedFirstNeed) / 93.75) * 10) / 10
      : Math.round((effectivePool / expectedFirstNeed) * 10) / 10;
  const expectedLimitedFiveStars = guaranteedLimitedFiveStars;

  const wishRank = rankWishlistCharacters(gameData, userProfile);
  const weaponPlan = rankWhitelistFiveStarWeapons(gameData, userProfile);
  const blacklist = new Set(userProfile?.blacklist || []);
  const whitelist = userProfile?.whitelist || [];

  const unified = [];
  for (const w of wishRank) {
    unified.push({
      id: `wish-${w.character.id}`,
      kind: "New 5★ Character",
      badgeClass: "badge-wishlist",
      title: w.character.name,
      sub: `Wishlist #${w.rank} · Meta ${w.metaTier}`,
      detail: w.reason,
      priorityScore: w.priorityScore,
      character: w.character,
      imageUrl: w.character.portraitUrl || w.character.game8IconUrl,
    });
  }

  for (const cid of whitelist) {
    if (blacklist.has(cid)) continue;
    const ch = gameData?.characters?.[cid];
    if (!ch || ch.rarity !== 5 || cid.startsWith("traveler-")) continue;
    const ent = userProfile?.ownedCharacters?.[cid];
    const curCons = ent?.owned ? Number(ent.constellation || 0) : -1;
    const nextEc = (ch.earlyConstellations || []).find((ec) => ec.level <= 2 && ec.level > curCons && ec.stars >= 3);
    if (nextEc) {
      const { bestTierLabel, bestMetaWeight } = getBestCharTierInfo(ch);
      const score = Math.round(bestMetaWeight * 1.3 + nextEc.stars * 8);
      unified.push({
        id: `cons-${ch.id}-c${nextEc.level}`,
        kind: `Constellation C${nextEc.level}`,
        badgeClass: "badge-gold",
        title: `${ch.name} C${nextEc.level}`,
        sub: `${nextEc.ratingText || "★★★"} · Meta ${bestTierLabel}`,
        detail: `${nextEc.name}: ${nextEc.merits || nextEc.summary}`.slice(0, 140),
        priorityScore: score,
        character: ch,
        imageUrl: ch.portraitUrl || ch.game8IconUrl,
      });
    }
  }

  for (const wp of weaponPlan.rankedWeapons) {
    const topUser = wp.users[0];
    unified.push({
      id: `weap-${wp.weapon.id}`,
      kind: "5★ BiS Weapon",
      badgeClass: wp.hasNoGoodAltUser ? "badge-ready" : "badge-usable",
      title: wp.weapon.name,
      sub: `For ${topUser?.character?.name} (${topUser?.metaTier}) · ${wp.hasNoGoodAltUser ? "No Strong Alt" : "Has Alt"}`,
      detail: wp.worthLabel,
      priorityScore: Math.round(wp.priorityScore * 0.92),
      character: topUser?.character,
      imageUrl: wp.weapon.imageUrl || wp.weapon.game8ImageUrl,
    });
  }

  unified.sort((a, b) => b.priorityScore - a.priorityScore);

  return {
    budget: { primos, fates, charPity, guaranteed, weaponPity },
    totalWishes,
    charSoftNeeded,
    charHardNeeded,
    expectedLimitedFiveStars,
    guaranteedLimitedFiveStars,
    avgLimitedFiveStars,
    weaponSoftNeeded: Math.max(0, 65 - weaponPity),
    unified: unified.slice(0, 12).map((u, idx) => ({ ...u, rank: idx + 1 })),
  };
}

export function getBestCharTierInfo(ch) {
  const tiers = Object.entries(ch?.tierRatings || {});
  let bestTierLabel = "Unrated";
  let bestMetaWeight = (ch?.rarity || 4) === 5 ? 34 : 18;
  let bestRole = ch?.roles?.[0] || "flex";
  for (const [role, val] of tiers) {
    const w = META_WISHLIST_WEIGHT[val] || 15;
    if (w > bestMetaWeight) {
      bestMetaWeight = w;
      bestTierLabel = val;
      bestRole = role;
    }
  }
  return { bestTierLabel, bestMetaWeight, bestRole };
}

export function rankWishlistCharacters(gameData, userProfile) {
  const wishlist = userProfile?.wishlist || [];
  if (!wishlist.length || !gameData?.characters) return [];

  const owned = userProfile?.ownedCharacters || {};
  const allTeams = gameData.teams || [];

  const ranked = wishlist
    .map((cid) => gameData.characters[cid])
    .filter(Boolean)
    .map((ch) => {
      const tiers = Object.entries(ch.tierRatings || {});
      let bestTierLabel = "B";
      let bestMetaWeight = 20;
      let bestRole = ch.roles?.[0] || "flex";
      for (const [role, val] of tiers) {
        const w = META_WISHLIST_WEIGHT[val] || 15;
        if (w > bestMetaWeight) {
          bestMetaWeight = w;
          bestTierLabel = val;
          bestRole = role;
        }
      }
      if (!tiers.length && (ch.rarity || 4) === 5) {
        bestTierLabel = "Unrated";
        bestMetaWeight = 34;
      }

      let teamCount = 0;
      let readyUnlocks = 0;
      const frequentPartners = new Map();
      for (const t of allTeams) {
        const mids = (t.members || []).map((m) => m.characterId);
        if (!mids.includes(ch.id)) continue;
        teamCount += t.tierTag === "Premium" || t.tierTag === "Meta" ? 1.2 : 0.7;
        const others = mids.filter((id) => id !== ch.id);
        const othersOwned = others.every((id) => Boolean(owned[id]?.owned));
        if (othersOwned) {
          readyUnlocks += 1;
        }
        for (const oid of others) {
          if (owned[oid]?.owned) {
            frequentPartners.set(oid, (frequentPartners.get(oid) || 0) + 1);
          }
        }
      }

      const uEntry = owned[ch.id];
      const isAlreadyOwned = Boolean(uEntry?.owned);
      const earlyConsBonus =
        isAlreadyOwned && ch.hasStrongEarlyConstellation && (uEntry.constellation ?? 0) < 2 ? 12 : 0;

      // Meta tier takes top preference (dominant factor), followed by meta team presence & owned synergy
      const priorityScore = Math.round(
        bestMetaWeight * 1.45 +
          Math.min(26, teamCount * 1.05) +
          Math.min(24, readyUnlocks * 3.5) +
          earlyConsBonus
      );

      const topPartners = [...frequentPartners.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([pid]) => gameData.characters[pid]?.name)
        .filter(Boolean);

      const reasons = [];
      reasons.push(`Meta ${bestTierLabel} (${bestRole})`);
      if (readyUnlocks > 0) {
        reasons.push(`Completes ${readyUnlocks} team${readyUnlocks === 1 ? "" : "s"} with your owned roster`);
      }
      if (earlyConsBonus > 0) {
        reasons.push(`High-value early constellation (C${(uEntry.constellation ?? 0) + 1})`);
      }

      return {
        character: ch,
        priorityScore,
        metaTier: bestTierLabel,
        bestRole,
        metaTeamCount: Math.round(teamCount),
        readyUnlocks,
        topPartners,
        isAlreadyOwned,
        reason: reasons.join(" · "),
      };
    });

  ranked.sort((a, b) => b.priorityScore - a.priorityScore || a.character.name.localeCompare(b.character.name));
  return ranked.map((item, idx) => ({ ...item, rank: idx + 1 }));
}
