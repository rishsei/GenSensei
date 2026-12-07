import React, { useMemo, useState } from "react";
import { CalendarClock, Swords, Search, Heart, CheckCircle2, SlidersHorizontal, RotateCcw, BookOpen, Sword, Layers, Sparkles } from "lucide-react";
import { buildAccountFarmingPlan, getTodayDayShort } from "../engine/farmingPlanner.js";
import { buildAccountArtifactProgression, evaluateCharacterArtifactStars } from "../engine/artifactGrader.js";
import { ElementIcon, CompanionSticker, CollapsibleCard, CharSplashBackdrop, broadcastGroupCollapse, normalizeElement, StarRating } from "./CelestiaDecor.jsx";

const ALL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TARGET_LEVELS = [40, 50, 60, 70, 80, 90];

export default function FarmingPlanner({ gameData, userProfile, onOpenChar, onOpenBoss, onUpdatePrefs }) {
  const [selectedDay, setSelectedDay] = useState(getTodayDayShort());
  const [viewMode, setViewMode] = useState("characters"); // characters | artifacts | talent-books | field-bosses | weekly-bosses | weapons | completed
  const [scope, setScope] = useState("both"); // both | ascension | talents
  const [targetPreset, setTargetPreset] = useState("guide"); // guide | lv90_999 | lv90_101010
  const [search, setSearch] = useState("");
  const [elementFilter, setElementFilter] = useState("all");
  const [scheduleFilter, setScheduleFilter] = useState("all");
  const [needFilter, setNeedFilter] = useState("all");
  const [sortBy, setSortBy] = useState("resin-desc");
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(30);
  const [editingOverrideId, setEditingOverrideId] = useState(null);
  const [draftOverride, setDraftOverride] = useState(null);

  // Artifacts (0-5★) tab state
  const [artifactAllOwned, setArtifactAllOwned] = useState(false);
  const [artifactTierFilter, setArtifactTierFilter] = useState("all"); // all | low | mid | strong | minmax
  const [artifactSort, setArtifactSort] = useState("stars-asc"); // stars-asc | stars-desc | name-asc
  const [artifactSearch, setArtifactSearch] = useState("");

  const plan = useMemo(
    () => buildAccountFarmingPlan(gameData, userProfile, selectedDay, { scope, targetPreset }),
    [gameData, userProfile, selectedDay, scope, targetPreset]
  );

  const artifactEvalMap = useMemo(() => {
    const map = new Map();
    for (const p of plan.characterPlans) {
      map.set(
        p.character.id,
        evaluateCharacterArtifactStars(p.character, userProfile?.ownedCharacters?.[p.character.id], gameData)
      );
    }
    return map;
  }, [plan.characterPlans, userProfile, gameData]);

  const artifactRows = useMemo(
    () => buildAccountArtifactProgression(gameData, userProfile, { includeAllOwned: artifactAllOwned }),
    [gameData, userProfile, artifactAllOwned]
  );

  const artifactTierCounts = useMemo(() => {
    const c = { all: artifactRows.length, low: 0, mid: 0, strong: 0, minmax: 0 };
    for (const r of artifactRows) {
      const st = r.artEval.stars;
      if (st < 2.0) c.low += 1;
      else if (st < 3.5) c.mid += 1;
      else if (st < 4.5) c.strong += 1;
      else c.minmax += 1;
    }
    return c;
  }, [artifactRows]);

  const filteredArtifactRows = useMemo(() => {
    const aq = artifactSearch.trim().toLowerCase();
    const list = artifactRows.filter((r) => {
      const st = r.artEval.stars;
      if (artifactTierFilter === "low" && st >= 2.0) return false;
      if (artifactTierFilter === "mid" && (st < 2.0 || st >= 3.5)) return false;
      if (artifactTierFilter === "strong" && (st < 3.5 || st >= 4.5)) return false;
      if (artifactTierFilter === "minmax" && st < 4.5) return false;
      if (aq) {
        const hit =
          r.character.name.toLowerCase().includes(aq) ||
          r.artEval.recommendedSetName.toLowerCase().includes(aq) ||
          r.artEval.equippedSetName.toLowerCase().includes(aq) ||
          r.artEval.domainName.toLowerCase().includes(aq);
        if (!hit) return false;
      }
      return true;
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (artifactSort === "stars-desc") return b.artEval.stars - a.artEval.stars || a.character.name.localeCompare(b.character.name);
      if (artifactSort === "name-asc") return a.character.name.localeCompare(b.character.name);
      return a.artEval.stars - b.artEval.stars || a.character.name.localeCompare(b.character.name);
    });
    return sorted;
  }, [artifactRows, artifactTierFilter, artifactSort, artifactSearch]);

  const completedIds = userProfile.preferences?.farmingCompletedIds || [];
  const farmingOverrides = userProfile.preferences?.farmingOverrides || {};

  const markCompleted = (charId) => {
    if (completedIds.includes(charId)) return;
    onUpdatePrefs?.({ farmingCompletedIds: [...completedIds, charId] });
  };

  const restoreToPlan = (charId) => {
    onUpdatePrefs?.({ farmingCompletedIds: completedIds.filter((id) => id !== charId) });
  };

  const openOverrideEditor = (p) => {
    if (editingOverrideId === p.character.id) {
      setEditingOverrideId(null);
      setDraftOverride(null);
      return;
    }
    setEditingOverrideId(p.character.id);
    setDraftOverride({
      targetLevel: p.overrideSpec?.targetLevel || p.targetLevel,
      na: p.overrideSpec?.talents?.na || p.targetTalents.na,
      skill: p.overrideSpec?.talents?.skill || p.targetTalents.skill,
      burst: p.overrideSpec?.talents?.burst || p.targetTalents.burst,
    });
  };

  const saveOverride = (charId) => {
    if (!draftOverride) return;
    const nextOverrides = {
      ...farmingOverrides,
      [charId]: {
        targetLevel: Number(draftOverride.targetLevel) || 80,
        talents: {
          na: Math.min(10, Math.max(1, Number(draftOverride.na) || 1)),
          skill: Math.min(10, Math.max(1, Number(draftOverride.skill) || 1)),
          burst: Math.min(10, Math.max(1, Number(draftOverride.burst) || 1)),
        },
      },
    };
    onUpdatePrefs?.({ farmingOverrides: nextOverrides });
    setEditingOverrideId(null);
    setDraftOverride(null);
  };

  const clearOverride = (charId) => {
    const nextOverrides = { ...farmingOverrides };
    delete nextOverrides[charId];
    onUpdatePrefs?.({ farmingOverrides: nextOverrides });
    setEditingOverrideId(null);
    setDraftOverride(null);
  };

  const q = search.toLowerCase();
  const visibleCharPlans = useMemo(() => {
    const list = plan.characterPlans.filter((p) => {
      const ch = p.character;
      const c = p.costs;
      if (elementFilter !== "all" && ch.element !== elementFilter) return false;
      if (scheduleFilter === "today" && !c.talentBooks.availableToday) return false;
      if (scheduleFilter.includes("/") && c.talentBooks.days.join("/") !== scheduleFilter) return false;
      if (needFilter === "fieldBoss" && c.fieldBoss.count <= 0) return false;
      if (needFilter === "weeklyBoss" && c.weeklyBoss.count <= 0) return false;
      if (needFilter === "talentBooks" && (c.talentBooks.teachings + c.talentBooks.guide + c.talentBooks.philosophies) <= 0) return false;
      if (needFilter === "exp" && c.heroWit <= 0) return false;
      if (needFilter === "overridden" && !p.hasManualOverride) return false;
      if (q) {
        const hit =
          ch.name.toLowerCase().includes(q) ||
          c.talentBooks.series.toLowerCase().includes(q) ||
          c.fieldBoss.bossName.toLowerCase().includes(q) ||
          c.weeklyBoss.bossName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "resin-desc") return b.totalResin - a.totalResin || a.character.name.localeCompare(b.character.name);
      if (sortBy === "resin-asc") return a.totalResin - b.totalResin || a.character.name.localeCompare(b.character.name);
      if (sortBy === "mora-desc") return b.costs.totalMora - a.costs.totalMora || b.totalResin - a.totalResin;
      if (sortBy === "days-asc") return a.estimatedDays - b.estimatedDays || a.totalResin - b.totalResin;
      if (sortBy === "name-asc") return a.character.name.localeCompare(b.character.name);
      return 0;
    });
    return sorted;
  }, [plan.characterPlans, elementFilter, scheduleFilter, needFilter, q, sortBy]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Farming &amp; Resin Planner</h2>
          <p>
            Tracks your <strong>Owned Whitelisted characters</strong> up to recommended build targets (or your manual override targets), with Domain weekdays, rough Resin / day estimates, and a manual Completed list.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className="badge badge-whitelist">
            <Heart size={12} /> {plan.ownedWhitelistTotal} Owned Whitelisted ({plan.characterPlans.length} active)
          </span>
          {plan.unownedWhitelistedCount > 0 && (
            <span className="badge" title="Unowned Whitelisted characters are excluded so unowned units are not queued to level up.">
              {plan.unownedWhitelistedCount} Unowned Excluded
            </span>
          )}
          <span className="badge badge-gold" style={{ padding: "6px 11px" }}>
            <CalendarClock size={14} /> {plan.dailyResin} Resin/day · Cap {plan.resinCap}
          </span>
          <button className="btn btn-sm" onClick={() => broadcastGroupCollapse("farming", true)}>Expand All</button>
          <button className="btn btn-sm" onClick={() => broadcastGroupCollapse("farming", false)}>Collapse All</button>
        </div>
      </div>

      {/* Account Totals & Today's Resin Action Strip */}
      <CollapsibleCard
        id="farming-summary-today-v2"
        group="farming"
        defaultOpen={false}
        title={`Account Resin Overview & Domains (${selectedDay})`}
        subtitle={selectedDay === "Sun" ? "Sunday: Every Talent Book Domain is open." : `${plan.farmableToday.length} open on ${selectedDay} across ${plan.characterPlans.length} active Owned Whitelisted builds.`}
        icon={<CalendarClock size={16} color="var(--gold)" />}
        badge={
          <span
            className="badge badge-gold num"
            title={`Talents: ${plan.accountTotals.talentResin || 0} · Field Boss: ${plan.accountTotals.fieldBossResin || 0} · Weekly: ${plan.accountTotals.weeklyResin || 0} · Ley Lines: ${plan.accountTotals.leyLineResin || 0}`}
          >
            Total ~{plan.accountTotals.totalResin.toLocaleString()} Resin (~{plan.accountTotals.totalEstimatedDays}d)
          </span>
        }
        style={{ marginBottom: 14 }}
        headerRight={
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {ALL_DAYS.map((d) => (
              <button
                key={d}
                className={`btn-chip ${selectedDay === d ? "active" : ""}`}
                style={{ padding: "4px 9px", fontSize: 11.5 }}
                onClick={() => setSelectedDay(d)}
              >
                {d}
              </button>
            ))}
          </div>
        }
      >
        <div className="stat-strip stat-strip-4" style={{ marginBottom: 12 }}>
          <div
            className="stat-cell"
            title={`Talents: ${plan.accountTotals.talentResin || 0} · Field Boss: ${plan.accountTotals.fieldBossResin || 0} · Weekly: ${plan.accountTotals.weeklyResin || 0} · Ley Lines: ${plan.accountTotals.leyLineResin || 0}`}
          >
            <span>Total Est. Resin</span>
            <strong>{plan.accountTotals.totalResin.toLocaleString()}</strong>
          </div>
          <div className="stat-cell">
            <span>Est. Farming Time</span>
            <strong>~{plan.accountTotals.totalEstimatedDays} days</strong>
          </div>
          <div className="stat-cell">
            <span>Total Mora Needed</span>
            <strong>{plan.accountTotals.totalMora.toLocaleString()}</strong>
          </div>
          <div className="stat-cell">
            <span>Hero&apos;s Wit Needed</span>
            <strong>{plan.accountTotals.totalHeroWit.toLocaleString()}</strong>
          </div>
        </div>

        {plan.todayPlan?.length > 0 && (
          <div style={{ marginBottom: 12, padding: 10, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ fontSize: 12.5, color: "var(--gold)" }}>Spend Today&apos;s {plan.dailyResin} Resin ({selectedDay} Suggestion)</strong>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 7 }}>
              {plan.todayPlan.map((step, i) => (
                <span key={i} className="badge num" style={{ display: "inline-block", padding: "5px 9px", whiteSpace: "normal", flexShrink: 1, maxWidth: "100%", textAlign: "left", lineHeight: 1.4 }}>
                  <strong>{step.resin} Resin</strong> ({step.runs}× {step.type}): {step.title}
                </span>
              ))}
            </div>
          </div>
        )}

        {plan.farmableToday.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {plan.ownedWhitelistTotal === 0
              ? "No owned characters are currently on your Whitelist."
              : `No active Owned Whitelisted characters need Talent Books open on ${selectedDay}.`}
          </p>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {plan.farmableToday.map((p) => (
              <button
                key={p.character.id}
                className="char-chip-mini"
                style={{ padding: "5px 10px 5px 5px" }}
                onClick={() => onOpenChar(p.character, "mybuild")}
              >
                <img src={p.character.portraitUrl || p.character.game8IconUrl} alt={p.character.name} />
                <span style={{ fontWeight: 600 }}>{p.character.name}</span>
                <span className="badge badge-gold" style={{ fontSize: 11, padding: "1px 6px" }}>
                  {p.costs.talentBooks.series} ({p.costs.talentBooks.days.join("/")})
                </span>
              </button>
            ))}
          </div>
        )}
      </CollapsibleCard>

      {/* Upgrade Scope & View Switch */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {[
            ["both", "Ascension + Talents"],
            ["ascension", "Ascension Only"],
            ["talents", "Talents Only"],
          ].map(([sc, lbl]) => (
            <button
              key={sc}
              type="button"
              className={`btn-chip ${scope === sc ? "active" : ""}`}
              style={{ fontSize: 11.5, padding: "4px 10px" }}
              onClick={() => setScope(sc)}
            >
              {lbl}
            </button>
          ))}
        </div>
        <select
          className="select"
          style={{ fontSize: 12 }}
          value={targetPreset}
          onChange={(e) => setTargetPreset(e.target.value)}
          aria-label="Farming target level preset"
        >
          <option value="guide">Targets: Guide / Manual Overrides</option>
          <option value="lv90_999">Targets: Lv.90 + Talents 9/9/9</option>
          <option value="lv90_101010">Targets: Lv.90 + Talents 10/10/10</option>
        </select>
      </div>

      {/* View Switch */}
      <div className="chip-strip">
        <button className={`btn-chip ${viewMode === "characters" ? "active" : ""}`} onClick={() => setViewMode("characters")}>
          By Character ({visibleCharPlans.length}/{plan.characterPlans.length})
        </button>
        <button className={`btn-chip ${viewMode === "artifacts" ? "active" : ""}`} onClick={() => setViewMode("artifacts")}>
          <Layers size={13} style={{ verticalAlign: "text-bottom", marginRight: 4 }} />
          Artifacts 0–5★ ({artifactRows.length})
        </button>
        <button className={`btn-chip ${viewMode === "talent-books" ? "active" : ""}`} onClick={() => setViewMode("talent-books")}>
          <BookOpen size={13} style={{ verticalAlign: "text-bottom", marginRight: 4 }} />
          Talent Domains ({plan.talentBookGroups.length})
        </button>
        <button className={`btn-chip ${viewMode === "field-bosses" ? "active" : ""}`} onClick={() => setViewMode("field-bosses")}>
          40-Resin Bosses ({plan.fieldBossGroups.length})
        </button>
        <button className={`btn-chip ${viewMode === "weekly-bosses" ? "active" : ""}`} onClick={() => setViewMode("weekly-bosses")}>
          Weekly Bosses ({plan.weeklyBossGroups.length})
        </button>
        <button className={`btn-chip ${viewMode === "weapons" ? "active" : ""}`} onClick={() => setViewMode("weapons")}>
          <Sword size={13} style={{ verticalAlign: "text-bottom", marginRight: 4 }} />
          Weapons &lt;90 ({plan.weaponLevelGaps.length})
        </button>
        <button className={`btn-chip ${viewMode === "completed" ? "active" : ""}`} onClick={() => setViewMode("completed")}>
          <CheckCircle2 size={13} style={{ verticalAlign: "text-bottom", marginRight: 4 }} />
          Completed ({plan.completedWhitelist.length})
        </button>
      </div>

      {viewMode === "characters" && (() => {
        const extraFilterCount = [elementFilter, scheduleFilter, needFilter].filter((v) => v !== "all").length;
        const hasAny = Boolean(search) || extraFilterCount > 0;
        return (
          <>
            <div className="toolbar" style={{ marginBottom: 10 }}>
              <div style={{ position: "relative", flex: "1 1 200px", maxWidth: 260 }}>
                <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--text-muted)" }} />
                <input
                  className="input"
                  style={{ paddingLeft: 32, width: "100%" }}
                  placeholder="Search char, book, or boss..."
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setVisibleCount(30); }}
                />
              </div>

              <select className="select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="resin-desc">Sort: Highest Resin First</option>
                <option value="resin-asc">Sort: Lowest Resin First</option>
                <option value="mora-desc">Sort: Highest Mora Needed</option>
                <option value="days-asc">Sort: Fewest Days First</option>
                <option value="name-asc">Sort: Name (A → Z)</option>
              </select>

              <button
                className={`btn btn-sm ${showFilters || extraFilterCount > 0 ? "btn-primary" : ""}`}
                onClick={() => setShowFilters((s) => !s)}
              >
                <SlidersHorizontal size={13} /> Filters{extraFilterCount > 0 ? ` (${extraFilterCount})` : ""}
              </button>

              {hasAny && (
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    setSearch("");
                    setElementFilter("all");
                    setScheduleFilter("all");
                    setNeedFilter("all");
                    setVisibleCount(30);
                  }}
                >
                  Reset
                </button>
              )}
            </div>

            {showFilters && (
              <div className="filter-popover-panel">
                <div className="field">
                  <label>Element</label>
                  <select className="select" value={elementFilter} onChange={(e) => { setElementFilter(e.target.value); setVisibleCount(30); }}>
                    <option value="all">All Elements</option>
                    {["pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro"].map((el) => (
                      <option key={el} value={el}>{el.toUpperCase()}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Domain Days</label>
                  <select className="select" value={scheduleFilter} onChange={(e) => { setScheduleFilter(e.target.value); setVisibleCount(30); }}>
                    <option value="all">All Domain Days</option>
                    <option value="today">Open on {selectedDay} Only</option>
                    <option value="Mon/Thu/Sun">Mon / Thu / Sun</option>
                    <option value="Tue/Fri/Sun">Tue / Fri / Sun</option>
                    <option value="Wed/Sat/Sun">Wed / Sat / Sun</option>
                  </select>
                </div>
                <div className="field">
                  <label>Material Needs</label>
                  <select className="select" value={needFilter} onChange={(e) => { setNeedFilter(e.target.value); setVisibleCount(30); }}>
                    <option value="all">All Material Types</option>
                    <option value="talentBooks">Needs Talent Books</option>
                    <option value="fieldBoss">Needs 40-Resin Field Boss</option>
                    <option value="weeklyBoss">Needs Weekly Boss</option>
                    <option value="exp">Needs Character EXP / Ascend</option>
                    <option value="overridden">Manual Target Overrides Only</option>
                  </select>
                </div>
              </div>
            )}
          </>
        );
      })()}

      {viewMode === "characters" && (
        visibleCharPlans.length === 0 ? (
          <div className="card">
            <CompanionSticker
              message={
                plan.ownedWhitelistTotal === 0
                  ? "No owned characters are currently on your Whitelist. Mark characters Owned and Whitelist them to plan their farming."
                  : plan.characterPlans.length === 0
                  ? "All of your Owned Whitelisted characters are already in the Completed List!"
                  : "No active Owned Whitelisted characters match the selected filters."
              }
            />
          </div>
        ) : (
          <>
          <div className="grid-cards">
            {visibleCharPlans.slice(0, visibleCount).map((p) => {
              const c = p.costs;
              const totalBooks = c.talentBooks.teachings + c.talentBooks.guide + c.talentBooks.philosophies;
              const elNorm = normalizeElement(p.character.element);
              const isEditingOv = editingOverrideId === p.character.id;

              return (
                <div key={p.character.id} className={`char-card rarity-${p.character.rarity || 5} ${elNorm ? `el-border-${elNorm}` : ""}`}>
                  <CharSplashBackdrop character={p.character} />
                  <div className="char-head">
                    <img
                      src={p.character.portraitUrl || p.character.game8IconUrl}
                      alt={p.character.name}
                      className={`avatar rarity-${p.character.rarity || 5}`}
                      style={{ cursor: "pointer" }}
                      onClick={() => onOpenChar(p.character, "mybuild")}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <strong style={{ display: "inline-flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                          <ElementIcon element={p.character.element} size={13} />
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.character.name}</span>
                        </strong>
                        <span className="badge badge-gold num">
                          ~{p.totalResin} Resin ({p.estimatedDays}d)
                        </span>
                      </div>
                      <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
                        {p.currentLevel >= p.targetLevel
                          ? `Lv.${p.currentLevel} (${p.hasManualOverride ? "Manual" : "Rec"} ${p.targetLevel} ✓)`
                          : `Lv.${p.currentLevel} → ${p.hasManualOverride ? "Override" : "Rec"} Lv.${p.targetLevel}${p.targetPhase === 6 && p.targetLevel === 80 ? " (80/90)" : ""}`}
                        {" · Talents "}
                        {`${p.currentTalents.na}/${p.currentTalents.skill}/${p.currentTalents.burst} → ${Math.max(p.currentTalents.na, p.targetTalents.na)}/${Math.max(p.currentTalents.skill, p.targetTalents.skill)}/${Math.max(p.currentTalents.burst, p.targetTalents.burst)}`}
                      </div>
                    </div>
                  </div>

                  {/* Manual Target Override Editor */}
                  {isEditingOv && draftOverride && (
                    <div style={{ background: "var(--bg-elev)", border: "1px solid var(--border-gold)", borderRadius: 10, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong style={{ fontSize: 12, color: "var(--gold)" }}>Manual Farming Target Override</strong>
                        {p.hasManualOverride && (
                          <button className="btn btn-sm" style={{ padding: "2px 7px", fontSize: 11 }} onClick={() => clearOverride(p.character.id)}>
                            Reset Guide Default
                          </button>
                        )}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
                        <div className="field">
                          <label>Target Lv</label>
                          <select
                            className="select"
                            style={{ padding: "5px 6px", fontSize: 12 }}
                            value={draftOverride.targetLevel}
                            onChange={(e) => setDraftOverride({ ...draftOverride, targetLevel: Number(e.target.value) })}
                          >
                            {TARGET_LEVELS.map((lv) => <option key={lv} value={lv}>Lv.{lv}</option>)}
                          </select>
                        </div>
                        {[
                          ["na", "NA"],
                          ["skill", "Skill"],
                          ["burst", "Burst"],
                        ].map(([k, lbl]) => (
                          <div className="field" key={k}>
                            <label>{lbl}</label>
                            <select
                              className="select"
                              style={{ padding: "5px 6px", fontSize: 12 }}
                              value={draftOverride[k]}
                              onChange={(e) => setDraftOverride({ ...draftOverride, [k]: Number(e.target.value) })}
                            >
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <option key={v} value={v}>Lv.{v}</option>)}
                            </select>
                          </div>
                        ))}
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                        <button className="btn btn-sm" onClick={() => setEditingOverrideId(null)}>Cancel</button>
                        <button className="btn btn-sm btn-primary" onClick={() => saveOverride(p.character.id)}>Apply Override</button>
                      </div>
                    </div>
                  )}

                  {/* Differentiated Category Breakdown */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 7, fontSize: 12.5 }}>
                    <div className="stat-strip" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                      <div className="stat-cell">
                        <span>Est. Mora Needed</span>
                        <strong>{c.totalMora.toLocaleString()}</strong>
                      </div>
                      <div className="stat-cell">
                        <span>Hero&apos;s Wit Needed</span>
                        <strong>
                          {c.heroWit}
                          {c.heroWitInBag > 0 && <span className="muted" style={{ fontSize: 10.5, fontWeight: 500 }}> ({c.heroWitInBag} bag)</span>}
                        </strong>
                      </div>
                    </div>

                    {totalBooks > 0 && (
                      <div style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 8, padding: "7px 9px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                          <strong>Talent Books: {c.talentBooks.series}</strong>
                          <span className={`badge ${c.talentBooks.availableToday ? "badge-ready" : ""}`} style={{ fontSize: 11 }}>
                            {c.talentBooks.days.join(" / ") || "Schedule N/A"}
                          </span>
                        </div>
                        <div className="muted num" style={{ fontSize: 12, marginTop: 3 }}>
                          Teachings ×{c.talentBooks.teachings} · Guide ×{c.talentBooks.guide} · Philosophies ×{c.talentBooks.philosophies}
                          {" "}({c.talentBooks.domainRuns} runs · ~{c.talentBooks.resin} Resin)
                        </div>
                      </div>
                    )}

                    {(c.fieldBoss.count > 0 || c.fieldBoss.inBag > 0) && (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 8, padding: "7px 9px" }}>
                        <div style={{ minWidth: 0 }}>
                          <div><strong>40-Resin Boss:</strong> {c.fieldBoss.bossName}</div>
                          <div className="muted num" style={{ fontSize: 12 }}>
                            {c.fieldBoss.dropName} ×{c.fieldBoss.count} (~{c.fieldBoss.runs} runs · ~{c.fieldBoss.resin} Resin)
                            {c.fieldBoss.inBag > 0 && <span> · In bag: ×{c.fieldBoss.inBag}</span>}
                          </div>
                        </div>
                        {c.fieldBoss.bossId && (
                          <button className="btn btn-sm" onClick={() => onOpenBoss(c.fieldBoss.bossId)}>
                            <Swords size={12} /> Team
                          </button>
                        )}
                      </div>
                    )}

                    {(c.weeklyBoss.count > 0 || c.weeklyBoss.inBag > 0) && (
                      <div style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 8, padding: "7px 9px" }}>
                        <div><strong>Weekly Boss:</strong> {c.weeklyBoss.bossName}</div>
                        <div className="muted num" style={{ fontSize: 12 }}>
                          {c.weeklyBoss.dropName} ×{c.weeklyBoss.count} (~{c.weeklyBoss.runs} clears · ~{c.weeklyBoss.weeksGate} week lock)
                          {c.weeklyBoss.inBag > 0 && <span> · In bag: ×{c.weeklyBoss.inBag}</span>}
                        </div>
                      </div>
                    )}

                    {(c.gems?.some((g) => g.count > 0) || c.crowns > 0) && (
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", fontSize: 11 }}>
                        {(c.gems || []).filter((g) => g.count > 0).map((g) => (
                          <span key={g.name} className="badge num" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            {g.name} ×{g.count}
                          </span>
                        ))}
                        {c.crowns > 0 && (
                          <span className="badge badge-gold num" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            Crown ×{c.crowns}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="muted num" style={{ fontSize: 11.5 }}>
                      Open-World (0 Resin): {c.specialty.name} ×{c.specialty.count}
                      {c.specialty.inBag > 0 ? ` (${c.specialty.inBag} in bag)` : ""} · {c.common.name} (C×{c.common.counts.Common || 0} / U×{c.common.counts.Uncommon || 0} / R×{c.common.counts.Rare || 0})
                    </div>

                    {/* 0-5★ Artifact Progression Breakdown Strip */}
                    {(() => {
                      const artEval = artifactEvalMap.get(p.character.id);
                      if (!artEval) return null;
                      return (
                        <div
                          style={{
                            background: "var(--bg-elev)",
                            border: "1px solid var(--border)",
                            borderRadius: 9,
                            padding: "7px 9px",
                            cursor: "pointer",
                          }}
                          onClick={() => onOpenChar(p.character, "mybuild")}
                          title="Click to edit artifact set, main stats, or import GOOD artifacts"
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 11.5 }}>Artifact Rating</strong>
                            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                              <StarRating value={artEval.stars} size={12} />
                              <span className="badge num" style={{ fontSize: 10, padding: "1px 5px" }}>{artEval.tierLabel}</span>
                            </div>
                          </div>
                          <div className="muted num" style={{ fontSize: 10.5, marginTop: 3 }}>
                            Set {artEval.setStars}/1.5★ · Mains {artEval.mainStars}/1.5★ · Subs {artEval.subStars}/2.0★
                          </div>
                          <div style={{ fontSize: 10.5, color: "var(--gold)", marginTop: 2 }}>
                            {artEval.nextAction}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Card Actions: Override Target + Mark Completed */}
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: "auto", paddingTop: 4 }}>
                    <button className={`btn btn-sm ${p.hasManualOverride ? "badge-gold" : ""}`} onClick={() => openOverrideEditor(p)}>
                      <SlidersHorizontal size={12} /> {p.hasManualOverride ? "Target Overridden" : "Override Target"}
                    </button>
                    <button
                      className="btn btn-sm badge-ready"
                      style={{ marginLeft: "auto" }}
                      onClick={() => markCompleted(p.character.id)}
                      title="Manually override farming suggestion and move character to Completed List"
                    >
                      <CheckCircle2 size={12} /> Mark Completed
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {visibleCharPlans.length > visibleCount && (
            <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => setVisibleCount((v) => v + 30)}>
                Showing {visibleCount} of {visibleCharPlans.length} — Load 30 More
              </button>
              <button className="btn" onClick={() => setVisibleCount(visibleCharPlans.length)}>
                Show All ({visibleCharPlans.length})
              </button>
            </div>
          )}
          </>
        )
      )}

      {viewMode === "artifacts" && (
        <div>
          <div className="toolbar" style={{ marginBottom: 10 }}>
            <div style={{ position: "relative", flex: "1 1 200px", maxWidth: 260 }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--text-muted)" }} />
              <input
                className="input"
                style={{ paddingLeft: 32, width: "100%" }}
                placeholder="Search char, set, or domain..."
                value={artifactSearch}
                onChange={(e) => setArtifactSearch(e.target.value)}
              />
            </div>

            <select className="select" value={artifactSort} onChange={(e) => setArtifactSort(e.target.value)}>
              <option value="stars-asc">Sort: Lowest ★ (Farm First)</option>
              <option value="stars-desc">Sort: Highest ★ First</option>
              <option value="name-asc">Sort: Name (A → Z)</option>
            </select>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={artifactAllOwned}
                onChange={(e) => setArtifactAllOwned(e.target.checked)}
              />
              Show All Owned (incl. non-Whitelisted)
            </label>

            <span className="badge badge-gold num" style={{ marginLeft: "auto" }}>
              Avg {(artifactRows.length ? (artifactRows.reduce((s, r) => s + r.artEval.stars, 0) / artifactRows.length).toFixed(1) : "0.0")}★ / 5
            </span>
          </div>

          <div className="chip-strip">
            {[
              ["all", "All"],
              ["low", "< 2.0★ Starter"],
              ["mid", "2.0–3.4★ In Progress"],
              ["strong", "3.5–4.4★ Strong"],
              ["minmax", "4.5★+ Min-Maxed"],
            ].map(([tk, lbl]) => (
              <button
                key={tk}
                className={`btn-chip ${artifactTierFilter === tk ? "active" : ""}`}
                onClick={() => setArtifactTierFilter(tk)}
              >
                {lbl} ({artifactTierCounts[tk] ?? 0})
              </button>
            ))}
          </div>

          {filteredArtifactRows.length === 0 ? (
            <div className="card">
              <CompanionSticker
                compact
                message={
                  artifactRows.length === 0
                    ? "Mark characters as Owned (or enable 'Show All Owned') to track their 0–5★ Artifact Progression."
                    : "No owned characters match this artifact rating filter."
                }
              />
            </div>
          ) : (
            <div className="grid-cards">
              {filteredArtifactRows.map(({ character: ch, isWhitelisted, artEval }) => {
                const elNorm = normalizeElement(ch.element);
                return (
                  <div
                    key={ch.id}
                    className={`char-card rarity-${ch.rarity || 5} ${elNorm ? `el-border-${elNorm}` : ""}`}
                    style={{ cursor: "pointer" }}
                    onClick={() => onOpenChar(ch, "mybuild")}
                  >
                    <CharSplashBackdrop character={ch} />
                    <div className="char-head">
                      <img src={ch.portraitUrl || ch.game8IconUrl} alt={ch.name} className={`avatar rarity-${ch.rarity || 5}`} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <strong style={{ display: "inline-flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                            <ElementIcon element={ch.element} size={13} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ch.name}</span>
                          </strong>
                          <StarRating value={artEval.stars} size={13} />
                        </div>
                        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap", marginTop: 3 }}>
                          <span className={`badge ${artEval.stars >= 3.5 ? "badge-ready" : artEval.stars >= 2.0 ? "badge-usable" : "badge-underbuilt"}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            {artEval.tierLabel}
                          </span>
                          {isWhitelisted && <span className="badge badge-whitelist" style={{ fontSize: 10, padding: "1px 5px" }}>WL</span>}
                          <span className="muted" style={{ fontSize: 11 }}>
                            {artEval.subSource === "good" ? `GOOD ${artEval.pieceCount}/5 (${artEval.avgRv}% RV)` : artEval.subSource === "sheet" ? "Sheet Stats" : "No Stats"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Set / Mains / Substats 3-Pillar Progress */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
                      {[
                        ["Set Fit", artEval.setStars, 1.5],
                        ["Main Stats", artEval.mainStars, 1.5],
                        ["Substats", artEval.subStars, 2.0],
                      ].map(([lbl, got, cap]) => {
                        const pct = Math.min(100, Math.round((got / cap) * 100));
                        return (
                          <div key={lbl} style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 8, padding: "5px 6px", minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 3, fontSize: 10, flexWrap: "wrap" }}>
                              <span className="muted">{lbl}</span>
                              <strong className="num" style={{ whiteSpace: "nowrap" }}>{got}/{cap}★</strong>
                            </div>
                            <div className="score-bar-track" style={{ marginTop: 4, height: 4 }}>
                              <div
                                className="score-bar-fill"
                                style={{
                                  width: `${pct}%`,
                                  background: pct >= 85 ? "var(--green)" : pct >= 55 ? "#38bdf8" : "var(--amber)",
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 11.5 }} className="muted">
                      <div>Equipped: <strong style={{ color: "var(--text-soft)" }}>{artEval.equippedSetName}</strong></div>
                      <div>Target: <strong style={{ color: "var(--gold)" }}>{artEval.recommendedSetName}</strong></div>
                    </div>

                    {artEval.pieceGrades.length > 0 && (
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {artEval.pieceGrades.map((pg, idx) => (
                          <span
                            key={`${pg.slotKey}-${idx}`}
                            className={`badge num ${pg.grade === "SS" || pg.grade === "S" ? "badge-gold" : pg.grade === "A" ? "badge-ready" : "badge-underbuilt"}`}
                            style={{ fontSize: 10, padding: "1px 5px" }}
                          >
                            {pg.slotKey.slice(0, 3).toUpperCase()} {pg.grade} ({pg.rvPct}%)
                          </span>
                        ))}
                      </div>
                    )}

                    <div style={{ fontSize: 11, color: "var(--gold)", marginTop: "auto" }}>
                      <strong>Next Upgrade:</strong> {artEval.nextAction}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {viewMode === "completed" && (
        plan.completedWhitelist.length === 0 ? (
          <div className="card">
            <CompanionSticker
              compact
              message="No characters are in the Completed List yet. Use 'Mark Completed' on any card or finish raising an Owned Whitelisted character to target."
            />
          </div>
        ) : (
          <div className="grid-cards">
            {plan.completedWhitelist.map((p) => {
              const elNorm = normalizeElement(p.character.element);
              return (
                <div key={p.character.id} className={`char-card rarity-${p.character.rarity || 5} ${elNorm ? `el-border-${elNorm}` : ""}`}>
                  <CharSplashBackdrop character={p.character} />
                  <div className="char-head">
                    <img
                      src={p.character.portraitUrl || p.character.game8IconUrl}
                      alt={p.character.name}
                      className={`avatar rarity-${p.character.rarity || 5}`}
                      style={{ cursor: "pointer" }}
                      onClick={() => onOpenChar(p.character, "mybuild")}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <strong style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <ElementIcon element={p.character.element} size={13} />
                          <span>{p.character.name}</span>
                        </strong>
                        <span className={`badge ${p.manualCompleted ? "badge-gold" : "badge-ready"}`}>
                          {p.manualCompleted ? "Manual Override ✓" : "Target Reached ✓"}
                        </span>
                      </div>
                      <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
                        Current Lv.{p.currentLevel} · Talents {p.currentTalents.na}/{p.currentTalents.skill}/{p.currentTalents.burst}
                      </div>
                    </div>
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {p.manualCompleted
                      ? "Manually marked completed (0 Resin scheduled)."
                      : `Met ${p.hasManualOverride ? "manual override" : "guide"} goal (Lv.${p.targetLevel}, Talents ${p.targetTalents.na}/${p.targetTalents.skill}/${p.targetTalents.burst}).`}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: "auto" }}>
                    {p.manualCompleted && (
                      <button className="btn btn-sm" onClick={() => restoreToPlan(p.character.id)}>
                        <RotateCcw size={12} /> Restore to Plan
                      </button>
                    )}
                    {p.hasManualOverride && (
                      <button className="btn btn-sm" onClick={() => clearOverride(p.character.id)}>
                        Reset Guide Target
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {viewMode === "field-bosses" && (
        <div className="grid-cards">
          {plan.fieldBossGroups.map((g) => (
            <div key={g.bossName} className="char-card">
              <div className="char-head">
                {g.imageUrl && <img src={g.imageUrl} alt={g.bossName} className="avatar" />}
                <div style={{ flex: 1 }}>
                  <strong>{g.bossName}</strong>
                  <div className="muted num" style={{ fontSize: 12.5 }}>
                    {g.dropName} · Total needed ×{g.totalCount} (~{g.totalResin} Resin)
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {g.characters.map((ch) => (
                  <span key={ch.id} className="badge num">
                    {ch.name} ×{ch.count}
                  </span>
                ))}
              </div>
              {g.bossId && (
                <button className="btn btn-sm btn-primary" style={{ marginTop: "auto" }} onClick={() => onOpenBoss(g.bossId)}>
                  <Swords size={13} /> Pick Best Team for {g.bossName}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {viewMode === "weekly-bosses" && (
        <div className="grid-cards">
          {plan.weeklyBossGroups.map((g) => (
            <div key={g.dropName} className="char-card">
              <div className="char-head">
                {(g.imageUrl || g.dropImageUrl) && (
                  <img
                    src={g.imageUrl || g.dropImageUrl}
                    alt={g.bossName}
                    className="avatar"
                    style={{ objectFit: g.imageUrl && g.imageUrl !== g.dropImageUrl ? "cover" : "contain", padding: g.imageUrl === g.dropImageUrl ? 4 : 0 }}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{g.bossName}</strong>
                  <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
                    Drop: <strong>{g.dropName}</strong> · ×{g.totalCount} (~{g.totalResin} discounted Resin)
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {g.characters.map((ch) => (
                  <span key={ch.id} className="badge badge-gold num">
                    {ch.name} ×{ch.count}
                  </span>
                ))}
              </div>
              {g.bossId && (
                <button className="btn btn-sm btn-primary" style={{ marginTop: "auto" }} onClick={() => onOpenBoss(g.bossId)}>
                  <Swords size={13} /> Pick Best Team for {g.bossName}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {viewMode === "talent-books" && (
        plan.talentBookGroups.length === 0 ? (
          <div className="card">
            <CompanionSticker compact message="No Talent Books remaining for your active Owned Whitelisted characters." />
          </div>
        ) : (
          <div className="grid-cards">
            {plan.talentBookGroups.map((tg) => (
              <div key={tg.series} className="char-card">
                <div className="char-head">
                  {tg.imageUrl && <img src={tg.imageUrl} alt={tg.series} className="avatar" style={{ objectFit: "contain", padding: 4 }} />}
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <strong>{tg.series}</strong>
                      <span className={`badge ${tg.availableToday ? "badge-ready" : ""}`} style={{ fontSize: 11 }}>
                        {tg.availableToday ? `Open ${selectedDay} ✓` : tg.days.join(" / ") || "Schedule N/A"}
                      </span>
                    </div>
                    <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
                      Teachings ×{tg.teachings} · Guide ×{tg.guide} · Philosophies ×{tg.philosophies} · ~{tg.totalResin} Resin ({tg.domainRuns} runs)
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {tg.characters.map((ch) => (
                    <button
                      key={ch.id}
                      className="btn btn-sm"
                      style={{ padding: "3px 8px", fontSize: 11.5 }}
                      onClick={() => gameData.characters?.[ch.id] && onOpenChar(gameData.characters[ch.id], "mybuild")}
                    >
                      {ch.name} (~{ch.resin} Resin)
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {viewMode === "weapons" && (
        plan.weaponLevelGaps.length === 0 ? (
          <div className="card">
            <CompanionSticker compact message="All equipped weapons on your active Owned Whitelisted characters are already Lv.90!" />
          </div>
        ) : (
          <div className="grid-cards">
            {plan.weaponLevelGaps.map((wg) => (
              <div key={`${wg.character.id}-${wg.weapon.id}`} className={`char-card rarity-${wg.weapon.rarity || 4}`}>
                <CharSplashBackdrop character={wg.character} />
                <div className="char-head">
                  {(wg.weapon.imageUrl || wg.weapon.game8ImageUrl) && (
                    <img src={wg.weapon.imageUrl || wg.weapon.game8ImageUrl} alt={wg.weapon.name} className={`avatar rarity-${wg.weapon.rarity || 4}`} style={{ objectFit: "contain", padding: 4 }} />
                  )}
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <strong>{wg.weapon.name}</strong>
                      <span className="badge badge-underbuilt num">Lv.{wg.currentLevel} → 90</span>
                    </div>
                    <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
                      Equipped on <strong>{wg.character.name}</strong> · {wg.weapon.rarity}★ {wg.weapon.type?.toUpperCase()}
                    </div>
                  </div>
                </div>
                <button className="btn btn-sm" style={{ marginTop: "auto" }} onClick={() => onOpenChar(wg.character, "mybuild")}>
                  Update Weapon Level
                </button>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
