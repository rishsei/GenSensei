import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search, Shield, AlertTriangle, CheckCircle2, Sparkles, Trophy,
  Heart, Layers, ArrowRightLeft, ChevronsUpDown, Plus, Trash2, Users, Flame, Wrench, Share2, Info, X
} from "lucide-react";
import { analyzeEncounter, analyzeImaginariumTheater } from "../engine/teamMatcher.js";
import {
  findArtifactSwaps,
  applyArtifactSwapToProfile,
  solveMultiTeamLoadouts,
} from "../engine/artifactOptimizer.js";
import { ElementIcon, CompanionSticker, CollapsibleCard, ModalPortal, broadcastGroupCollapse, normalizeElement } from "./CelestiaDecor.jsx";
import { CuratedBossDossier, ComboSequence } from "./GuideBlocks.jsx";
import { formatGoodStatKey, formatRoleLabel, formatSourceLabel } from "../utils/formatters.js";

function normalizeBossSlug(str) {
  return String(str || "")
    .replace(/\s+x\d+$/i, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function findMatchingBossForEnemy(enemyName, gameData) {
  const cleanKey = normalizeBossSlug(enemyName);
  if (!cleanKey || !gameData?.bosses) return null;
  const list = Object.values(gameData.bosses);
  return (
    list.find((b) => normalizeBossSlug(b.name) === cleanKey || normalizeBossSlug(b.id) === cleanKey) ||
    (cleanKey.length >= 6
      ? list.find((b) => {
          const bk = normalizeBossSlug(b.name);
          return bk.length >= 6 && (bk.includes(cleanKey) || cleanKey.includes(bk));
        })
      : null)
  );
}

function TeamSlotsGrid({ members, onOpenChar }) {
  return (
    <div className="team-row">
      {members.map((m) => {
        const ch = m.character;
        const slotCls = !m.isOwned
          ? "missing"
          : m.eval.status === "Ready" || m.eval.status === "Usable"
          ? "ready"
          : "underbuilt";
        const elNorm = normalizeElement(ch?.element);
        return (
          <div
            key={m.characterId}
            className={`team-slot ${slotCls} ${elNorm ? `el-border-${elNorm}` : ""}`}
            onClick={() => ch && onOpenChar(ch, m.isOwned ? "mybuild" : "guide")}
          >
            <img
              src={ch?.portraitUrl || ch?.game8IconUrl}
              alt={ch?.name}
              style={{ width: 42, height: 42, borderRadius: 8, objectFit: "cover" }}
            />
            <div style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.2, display: "flex", alignItems: "center", gap: 4, justifyContent: "center" }}>
              <ElementIcon element={ch?.element} size={13} />
              <span>{ch?.name || m.characterId}</span>
            </div>
            <div style={{ fontSize: 10 }} className="muted">{formatRoleLabel(m.role)}</div>
            <div style={{ display: "flex", gap: 3, flexWrap: "wrap", justifyContent: "center" }}>
              {m.isOwned ? (
                <span className={`badge badge-${m.eval.status.toLowerCase()}`} style={{ fontSize: 10, padding: "1px 5px" }}>
                  {m.eval.status} {m.eval.score}%
                </span>
              ) : (
                <span className="badge badge-blacklist" style={{ fontSize: 10, padding: "1px 5px" }}>Missing</span>
              )}
              {m.isWhitelisted && <span className="badge badge-whitelist" style={{ fontSize: 10, padding: "1px 4px" }}>★</span>}
              {m.isWishlisted && <span className="badge badge-wishlist" style={{ fontSize: 10, padding: "1px 4px" }}>Wish</span>}
              {m.isBlacklisted && <span className="badge badge-blacklist" style={{ fontSize: 10, padding: "1px 4px" }}>BL</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function EncounterAdvisor({ gameData, userProfile, initialSelectedId, onOpenChar, onOpenInSandbox, onShareTeam, onApplySwap, onUpdateSavedTeams }) {
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState("ready"); // ready | counter
  const [swapPreviewTeamKey, setSwapPreviewTeamKey] = useState(null);
  const [comboPreviewTeamKey, setComboPreviewTeamKey] = useState(null);
  const [multiPairAllocIdx, setMultiPairAllocIdx] = useState(null);
  const [inspectingEnemy, setInspectingEnemy] = useState(null);
  const [customTeamName, setCustomTeamName] = useState("");
  const [customSlots, setCustomSlots] = useState(["", "", "", ""]);
  const analysisPaneRef = useRef(null);

  const savedTeams = userProfile.savedTeams || [];
  const allCharactersList = useMemo(
    () => Object.values(gameData?.characters || {}).sort((a, b) => a.name.localeCompare(b.name)),
    [gameData]
  );

  const allEncounters = useMemo(() => {
    const endgameList = (gameData?.endgame || []).map((eg) => ({
      ...eg,
      categoryLabel: eg.mode || "Endgame",
    }));
    const bossList = Object.values(gameData?.bosses || {}).map((b) => ({
      ...b,
      categoryLabel: b.type || "Boss",
    }));
    return [...endgameList, ...bossList];
  }, [gameData]);

  const filteredEncounters = useMemo(() => {
    return allEncounters.filter((enc) => {
      if (category === "endgame" && !enc.isEndgame) return false;
      if (category === "weekly" && enc.type !== "Weekly Boss") return false;
      if (category === "field" && enc.type !== "Field Boss") return false;
      if (search && !`${enc.name} ${enc.aliases || ""}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [allEncounters, category, search]);

  const [selectedId, setSelectedId] = useState(() => initialSelectedId || allEncounters[0]?.id || "");

  useEffect(() => {
    if (initialSelectedId) setSelectedId(initialSelectedId);
  }, [initialSelectedId]);

  const selected = allEncounters.find((e) => e.id === selectedId) || filteredEncounters[0] || null;

  const analysis = useMemo(
    () => analyzeEncounter(gameData, userProfile, selected, { sortMode }),
    [gameData, userProfile, selected, sortMode]
  );

  const itAnalysis = useMemo(
    () => analyzeImaginariumTheater(gameData, userProfile, selected),
    [gameData, userProfile, selected]
  );

  const activeMultiPairs =
    analysis.multiTeamSets?.length > 0 ? analysis.multiTeamSets : analysis.theoreticalMultiTeamSets || [];

  const multiTeamCheck = useMemo(() => {
    if (multiPairAllocIdx === null) return null;
    const pair = activeMultiPairs[multiPairAllocIdx];
    if (!pair) return null;
    return solveMultiTeamLoadouts({ teamSets: pair.teams, gameData, userProfile });
  }, [multiPairAllocIdx, activeMultiPairs, gameData, userProfile]);

  useEffect(() => {
    setMultiPairAllocIdx(null);
    setSwapPreviewTeamKey(null);
    setComboPreviewTeamKey(null);
  }, [selected?.id]);

  useEffect(() => {
    if (!inspectingEnemy) return;
    const onKey = (e) => {
      if (e.key === "Escape") setInspectingEnemy(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspectingEnemy]);

  const handleSaveCustomTeam = () => {
    if (!onUpdateSavedTeams) return;
    const members = [...new Set(customSlots.filter(Boolean))];
    if (members.length < 2) return;
    const label = customTeamName.trim() || `Custom Preset ${savedTeams.length + 1}`;
    const next = [
      ...savedTeams,
      {
        id: `custom-${Date.now()}`,
        name: label,
        members,
        archetype: "Custom Preset",
      },
    ];
    onUpdateSavedTeams(next);
    setCustomTeamName("");
    setCustomSlots(["", "", "", ""]);
  };

  const handleDeleteCustomTeam = (id) => {
    if (!onUpdateSavedTeams) return;
    onUpdateSavedTeams(savedTeams.filter((t) => t.id !== id));
  };

  const teamSwapSuggestions = useMemo(() => {
    if (!swapPreviewTeamKey) return [];
    const team = analysis.availableTeams.find((t) => t.key === swapPreviewTeamKey);
    if (!team) return [];
    const memberIds = team.members.map((m) => m.characterId);
    const out = [];
    for (const m of team.members) {
      const res = findArtifactSwaps({
        targetCharId: m.characterId,
        gameData,
        userProfile,
        teamMemberIds: memberIds,
        includeEquippedSwaps: true,
        limit: 2,
      });
      if (res.supported && res.swaps.length > 0) {
        out.push({ character: m.character, swap: res.swaps[0] });
      }
    }
    return out;
  }, [swapPreviewTeamKey, analysis.availableTeams, gameData, userProfile]);

  const ownedCount = Object.values(userProfile.ownedCharacters || {}).filter((c) => c.owned).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Boss &amp; Endgame Encounter Advisor</h2>
          <p>
            Pick any Boss or Endgame stage to see your best available teams, Imaginarium Theater eligibility, custom squads, and modeled rotation DPS (backed by Game8 &amp; KeqingMains data).
          </p>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <button className="btn btn-sm" onClick={() => broadcastGroupCollapse("advisor", true)}>
            <ChevronsUpDown size={12} /> Expand All
          </button>
          <button className="btn btn-sm" onClick={() => broadcastGroupCollapse("advisor", false)}>
            Collapse All
          </button>
          {ownedCount < 4 && (
            <div className="badge badge-underbuilt" style={{ padding: "8px 12px", fontSize: 12, whiteSpace: "normal", flexShrink: 1 }}>
              You have {ownedCount} owned characters marked. Add at least 4 in "My Roster &amp; Builds" for Available Teams.
            </div>
          )}
        </div>
      </div>

      <div className="split-layout">
        {/* Left Encounter Selector */}
        <div className="card" style={{ padding: 12 }}>
          <div style={{ position: "relative", marginBottom: 10 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--text-muted)" }} />
            <input
              className="input"
              style={{ width: "100%", paddingLeft: 30 }}
              placeholder="Search boss or stage..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {[
              ["all", "All"],
              ["endgame", "Endgame"],
              ["weekly", "Weekly Bosses"],
              ["field", "Field Bosses"],
            ].map(([id, lbl]) => (
              <button
                key={id}
                className={`btn-chip ${category === id ? "active" : ""}`}
                onClick={() => setCategory(id)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="encounter-list">
            {filteredEncounters.map((enc) => {
              const thumb = enc.imageUrl || enc.images?.[0]?.imageUrl;
              return (
                <button
                  key={enc.id}
                  className={`encounter-item ${selected?.id === enc.id ? "active" : ""}`}
                  onClick={() => {
                    setSelectedId(enc.id);
                    if (typeof window !== "undefined" && window.innerWidth <= 980) {
                      setTimeout(() => analysisPaneRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
                    }
                  }}
                >
                  {thumb ? (
                    <img src={thumb} alt={enc.name} style={{ width: 40, height: 40, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                  ) : (
                    <div style={{ width: 40, height: 40, borderRadius: 8, background: "var(--bg-elev)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Shield size={16} />
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {enc.name}
                    </div>
                    <div className="muted" style={{ fontSize: 11 }}>{enc.categoryLabel}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Encounter Analysis */}
        {selected && (
          <div ref={analysisPaneRef} style={{ display: "flex", flexDirection: "column", gap: 16, scrollMarginTop: 64 }}>
            <div className="mobile-back-encounters">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => document.querySelector(".split-layout")?.scrollIntoView({ behavior: "smooth", block: "start" })}
              >
                ↑ Choose Boss / Stage
              </button>
            </div>
            {/* Encounter Header Card */}
            <div className="card encounter-hero-card">
              {(selected.imageUrl || selected.images?.[0]?.imageUrl) && (
                <img
                  src={selected.imageUrl || selected.images?.[0]?.imageUrl}
                  alt=""
                  className="encounter-hero-watermark"
                />
              )}
              <div style={{ position: "relative", zIndex: 1, display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap" }}>
                {(selected.imageUrl || selected.images?.[0]?.imageUrl) && (
                  <img
                    src={selected.imageUrl || selected.images?.[0]?.imageUrl}
                    alt={selected.name}
                    style={{ width: 76, height: 76, borderRadius: 12, objectFit: "cover", border: "1px solid var(--border)" }}
                  />
                )}
                <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h3 style={{ margin: 0 }}>{selected.name}</h3>
                    <span className={`badge ${selected.isEndgame ? "badge-gold" : "badge-whitelist"}`}>
                      {selected.isEndgame ? "Endgame (Pure Meta Scoring)" : `Non-Endgame (+${userProfile.preferences?.nonEndgameWhitelistBonus ?? 12} Whitelist Bonus)`}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {selected.location && <span>Location: {selected.location} · </span>}
                    {selected.resin && <span>Resin: {selected.resin} · </span>}
                    {selected.cycle && <span>Cycle: {selected.cycle} · </span>}
                    {selected.url && <a href={selected.url} target="_blank" rel="noreferrer">View on Game8</a>}
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    {(selected.immuneElements || []).map((el) => (
                      <span key={el} className="badge badge-blacklist" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <ElementIcon element={el} size={12} /> Immune: {el.toUpperCase()}
                      </span>
                    ))}
                    {(selected.mechanics?.requiredAnyElements || []).length > 0 && (
                      <span className="badge badge-underbuilt" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        {selected.mechanics.requiredAnyElements.map((e) => (
                          <ElementIcon key={e} element={e} size={12} />
                        ))}
                        <span>Counter Required: {selected.mechanics.requiredAnyElements.map((e) => e.toUpperCase()).join(" / ")}</span>
                      </span>
                    )}
                    {selected.mechanics?.needsShielder && <span className="badge badge-gold">Shielder Favored</span>}
                    {selected.mechanics?.needsHealer && <span className="badge badge-gold">Healer Favored</span>}
                    {selected.mechanics?.needsBowOrRanged && <span className="badge badge-gold">Bow / Ranged Needed</span>}
                    {selected.mechanics?.needsNightsoul && <span className="badge badge-gold">Nightsoul Favored</span>}
                    {selected.mechanics?.needsLunar && <span className="badge badge-gold">Lunar Favored</span>}
                    {(selected.recommendedElements || []).map((el) => (
                      <span key={el} className="badge badge-ready" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <ElementIcon element={el} size={12} /> Favors: {el.toUpperCase()}
                      </span>
                    ))}
                    {(selected.elementRequirements || []).map((el) => (
                      <span key={el} className="badge badge-gold" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <ElementIcon element={el} size={12} /> Required: {el}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {(selected.leyLineDisorder || selected.blessing) && (
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5 }}>
                  {(selected.curatedGuide?.disorder?.firstHalf || selected.curatedGuide?.disorder?.secondHalf) ? (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 8 }}>
                      {selected.curatedGuide.disorder.firstHalf && (
                        <div className="tactic-card">
                          <div className="tactic-title">First Half Disorder</div>
                          <div className="tactic-body">{selected.curatedGuide.disorder.firstHalf}</div>
                        </div>
                      )}
                      {selected.curatedGuide.disorder.secondHalf && (
                        <div className="tactic-card">
                          <div className="tactic-title">Second Half Disorder</div>
                          <div className="tactic-body">{selected.curatedGuide.disorder.secondHalf}</div>
                        </div>
                      )}
                    </div>
                  ) : selected.leyLineDisorder ? (
                    <div className="tactic-card">
                      <div className="tactic-title">Ley Line Disorder</div>
                      <div className="tactic-body">{selected.curatedGuide?.disorder?.general || selected.leyLineDisorder}</div>
                    </div>
                  ) : null}
                  {selected.blessing && (
                    <div className="tactic-card">
                      <div className="tactic-title">Moon Blessing / Stage Buff</div>
                      <div className="tactic-body">{selected.curatedGuide?.blessing || selected.blessing}</div>
                    </div>
                  )}
                </div>
              )}

              {selected.curatedGuide?.resProfile?.length > 0 && (
                <div className="res-meter-grid" style={{ marginTop: 10 }}>
                  {selected.curatedGuide.resProfile.map((r) => (
                    <div key={r.element} className={`res-meter-chip res-tone-${r.tone}`}>
                      <span className="res-el">{r.element}</span>
                      <strong className="num">{r.display}</strong>
                    </div>
                  ))}
                </div>
              )}

              {selected.chambers?.length > 0 && (() => {
                const floorMatch = String(selected.id || "").match(/floor-(\d+)/i);
                const floorPrefix = floorMatch ? `${floorMatch[1]}-` : "";
                return (
                  <div style={{ marginTop: 12 }}>
                    <div className="muted" style={{ fontSize: 11.5, marginBottom: 6 }}>
                      Chamber Enemies (click any boss or enemy for weakness, mechanics &amp; counter tactics):
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(220px, 100%), 1fr))", gap: 8 }}>
                      {selected.chambers.map((chm, idx) => {
                        const chamberTag = floorPrefix ? `${floorPrefix}${Math.floor(idx / 2) + 1} · ${chm.half}` : chm.half;
                        return (
                          <div key={idx} style={{ background: "var(--bg-elev)", padding: 8, borderRadius: 8, fontSize: 12, border: "1px solid var(--border)" }}>
                            <strong style={{ color: "var(--gold)" }}>{chamberTag}</strong>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                              {chm.enemies.map((en, j) => {
                                const bossMatch = findMatchingBossForEnemy(en.name, gameData);
                                return (
                                  <button
                                    key={j}
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() =>
                                      setInspectingEnemy({
                                        name: en.name,
                                        imageUrl: en.imageUrl || bossMatch?.imageUrl,
                                        stageLabel: chamberTag,
                                        halfKey: chm.half,
                                        boss: bossMatch,
                                      })
                                    }
                                    title={bossMatch ? `View mechanics & counter tactics for ${bossMatch.name}` : `View stage counters for ${en.name}`}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 6,
                                      padding: "4px 8px",
                                      fontSize: 11.5,
                                      borderColor: bossMatch ? "var(--border-gold)" : "var(--border)",
                                    }}
                                  >
                                    {(en.imageUrl || bossMatch?.imageUrl) && (
                                      <img
                                        src={en.imageUrl || bossMatch?.imageUrl}
                                        alt=""
                                        style={{ width: 22, height: 22, borderRadius: 4, objectFit: "cover" }}
                                      />
                                    )}
                                    <span>{en.name}</span>
                                    <Info size={12} color={bossMatch ? "var(--gold)" : "var(--text-muted)"} />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {selected.isEndgame && selected.bossEnemies?.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div className="muted" style={{ fontSize: 11.5, marginBottom: 6 }}>
                    Featured Stage Bosses (click any boss for weakness, mechanics &amp; counter tactics):
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {selected.bossEnemies.map((be, idx) => {
                      const bName = be?.name || String(be);
                      const bossMatch = findMatchingBossForEnemy(bName, gameData);
                      const stageKey = selected.stageMechanics?.[`Stage ${idx + 1}`] ? `Stage ${idx + 1}` : null;
                      return (
                        <button
                          key={`${bName}-${idx}`}
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setInspectingEnemy({
                              name: bName,
                              imageUrl: be?.imageUrl || bossMatch?.imageUrl,
                              stageLabel: stageKey || `${selected.mode || "Stage"} Boss`,
                              stageKey,
                              boss: bossMatch,
                            })
                          }
                          title={bossMatch ? `View mechanics & counter tactics for ${bossMatch.name}` : `View enemy info for ${bName}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                            padding: "5px 10px",
                            fontSize: 12,
                            borderColor: bossMatch ? "var(--border-gold)" : "var(--border)",
                          }}
                        >
                          {(be?.imageUrl || bossMatch?.imageUrl) && (
                            <img
                              src={be?.imageUrl || bossMatch?.imageUrl}
                              alt=""
                              style={{ width: 24, height: 24, borderRadius: 5, objectFit: "cover" }}
                            />
                          )}
                          <span style={{ fontWeight: 600 }}>
                            {stageKey ? `${stageKey}: ` : ""}
                            {bName}
                          </span>
                          <Info size={13} color={bossMatch ? "var(--gold)" : "var(--text-muted)"} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!selected.isEndgame && (selected.curatedGuide?.tactics?.length > 0 || selected.curatedGuide?.bring?.length > 0) && (
                <details style={{ marginTop: 10, fontSize: 13 }}>
                  <summary style={{ cursor: "pointer", color: "var(--gold)", fontWeight: 600 }}>
                    Curated Boss Mechanics &amp; Counter Tactics ({selected.curatedGuide.tactics?.length || 0})
                  </summary>
                  <CuratedBossDossier boss={selected} compact />
                </details>
              )}
            </div>

            {/* Imaginarium Theater Lv.70+ Element Eligibility Simulator */}
            {itAnalysis && (
              <CollapsibleCard
                id="advisor-it-eligibility"
                group="advisor"
                title="Imaginarium Theater Lv.70+ Roster Eligibility"
                subtitle={`Required elements: ${itAnalysis.requiredElements.map((e) => e.toUpperCase()).join(" · ")}`}
                icon={<Sparkles size={17} color="var(--gold)" />}
                badge={<span className="badge badge-gold num">{itAnalysis.eligibleReady.length} Eligible Lv.70+</span>}
              >
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                  {itAnalysis.thresholds.map((th) => (
                    <span key={th.mode} className={`badge ${th.met ? "badge-ready" : "badge-underbuilt"} num`}>
                      {th.mode} ({th.min}): {th.met ? "✓ Ready" : `${itAnalysis.eligibleReady.length}/${th.min}`}
                    </span>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                  {Object.entries(itAnalysis.elementBreakdown || {}).map(([el, ct]) => (
                    <span key={el} className="badge num" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <ElementIcon element={el} size={11} />
                      <span>{el.toUpperCase()}: {ct.ready} ready{ct.almost ? ` (+${ct.almost} <70)` : ""}</span>
                    </span>
                  ))}
                  {itAnalysis.roleBalance && (
                    <span className="badge badge-gold num">
                      Roles: {itAnalysis.roleBalance.mainDpsCount} Carry · {itAnalysis.roleBalance.offFieldCount} Off-Field · {itAnalysis.roleBalance.sustainCount} Sustain
                    </span>
                  )}
                </div>
                {itAnalysis.roleWarnings?.length > 0 && (
                  <div style={{ marginBottom: 10, padding: "7px 10px", borderRadius: 8, background: "var(--amber-soft)", border: "1px solid var(--border-gold)", fontSize: 12, color: "var(--amber)" }}>
                    {itAnalysis.roleWarnings.map((w, wi) => <div key={wi}>⚠ {w}</div>)}
                  </div>
                )}
                {itAnalysis.eligibleReady.length > 0 && (
                  <div style={{ marginBottom: itAnalysis.almostEligible.length > 0 ? 10 : 0 }}>
                    <div className="muted" style={{ fontSize: 12, marginBottom: 5 }}>
                      Ready Owned Characters ({itAnalysis.eligibleReady.length}):
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {itAnalysis.eligibleReady.slice(0, 28).map((item) => (
                        <button
                          key={item.character.id}
                          className="btn btn-sm"
                          style={{ padding: "3px 8px", fontSize: 11.5 }}
                          onClick={() => onOpenChar(item.character, "mybuild")}
                        >
                          <ElementIcon element={item.character.element} size={11} />
                          {item.character.name} <span className="muted">Lv.{item.level}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {itAnalysis.almostEligible.length > 0 && (
                  <div>
                    <div className="muted" style={{ fontSize: 12, marginBottom: 5 }}>
                      Level Up to Lv.70 to Qualify ({itAnalysis.almostEligible.length}):
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {itAnalysis.almostEligible.slice(0, 14).map((item) => (
                        <button
                          key={item.character.id}
                          className="btn btn-sm"
                          style={{ padding: "3px 8px", fontSize: 11.5, borderStyle: "dashed" }}
                          onClick={() => onOpenChar(item.character, "mybuild")}
                        >
                          <ElementIcon element={item.character.element} size={11} />
                          {item.character.name} <span className="badge badge-underbuilt" style={{ fontSize: 10 }}>Lv.{item.level} (+{item.gapLevels})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </CollapsibleCard>
            )}

            {/* Custom Team Builder */}
            {onUpdateSavedTeams && (
              <CollapsibleCard
                id="advisor-custom-teams"
                group="advisor"
                defaultOpen={savedTeams.length > 0}
                title="Custom Team Presets"
                subtitle="Save your own 4-character squads to test directly in the Encounter Advisor alongside curated templates."
                icon={<Users size={17} color="var(--gold)" />}
                badge={<span className="badge num">{savedTeams.length} saved</span>}
              >
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: savedTeams.length > 0 ? 10 : 0 }}>
                  <input
                    className="input"
                    style={{ flex: "1 1 220px", maxWidth: "100%" }}
                    placeholder="Preset name (e.g. Comfort)"
                    value={customTeamName}
                    onChange={(e) => setCustomTeamName(e.target.value)}
                  />
                  {[0, 1, 2, 3].map((slotIdx) => (
                    <select
                      key={slotIdx}
                      className="select"
                      style={{ flex: "1 1 165px", minWidth: "min(165px, 100%)", maxWidth: "100%" }}
                      value={customSlots[slotIdx]}
                      onChange={(e) => {
                        const next = [...customSlots];
                        next[slotIdx] = e.target.value;
                        setCustomSlots(next);
                      }}
                    >
                      <option value="">Slot #{slotIdx + 1}...</option>
                      {allCharactersList.map((ch) => (
                        <option key={ch.id} value={ch.id}>{ch.name}</option>
                      ))}
                    </select>
                  ))}
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={handleSaveCustomTeam}
                    disabled={new Set(customSlots.filter(Boolean)).size < 2}
                  >
                    <Plus size={13} /> Save Team
                  </button>
                </div>
                {savedTeams.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {savedTeams.map((t) => (
                      <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 9px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg-elev)", fontSize: 12 }}>
                        <strong>{t.name}:</strong>
                        <span className="muted">
                          {(t.members || []).map((id) => gameData.characters?.[id]?.name || id).join(" / ")}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "2px 6px", fontSize: 11 }}
                          title="Open this custom team in the Team DPS Calculator"
                          onClick={() =>
                            onOpenInSandbox?.({
                              ids: t.members || [],
                              env: !selected?.isEndgame && gameData?.bosses?.[selected?.id] ? { bossId: selected.id } : undefined,
                            })
                          }
                        >
                          <Flame size={11} /> DPS
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "2px 5px" }}
                          title="Delete custom team"
                          aria-label={`Delete custom team ${t.name}`}
                          onClick={() => handleDeleteCustomTeam(t.id)}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </CollapsibleCard>
            )}

            {/* Paired Disjoint Multi-Team Endgame Lineups */}
            {selected.isEndgame && activeMultiPairs.length > 0 && (
              <CollapsibleCard
                id="advisor-multi-team"
                group="advisor"
                title="Paired Multi-Team Setup (No Character Overlap)"
                subtitle="Disjoint teams optimized per Half / Stage with zero repeated characters across your sides."
                icon={<Layers size={18} color="var(--gold)" />}
                badge={
                  <span className="badge badge-gold">
                    {analysis.multiTeamSets?.length > 0 ? "Owned Roster" : "Theoretical Best Pair"}
                  </span>
                }
              >
                {activeMultiPairs.slice(0, 2).map((pair, pidx) => (
                  <div
                    key={pidx}
                    style={{
                      padding: 12,
                      marginBottom: pidx === 0 ? 10 : 0,
                      background: "var(--bg-elev)",
                      borderRadius: 12,
                      border: pidx === 0 ? "1px solid var(--border-gold)" : "1px solid var(--border)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                      <strong>Recommended Pairing #{pidx + 1}</strong>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <button
                          className={`btn btn-sm ${multiPairAllocIdx === pidx ? "btn-primary" : ""}`}
                          onClick={() => setMultiPairAllocIdx(multiPairAllocIdx === pidx ? null : pidx)}
                          title="Check non-overlapping 5-piece artifact assignments and weapon sharing conflicts across all halves"
                        >
                          <Wrench size={12} /> {multiPairAllocIdx === pidx ? "Hide Gear Check" : "Check 5-Pc & Weapon Conflicts"}
                        </button>
                        <span className="badge badge-gold num">Combined Score {pair.combinedScore}</span>
                      </div>
                    </div>
                    <div className="multi-team-grid">
                      {pair.teams.map((side) => (
                        <div key={side.label} style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 10, padding: 10, minWidth: 0 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
                            <strong style={{ color: "var(--gold)", fontSize: 13 }}>{side.label}</strong>
                            <span className="badge num" style={{ fontSize: 10.5 }}>Build {side.team.avgBuildScore}%</span>
                          </div>
                          {side.enemies?.length > 0 && (
                            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4, fontSize: 11, marginBottom: 6 }}>
                              <span className="muted">vs</span>
                              {side.enemies.map((enName, eIdx) => {
                                const bm = findMatchingBossForEnemy(enName, gameData);
                                return (
                                  <button
                                    key={`${enName}-${eIdx}`}
                                    type="button"
                                    className="btn btn-sm"
                                    style={{
                                      padding: "1px 6px",
                                      fontSize: 10.5,
                                      borderColor: bm ? "var(--border-gold)" : "var(--border)",
                                    }}
                                    onClick={() =>
                                      setInspectingEnemy({
                                        name: enName,
                                        imageUrl: bm?.imageUrl,
                                        stageLabel: side.label,
                                        halfKey: selected.halfMechanics?.[side.label] ? side.label : undefined,
                                        stageKey: selected.stageMechanics?.[side.label] ? side.label : undefined,
                                        boss: bm,
                                      })
                                    }
                                    title={bm ? `View ${bm.name} weaknesses & mechanics` : `View stage info for ${enName}`}
                                  >
                                    {enName}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                            <div style={{ fontSize: 12, fontWeight: 600 }}>{side.team.name}</div>
                            {onOpenInSandbox && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: "2px 7px", fontSize: 11 }}
                                onClick={() => onOpenInSandbox({ ids: side.team.members.map((m) => m.characterId) })}
                                title={`Simulate ${side.label} team DPS`}
                              >
                                <Flame size={11} /> DPS Lab
                              </button>
                            )}
                          </div>
                          <TeamSlotsGrid members={side.team.members} onOpenChar={onOpenChar} />
                        </div>
                      ))}
                    </div>

                    {multiPairAllocIdx === pidx && multiTeamCheck && (
                      <div style={{ marginTop: 10, padding: 10, borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg-surface)", fontSize: 12 }}>
                        <strong style={{ color: "var(--gold)" }}>Multi-Team Non-Overlapping Gear &amp; Weapon Conflict Check</strong>
                        {multiTeamCheck.weaponConflicts.length > 0 ? (
                          <div style={{ marginTop: 6, color: "var(--red)" }}>
                            {multiTeamCheck.weaponConflicts.map((wc, wIdx) => (
                              <div key={wIdx}>
                                ⚠ Shared Weapon: <strong>{wc.weaponName}</strong> is equipped on both {wc.first} and {wc.second}.
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div style={{ marginTop: 6, color: "var(--green)" }}>
                            ✓ Zero weapon conflicts across all sides.
                          </div>
                        )}
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                          {multiTeamCheck.allocations.map((al) => (
                            <span key={`${al.sideLabel}-${al.characterId}`} className="badge num">
                              {al.charName} ({al.sideLabel}):{" "}
                              {al.solver?.supported
                                ? al.solver.improved
                                  ? `+${al.solver.dmgPctGain}% DMG (5-pc ready)`
                                  : "Current gear locked"
                                : "No GOOD artifacts"}
                            </span>
                          ))}
                        </div>
                        {multiTeamCheck.allocations.some((al) => al.solver?.moves?.length > 0) && (
                          <div style={{ marginTop: 8, paddingTop: 6, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 3 }}>
                            <strong style={{ fontSize: 11.5, color: "var(--text-soft)" }}>Step-by-Step Swap Checklist (to achieve conflict-free 5-pc builds):</strong>
                            {multiTeamCheck.allocations.flatMap((al) =>
                              (al.solver?.moves || []).map((mv, mIdx) => (
                                <div key={`${al.sideLabel}-${al.characterId}-${mIdx}`} className="muted" style={{ fontSize: 11.5 }}>
                                  • <strong>{al.charName}</strong> ({al.sideLabel}) [{mv.slotKey.toUpperCase()}]: take{" "}
                                  <strong>{gameData.artifacts?.[mv.incomingPiece.setId]?.name || mv.incomingPiece.setKey}</strong> ({formatGoodStatKey(mv.incomingPiece.mainStatKey)}) from{" "}
                                  <span>{mv.sourceKind === "bag" ? "Inventory Bag" : mv.ownerName}</span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </CollapsibleCard>
            )}

            {/* 1. Available Teams Right Now */}
            <CollapsibleCard
              id="advisor-available-teams"
              group="advisor"
              title="Best Available Teams (Your Owned Roster)"
              icon={<CheckCircle2 size={18} color="var(--green)" />}
              badge={<span className="badge badge-ready num">{analysis.availableTeams.length} ready options</span>}
              headerRight={
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <button
                    className={`btn-chip ${sortMode === "ready" ? "active" : ""}`}
                    onClick={() => setSortMode("ready")}
                    title="Weights your built & ready counter teams higher than underbuilt templates"
                  >
                    Best Ready Build
                  </button>
                  <button
                    className={`btn-chip ${sortMode === "counter" ? "active" : ""}`}
                    onClick={() => setSortMode("counter")}
                    title="Prioritizes direct Game8 encounter template fit"
                  >
                    Strict Boss Counter
                  </button>
                </div>
              }
            >
              {analysis.availableTeams.length === 0 ? (
                <CompanionSticker
                  compact
                  message='No complete 4-character curated team is owned yet. Mark your owned travelers in "My Roster & Builds" or check Upgrade Targets below!'
                />
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {analysis.availableTeams.slice(0, 5).map((team, idx) => (
                    <div key={team.key} style={{ padding: 13, background: "var(--bg-elev)", borderRadius: 12, border: idx === 0 ? "1px solid rgba(52, 211, 153, 0.45)" : "1px solid var(--border)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8, alignItems: "center" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <span className={`badge ${idx === 0 ? "badge-ready" : "badge-gold"}`}>#{idx + 1}</span>
                          <strong style={{ fontSize: 14 }}>{team.name}</strong>
                          <span className="muted" style={{ fontSize: 12 }}>
                            {" — "}
                            {team.archetype}{team.tierTag ? ` · ${team.tierTag}` : ""} · {formatSourceLabel(team.source)}
                          </span>
                          {team.whitelistBonus > 0 && (
                            <span className="badge badge-whitelist"><Heart size={11} /> +{team.whitelistBonus}</span>
                          )}
                          {team.damageEstimate?.teamDpsScore > 0 && (
                            <span className="badge badge-ready num" title="Modeled team rotation index factoring resonance, VV/Bennett/Noblesse/Cinder/TTDS buffs & reactions">
                              <Flame size={11} /> DPS {team.damageEstimate.teamDpsScore}
                            </span>
                          )}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          {onOpenInSandbox && (
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={() =>
                                onOpenInSandbox({
                                  ids: team.members.map((m) => m.characterId),
                                  env: !selected?.isEndgame && gameData?.bosses?.[selected?.id] ? { bossId: selected.id } : undefined,
                                })
                              }
                              title="Simulate true in-game hit damage & rotation DPS for this team against this target"
                            >
                              <Flame size={12} /> Open in DPS Lab
                            </button>
                          )}
                          {onShareTeam && (
                            <button
                              className="btn btn-sm"
                              onClick={() =>
                                onShareTeam({
                                  label: team.name,
                                  memberIds: team.members.map((m) => m.characterId),
                                })
                              }
                              title="Generate a shareable friend link for this team"
                            >
                              <Share2 size={12} /> Share
                            </button>
                          )}
                          <button
                            className={`btn btn-sm ${comboPreviewTeamKey === team.key ? "btn-primary" : ""}`}
                            onClick={() => setComboPreviewTeamKey(comboPreviewTeamKey === team.key ? null : team.key)}
                            title="View curated KeqingMains attack combos & C1 vs R1 investment notes"
                          >
                            <Sparkles size={12} /> Combos &amp; C1/R1
                          </button>
                          <button
                            className="btn btn-sm"
                            onClick={() => setSwapPreviewTeamKey(swapPreviewTeamKey === team.key ? null : team.key)}
                            title="Check if swapping equipped or bag artifacts boosts team damage"
                          >
                            <ArrowRightLeft size={12} /> Team Artifact Swaps
                          </button>
                          <span className="badge badge-gold num">Score {team.availableScore} · Avg {team.avgBuildScore}%</span>
                        </div>
                      </div>
                      {team.damageEstimate?.activeBuffs?.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                          {team.damageEstimate.activeBuffs.slice(0, 4).map((b, bi) => (
                            <span key={bi} className="badge" style={{ fontSize: 10.5 }}>✦ {b}</span>
                          ))}
                        </div>
                      )}
                      {team.damageEstimate?.erAlerts?.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                          {team.damageEstimate.erAlerts.map((ea) => (
                            <span
                              key={ea.characterId}
                              className="badge badge-underbuilt num"
                              style={{ fontSize: 10.5 }}
                              title={ea.notes?.join(", ") || "Team-adjusted ER deficit"}
                            >
                              ⚡ ER: {ea.name} {ea.currentEr}% / {ea.targetEr}% ({ea.notes[0] || "needs ER"})
                            </span>
                          ))}
                        </div>
                      )}
                      <TeamSlotsGrid members={team.members} onOpenChar={onOpenChar} />
                      {comboPreviewTeamKey === team.key && (
                        <div style={{ marginTop: 10, padding: 12, background: "var(--bg-elev)", borderRadius: 10, border: "1px solid var(--border-gold)", fontSize: 12 }}>
                          <strong style={{ color: "var(--gold)", display: "block", marginBottom: 8 }}>
                            Curated Rotation Combos &amp; C1 vs R1 Investment Notes
                          </strong>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 8 }}>
                            {team.members.map((m) => {
                              const cg = m.character?.curatedGuide || {};
                              const comboItems = cg.combos?.items || [];
                              const c1VsR1 = cg.c1VsR1;
                              const legend = gameData.meta?.comboNotationLegend || [];
                              const fallbackSummary = cg.playstyles?.[0]?.summary || m.character?.overview || "";
                              return (
                                <div key={m.characterId} className="tactic-card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                                    <strong style={{ fontSize: 12.5 }}>{m.character?.name || m.characterId}</strong>
                                    {m.character && (
                                      <button
                                        type="button"
                                        className="btn btn-sm"
                                        style={{ padding: "2px 8px", fontSize: 11 }}
                                        onClick={() => onOpenChar(m.character, "kqm")}
                                      >
                                        Full Guide
                                      </button>
                                    )}
                                  </div>
                                  {comboItems.length > 0 && (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                      {comboItems.slice(0, 2).map((cb, ci) => (
                                        <div key={ci} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                                          {cb.isNotation ? (
                                            <ComboSequence sequence={cb.sequence} tokens={cb.tokens} legend={legend} />
                                          ) : (
                                            <span className="badge badge-gold">{cb.sequence}</span>
                                          )}
                                          <div className="muted" style={{ fontSize: 11.2 }}>
                                            {cb.note.length > 145 ? cb.note.slice(0, 145).replace(/\s+\S*$/, "") + "…" : cb.note}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {c1VsR1 && (
                                    <div className="guide-callout" style={{ padding: "6px 8px", fontSize: 11.2 }}>
                                      <strong style={{ color: "var(--gold)" }}>C1 vs R1:</strong>{" "}
                                      {c1VsR1.length > 165 ? c1VsR1.slice(0, 165).replace(/\s+\S*$/, "") + "…" : c1VsR1}
                                    </div>
                                  )}
                                  {comboItems.length === 0 && !c1VsR1 && (
                                    <div className="muted" style={{ fontSize: 11.5 }}>
                                      {fallbackSummary.length > 160 ? fallbackSummary.slice(0, 160).replace(/\s+\S*$/, "") + "…" : fallbackSummary || "Open Full Guide for kit & team details."}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {swapPreviewTeamKey === team.key && (
                        <div style={{ marginTop: 10, padding: 10, background: "var(--bg-elev)", borderRadius: 10, border: "1px solid var(--border)" }}>
                          <strong style={{ fontSize: 12, color: "var(--gold)" }}>Team Artifact Swap Optimizer</strong>
                          {teamSwapSuggestions.length === 0 ? (
                            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                              No beneficial bag or cross-character artifact swaps found for this team&apos;s GOOD gear (or team members need GOOD artifact data imported).
                            </div>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                              {teamSwapSuggestions.map(({ character: tc, swap: sw }) => (
                                <div key={`${tc.id}-${sw.id}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
                                  <div>
                                    <strong>{tc.name}</strong> ({sw.slotKey.toUpperCase()}): take{" "}
                                    <strong>{gameData.artifacts?.[sw.incomingPiece.setId]?.name || sw.incomingPiece.setKey}</strong> ({formatGoodStatKey(sw.incomingPiece.mainStatKey)}) from{" "}
                                    <span>{sw.kind === "bag" ? "Inventory" : sw.partnerName}</span>{" "}
                                    → <span style={{ color: "var(--green)" }}>{sw.targetBefore.evalRes.score}% → {sw.targetAfter.evalRes.score}% (Eff. DMG {sw.dmgPctGain >= 0 ? "+" : ""}{sw.dmgPctGain}%)</span>
                                  </div>
                                  <button
                                    className="btn btn-sm btn-primary"
                                    onClick={() => onApplySwap?.(applyArtifactSwapToProfile(userProfile, tc.id, sw, gameData))}
                                  >
                                    Apply Swap
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      {team.reasons?.length > 0 && (
                        <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                          {team.reasons.join(" · ")}
                        </div>
                      )}
                      {team.warnings?.length > 0 && (
                        <div style={{ fontSize: 12, marginTop: 4, color: "var(--red)" }}>
                          ⚠ {team.warnings.join(" · ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CollapsibleCard>

            {/* 2. Theoretical Best Team Overall & Missing/Underbuilt Breakdown */}
            {analysis.bestOverall && (
              <CollapsibleCard
                id="advisor-best-overall"
                group="advisor"
                title="Best Overall Team & What You Are Missing / Underbuilt"
                icon={<Trophy size={18} color="var(--gold)" />}
                badge={
                  <span className="badge badge-gold">
                    Owned {analysis.bestOverall.ownedCount}/{analysis.bestOverall.members.length}
                  </span>
                }
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                  <div style={{ fontWeight: 600 }}>
                    {analysis.bestOverall.name}{" "}
                    <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>({formatSourceLabel(analysis.bestOverall.source)})</span>
                  </div>
                  {onOpenInSandbox && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() =>
                        onOpenInSandbox({
                          ids: analysis.bestOverall.members.map((m) => m.characterId),
                          env: !selected?.isEndgame && gameData?.bosses?.[selected?.id] ? { bossId: selected.id } : undefined,
                        })
                      }
                    >
                      <Flame size={12} /> Open in DPS Lab
                    </button>
                  )}
                </div>
                <TeamSlotsGrid members={analysis.bestOverall.members} onOpenChar={onOpenChar} />
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
                  {analysis.bestOverall.members.map((m) => {
                    if (!m.isOwned) {
                      return (
                        <div key={m.characterId} style={{ fontSize: 13, color: "var(--red)" }}>
                          • <strong>{m.character?.name}</strong>: Missing from your roster
                          {m.isWishlisted ? " (Already on your Wishlist)" : m.isBlacklisted ? " (Blacklisted)" : ""}
                        </div>
                      );
                    }
                    if (m.eval.status !== "Ready") {
                      return (
                        <div key={m.characterId} style={{ fontSize: 13, color: "var(--amber)" }}>
                          • <strong>{m.character?.name}</strong> ({m.eval.status} {m.eval.score}%):{" "}
                          {m.eval.gaps.join(" · ") || "Needs investment"}
                        </div>
                      );
                    }
                    return (
                      <div key={m.characterId} style={{ fontSize: 13, color: "var(--green)" }}>
                        • <strong>{m.character?.name}</strong>: Built &amp; Ready ({m.eval.score}%)
                      </div>
                    );
                  })}
                </div>
              </CollapsibleCard>
            )}

            {/* 3. Recommended Characters to Build / Unlock (Blacklist Excluded!) */}
            <CollapsibleCard
              id="advisor-upgrade-targets"
              group="advisor"
              defaultOpen={false}
              title="Suggested Characters to Build or Unlock (Blacklist Excluded)"
              icon={<AlertTriangle size={18} color="var(--amber)" />}
              badge={<span className="badge">{(userProfile.blacklist || []).length} blacklisted hidden</span>}
            >
              {analysis.upgradeTargets.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>All top non-blacklisted recommendations for this encounter are already Ready!</p>
              ) : (
                <div className="grid-small">
                  {analysis.upgradeTargets.map((item) => (
                    <div
                      key={item.character.id}
                      className="char-card"
                      style={{ cursor: "pointer" }}
                      onClick={() => onOpenChar(item.character, item.eval.status === "Unowned" ? "guide" : "mybuild")}
                    >
                      <div className="char-head">
                        <img
                          src={item.character.portraitUrl || item.character.game8IconUrl}
                          alt={item.character.name}
                          className={`avatar rarity-${item.character.rarity || 5}`}
                          style={{ width: 44, height: 44 }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ fontSize: 13 }}>{item.character.name}</strong>
                          <div style={{ display: "flex", gap: 4, marginTop: 3, flexWrap: "wrap" }}>
                            <span className={`badge badge-${item.eval.status.toLowerCase()}`}>{item.eval.status}</span>
                            {item.isWishlisted && <span className="badge badge-wishlist">Wishlist</span>}
                          </div>
                        </div>
                      </div>
                      <div className="muted" style={{ fontSize: 11 }}>{item.reason}</div>
                      {item.eval.gaps?.length > 0 && (
                        <div style={{ fontSize: 11, color: "var(--amber)" }}>Next: {item.eval.gaps[0]}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CollapsibleCard>

            {/* 4. Wishlist Future Teams */}
            <CollapsibleCard
              id="advisor-wishlist-teams"
              group="advisor"
              defaultOpen={false}
              title="Wishlist Teams (Future Unlock Value)"
              icon={<Sparkles size={18} color="var(--purple)" />}
              badge={<span className="badge badge-wishlist">{analysis.wishlistTeams.length} teams</span>}
            >
              {analysis.wishlistTeams.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  Add unowned characters to your Wishlist to see future teams that combine them with your owned roster.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {analysis.wishlistTeams.slice(0, 5).map((team) => (
                    <div key={team.key} style={{ padding: 12, background: "var(--bg-elev)", borderRadius: 12, border: "1px solid rgba(192,132,252,0.35)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                        <strong>{team.name}</strong>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          {onOpenInSandbox && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                onOpenInSandbox({
                                  ids: team.members.map((m) => m.characterId),
                                  env: !selected?.isEndgame && gameData?.bosses?.[selected?.id] ? { bossId: selected.id } : undefined,
                                })
                              }
                            >
                              <Flame size={12} /> DPS Lab
                            </button>
                          )}
                          <span className="badge badge-wishlist">
                            You own {team.ownedCount}/{team.members.length} · Score {team.theoreticalScore}
                          </span>
                        </div>
                      </div>
                      <TeamSlotsGrid members={team.members} onOpenChar={onOpenChar} />
                    </div>
                  ))}
                </div>
              )}
            </CollapsibleCard>
          </div>
        )}
      </div>

      {inspectingEnemy && (() => {
        const b = inspectingEnemy.boss;
        const stageMech =
          (inspectingEnemy.stageKey && selected?.stageMechanics?.[inspectingEnemy.stageKey]?.mechanics) ||
          (inspectingEnemy.halfKey && selected?.halfMechanics?.[inspectingEnemy.halfKey]?.mechanics) ||
          null;
        const activeMech = b?.mechanics || stageMech || {};
        const halfDisorder =
          inspectingEnemy.halfKey === "First Half"
            ? selected?.curatedGuide?.disorder?.firstHalf
            : inspectingEnemy.halfKey === "Second Half"
            ? selected?.curatedGuide?.disorder?.secondHalf
            : null;
        const hasDossier = b && ((b.curatedGuide?.tactics?.length || 0) > 0 || (b.curatedGuide?.bring?.length || 0) > 0 || (b.curatedGuide?.resProfile?.length || 0) > 0);

        return (
          <ModalPortal>
            <div className="modal-backdrop" onClick={() => setInspectingEnemy(null)} role="dialog" aria-modal="true" aria-label={b?.name || inspectingEnemy.name}>
              <div className="modal-box" style={{ maxWidth: 740 }} onClick={(e) => e.stopPropagation()}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
                    {(inspectingEnemy.imageUrl || b?.imageUrl) && (
                      <img
                        src={inspectingEnemy.imageUrl || b?.imageUrl}
                        alt={b?.name || inspectingEnemy.name}
                        style={{ width: 58, height: 58, borderRadius: 10, objectFit: "cover", border: "1px solid var(--border-gold)", flexShrink: 0 }}
                      />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ margin: 0, color: "var(--gold)" }}>{b?.name || inspectingEnemy.name}</h3>
                      <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
                        {b?.type || "Endgame Stage Enemy"}
                        {inspectingEnemy.stageLabel ? ` · ${selected?.name || ""} (${inspectingEnemy.stageLabel})` : ""}
                      </div>
                    </div>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => setInspectingEnemy(null)} aria-label="Close boss details">
                    <X size={14} />
                  </button>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                  {(b?.immuneElements || activeMech.immuneElements || []).map((el) => (
                    <span key={el} className="badge badge-blacklist" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <ElementIcon element={el} size={12} /> Immune: {el.toUpperCase()}
                    </span>
                  ))}
                  {(b?.highResistanceElements || activeMech.highResistanceElements || []).map((el) => (
                    <span key={el} className="badge badge-underbuilt" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <ElementIcon element={el} size={12} /> High RES: {el.toUpperCase()}
                    </span>
                  ))}
                  {(activeMech.requiredAnyElements || []).length > 0 && (
                    <span className="badge badge-underbuilt" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {activeMech.requiredAnyElements.map((e) => (
                        <ElementIcon key={e} element={e} size={12} />
                      ))}
                      <span>Counter / Weakness: {activeMech.requiredAnyElements.map((e) => e.toUpperCase()).join(" / ")}</span>
                    </span>
                  )}
                  {(b?.recommendedElements || activeMech.favoredElements || []).map((el) => (
                    <span key={el} className="badge badge-ready" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <ElementIcon element={el} size={12} /> Favors: {el.toUpperCase()}
                    </span>
                  ))}
                  {activeMech.needsShielder && <span className="badge badge-gold">Shielder Favored</span>}
                  {activeMech.needsHealer && <span className="badge badge-gold">Healer Favored</span>}
                  {activeMech.needsBowOrRanged && <span className="badge badge-gold">Bow / Ranged Needed</span>}
                  {activeMech.needsNightsoul && <span className="badge badge-gold">Nightsoul Favored</span>}
                  {activeMech.needsLunar && <span className="badge badge-gold">Lunar Favored</span>}
                </div>

                {halfDisorder && (
                  <div className="tactic-card" style={{ marginBottom: 12 }}>
                    <div className="tactic-title">{inspectingEnemy.halfKey} Ley Line Disorder</div>
                    <div className="tactic-body">{halfDisorder}</div>
                  </div>
                )}

                {hasDossier ? (
                  <CuratedBossDossier boss={b} compact />
                ) : (
                  <div className="card" style={{ padding: 12, fontSize: 12.5 }}>
                    <strong style={{ color: "var(--gold)", display: "block", marginBottom: 4 }}>
                      Stage Enemy Summary
                    </strong>
                    <span className="muted">
                      This encounter features standard/elite enemies without a standalone World or Weekly Boss page. Use the stage elemental counter badges and half disorder above when choosing your squad.
                    </span>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                  <div>
                    {b && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          setSelectedId(b.id);
                          setInspectingEnemy(null);
                        }}
                      >
                        <Shield size={13} /> Open {b.name} Full Counter Teams
                      </button>
                    )}
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => setInspectingEnemy(null)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </ModalPortal>
        );
      })()}
    </div>
  );
}
