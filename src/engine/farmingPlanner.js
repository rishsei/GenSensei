/**
 * Differentiated Material & Resin Farming Planner
 * -----------------------------------------------
 * Computes exact remaining character materials, Mora, Weekly/Field Boss drops,
 * daily Talent Domain schedules (weekdays), and rough Resin / day estimates.
 *
 * Strictly backed by scraped Game8 progression cost tables (`gameData.progressionCosts`),
 * GenshinTrack/Game8 material schedules (`character.materials`), and guide-recommended
 * level & talent targets (e.g. Lv. 80 vs 90 from `build.recLevel` + strict talent caps: max base Lv. 9, never Lv. 10).
 */

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function normMatKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function readMatCount(matInv, ...names) {
  if (!matInv || typeof matInv !== "object") return 0;
  for (const n of names) {
    if (!n) continue;
    const k = normMatKey(n);
    if (matInv[k] > 0) return Number(matInv[k]) || 0;
  }
  return 0;
}

export function getTodayDayShort() {
  return DAY_NAMES[new Date().getDay()] || "Mon";
}

function resolveSelectedBuild(charData, userEntry) {
  const builds = charData?.builds || [];
  if (!builds.length) return {};
  if (userEntry?.selectedBuildId) {
    const found = builds.find((b) => b.id === userEntry.selectedBuildId);
    if (found) return found;
  }
  return builds[0];
}

function getEffectiveTargetTalents(charData, userEntry, selectedBuild, overrideSpec = null) {
  const b0 = selectedBuild || charData?.builds?.[0] || {};
  const prioText = (b0.talentPriority || []).join(" ").toLowerCase();
  const game8Prio = (charData?.game8?.talentPriority || []).map((x) => x.toLowerCase());

  const rankOf = (slot) => {
    const label = slot === "na" ? "normal" : slot === "skill" ? "skill" : "burst";
    const gIdx = game8Prio.findIndex((p) => p.includes(label));
    if (gIdx !== -1) return gIdx;
    if (prioText.includes(label)) return 1;
    return 2;
  };

  // Strict no-crowning default cap: guide recommended levels capped at base Lv. 9 unless manually overridden
  const capFor = (slot) => {
    const ov = overrideSpec?.talents?.[slot];
    if (ov !== undefined && ov !== null && Number.isFinite(Number(ov))) {
      return Math.min(10, Math.max(1, Number(ov)));
    }
    const rec = slot === "na" ? b0.talentNormalRec : slot === "skill" ? b0.talentSkillRec : b0.talentBurstRec;
    if (rec !== undefined && rec !== null) {
      return Math.min(9, Math.max(1, Number(rec)));
    }
    const r = rankOf(slot);
    return r <= 1 ? 9 : 6;
  };

  return {
    na: capFor("na"),
    skill: capFor("skill"),
    burst: capFor("burst"),
  };
}

