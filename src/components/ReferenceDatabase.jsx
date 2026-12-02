import React, { useMemo, useState } from "react";
import { Search, ExternalLink, X, Shield, Flame } from "lucide-react";
import { ElementIcon, WeaponTypeIcon, CharSplashBackdrop, normalizeElement, ModalPortal } from "./CelestiaDecor.jsx";
import { CuratedBossDossier } from "./GuideBlocks.jsx";
import { formatRoleLabel, formatSourceLabel } from "../utils/formatters.js";

export default function ReferenceDatabase({ gameData, userProfile, onOpenChar, onOpenBoss, onOpenInSandbox }) {
  const [section, setSection] = useState("teams");
  const [search, setSearch] = useState("");
  const [subFilter, setSubFilter] = useState("all");
  const [matRarityFilter, setMatRarityFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [elementFilter, setElementFilter] = useState("all");
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(48);
  const [expandedTeamNotes, setExpandedTeamNotes] = useState({});
  const [selectedBoss, setSelectedBoss] = useState(null);
  const [selectedMaterial, setSelectedMaterial] = useState(null);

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

  const q = search.toLowerCase();

  const filteredTeams = useMemo(() => {
    return teams.filter((t) => {
      if (subFilter !== "all" && t.tierTag !== subFilter) return false;
      if (sourceFilter !== "all" && t.source !== sourceFilter) return false;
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
      if (q) {
        const hit =
          (t.name || "").toLowerCase().includes(q) ||
          (t.archetype || "").toLowerCase().includes(q) ||
          (t.members || []).some((m) => (gameData.characters?.[m.characterId]?.name || "").toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [teams, subFilter, sourceFilter, elementFilter, ownedOnly, q, gameData, owned]);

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
    () => bosses.filter((b) => (!q || b.name.toLowerCase().includes(q)) && (subFilter === "all" || b.type === subFilter)),
    [bosses, q, subFilter]
  );

  const filteredMaterials = useMemo(
    () =>
      materials.filter(
        (m) =>
          (!q || m.name.toLowerCase().includes(q) || (m.category || "").toLowerCase().includes(q)) &&
          (subFilter === "all" || m.category === subFilter) &&
          (matRarityFilter === "all" || String(m.rarity || 3) === matRarityFilter)
      ),
    [materials, q, subFilter, matRarityFilter]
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
              setSearch("");
              setVisibleLimit(48);
            }}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div style={{ position: "relative" }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--text-muted)" }} />
          <input
            className="input"
            style={{ paddingLeft: 30, width: 250 }}
            placeholder={`Search ${section}...`}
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
            <span className="badge badge-gold num" style={{ marginLeft: "auto" }}>
              {filteredMaterials.length} / {materials.length} materials
            </span>
          </>
        )}

        {section === "teams" && (
          <>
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
          <div className="grid-cards">
            {filteredTeams.slice(0, visibleLimit).map((t) => {
              const isExpNote = Boolean(expandedTeamNotes[t.id]);
              return (
                <div key={t.id} className="char-card">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <strong style={{ fontSize: 13.5 }}>{t.name}</strong>
                    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      {t.tierTag && <span className="badge badge-gold">{t.tierTag}</span>}
                      <span className="badge">{formatSourceLabel(t.source)}</span>
                    </div>
                  </div>
                  <div className="team-row">
                    {t.members.map((m) => {
                      const ch = gameData.characters?.[m.characterId];
                      const isOwned = Boolean(owned[m.characterId]?.owned);
                      return (
                        <div
                          key={m.characterId}
                          className={`team-slot ${isOwned ? "ready" : ""}`}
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
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      {isExpNote || t.notes.length <= 145 ? t.notes : `${t.notes.slice(0, 145).replace(/\s+\S*$/, "")}…`}
                      {t.notes.length > 145 && (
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
                  {onOpenInSandbox && (
                    <div style={{ marginTop: "auto", paddingTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onOpenInSandbox(t.members.map((m) => m.characterId))}
                      >
                        <Flame size={12} /> Open in DPS Lab
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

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
                    <div className="muted" style={{ fontSize: 12 }}>{b.type} {b.resin ? `· ${b.resin} Resin` : ""}</div>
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
          <div className="grid-small">
            {filteredMaterials.slice(0, visibleLimit).map((m) => {
              const usedByCount = materialUsersMap.get(m.name.toLowerCase())?.size || 0;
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
                      <strong style={{ fontSize: 13 }}>{m.name}</strong>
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
          <div className="modal-backdrop" onClick={() => setSelectedMaterial(null)}>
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
                const users = [...(materialUsersMap.get(selectedMaterial.name.toLowerCase())?.values() || [])];
                if (users.length === 0) {
                  return <div className="muted" style={{ fontSize: 13 }}>No character ascension/talent mapping listed for this exact material tier.</div>;
                }
                return (
                  <div>
                    <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
                      Characters Requiring {selectedMaterial.name} ({users.length}):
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
                );
              })()}
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
