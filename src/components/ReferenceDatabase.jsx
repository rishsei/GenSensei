import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, ExternalLink, X, Shield, Flame, Users, Plus, BookOpen, Compass, Sparkles } from "lucide-react";
import { ElementIcon, WeaponTypeIcon, CharSplashBackdrop, normalizeElement, ModalPortal, StarRating } from "./CelestiaDecor.jsx";
import { CuratedBossDossier } from "./GuideBlocks.jsx";
import { calculateMaterialsSummary } from "../engine/farmingPlanner.js";
import { formatRoleLabel, formatSourceLabel } from "../utils/formatters.js";

export default function ReferenceDatabase({ gameData, userProfile, onOpenChar, onOpenBoss, onOpenInSandbox }) {
  const [section, setSection] = useState("teams");
  const [search, setSearch] = useState("");
  const [subFilter, setSubFilter] = useState("all");
  const [matRarityFilter, setMatRarityFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [elementFilter, setElementFilter] = useState("all");
  const [teamSort, setTeamSort] = useState("rating");
  const [minStarFilter, setMinStarFilter] = useState("all");
  const [useCaseFilter, setUseCaseFilter] = useState("all");
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [selectedTeamChars, setSelectedTeamChars] = useState([]);
  const [charPickerQuery, setCharPickerQuery] = useState("");
  const [showCharPicker, setShowCharPicker] = useState(false);
  const charPickerRef = useRef(null);
  const [visibleLimit, setVisibleLimit] = useState(48);
  const [expandedTeamNotes, setExpandedTeamNotes] = useState({});
  const [selectedTeamHowTo, setSelectedTeamHowTo] = useState(null);
  const [selectedBoss, setSelectedBoss] = useState(null);
  const [selectedMaterial, setSelectedMaterial] = useState(null);

  // Materials Remaining Calculator state
  const [matCalcMode, setMatCalcMode] = useState("whitelisted"); // "whitelisted" | "individual"
  const [matSelectedCharIds, setMatSelectedCharIds] = useState([]);
  const [matCharPickerQuery, setMatCharPickerQuery] = useState("");
  const [showMatCharPicker, setShowMatCharPicker] = useState(false);
  const matCharPickerRef = useRef(null);
  const [matScope, setMatScope] = useState("both"); // "both" | "ascension" | "talents"
  const [matTargetPreset, setMatTargetPreset] = useState("guide"); // "guide" | "lv90_999" | "lv90_101010"
  const [matOnlyNeeded, setMatOnlyNeeded] = useState(false);

  useEffect(() => {
    if (!selectedTeamHowTo && !selectedBoss && !selectedMaterial) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      setSelectedTeamHowTo(null);
      setSelectedBoss(null);
      setSelectedMaterial(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedTeamHowTo, selectedBoss, selectedMaterial]);

  useEffect(() => {
    if (!showCharPicker && !showMatCharPicker) return;
    const onDocDown = (e) => {
      if (showCharPicker && charPickerRef.current && !charPickerRef.current.contains(e.target)) {
        setShowCharPicker(false);
      }
      if (showMatCharPicker && matCharPickerRef.current && !matCharPickerRef.current.contains(e.target)) {
        setShowMatCharPicker(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [showCharPicker, showMatCharPicker]);

  const characters = useMemo(
    () => Object.values(gameData.characters || {}).sort((a, b) => a.name.localeCompare(b.name)),
    [gameData]
  );
  const bosses = useMemo(
    () => Object.values(gameData.bosses || {}).sort((a, b) => a.name.localeCompare(b.name)),
    [gameData]
  );
  const materials = useMemo(
    () => Object.values(gameData.materials || {}).sort((a, b) => a.name.localeCompare(b.name)),
    [gameData]
  );
  const teams = gameData.teams || [];
  const owned = userProfile?.ownedCharacters || {};

  const q = search.trim().toLowerCase();

  // Base filtered teams (before search input) so live character picker counts reflect current filters & picked slots
  const teamsMatchingPickerBase = useMemo(() => {
    const minStarVal = minStarFilter === "all" ? 0 : Number(minStarFilter) || 0;
    return teams.filter((t) => {
      if (subFilter !== "all" && t.tierTag !== subFilter) return false;
      if (sourceFilter !== "all" && t.source !== sourceFilter) return false;
      if (useCaseFilter !== "all" && (t.useCase || "") !== useCaseFilter) return false;
      if (minStarVal > 0 && Number(t.rating?.overall || 0) < minStarVal) return false;
      if (elementFilter !== "all") {
        const hasEl = (t.members || []).some(
          (m) => (gameData.characters?.[m.characterId]?.element || "").toLowerCase() === elementFilter
        );
        if (!hasEl) return false;
      }
      if (ownedOnly) {
        const allOwned = (t.members || []).every((m) => Boolean(owned[m.characterId]?.owned));
        if (!allOwned) return false;
      }
      if (selectedTeamChars.length > 0) {
        const memberSet = new Set((t.members || []).map((m) => m.characterId));
        if (!selectedTeamChars.every((cid) => memberSet.has(cid))) return false;
      }
      return true;
    });
  }, [teams, subFilter, sourceFilter, useCaseFilter, minStarFilter, elementFilter, ownedOnly, selectedTeamChars, gameData, owned]);

  const remainingCharTeamCounts = useMemo(() => {
    const counts = new Map();
    for (const t of teamsMatchingPickerBase) {
      for (const m of t.members || []) {
        if (!m?.characterId) continue;
        counts.set(m.characterId, (counts.get(m.characterId) || 0) + 1);
      }
    }
    return counts;
  }, [teamsMatchingPickerBase]);

  const pickerCandidateChars = useMemo(() => {
    const pq = charPickerQuery.trim().toLowerCase();
    const chosen = new Set(selectedTeamChars);
    return characters
      .filter((ch) => !chosen.has(ch.id) && (!pq || ch.name.toLowerCase().includes(pq) || (ch.element || "").toLowerCase().includes(pq)))
      .map((ch) => ({ ch, count: remainingCharTeamCounts.get(ch.id) || 0 }))
      .sort((a, b) => {
        if ((b.count > 0) !== (a.count > 0)) return b.count > 0 ? 1 : -1;
        if (selectedTeamChars.length > 0 && b.count !== a.count) return b.count - a.count;
        return a.ch.name.localeCompare(b.ch.name);
      });
  }, [characters, selectedTeamChars, charPickerQuery, remainingCharTeamCounts]);

  const allUseCases = useMemo(() => {
    const s = new Set();
    for (const t of teams) if (t.useCase) s.add(t.useCase);
    return [...s].sort();
  }, [teams]);

  const filteredTeams = useMemo(() => {
    let list = teamsMatchingPickerBase;
    if (q) {
      const tokens = (q.includes(",") ? q.split(",") : q.split(/\s+/))
        .map((s) => s.trim())
        .filter(Boolean);
      list = teamsMatchingPickerBase.filter((t) => {
        const memberNames = (t.members || []).map((m) => (gameData.characters?.[m.characterId]?.name || m.characterId || "").toLowerCase());
        const memberIds = (t.members || []).map((m) => (m.characterId || "").toLowerCase());
        const notesLow = (t.notes || "").toLowerCase();
        const directHit =
          (t.name || "").toLowerCase().includes(q) ||
          (t.archetype || "").toLowerCase().includes(q) ||
          notesLow.includes(q) ||
          memberNames.some((n) => n.includes(q)) ||
          memberIds.some((id) => id.includes(q));
        if (directHit) return true;
        if (tokens.length > 1) {
          const combined = `${(t.name || "").toLowerCase()} ${(t.archetype || "").toLowerCase()} ${memberNames.join(" ")} ${memberIds.join(" ")}`;
          return tokens.every((tok) => combined.includes(tok));
        }
        return false;
      });
    }
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (teamSort === "damage") return (b.rating?.damage || 0) - (a.rating?.damage || 0) || (b.rating?.overall || 0) - (a.rating?.overall || 0);
      if (teamSort === "usability") return (b.rating?.usability || 0) - (a.rating?.usability || 0) || (b.rating?.overall || 0) - (a.rating?.overall || 0);
      if (teamSort === "meta") return (b.rating?.meta || 0) - (a.rating?.meta || 0) || (b.rating?.overall || 0) - (a.rating?.overall || 0);
      if (teamSort === "name") return (a.name || "").localeCompare(b.name || "");
      return (b.rating?.overall || 0) - (a.rating?.overall || 0) || (b.rating?.meta || 0) - (a.rating?.meta || 0);
    });
    return sorted;
  }, [teamsMatchingPickerBase, q, gameData, teamSort]);

  const materialCategories = useMemo(
    () => [...new Set(materials.map((m) => m.category).filter(Boolean))].sort(),
    [materials]
  );

  const materialUsersMap = useMemo(() => {
    const map = new Map();
    for (const ch of characters) {
      const allEntries = [...(ch.materials?.ascension || []), ...(ch.materials?.talent || [])];
      for (const entry of allEntries) {
        if (!entry?.label) continue;
        const lblKey = entry.label.toLowerCase();
        if (!map.has(lblKey)) map.set(lblKey, new Map());
        map.get(lblKey).set(ch.id, ch);
        for (const t of entry.tiers || []) {
          if (!t?.name) continue;
          const tk = t.name.toLowerCase();
          if (!map.has(tk)) map.set(tk, new Map());
          map.get(tk).set(ch.id, ch);
        }
      }
    }
    return map;
  }, [characters]);

  const filteredCharacters = useMemo(
    () => characters.filter((c) => (!q || c.name.toLowerCase().includes(q)) && (subFilter === "all" || c.element === subFilter)),
    [characters, q, subFilter]
  );

  const filteredBosses = useMemo(
    () =>
      bosses.filter(
        (b) =>
          (!q ||
            b.name.toLowerCase().includes(q) ||
            (b.aliases || "").toLowerCase().includes(q)) &&
          (subFilter === "all" || b.type === subFilter)
      ),
    [bosses, q, subFilter]
  );

  const materialsSummary = useMemo(
    () =>
      calculateMaterialsSummary(gameData, userProfile, {
        mode: matCalcMode,
        characterIds: matSelectedCharIds,
        scope: matScope,
        targetPreset: matTargetPreset,
        includeUnownedWhitelisted: true,
      }),
    [gameData, userProfile, matCalcMode, matSelectedCharIds, matScope, matTargetPreset]
  );

  const filteredMaterials = useMemo(
    () =>
      materials.filter((m) => {
        if (q && !m.name.toLowerCase().includes(q) && !(m.category || "").toLowerCase().includes(q)) return false;
        if (subFilter !== "all" && m.category !== subFilter) return false;
        if (matRarityFilter !== "all" && String(m.rarity || 3) !== matRarityFilter) return false;
        if (matOnlyNeeded) {
          const hit = materialsSummary.byMaterialKey.get(m.name.toLowerCase());
          if (!hit || hit.remaining <= 0) return false;
        }
        return true;
      }),
    [materials, q, subFilter, matRarityFilter, matOnlyNeeded, materialsSummary]
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Teams, Bosses &amp; Reference Database</h2>
          <p>
            Curated build references, bosses, materials, and teams sourced from KeqingMains (KQM TCL), Game8, and GenshinTrack.
          </p>
        </div>
      </div>

      <div className="chip-strip">
        {[
          ["teams", `Teams (${teams.length})`],
          ["characters", `Characters (${characters.length})`],
          ["bosses", `Bosses (${bosses.length})`],
          ["materials", `Materials (${materials.length})`],
        ].map(([id, lbl]) => (
          <button
            key={id}
            className={`btn-chip ${section === id ? "active" : ""}`}
            onClick={() => {
              setSection(id);
              setSubFilter("all");
              setMatRarityFilter("all");
              setSourceFilter("all");
              setElementFilter("all");
              setOwnedOnly(false);
              setSelectedTeamChars([]);
              setCharPickerQuery("");
              setShowCharPicker(false);
              setSearch("");
              setVisibleLimit(48);
            }}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div style={{ position: "relative", flex: "1 1 230px", maxWidth: 320 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--text-muted)" }} />
          <input
            className="input"
            style={{ paddingLeft: 30, width: "100%" }}
            placeholder={section === "teams" ? "Search team or character..." : `Search ${section}...`}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleLimit(48);
            }}
          />
        </div>

        {section === "characters" && (
          <select className="select" value={subFilter} onChange={(e) => { setSubFilter(e.target.value); setVisibleLimit(48); }}>
            <option value="all">All Elements</option>
            {["pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro"].map((el) => (
              <option key={el} value={el}>{el.toUpperCase()}</option>
            ))}
          </select>
        )}

        {section === "bosses" && (
          <select className="select" value={subFilter} onChange={(e) => { setSubFilter(e.target.value); setVisibleLimit(48); }}>
            <option value="all">All Boss Types</option>
            <option value="Weekly Boss">Weekly Boss</option>
            <option value="Field Boss">Field Boss</option>
          </select>
        )}

        {section === "materials" && (
          <>
            <select
              className="select"
              value={subFilter}
              onChange={(e) => {
                setSubFilter(e.target.value);
                setVisibleLimit(48);
              }}
            >
              <option value="all">All Material Types</option>
              {materialCategories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <select
              className="select"
              value={matRarityFilter}
              onChange={(e) => {
                setMatRarityFilter(e.target.value);
                setVisibleLimit(48);
              }}
            >
              <option value="all">All Rarities</option>
              {["5", "4", "3", "2", "1"].map((r) => (
                <option key={r} value={r}>{r}★</option>
              ))}
            </select>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={matOnlyNeeded}
                onChange={(e) => {
                  setMatOnlyNeeded(e.target.checked);
                  setVisibleLimit(48);
                }}
              />
              Only Needed for Upgrades
            </label>
            <span className="badge badge-gold num" style={{ marginLeft: "auto" }}>
              {filteredMaterials.length} / {materials.length} materials
            </span>
          </>
        )}

        {section === "teams" && (
          <>
            <select
              className="select"
              value={teamSort}
              onChange={(e) => {
                setTeamSort(e.target.value);
                setVisibleLimit(48);
              }}
            >
              <option value="rating">Sort: Overall ★ Rating</option>
              <option value="damage">Sort: Highest Damage ★</option>
              <option value="usability">Sort: Highest Usability ★</option>
              <option value="meta">Sort: Highest Meta ★</option>
              <option value="name">Sort: Name (A → Z)</option>
            </select>

            <select
              className="select"
              value={minStarFilter}
              onChange={(e) => {
                setMinStarFilter(e.target.value);
                setVisibleLimit(48);
              }}
            >
              <option value="all">All ★ Ratings</option>
              <option value="4.5">4.5★+ Apex Meta</option>
              <option value="4.0">4.0★+ Strong</option>
              <option value="3.5">3.5★+ Viable</option>
            </select>

            <select
              className="select"
              value={useCaseFilter}
              onChange={(e) => {
                setUseCaseFilter(e.target.value);
                setVisibleLimit(48);
              }}
            >
              <option value="all">All Use Cases</option>
              {allUseCases.map((uc) => (
                <option key={uc} value={uc}>{uc}</option>
              ))}
            </select>

            <select
              className="select"
              value={subFilter}
              onChange={(e) => {
                setSubFilter(e.target.value);
                setVisibleLimit(48);
              }}
            >
              <option value="all">All Tiers</option>
              <option value="Premium">Premium (3–4× 5★)</option>
              <option value="Meta">Meta (1–2× 5★)</option>
              <option value="4-Star / F2P">4-Star / F2P</option>
            </select>

            <select
              className="select"
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value);
                setVisibleLimit(48);
              }}
            >
              <option value="all">All Sources</option>
              <option value="genshintrack">GenshinTrack</option>
              <option value="keqingmains">KeqingMains</option>
              <option value="game8">Game8</option>
            </select>

            <select
              className="select"
              value={elementFilter}
              onChange={(e) => {
                setElementFilter(e.target.value);
                setVisibleLimit(48);
              }}
            >
              <option value="all">All Elements</option>
              {["pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro"].map((el) => (
                <option key={el} value={el}>{el.toUpperCase()}</option>
              ))}
            </select>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={ownedOnly}
                onChange={(e) => {
                  setOwnedOnly(e.target.checked);
                  setVisibleLimit(48);
                }}
              />
              Owned Teams Only
            </label>

            <span className="badge badge-gold num" style={{ marginLeft: "auto" }}>
              {filteredTeams.length} matching teams
            </span>
          </>
        )}
      </div>

      {section === "teams" && (
        <>
          <div
            className="card"
            style={{
              position: "relative",
              zIndex: 25,
              padding: "10px 12px",
              marginBottom: 14,
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--gold)" }}>
              <Users size={14} /> Filter by Characters ({selectedTeamChars.length}/4):
            </span>

            {selectedTeamChars.map((cid) => {
              const ch = gameData.characters?.[cid];
              const elNorm = normalizeElement(ch?.element);
              return (
                <span
                  key={cid}
                  className={`badge ${elNorm ? `el-border-${elNorm}` : ""}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "3px 8px 3px 4px",
                    background: "var(--bg-elev)",
                    borderColor: "var(--border-gold)",
                  }}
                >
                  {ch && (
                    <img
                      src={ch.portraitUrl || ch.game8IconUrl}
                      alt={ch.name}
                      style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover" }}
                    />
                  )}
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{ch?.name || cid}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${ch?.name || cid} from team filter`}
                    onClick={() => {
                      setSelectedTeamChars((prev) => prev.filter((id) => id !== cid));
                      setVisibleLimit(48);
                    }}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--text-muted)",
                      cursor: "pointer",
                      padding: 0,
                      display: "inline-flex",
                      alignItems: "center",
                    }}
                  >
                    <X size={13} />
                  </button>
                </span>
              );
            })}

            {selectedTeamChars.length < 4 && (
              <div ref={charPickerRef} style={{ position: "relative", flex: "1 1 260px", maxWidth: 320 }}>
                <div style={{ position: "relative", display: "flex", alignItems: "center", width: "100%" }}>
                  <Plus size={13} style={{ position: "absolute", left: 9, color: "var(--gold)", pointerEvents: "none" }} />
                  <input
                    className="input"
                    style={{ paddingLeft: 26, height: 30, width: "100%", fontSize: 12 }}
                    placeholder={
                      selectedTeamChars.length === 0
                        ? "Filter by char (e.g. Furina)..."
                        : `Add character #${selectedTeamChars.length + 1}...`
                    }
                    aria-label="Filter teams by character"
                    value={charPickerQuery}
                    onFocus={() => setShowCharPicker(true)}
                    onClick={() => setShowCharPicker(true)}
                    onChange={(e) => {
                      setCharPickerQuery(e.target.value);
                      setShowCharPicker(true);
                    }}
                  />
                </div>
                {showCharPicker && (
                  <div
                    role="listbox"
                    aria-label="Choose team filter character"
                    style={{
                      position: "absolute",
                      top: "calc(100% + 5px)",
                      left: 0,
                      zIndex: 50,
                    width: "min(280px, calc(100vw - 36px))",
                      maxHeight: 265,
                      overflowY: "auto",
                      background: "var(--bg-card)",
                      border: "1px solid var(--border-gold)",
                      borderRadius: 10,
                      boxShadow: "0 14px 36px rgba(0,0,0,0.48)",
                      padding: 5,
                      display: "flex",
                      flexDirection: "column",
                      gap: 2,
                    }}
                  >
                    {pickerCandidateChars.length === 0 ? (
                      <div className="muted" style={{ padding: 10, fontSize: 12, textAlign: "center" }}>
                        No matching characters found.
                      </div>
                    ) : (
                      pickerCandidateChars.slice(0, 60).map(({ ch, count }) => (
                        <button
                          key={ch.id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => {
                            setSelectedTeamChars((prev) => (prev.length < 4 && !prev.includes(ch.id) ? [...prev, ch.id] : prev));
                            setCharPickerQuery("");
                            setVisibleLimit(48);
                            if (selectedTeamChars.length >= 3) setShowCharPicker(false);
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            width: "100%",
                            padding: "5px 8px",
                            borderRadius: 7,
                            border: "none",
                            background: "transparent",
                            color: "var(--text)",
                            cursor: "pointer",
                            textAlign: "left",
                            opacity: count === 0 ? 0.55 : 1,
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = "var(--gold-soft)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = "transparent";
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                            <img
                              src={ch.portraitUrl || ch.game8IconUrl}
                              alt=""
                              style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }}
                            />
                            <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {ch.name}
                            </span>
                            <ElementIcon element={ch.element} size={12} />
                          </span>
                          <span className="muted num" style={{ fontSize: 11, flexShrink: 0 }}>
                            {count} {count === 1 ? "team" : "teams"}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {selectedTeamChars.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "3px 8px", fontSize: 11.5 }}
                onClick={() => {
                  setSelectedTeamChars([]);
                  setCharPickerQuery("");
                  setVisibleLimit(48);
                }}
              >
                <X size={12} /> Clear Characters
              </button>
            )}
          </div>

          {filteredTeams.length === 0 ? (
            <div className="card" style={{ padding: 24, textAlign: "center" }}>
              <strong style={{ display: "block", marginBottom: 6 }}>No curated teams match all selected filters.</strong>
              <span className="muted" style={{ fontSize: 12.5 }}>
                Try removing one character from the filter or clearing your search query.
              </span>
              {(selectedTeamChars.length > 0 || q || subFilter !== "all" || sourceFilter !== "all" || elementFilter !== "all" || minStarFilter !== "all" || useCaseFilter !== "all" || ownedOnly) && (
                <div style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setSelectedTeamChars([]);
                      setCharPickerQuery("");
                      setSearch("");
                      setSubFilter("all");
                      setSourceFilter("all");
                      setElementFilter("all");
                      setMinStarFilter("all");
                      setUseCaseFilter("all");
                      setOwnedOnly(false);
                      setVisibleLimit(48);
                    }}
                  >
                    Reset Team Filters
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid-cards">
              {filteredTeams.slice(0, visibleLimit).map((t) => {
                const isExpNote = Boolean(expandedTeamNotes[t.id]);
                const rOverall = Number(t.rating?.overall || 0);
                return (
                  <div key={t.id} className="char-card">
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 6, flexWrap: "wrap", alignItems: "flex-start" }}>
                      <div style={{ minWidth: 0, flex: "1 1 170px" }}>
                        <strong style={{ fontSize: 13.5, display: "block" }}>{t.name}</strong>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 3 }}>
                          {t.archetype && <span className="badge badge-usable" style={{ fontSize: 10.5, padding: "1px 6px" }}>{t.archetype}</span>}
                          {t.tierTag && <span className="badge badge-gold" style={{ fontSize: 10.5, padding: "1px 6px" }}>{t.tierTag}</span>}
                          <span className="badge" style={{ fontSize: 10.5, padding: "1px 6px" }}>{formatSourceLabel(t.source)}</span>
                        </div>
                      </div>
                      {rOverall > 0 && (
                        <div style={{ flexShrink: 0, textAlign: "right" }}>
                          <StarRating value={rOverall} size={13} />
                        </div>
                      )}
                    </div>

                    {t.rating && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 11 }}>
                        <span className="badge num" style={{ padding: "2px 6px", fontSize: 10.5 }}>Dmg {t.rating.damage}★</span>
                        <span className="badge num" style={{ padding: "2px 6px", fontSize: 10.5 }}>Use {t.rating.usability}★</span>
                        <span className="badge num" style={{ padding: "2px 6px", fontSize: 10.5 }}>Meta {t.rating.meta}★</span>
                        {t.useCase && (
                          <span className="muted" style={{ fontSize: 10.5, marginLeft: "auto" }}>
                            {t.useCase}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="team-row">
                      {t.members.map((m) => {
                        const ch = gameData.characters?.[m.characterId];
                        const isOwned = Boolean(owned[m.characterId]?.owned);
                        const isMatchedFilter =
                          selectedTeamChars.includes(m.characterId) ||
                          (q && (ch?.name || m.characterId || "").toLowerCase().includes(q));
                        return (
                          <div
                            key={m.characterId}
                            className={`team-slot ${isOwned ? "ready" : ""}`}
                            style={
                              isMatchedFilter
                                ? { borderColor: "var(--gold)", boxShadow: "0 0 0 1px var(--gold-soft)" }
                                : undefined
                            }
                            onClick={() => ch && onOpenChar(ch, "guide")}
                          >
                            {ch && <img src={ch.portraitUrl || ch.game8IconUrl} alt={ch.name} style={{ width: 38, height: 38, borderRadius: 8 }} />}
                            <span style={{ fontSize: 11, fontWeight: 600 }}>{ch?.name || m.characterId}</span>
                            <span className="muted" style={{ fontSize: 10 }}>{formatRoleLabel(m.role)}</span>
                          </div>
                        );
                      })}
                    </div>

                    {t.notes && (
                      <div className="muted" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
                        {isExpNote || t.notes.length <= 155 ? t.notes : `${t.notes.slice(0, 155).replace(/\s+\S*$/, "")}…`}
                        {t.notes.length > 155 && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ marginLeft: 5, padding: "1px 6px", fontSize: 10 }}
                            onClick={() => setExpandedTeamNotes((p) => ({ ...p, [t.id]: !p[t.id] }))}
                          >
                            {isExpNote ? "Less" : "More"}
                          </button>
                        )}
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: "auto", paddingTop: 4 }}>
                      {t.howToUse && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => setSelectedTeamHowTo(t)}
                        >
                          <BookOpen size={12} /> How to Use
                        </button>
                      )}
                      {onOpenInSandbox && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onOpenInSandbox(t.members.map((m) => m.characterId))}
                        >
                          <Flame size={12} /> Open in DPS Lab
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedTeamHowTo && (
            <ModalPortal>
              <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedTeamHowTo(null)}>
                <div className="modal-box" style={{ maxWidth: 740 }} onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
                    <div>
                      <h2 style={{ margin: 0 }}>{selectedTeamHowTo.name}</h2>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6, alignItems: "center" }}>
                        {selectedTeamHowTo.archetype && <span className="badge badge-usable">{selectedTeamHowTo.archetype}</span>}
                        {selectedTeamHowTo.tierTag && <span className="badge badge-gold">{selectedTeamHowTo.tierTag}</span>}
                        {selectedTeamHowTo.useCase && <span className="badge">{selectedTeamHowTo.useCase}</span>}
                        {selectedTeamHowTo.howToUse?.durationSec && (
                          <span className="badge num">~{selectedTeamHowTo.howToUse.durationSec}s Cycle</span>
                        )}
                      </div>
                    </div>
                    <button className="btn btn-sm" onClick={() => setSelectedTeamHowTo(null)} aria-label="Close">
                      <X size={16} />
                    </button>
                  </div>

                  {selectedTeamHowTo.rating && (
                    <div className="card" style={{ padding: 12, marginBottom: 12, background: "var(--bg-elev)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 8 }}>
                        <strong style={{ fontSize: 13, color: "var(--gold)" }}>Meta &amp; Use-Case Evaluation</strong>
                        <StarRating value={selectedTeamHowTo.rating.overall} size={16} />
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                        {[
                          ["Damage Ceiling", selectedTeamHowTo.rating.damage],
                          ["Usability / Comfort", selectedTeamHowTo.rating.usability],
                          ["Meta Relevance", selectedTeamHowTo.rating.meta],
                        ].map(([lbl, val]) => (
                          <div key={lbl} style={{ background: "var(--bg-surface)", borderRadius: 8, padding: "7px 9px", border: "1px solid var(--border)" }}>
                            <div className="muted" style={{ fontSize: 11, marginBottom: 3 }}>{lbl}</div>
                            <StarRating value={val} size={13} />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedTeamHowTo.notes && (
                    <div style={{ marginBottom: 12, fontSize: 13, lineHeight: 1.5, color: "var(--text-soft)" }}>
                      <strong style={{ color: "var(--text)", display: "block", marginBottom: 3 }}>Team Notes &amp; Synergy:</strong>
                      {selectedTeamHowTo.notes}
                    </div>
                  )}

                  {selectedTeamHowTo.howToUse && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {selectedTeamHowTo.howToUse.sampleRotationText && (
                        <div style={{ background: "var(--bg-elev)", border: "1px solid var(--border-gold)", borderRadius: 10, padding: "9px 12px" }}>
                          <div style={{ fontSize: 11, textTransform: "uppercase", color: "var(--gold)", marginBottom: 4, fontWeight: 700 }}>
                            Quick Rotation Order
                          </div>
                          <div className="num" style={{ fontSize: 12.5, fontWeight: 600, wordBreak: "break-word" }}>
                            {selectedTeamHowTo.howToUse.sampleRotationText}
                          </div>
                        </div>
                      )}

                      {selectedTeamHowTo.howToUse.rotation?.length > 0 && (
                        <div>
                          <strong style={{ fontSize: 13, display: "block", marginBottom: 7 }}>Step-by-Step Rotation Guide</strong>
                          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                            {selectedTeamHowTo.howToUse.rotation.map((step, idx) => {
                              const ch = gameData.characters?.[step.characterId];
                              return (
                                <div
                                  key={`${step.characterId}-${idx}`}
                                  style={{
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: 10,
                                    background: "var(--bg-elev)",
                                    border: "1px solid var(--border)",
                                    borderRadius: 10,
                                    padding: "8px 10px",
                                    cursor: ch ? "pointer" : "default",
                                  }}
                                  onClick={() => {
                                    if (!ch) return;
                                    setSelectedTeamHowTo(null);
                                    onOpenChar(ch, "guide");
                                  }}
                                >
                                  <span className="badge badge-gold num" style={{ fontSize: 11, marginTop: 4 }}>{idx + 1}</span>
                                  {ch && (
                                    <img
                                      src={ch.portraitUrl || ch.game8IconUrl}
                                      alt={ch.name}
                                      style={{ width: 34, height: 34, borderRadius: 8, objectFit: "cover", flexShrink: 0 }}
                                    />
                                  )}
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                                      <strong style={{ fontSize: 12.5 }}>{ch?.name || step.characterId}</strong>
                                      <span className="badge badge-ready num" style={{ fontSize: 11, padding: "1px 6px" }}>{step.action}</span>
                                    </div>
                                    <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>{step.note}</div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {selectedTeamHowTo.howToUse.tips?.length > 0 && (
                        <div>
                          <strong style={{ fontSize: 12.5, color: "var(--green)", display: "block", marginBottom: 4 }}>Key Tips</strong>
                          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--text-soft)", display: "flex", flexDirection: "column", gap: 3 }}>
                            {selectedTeamHowTo.howToUse.tips.map((tip, i) => <li key={i}>{tip}</li>)}
                          </ul>
                        </div>
                      )}

                      {selectedTeamHowTo.howToUse.caveats?.length > 0 && (
                        <div style={{ background: "rgba(251, 191, 36, 0.08)", border: "1px solid rgba(251, 191, 36, 0.3)", borderRadius: 10, padding: "8px 11px" }}>
                          <strong style={{ fontSize: 12, color: "var(--amber)", display: "block", marginBottom: 4 }}>Caveats &amp; Synergy Notes</strong>
                          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--amber)", display: "flex", flexDirection: "column", gap: 2 }}>
                            {selectedTeamHowTo.howToUse.caveats.map((cv, i) => <li key={i}>{cv}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </ModalPortal>
          )}

          {filteredTeams.length > visibleLimit && (
            <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => setVisibleLimit((v) => v + 48)}>
                Showing {visibleLimit} of {filteredTeams.length} — Load 48 More
              </button>
              <button className="btn" onClick={() => setVisibleLimit(filteredTeams.length)}>
                Show All ({filteredTeams.length})
              </button>
            </div>
          )}
        </>
      )}

      {section === "characters" && (
        <>
          <div className="grid-cards">
            {filteredCharacters.slice(0, visibleLimit).map((ch) => {
              const elNorm = normalizeElement(ch.element);
              return (
                <div key={ch.id} className={`char-card rarity-${ch.rarity || 5} ${elNorm ? `el-border-${elNorm}` : ""}`} style={{ cursor: "pointer" }} onClick={() => onOpenChar(ch, "guide")}>
                  <CharSplashBackdrop character={ch} />
                  <div className="char-head">
                    <img src={ch.portraitUrl || ch.game8IconUrl} alt={ch.name} className={`avatar rarity-${ch.rarity || 5}`} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                        <strong>{ch.name}</strong>
                        <span className="badge badge-gold">{ch.rarity}★</span>
                      </div>
                      <div style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 5 }} className="muted">
                        <ElementIcon element={ch.element} size={13} />
                        <span className={`el-${ch.element}`}>{ch.element?.toUpperCase()}</span>
                        <span>·</span>
                        <WeaponTypeIcon weaponType={ch.weaponType} size={13} />
                        <span>{formatRoleLabel(ch.weaponType)}</span>
                      </div>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                        {Object.entries(ch.tierRatings || {}).map(([r, t]) => (
                          <span key={r} className="badge" style={{ fontSize: 10 }}>{r}: {t}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                  {ch.overview && <div className="muted" style={{ fontSize: 12 }}>{ch.overview.slice(0, 130)}…</div>}
                  <div className="muted" style={{ fontSize: 11 }}>
                    Sources: {(ch.sources || []).map(formatSourceLabel).join(" + ")}
                  </div>
                </div>
              );
            })}
          </div>
          {filteredCharacters.length > visibleLimit && (
            <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => setVisibleLimit((v) => v + 48)}>
                Showing {visibleLimit} of {filteredCharacters.length} — Load 48 More
              </button>
              <button className="btn" onClick={() => setVisibleLimit(filteredCharacters.length)}>
                Show All ({filteredCharacters.length})
              </button>
            </div>
          )}
        </>
      )}

      {section === "bosses" && (
        <>
          <div className="grid-cards">
            {filteredBosses.slice(0, visibleLimit).map((b) => (
              <div
                key={b.id}
                className="char-card"
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedBoss(b)}
              >
                <div className="char-head">
                  {b.imageUrl && <img src={b.imageUrl} alt={b.name} className="avatar" style={{ objectFit: "cover" }} />}
                  <div>
                    <strong>{b.name}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {b.type} {b.resin ? `· ${/resin/i.test(String(b.resin)) ? b.resin : `${b.resin} Resin`}` : ""}
                    </div>
                    <div className="muted" style={{ fontSize: 11 }}>{b.location || ""}</div>
                  </div>
                </div>
                {b.immuneElements?.length > 0 && (
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {b.immuneElements.map((el) => (
                      <span key={el} className="badge badge-blacklist">Immune: {el.toUpperCase()}</span>
                    ))}
                  </div>
                )}
                {b.curatedGuide?.bring?.[0] && (
                  <div className="muted" style={{ fontSize: 11.5 }}>
                    ✦ {b.curatedGuide.bring[0]}
                  </div>
                )}
                {b.tclResistances && Object.keys(b.tclResistances).length > 0 && (
                  <div className="muted num" style={{ fontSize: 11 }}>
                    Res: {Object.entries(b.tclResistances).map(([k, v]) => `${k} ${v}`).join(" · ")}
                  </div>
                )}
                <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span className="badge badge-gold" style={{ fontSize: 11 }}>
                    <Shield size={11} /> Counter &amp; Tactics ({b.curatedGuide?.tactics?.length || 0})
                  </span>
                  {b.url && (
                    <a
                      href={b.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: 11.5 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      Game8 <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
          {filteredBosses.length > visibleLimit && (
            <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => setVisibleLimit((v) => v + 48)}>
                Showing {visibleLimit} of {filteredBosses.length} — Load 48 More
              </button>
              <button className="btn" onClick={() => setVisibleLimit(filteredBosses.length)}>
                Show All ({filteredBosses.length})
              </button>
            </div>
          )}
        </>
      )}

      {selectedBoss && (
        <ModalPortal>
          <div className="modal-backdrop" onClick={() => setSelectedBoss(null)}>
            <div className="modal-box" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 10 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  {selectedBoss.imageUrl && (
                    <img
                      src={selectedBoss.imageUrl}
                      alt={selectedBoss.name}
                      style={{ width: 62, height: 62, borderRadius: 12, objectFit: "cover", border: "1px solid var(--border-gold)" }}
                    />
                  )}
                  <div>
                    <h2 style={{ margin: 0 }}>{selectedBoss.name}</h2>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {selectedBoss.type}
                      {selectedBoss.resin ? ` · ${selectedBoss.resin} Resin` : ""}
                      {selectedBoss.location ? ` · ${selectedBoss.location}` : ""}
                    </div>
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setSelectedBoss(null)} aria-label="Close">
                  <X size={16} />
                </button>
              </div>
              <CuratedBossDossier
                boss={selectedBoss}
                onJumpToAdvisor={
                  onOpenBoss
                    ? (bid) => {
                        setSelectedBoss(null);
                        onOpenBoss(bid);
                      }
                    : null
                }
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {section === "materials" && (
        <>
          {/* Interactive Remaining Materials Calculator */}
          <div className="card" style={{ marginBottom: 16, padding: "14px 16px", position: "relative", zIndex: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
              <div>
                <strong style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 6, color: "var(--gold)" }}>
                  <Sparkles size={15} /> Remaining Upgrade Materials Calculator
                </strong>
                <div className="muted" style={{ fontSize: 12 }}>
                  Calculates materials still needed minus your current character level/talents and bag inventory (unowned characters start at Lv.1 · 1/1/1).
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`btn-chip ${matCalcMode === "whitelisted" ? "active" : ""}`}
                  style={{ fontSize: 12 }}
                  onClick={() => setMatCalcMode("whitelisted")}
                >
                  Whitelisted ({(userProfile?.whitelist || []).length})
                </button>
                <button
                  type="button"
                  className={`btn-chip ${matCalcMode === "individual" ? "active" : ""}`}
                  style={{ fontSize: 12 }}
                  onClick={() => setMatCalcMode("individual")}
                >
                  Select Characters ({matSelectedCharIds.length})
                </button>
              </div>
            </div>

            {/* Scope + Target Preset Controls */}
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
                    className={`btn-chip ${matScope === sc ? "active" : ""}`}
                    style={{ fontSize: 11.5, padding: "4px 10px" }}
                    onClick={() => setMatScope(sc)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <select
                className="select"
                style={{ fontSize: 12 }}
                value={matTargetPreset}
                onChange={(e) => setMatTargetPreset(e.target.value)}
                aria-label="Material target level preset"
              >
                <option value="guide">Targets: Guide Recommended / Farming Overrides</option>
                <option value="lv90_999">Targets: Lv.90 + Talents 9/9/9</option>
                <option value="lv90_101010">Targets: Lv.90 + Talents 10/10/10 (3 Crowns)</option>
              </select>
            </div>

            {/* Character Selection Bar (Individual Picker or Whitelisted Preview) */}
            {matCalcMode === "individual" && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 10 }}>
                {matSelectedCharIds.map((cid) => {
                  const ch = gameData.characters?.[cid];
                  return (
                    <span key={cid} className="badge badge-gold" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 8px" }}>
                      {ch && <img src={ch.portraitUrl || ch.game8IconUrl} alt={ch.name} style={{ width: 18, height: 18, borderRadius: 4, objectFit: "cover" }} />}
                      <span>{ch?.name || cid}</span>
                      <button
                        type="button"
                        onClick={() => setMatSelectedCharIds((p) => p.filter((x) => x !== cid))}
                        style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, display: "inline-flex" }}
                        aria-label={`Remove ${ch?.name || cid}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  );
                })}
                <div ref={matCharPickerRef} style={{ position: "relative" }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setShowMatCharPicker((v) => !v)}
                  >
                    <Plus size={13} /> Add Character
                  </button>
                  {showMatCharPicker && (
                    <div
                      className="card"
                      style={{
                        position: "absolute",
                        top: "calc(100% + 6px)",
                        left: 0,
                      width: "min(280px, calc(100vw - 36px))",
                        maxHeight: 320,
                        overflowY: "auto",
                        padding: 8,
                        zIndex: 60,
                        boxShadow: "0 14px 36px rgba(0,0,0,0.65)",
                      }}
                    >
                      <input
                        className="input"
                        autoFocus
                        placeholder="Search character..."
                        value={matCharPickerQuery}
                        onChange={(e) => setMatCharPickerQuery(e.target.value)}
                        style={{ width: "100%", marginBottom: 6, padding: "5px 9px", fontSize: 12.5 }}
                      />
                      {characters
                        .filter(
                          (ch) =>
                            !matSelectedCharIds.includes(ch.id) &&
                            (!matCharPickerQuery.trim() ||
                              ch.name.toLowerCase().includes(matCharPickerQuery.trim().toLowerCase()))
                        )
                        .slice(0, 32)
                        .map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              setMatSelectedCharIds((p) => [...p, ch.id]);
                              setMatCharPickerQuery("");
                              setShowMatCharPicker(false);
                            }}
                            style={{
                              width: "100%",
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              padding: "5px 7px",
                              borderRadius: 7,
                              background: "transparent",
                              border: "none",
                              color: "var(--text)",
                              cursor: "pointer",
                              textAlign: "left",
                            }}
                          >
                            <img src={ch.portraitUrl || ch.game8IconUrl} alt={ch.name} style={{ width: 22, height: 22, borderRadius: 5, objectFit: "cover" }} />
                            <span style={{ flex: 1, fontSize: 12.5 }}>{ch.name}</span>
                            <span className="muted" style={{ fontSize: 10.5 }}>
                              {owned[ch.id]?.owned ? `Lv.${owned[ch.id].level || 1}` : "Unowned"}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
                {matSelectedCharIds.length > 0 && (
                  <button type="button" className="btn btn-sm" onClick={() => setMatSelectedCharIds([])}>
                    Clear
                  </button>
                )}
              </div>
            )}

            {/* Selected Character Remaining Summary */}
            {materialsSummary.selectedCharacters.length === 0 ? (
              <div className="muted" style={{ fontSize: 12.5 }}>
                {matCalcMode === "whitelisted"
                  ? "No Whitelisted characters yet — whitelist characters in My Roster or switch to Select Characters above."
                  : "Pick one or more characters above to calculate remaining Ascension & Talent materials."}
              </div>
            ) : (
              <div>
                <div className="stat-strip stat-strip-4" style={{ marginBottom: 10 }}>
                  <div className="stat-cell">
                    <span>Characters</span>
                    <strong>{materialsSummary.selectedCharacters.length}</strong>
                  </div>
                  <div className="stat-cell">
                    <span>Remaining Mora</span>
                    <strong>{materialsSummary.totals.totalMora.toLocaleString()}</strong>
                  </div>
                  <div className="stat-cell">
                    <span>Hero&apos;s Wit Left</span>
                    <strong>{materialsSummary.totals.totalHeroWit.toLocaleString()}</strong>
                  </div>
                  <div className="stat-cell">
                    <span>{matTargetPreset === "lv90_101010" || materialsSummary.totals.totalCrowns > 0 ? "Crowns Left" : "Unique Materials Left"}</span>
                    <strong>
                      {matTargetPreset === "lv90_101010" || materialsSummary.totals.totalCrowns > 0
                        ? materialsSummary.totals.totalCrowns
                        : materialsSummary.totals.uniqueMaterialsCount}
                    </strong>
                  </div>
                </div>

                {materialsSummary.items.filter((it) => it.remaining > 0).length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "var(--green)" }}>
                    All selected characters have met their target {matScope === "both" ? "Ascension & Talent" : matScope} requirements!
                  </div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 7 }}>
                    {materialsSummary.items
                      .filter((it) => it.remaining > 0)
                      .map((it) => (
                        <div
                          key={it.name}
                          onClick={() => {
                            const matObj = materials.find((x) => x.name.toLowerCase() === it.name.toLowerCase());
                            if (matObj) setSelectedMaterial(matObj);
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            background: "var(--bg-elev)",
                            border: "1px solid var(--border)",
                            borderRadius: 9,
                            padding: "6px 9px",
                            cursor: "pointer",
                          }}
                        >
                          {it.imageUrl && (
                            <img
                              src={it.imageUrl}
                              alt={it.name}
                              className={`avatar rarity-${it.rarity || 3}`}
                              style={{ width: 32, height: 32, objectFit: "contain", flexShrink: 0 }}
                            />
                          )}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 4, alignItems: "center" }}>
                              <strong style={{ fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.name}</strong>
                              <span className="badge badge-gold num" style={{ fontSize: 10.5, padding: "1px 6px" }}>×{it.remaining}</span>
                            </div>
                            <div className="muted num" style={{ fontSize: 10, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {it.perChar.map((pc) => `${pc.name} ×${pc.count}`).join(" · ")}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid-small">
            {filteredMaterials.slice(0, visibleLimit).map((m) => {
              const usedByCount = materialUsersMap.get(m.name.toLowerCase())?.size || 0;
              const needInfo = materialsSummary.byMaterialKey.get(m.name.toLowerCase());
              return (
                <div
                  key={m.name}
                  className="char-card"
                  style={{ padding: 10, cursor: "pointer" }}
                  onClick={() => setSelectedMaterial(m)}
                >
                  <div className="char-head">
                    {m.imageUrl && <img src={m.imageUrl} alt={m.name} className={`avatar rarity-${m.rarity || 3}`} style={{ width: 44, height: 44, objectFit: "contain" }} />}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 4 }}>
                        <strong style={{ fontSize: 13 }}>{m.name}</strong>
                        {needInfo?.remaining > 0 && (
                          <span className="badge badge-gold num" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            Need ×{needInfo.remaining}
                          </span>
                        )}
                      </div>
                      <div className="muted" style={{ fontSize: 11 }}>{m.category} · {m.rarity}★</div>
                      {usedByCount > 0 && (
                        <div style={{ fontSize: 11, color: "var(--gold)", marginTop: 2 }}>
                          Used by {usedByCount} character{usedByCount === 1 ? "" : "s"}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {filteredMaterials.length > visibleLimit && (
            <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => setVisibleLimit((v) => v + 48)}>
                Showing {visibleLimit} of {filteredMaterials.length} — Load 48 More
              </button>
              <button className="btn" onClick={() => setVisibleLimit(filteredMaterials.length)}>
                Show All ({filteredMaterials.length})
              </button>
            </div>
          )}
        </>
      )}

      {selectedMaterial && (
        <ModalPortal>
          <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setSelectedMaterial(null)}>
            <div className="modal-box" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  {selectedMaterial.imageUrl && (
                    <img
                      src={selectedMaterial.imageUrl}
                      alt={selectedMaterial.name}
                      className={`avatar rarity-${selectedMaterial.rarity || 3}`}
                      style={{ width: 48, height: 48, objectFit: "contain" }}
                    />
                  )}
                  <div>
                    <h3 style={{ margin: 0 }}>{selectedMaterial.name}</h3>
                    <div className="muted" style={{ fontSize: 12 }}>{selectedMaterial.category} · {selectedMaterial.rarity}★</div>
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setSelectedMaterial(null)} aria-label="Close">
                  <X size={16} />
                </button>
              </div>
              {(() => {
                const needEntry = materialsSummary.byMaterialKey.get(selectedMaterial.name.toLowerCase());
                const users = [...(materialUsersMap.get(selectedMaterial.name.toLowerCase())?.values() || [])];
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {needEntry && (
                      <div className="card" style={{ padding: 10, background: "var(--bg-elev)", border: "1px solid var(--border-gold)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                          <strong style={{ fontSize: 12.5, color: "var(--gold)" }}>
                            Remaining for Selected Characters ({matScope === "both" ? "Ascension + Talents" : matScope})
                          </strong>
                          <span className="badge badge-gold num">
                            Need ×{needEntry.remaining}{needEntry.inBag > 0 ? ` (${needEntry.inBag} in bag)` : ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {needEntry.perChar.map((pc) => (
                            <span key={pc.id} className="badge num" style={{ fontSize: 11 }}>
                              {pc.name}: ×{pc.count}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {users.length === 0 ? (
                      <div className="muted" style={{ fontSize: 13 }}>No character ascension/talent mapping listed for this exact material tier.</div>
                    ) : (
                      <div>
                        <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
                          All Characters Requiring {selectedMaterial.name} ({users.length}):
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                          {users.map((ch) => (
                            <button
                              key={ch.id}
                              className="char-chip-mini"
                              onClick={() => {
                                setSelectedMaterial(null);
                                onOpenChar(ch, "mybuild");
                              }}
                            >
                              <img src={ch.portraitUrl || ch.game8IconUrl} alt={ch.name} />
                              <span>{ch.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