const WEEKLY_DROP_TO_BOSS_ID = {
  "dvalin's claw": "stormterror-dvalin",
  "dvalin's plume": "stormterror-dvalin",
  "dvalin's sigh": "stormterror-dvalin",
  "tail of boreas": "lupus-boreas",
  "ring of boreas": "lupus-boreas",
  "spirit locket of boreas": "lupus-boreas",
  "tusk of monoceros caeli": "childe",
  "shard of a foul legacy": "childe",
  "shadow of the warrior": "childe",
  "dragon lord's crown": "azhdaha",
  "bloodjade branch": "azhdaha",
  "gilded scale": "azhdaha",
  "molten moment": "la-signora",
  "hellfire butterfly": "la-signora",
  "ashen heart": "la-signora",
  "mudra of the malefic general": "raiden-shogun",
  "tears of the calamitous god": "raiden-shogun",
  "the meaning of aeons": "raiden-shogun",
  "puppet strings": "scaramouche-boss",
  "mirror of mushin": "scaramouche-boss",
  "daka's bell": "scaramouche-boss",
  "worldspan fern": "guardian-of-apeps-oasis",
  "primordial greenbloom": "guardian-of-apeps-oasis",
  "everamber": "guardian-of-apeps-oasis",
  "lightless silk string": "all-devouring-narwhal",
  "lightless eye of the malestrom": "all-devouring-narwhal",
  "lightless eye of the maelstrom": "all-devouring-narwhal",
  "lightless mass": "all-devouring-narwhal",
  "fading candle": "the-knave-arlecchino",
  "silken feather": "the-knave-arlecchino",
  "denial and judgment": "the-knave-arlecchino",
  "eroded horn": "lord-of-eroded-primal-fire",
  "eroded sunfire": "lord-of-eroded-primal-fire",
  "eroded scale-feather": "lord-of-eroded-primal-fire",
  "ascended sample: knight": "the-game-before-the-gate",
  "ascended sample: rook": "the-game-before-the-gate",
  "ascended sample: queen": "the-game-before-the-gate",
  "mask of the virtuous doctor": "the-doctor-dottore",
  "madman's restraint": "the-doctor-dottore",
  "elixir of the heretic": "the-doctor-dottore",
  "counterfeit resin": "exalted-master-of-the-heretical-path",
  "twisted withered branch": "exalted-master-of-the-heretical-path",
  "profaned sprout": "exalted-master-of-the-heretical-path",
};

function findMatchingBoss(dropName, gameData) {
  if (!dropName) return null;
  const low = dropName.toLowerCase();
  const mappedId = WEEKLY_DROP_TO_BOSS_ID[low];
  if (mappedId && gameData?.bosses?.[mappedId]) {
    return gameData.bosses[mappedId];
  }
  for (const boss of Object.values(gameData?.bosses || {})) {
    for (const d of boss.drops || []) {
      if (String(d).toLowerCase() === low) return boss;
    }
  }
  return null;
}

export function calculateCharacterFarmingPlan(
  charData,
  userEntry,
  gameData,
  todayName = getTodayDayShort(),
  overrideSpec = null,
  materialInventory = null
) {
  const prog = gameData?.progressionCosts || {};
  const rules = prog.resinRules || {
    minutesPerResin: 8,
    dailyResin: 180,
    worldBossResin: 40,
    domainResin: 20,
    trounceDiscountResin: 30,
    leyLineMoraMax: 60000,
  };

  const selectedBuild = resolveSelectedBuild(charData, userEntry);
  const curLv = Number(userEntry?.level) || 1;
  const curAsc = userEntry?.ascension !== undefined && userEntry?.ascension !== null ? Number(userEntry.ascension) : null;

  // Use manual target override if set, else guide-recommended level (70, 80, or 90)
  const targetTalents = getEffectiveTargetTalents(charData, userEntry, selectedBuild, overrideSpec);
  const maxTargetTalent = Math.max(targetTalents.na, targetTalents.skill, targetTalents.burst);
  const rawOvLv = overrideSpec?.targetLevel !== undefined && overrideSpec?.targetLevel !== null ? Number(overrideSpec.targetLevel) : NaN;
  const rawRecLv = Number(selectedBuild?.recLevel);
  const targetLv = Number.isFinite(rawOvLv) && rawOvLv > 0
    ? Math.min(90, Math.max(20, rawOvLv))
    : Number.isFinite(rawRecLv) && rawRecLv > 0
    ? Math.min(90, Math.max(20, rawRecLv))
    : (selectedBuild?.level90Matters ? 90 : 80);

  // Determine required Ascension Phase (A6 needed if targetLv > 80 OR any target talent reaches Lv. 9)
  const targetPhase =
    targetLv > 80 || maxTargetTalent >= 9
      ? 6
      : targetLv > 70 || maxTargetTalent >= 7
      ? 5
      : targetLv > 60 || maxTargetTalent >= 5
      ? 4
      : targetLv > 50 || maxTargetTalent >= 3
      ? 3
      : targetLv > 40
      ? 2
      : targetLv > 20
      ? 1
      : 0;

  // 1. EXP & Leveling Mora remaining (capped strictly at targetLv)
  let expMora = 0;
  let heroWit = 0;
  let advExp = 0;
  let wandAdv = 0;
  if (curLv < targetLv) {
    for (const ph of prog.expPhases || []) {
      if (curLv < ph.toLevel && ph.fromLevel < targetLv) {
        const span = Math.max(1, ph.toLevel - ph.fromLevel);
        const start = Math.max(curLv, ph.fromLevel);
        const end = Math.min(targetLv, ph.toLevel);
        const frac = Math.max(0, end - start) / span;
        heroWit += Math.ceil((ph.heroWit || 0) * frac);
        advExp += Math.ceil((ph.adventurerExp || 0) * frac);
        wandAdv += Math.ceil((ph.wandererAdvice || 0) * frac);
        expMora += Math.round((ph.mora || 0) * frac);
      }
    }
  }

  // Fallback phase boss/specialty/mora steps from Game8 301576
  const ascPhasesFallback = [
    { phase: 1, threshold: 20, mora: 20000, boss: 0, spec: 3 },
    { phase: 2, threshold: 40, mora: 40000, boss: 2, spec: 10 },
    { phase: 3, threshold: 50, mora: 60000, boss: 4, spec: 20 },
    { phase: 4, threshold: 60, mora: 80000, boss: 8, spec: 30 },
    { phase: 5, threshold: 70, mora: 100000, boss: 12, spec: 45 },
    { phase: 6, threshold: 80, mora: 120000, boss: 20, spec: 60 },
  ];

  let ascMora = 0;
  let fieldBossNeed = 0;
  let specialtyNeed = 0;
  for (const step of ascPhasesFallback) {
    if (step.phase > targetPhase) break;
    const alreadyAscended = curAsc !== null ? curAsc >= step.phase : curLv > step.threshold;
    if (!alreadyAscended) {
      ascMora += step.mora;
      fieldBossNeed += step.boss;
      specialtyNeed += step.spec;
    }
  }

  // 2. Priority Talents up to guide recommendation (strictly capped at base Lv. 9, never Lv. 10)
  const curTalents = {
    na: Math.min(10, Number(userEntry?.talents?.na) || 1),
    skill: Math.min(10, Number(userEntry?.talents?.skill) || 1),
    burst: Math.min(10, Number(userEntry?.talents?.burst) || 1),
  };

  let teachings = 0;
  let guide = 0;
  let philosophies = 0;
  let enemyDrops = { Common: 0, Uncommon: 0, Rare: 0 };
  let weeklyBossNeed = 0;

  // Game8 "All Talent Materials Needed" (3 talents 1->10 = 4,957,000 Mora).
  // Per-level step weights proportional to Game8 per-level progression (2..9 of 2..10):
  const TALENT_LEVEL_MORA = {
    2: 12500, 3: 17500, 4: 25000, 5: 30000, 6: 37500, 7: 120000, 8: 260000, 9: 450000,
  };
  let talentMora = 0;

  const talentRows = prog.talentPerLevel?.length
    ? prog.talentPerLevel
    : [
        { level: 2, bookTier: "Teachings", bookCount: 3, enemyTier: "Common", enemyCount: 6, weeklyBossCount: 0 },
        { level: 3, bookTier: "Guide", bookCount: 2, enemyTier: "Uncommon", enemyCount: 3, weeklyBossCount: 0 },
        { level: 4, bookTier: "Guide", bookCount: 4, enemyTier: "Uncommon", enemyCount: 4, weeklyBossCount: 0 },
        { level: 5, bookTier: "Guide", bookCount: 6, enemyTier: "Uncommon", enemyCount: 6, weeklyBossCount: 0 },
        { level: 6, bookTier: "Guide", bookCount: 9, enemyTier: "Uncommon", enemyCount: 9, weeklyBossCount: 0 },
        { level: 7, bookTier: "Philosophies", bookCount: 4, enemyTier: "Rare", enemyCount: 4, weeklyBossCount: 1 },
        { level: 8, bookTier: "Philosophies", bookCount: 6, enemyTier: "Rare", enemyCount: 6, weeklyBossCount: 1 },
        { level: 9, bookTier: "Philosophies", bookCount: 12, enemyTier: "Rare", enemyCount: 9, weeklyBossCount: 2 },
      ];

  for (const slot of ["na", "skill", "burst"]) {
    const fromLv = curTalents[slot];
    const toLv = targetTalents[slot];
    if (toLv <= fromLv) continue;
    for (let lv = fromLv + 1; lv <= toLv; lv += 1) {
      const row = talentRows.find((r) => r.level === lv);
      if (row) {
        if (row.bookTier === "Teachings") teachings += row.bookCount;
        else if (row.bookTier === "Guide") guide += row.bookCount;
        else if (row.bookTier === "Philosophies") philosophies += row.bookCount;
        enemyDrops[row.enemyTier] = (enemyDrops[row.enemyTier] || 0) + (row.enemyCount || 0);
        weeklyBossNeed += row.weeklyBossCount || 0;
      }
      talentMora += TALENT_LEVEL_MORA[lv] || 0;
    }
  }

  // Resolve named materials from character.materials
  const talentMats = charData?.materials?.talent || [];
  const ascMats = charData?.materials?.ascension || [];
  const bookEntry = talentMats.find((m) => m.caption === "Talent books") || null;
  const weeklyEntry = talentMats.find((m) => m.caption === "Weekly boss") || null;
  const fieldBossEntry = ascMats.find((m) => m.caption === "Normal boss") || null;
  const specialtyEntry = ascMats.find((m) => m.caption === "Local specialty") || null;
  const commonEntry = ascMats.find((m) => m.caption === "Common drop") || talentMats.find((m) => m.caption === "Common drop") || null;

  const bookDays = bookEntry?.days?.length
    ? bookEntry.days
    : charData?.game8?.domainSchedule?.days || [];
  const availableToday = Boolean(todayName && (bookDays.includes(todayName) || todayName === "Sun"));

  const matchedFieldBoss = findMatchingBoss(fieldBossEntry?.label, gameData);
  const matchedWeeklyBoss = findMatchingBoss(weeklyEntry?.label, gameData);
  const rawG8Weekly = String(charData?.game8?.domainSchedule?.weeklyBoss || "").trim();
  const cleanedG8Weekly = rawG8Weekly
    .replace(/\s+Boss$/i, "")
    .replace(new RegExp(`\\s+${(weeklyEntry?.label || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), "")
    .trim();
  const weeklyBossLabel =
    matchedWeeklyBoss?.name ||
    weeklyEntry?.bossName ||
    cleanedG8Weekly ||
    (weeklyEntry?.label ? `Trounce Boss (${weeklyEntry.label})` : "Weekly Trounce Boss");

  // Check optional GOOD material inventory to report what's already in bag
  const bagFieldBoss = readMatCount(materialInventory, fieldBossEntry?.label);
  const bagWeeklyBoss = readMatCount(materialInventory, weeklyEntry?.label);
  const bagSpecialty = readMatCount(materialInventory, specialtyEntry?.label);
  const bagHeroWit = readMatCount(materialInventory, "Hero's Wit", "HerosWit");

  const remFieldBoss = Math.max(0, fieldBossNeed - bagFieldBoss);
  const remWeeklyBoss = Math.max(0, weeklyBossNeed - bagWeeklyBoss);
  const remSpecialty = Math.max(0, specialtyNeed - bagSpecialty);
  const remHeroWit = Math.max(0, heroWit - bagHeroWit);

  // 3. Rough Resin & Time Estimation (based on WL8+/9 averages + scraped Game8 costs)
  const totalPhilosEquiv = Math.round((teachings / 9 + guide / 3 + philosophies) * 10) / 10;
  const domainRuns = totalPhilosEquiv > 0 ? Math.ceil(totalPhilosEquiv / 0.85) : 0;
  const talentResin = domainRuns * (rules.domainResin || 20);

  const fieldBossRuns = remFieldBoss > 0 ? Math.ceil(remFieldBoss / 2.5) : 0;
  const fieldBossResin = fieldBossRuns * (rules.worldBossResin || 40);

  const weeklyRuns = remWeeklyBoss > 0 ? Math.ceil(remWeeklyBoss / 2.2) : 0;
  const weeklyResin = weeklyRuns * (rules.trounceDiscountResin || 30);

  const totalMora = expMora + ascMora + talentMora;
  const moraLeyRuns = totalMora > 0 ? Math.ceil(totalMora / (rules.leyLineMoraMax || 60000)) : 0;
  const expLeyRuns = remHeroWit > 0 ? Math.ceil(remHeroWit / 5.5) : 0;
  const leyLineResin = (moraLeyRuns + expLeyRuns) * (rules.domainResin || 20);

  const totalResin = talentResin + fieldBossResin + weeklyResin + leyLineResin;
  const dailyRate = rules.dailyResin || 180;
  const estimatedDays = totalResin > 0 ? Math.max(1, Math.round((totalResin / dailyRate) * 10) / 10) : 0;
  const weeklyWeeks = weeklyRuns > 0 ? Math.ceil(weeklyRuns / 1) : 0; // 1 claim per weekly boss per week

  return {
    character: charData,
    isOwned: Boolean(userEntry?.owned),
    currentLevel: curLv,
    targetLevel: targetLv,
    targetPhase,
    level90Matters: Boolean(selectedBuild?.level90Matters),
    buildLabel: selectedBuild?.label || "Standard",
    currentTalents: curTalents,
    targetTalents,
    costs: {
      totalMora,
      expMora,
      ascMora,
      talentMora,
      heroWit: remHeroWit,
      heroWitInBag: bagHeroWit,
      advExp,
      wandAdv,
      specialty: { name: specialtyEntry?.label || "Local Specialty", count: remSpecialty, inBag: bagSpecialty },
      common: { name: commonEntry?.label || "Enemy Drop", counts: enemyDrops },
      talentBooks: {
        series: bookEntry?.label || "Talent Books",
        days: bookDays,
        availableToday: Boolean(todayName && bookDays.includes(todayName)),
        teachings,
        guide,
        philosophies,
        imageUrl: bookEntry?.tiers?.[2]?.imageUrl || bookEntry?.tiers?.[0]?.imageUrl || null,
        domainRuns,
        resin: talentResin,
      },
      fieldBoss: {
        dropName: fieldBossEntry?.label || "Boss Material",
        bossId: matchedFieldBoss?.id || null,
        bossName: matchedFieldBoss?.name || fieldBossEntry?.label || "Field Boss",
        imageUrl: matchedFieldBoss?.imageUrl || fieldBossEntry?.tiers?.[0]?.imageUrl || null,
        count: remFieldBoss,
        inBag: bagFieldBoss,
        runs: fieldBossRuns,
        resin: fieldBossResin,
      },
      weeklyBoss: {
        dropName: weeklyEntry?.label || "Weekly Boss Drop",
        bossId: matchedWeeklyBoss?.id || null,
        bossName: weeklyBossLabel,
        imageUrl: matchedWeeklyBoss?.imageUrl || weeklyEntry?.tiers?.[0]?.imageUrl || null,
        dropImageUrl: weeklyEntry?.tiers?.[0]?.imageUrl || null,
        count: remWeeklyBoss,
        inBag: bagWeeklyBoss,
        runs: weeklyRuns,
        weeksGate: weeklyWeeks,
        resin: weeklyResin,
      },
      leyLines: {
        moraRuns: moraLeyRuns,
        expRuns: expLeyRuns,
        resin: leyLineResin,
      },
    },
    totalResin,
    estimatedDays,
    needsWork: totalResin > 0,
    hasManualOverride: Boolean(overrideSpec),
    overrideSpec: overrideSpec || null,
  };
}

export function buildAccountFarmingPlan(gameData, userProfile, todayName = getTodayDayShort()) {
  const blacklist = new Set(userProfile?.blacklist || []);
  const whitelist = new Set(userProfile?.whitelist || []);
  const wishlist = new Set(userProfile?.wishlist || []);
  const completedIds = new Set(userProfile?.preferences?.farmingCompletedIds || []);
  const overrides = userProfile?.preferences?.farmingOverrides || {};
  const materialInventory = userProfile?.materialInventory || {};

  const plans = [];
  const completedWhitelist = [];
  let unownedWhitelistedCount = 0;

  for (const ch of Object.values(gameData?.characters || {})) {
    if (blacklist.has(ch.id) || !whitelist.has(ch.id)) continue;
    const entry = userProfile?.ownedCharacters?.[ch.id];
    // Never schedule unowned characters for leveling up
    if (!entry?.owned) {
      unownedWhitelistedCount += 1;
      continue;
    }

    const overrideSpec = overrides[ch.id] || null;
    const plan = calculateCharacterFarmingPlan(ch, entry, gameData, todayName, overrideSpec, materialInventory);
    const isManualDone = completedIds.has(ch.id);
    const enriched = {
      ...plan,
      isWhitelisted: true,
      isWishlisted: wishlist.has(ch.id),
      manualCompleted: isManualDone,
    };

    if (isManualDone || !plan.needsWork) {
      completedWhitelist.push(enriched);
      continue;
    }
    plans.push(enriched);
  }

  plans.sort((a, b) => b.totalResin - a.totalResin || a.character.name.localeCompare(b.character.name));
  completedWhitelist.sort((a, b) => (b.manualCompleted ? 1 : 0) - (a.manualCompleted ? 1 : 0) || a.character.name.localeCompare(b.character.name));

  const farmableToday = plans.filter(
    (p) => p.costs.talentBooks.availableToday && (p.costs.talentBooks.teachings + p.costs.talentBooks.guide + p.costs.talentBooks.philosophies > 0)
  );

  const fieldBossGroups = new Map();
  const weeklyBossGroups = new Map();
  const talentBookGroups = new Map();
  for (const p of plans) {
    const tb = p.costs.talentBooks;
    if (tb.teachings + tb.guide + tb.philosophies > 0) {
      const tk = tb.series;
      const tg = talentBookGroups.get(tk) || {
        series: tk,
        days: tb.days || [],
        availableToday: Boolean(tb.availableToday),
        imageUrl: tb.imageUrl || null,
        teachings: 0,
        guide: 0,
        philosophies: 0,
        domainRuns: 0,
        totalResin: 0,
        characters: [],
      };
      tg.teachings += tb.teachings;
      tg.guide += tb.guide;
      tg.philosophies += tb.philosophies;
      tg.domainRuns += tb.domainRuns;
      tg.totalResin += tb.resin;
      tg.characters.push({
        id: p.character.id,
        name: p.character.name,
        teachings: tb.teachings,
        guide: tb.guide,
        philosophies: tb.philosophies,
        resin: tb.resin,
      });
      talentBookGroups.set(tk, tg);
    }
    if (p.costs.fieldBoss.count > 0) {
      const k = p.costs.fieldBoss.bossName;
      const g = fieldBossGroups.get(k) || { ...p.costs.fieldBoss, characters: [], totalCount: 0, totalResin: 0 };
      g.characters.push({ id: p.character.id, name: p.character.name, count: p.costs.fieldBoss.count });
      g.totalCount += p.costs.fieldBoss.count;
      g.totalResin += p.costs.fieldBoss.resin;
      fieldBossGroups.set(k, g);
    }
    if (p.costs.weeklyBoss.count > 0) {
      const k = p.costs.weeklyBoss.dropName;
      const g = weeklyBossGroups.get(k) || { ...p.costs.weeklyBoss, characters: [], totalCount: 0, totalResin: 0 };
      g.characters.push({ id: p.character.id, name: p.character.name, count: p.costs.weeklyBoss.count });
      g.totalCount += p.costs.weeklyBoss.count;
      g.totalResin += p.costs.weeklyBoss.resin;
      weeklyBossGroups.set(k, g);
    }
  }

  const dailyRate = gameData?.progressionCosts?.resinRules?.dailyResin || 180;
  const accountTotals = {
    totalResin: plans.reduce((acc, p) => acc + p.totalResin, 0),
    totalMora: plans.reduce((acc, p) => acc + p.costs.totalMora, 0),
    totalHeroWit: plans.reduce((acc, p) => acc + p.costs.heroWit, 0),
    totalEstimatedDays: Math.round((plans.reduce((acc, p) => acc + p.totalResin, 0) / dailyRate) * 10) / 10,
  };

  // Build "Spend Today's 180 Resin" allocation suggestion
  const todayPlan = [];
  let budgetLeft = dailyRate;
  for (const p of farmableToday) {
    if (budgetLeft < 20) break;
    const wantResin = Math.min(budgetLeft, Math.min(80, p.costs.talentBooks.resin));
    const runs = Math.floor(wantResin / 20);
    if (runs > 0) {
      todayPlan.push({
        type: "Talent Domain",
        title: `${p.character.name} — ${p.costs.talentBooks.series}`,
        runs,
        resin: runs * 20,
        character: p.character,
      });
      budgetLeft -= runs * 20;
    }
  }
  const fGroups = [...fieldBossGroups.values()].sort((a, b) => b.totalCount - a.totalCount);
  for (const fg of fGroups) {
    if (budgetLeft < 40) break;
    const runs = Math.min(Math.floor(budgetLeft / 40), fg.characters.length > 0 ? 2 : 1);
    if (runs > 0) {
      todayPlan.push({
        type: "40-Resin Boss",
        title: `${fg.bossName} (${fg.characters.map((x) => x.name).slice(0, 2).join(", ")})`,
        runs,
        resin: runs * 40,
        bossId: fg.bossId,
      });
      budgetLeft -= runs * 40;
    }
  }
  if (budgetLeft >= 20 && accountTotals.totalMora > 0) {
    const runs = Math.floor(budgetLeft / 20);
    todayPlan.push({
      type: "Ley Line",
      title: "Blossom of Wealth / Revelation (Mora & Hero's Wit)",
      runs,
      resin: runs * 20,
    });
  }

  const weaponLevelGaps = [];
  for (const cid of whitelist) {
    if (blacklist.has(cid) || completedIds.has(cid)) continue;
    const ch = gameData?.characters?.[cid];
    const entry = userProfile?.ownedCharacters?.[cid];
    if (!ch || !entry?.owned || !entry?.weaponId) continue;
    const wLv = Number(entry.weaponLevel) || 1;
    if (wLv >= 90) continue;
    const wObj = gameData?.weapons?.[entry.weaponId];
    if (!wObj) continue;
    weaponLevelGaps.push({
      character: ch,
      weapon: wObj,
      currentLevel: wLv,
      targetLevel: 90,
      gap: 90 - wLv,
    });
  }
  weaponLevelGaps.sort((a, b) => (b.weapon.rarity || 0) - (a.weapon.rarity || 0) || b.gap - a.gap);

  return {
    todayName,
    dailyResin: dailyRate,
    resinCap: gameData?.progressionCosts?.resinRules?.resinCap || 200,
    whitelistTotal: whitelist.size,
    ownedWhitelistTotal: Math.max(0, whitelist.size - unownedWhitelistedCount),
    unownedWhitelistedCount,
    completedWhitelist,
    characterPlans: plans,
    farmableToday,
    talentBookGroups: [...talentBookGroups.values()].sort(
      (a, b) => (b.availableToday ? 1 : 0) - (a.availableToday ? 1 : 0) || b.totalResin - a.totalResin
    ),
    fieldBossGroups: fGroups,
    weeklyBossGroups: [...weeklyBossGroups.values()].sort((a, b) => b.totalCount - a.totalCount),
    weaponLevelGaps,
    accountTotals,
    todayPlan,
  };
}
