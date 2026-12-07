import React, { useMemo, useState } from "react";
import { Search, ExternalLink, Layers, Sparkles, SlidersHorizontal, RefreshCw, Shield } from "lucide-react";
import {
  computeDomainEfficiencyPlan,
  rankDustOfEnlightenmentCandidates,
  analyzeArtifactVault,
} from "../engine/artifactGrader.js";
import { CollapsibleCard, EditableNumInput } from "./CelestiaDecor.jsx";
import { formatGoodStatKey } from "../utils/formatters.js";

export default function ArtifactsArchive({ gameData, userProfile, onOpenChar, onUpdatePrefs }) {
  const [search, setSearch] = useState("");
  const [useCaseFilter, setUseCaseFilter] = useState("all");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [visibleSets, setVisibleSets] = useState(24);
  const [vaultFilter, setVaultFilter] = useState("all");
  const [vaultSlotFilter, setVaultSlotFilter] = useState("all");

  const ownedElixirs = Number(userProfile?.preferences?.sanctifyingElixir) || 0;
  const ownedDust = Number(userProfile?.preferences?.dustOfEnlightenment) || 0;

  const domainPlan = useMemo(
    () => computeDomainEfficiencyPlan(gameData, userProfile),
    [gameData, userProfile]
  );

  const dustCandidates = useMemo(
    () => rankDustOfEnlightenmentCandidates(gameData, userProfile),
    [gameData, userProfile]
  );

  const vault = useMemo(
    () => analyzeArtifactVault(gameData, userProfile),
    [gameData, userProfile]
  );

  const visibleVaultItems = useMemo(() => {
    return vault.items
      .filter((it) => {
        if (vaultFilter === "keep" && it.recommendation !== "Keep / Gem" && it.recommendation !== "Lock Candidate") return false;
        if (vaultFilter === "fodder" && !it.recommendation.includes("Fodder")) return false;
        if (vaultSlotFilter !== "all" && it.piece.slotKey !== vaultSlotFilter) return false;
        return true;
      })
      .slice(0, 60);
  }, [vault.items, vaultFilter, vaultSlotFilter]);

  const artifacts = useMemo(
    () =>
      Object.values(gameData.artifacts || {}).sort(
        (a, b) => (b.maxRarity || 0) - (a.maxRarity || 0) || a.name.localeCompare(b.name)
      ),
    [gameData]
  );

  const allUseCases = useMemo(() => {
    const s = new Set();
    for (const a of artifacts) {
      for (const uc of a.useCases || []) s.add(uc);
    }
    return [...s].sort();
  }, [artifacts]);

  const q = search.toLowerCase();
  const filtered = useMemo(() => {
    return artifacts.filter((a) => {
      if (rarityFilter !== "all" && String(a.maxRarity || 5) !== rarityFilter) return false;
      if (useCaseFilter !== "all" && !(a.useCases || []).includes(useCaseFilter)) return false;
      if (q) {
        const hitChar = (a.bestCharacters || []).some((c) => c.name.toLowerCase().includes(q));
        const hitText =
          a.name.toLowerCase().includes(q) ||
          (a.twoPiece || "").toLowerCase().includes(q) ||
          (a.fourPiece || "").toLowerCase().includes(q);
        if (!hitChar && !hitText) return false;
      }
      return true;
    });
  }, [artifacts, rarityFilter, useCaseFilter, q]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Artifacts Archive</h2>
          <p>
            Artifact sets with 2-Piece &amp; 4-Piece effects, personal Domain / Strongbox / Sanctifying Elixir efficiency ROI, and best character fits (Game8 &amp; KQM references).
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="badge badge-gold num">{filtered.length} / {artifacts.length} sets</span>
        </div>
      </div>

      {/* Personal Domain Efficiency, Strongbox & Sanctifying Elixir Advisor */}
      {(domainPlan.domainTargets.length > 0 || domainPlan.elixirRecommendations.length > 0) && (
        <CollapsibleCard
          id="artifacts-domain-roi"
          title="Resin Domain Efficiency, Strongbox & Sanctifying Elixir Advisor"
          subtitle="Ranks artifact domains where multiple Owned & Whitelisted characters need upgrades simultaneously, plus high-ROI Elixir craft targets."
          icon={<Layers size={18} color="var(--gold)" />}
          badge={<span className="badge badge-gold num">{domainPlan.domainTargets.length} domains ranked</span>}
          style={{ marginBottom: 16 }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
            <div>
              <strong style={{ fontSize: 12.5, color: "var(--gold)", display: "block", marginBottom: 6 }}>
                Top Value Artifact Domains to Farm
              </strong>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {domainPlan.domainTargets.slice(0, 6).map((dom, idx) => (
                  <div key={dom.domainName} style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 9, padding: "8px 10px", fontSize: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <strong>#{idx + 1} {dom.domainName}</strong>
                      <span className="badge badge-gold num">{dom.characterCount} {dom.characterCount === 1 ? "char" : "chars"}</span>
                    </div>
                    <div className="muted" style={{ fontSize: 11.5, marginTop: 3 }}>
                      Sets: {dom.sets.map((s) => s.artifact.name).join(" + ")}
                      {dom.whitelistedCount > 0 ? ` · ${dom.whitelistedCount} whitelisted` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              {domainPlan.strongboxTargets.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <strong style={{ fontSize: 12.5, color: "var(--gold)", display: "block", marginBottom: 6 }}>
                    Strongbox Conversion Priorities (5★ Fodder)
                  </strong>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {domainPlan.strongboxTargets.slice(0, 6).map((sb) => (
                      <span key={sb.setId} className="badge badge-ready num">
                        {sb.artifact.name} ({sb.characters.length} {sb.characters.length === 1 ? "char" : "chars"})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {domainPlan.elixirRecommendations.length > 0 && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                    <strong style={{ fontSize: 12.5, color: "var(--purple)", display: "flex", alignItems: "center", gap: 5 }}>
                      <Sparkles size={13} /> Best Sanctifying Elixir Craft Targets
                    </strong>
                    {onUpdatePrefs && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5 }} title="Highlights pieces you can craft right now in green and sorts them first">
                        <span className="muted">Elixirs Owned:</span>
                        <EditableNumInput
                          min={0}
                          fallback={0}
                          emptyCommit={0}
                          ariaLabel="Elixirs Owned"
                          style={{ width: 62, padding: "2px 6px", fontSize: 12 }}
                          value={ownedElixirs}
                          onCommit={(v) => onUpdatePrefs({ sanctifyingElixir: v })}
                        />
                      </div>
                    )}
                  </div>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 5 }}>
                    {ownedElixirs > 0
                      ? `Highlighting targets craftable with your ${ownedElixirs} Sanctifying Elixir(s).`
                      : "Enter your Elixirs above to highlight craftable pieces."}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    {[...domainPlan.elixirRecommendations]
                      .sort((a, b) => (ownedElixirs >= b.elixirCost ? 1 : 0) - (ownedElixirs >= a.elixirCost ? 1 : 0))
                      .slice(0, 5)
                      .map((el, idx) => (
                      <div
                        key={`${el.character.id}-${el.slot}-${idx}`}
                        style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 9px", fontSize: 11.5, cursor: "pointer" }}
                        onClick={() => onOpenChar(el.character, "mybuild")}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ flex: "1 1 150px", minWidth: 0 }}>
                            <strong>{el.character.name}</strong> · <span style={{ textTransform: "uppercase" }}>{el.slot}</span> ({el.recommendedMainStat})
                          </span>
                          <span className={`badge num ${ownedElixirs >= el.elixirCost ? "badge-ready" : "badge-gold"}`} style={{ fontSize: 10, whiteSpace: "nowrap", flexShrink: 0 }}>
                            {el.elixirCost} Elixirs {ownedElixirs >= el.elixirCost ? "✓ Craftable" : ""}
                          </span>
                        </div>
                        <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{el.setName} — {el.reason}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </CollapsibleCard>
      )}

      {/* Dust of Enlightenment Substat Reroll Candidates */}
      {dustCandidates.length > 0 && (
        <CollapsibleCard
          id="artifacts-dust-roi"
          defaultOpen={false}
          title="Dust of Enlightenment — Substat Reroll ROI Advisor"
          subtitle="Equipped Lv.20 5★ pieces with 2+ desired substat lines that rolled poorly — highest expected upgrade ceiling when reshaped."
          icon={<RefreshCw size={17} color="var(--gold)" />}
          badge={<span className="badge badge-gold num">{dustCandidates.length} candidates</span>}
          headerRight={
            onUpdatePrefs && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }} title="Tracks how many Dust of Enlightenment charges you own (1 charge per 5★ reshape)">
                <span className="muted">Dust Owned:</span>
                <EditableNumInput
                  min={0}
                  fallback={0}
                  emptyCommit={0}
                  ariaLabel="Dust Owned"
                  style={{ width: 62, padding: "3px 6px", fontSize: 12 }}
                  value={ownedDust}
                  onCommit={(v) => onUpdatePrefs({ dustOfEnlightenment: v })}
                />
                {ownedDust > 0 && (
                  <span className="badge badge-ready num" style={{ fontSize: 10.5 }}>
                    {Math.min(ownedDust, dustCandidates.length)} Ready
                  </span>
                )}
              </div>
            )
          }
          style={{ marginBottom: 16 }}
        >
          <div className="grid-small">
            {dustCandidates.map((dc, idx) => (
              <div
                key={`${dc.character.id}-${dc.piece.id || idx}`}
                style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 10, padding: 10, fontSize: 12, cursor: "pointer" }}
                onClick={() => onOpenChar(dc.character, "mybuild")}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <strong>{dc.character.name} · {dc.piece.slotKey.toUpperCase()}</strong>
                  <span className={`badge num ${dc.hasDoubleCrit ? "badge-gold" : ""}`}>
                    RV {dc.gradeInfo.rvPct}% · CV {dc.gradeInfo.cv}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                  {dc.setName} · {formatGoodStatKey(dc.piece.mainStatKey)}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-soft)" }}>{dc.reason}</div>
              </div>
            ))}
          </div>
        </CollapsibleCard>
      )}

      {/* Artifact Bag Vault & Strongbox Salvage Grader */}
      {vault.items.length > 0 && (
        <CollapsibleCard
          id="artifacts-bag-vault"
          defaultOpen={false}
          title="Artifact Vault & Strongbox Salvage Grader"
          subtitle="Reviews your stored GOOD inventory pieces by Roll Value (RV%) & Crit Value to identify Gems to lock vs safe Strongbox fodder."
          icon={<Shield size={17} color="var(--gold)" />}
          badge={<span className="badge num">{vault.keepCount} keep · {vault.fodderCount} fodder</span>}
          style={{ marginBottom: 16 }}
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            {[
              ["all", `All Stored (${vault.items.length})`],
              ["keep", `Keep / Lock (${vault.keepCount})`],
              ["fodder", `Strongbox Fodder (${vault.fodderCount})`],
            ].map(([id, lbl]) => (
              <button key={id} className={`btn-chip ${vaultFilter === id ? "active" : ""}`} onClick={() => setVaultFilter(id)}>
                {lbl}
              </button>
            ))}
            <select className="select" value={vaultSlotFilter} onChange={(e) => setVaultSlotFilter(e.target.value)}>
              <option value="all">All 5 Slots</option>
              {["flower", "plume", "sands", "goblet", "circlet"].map((sl) => (
                <option key={sl} value={sl}>{sl.toUpperCase()}</option>
              ))}
            </select>
          </div>
          <div className="grid-small">
            {visibleVaultItems.map((it) => (
              <div key={it.id} style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 10, padding: 10, fontSize: 11.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <strong style={{ textTransform: "uppercase" }}>{it.piece.slotKey} (+{it.piece.level})</strong>
                  <span className={`badge ${it.badgeClass}`} style={{ fontSize: 10 }}>{it.recommendation}</span>
                </div>
                <div style={{ fontWeight: 600 }}>{it.setName}</div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {formatGoodStatKey(it.piece.mainStatKey)} · {it.gradeInfo.grade} (RV {it.gradeInfo.rvPct}% · CV {it.gradeInfo.cv})
                </div>
                <div className="muted num" style={{ fontSize: 10.5, marginTop: 4 }}>
                  {it.gradeInfo.substatDetails.map((s) => `${s.label} ${s.value}`).join(" · ")}
                </div>
                {it.bestHolderChar && (
                  <button
                    className="btn btn-sm"
                    style={{ marginTop: 6, padding: "2px 7px", fontSize: 10.5 }}
                    onClick={() => onOpenChar(it.bestHolderChar, "swaps")}
                  >
                    Fits {it.bestHolderChar.name}
                  </button>
                )}
              </div>
            ))}
          </div>
        </CollapsibleCard>
      )}

      {(() => {
        const extraFilterCount = [useCaseFilter, rarityFilter].filter((v) => v !== "all").length;
        const hasAny = Boolean(search) || extraFilterCount > 0;
        return (
          <>
            <div className="toolbar" style={{ marginBottom: 10 }}>
              <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 280 }}>
                <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--text-muted)" }} />
                <input
                  className="input"
                  style={{ paddingLeft: 30, width: "100%" }}
                  placeholder="Search set, bonus, or character..."
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setVisibleSets(24); }}
                />
              </div>

              <button
                className={`btn btn-sm ${showFilters || extraFilterCount > 0 ? "btn-primary" : ""}`}
                onClick={() => setShowFilters((s) => !s)}
              >
                <SlidersHorizontal size={13} /> Filters{extraFilterCount > 0 ? ` (${extraFilterCount})` : ""}
              </button>

              {hasAny && (
                <button
                  className="btn btn-sm"
                  onClick={() => { setSearch(""); setUseCaseFilter("all"); setRarityFilter("all"); setVisibleSets(24); }}
                >
                  Reset
                </button>
              )}
            </div>

            {showFilters && (
              <div className="filter-popover-panel">
                <div className="field">
                  <label>Use Case</label>
                  <select className="select" value={useCaseFilter} onChange={(e) => { setUseCaseFilter(e.target.value); setVisibleSets(24); }}>
                    <option value="all">All Use Cases</option>
                    {allUseCases.map((uc) => (
                      <option key={uc} value={uc}>{uc}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Max Set Rarity</label>
                  <select className="select" value={rarityFilter} onChange={(e) => { setRarityFilter(e.target.value); setVisibleSets(24); }}>
                    <option value="all">All Max Rarities</option>
                    <option value="5">5★ Sets</option>
                    <option value="4">4★ Sets</option>
                  </select>
                </div>
              </div>
            )}
          </>
        );
      })()}

      <div className="grid-cards">
        {filtered.slice(0, visibleSets).map((a) => (
          <div key={a.id} className={`char-card rarity-${a.maxRarity || 5}`}>
            <div className="char-head">
              <img
                src={a.imageUrl || a.game8ImageUrl}
                alt={a.name}
                className={`avatar rarity-${a.maxRarity || 5}`}
                style={{ objectFit: "contain", padding: 4 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <strong>{a.name}</strong>
                  <span className="badge badge-gold">Max {a.maxRarity || 5}★</span>
                </div>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                  {(a.sources || []).join(" + ")}
                </div>
              </div>
            </div>

            {a.useCases?.length > 0 && (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {a.useCases.map((uc) => (
                  <span key={uc} className="badge" style={{ fontSize: 10.5, color: "var(--blue)" }}>{uc}</span>
                ))}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
              {a.twoPiece && (
                <div style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 9px" }}>
                  <strong>2-Piece:</strong> <span className="muted">{a.twoPiece}</span>
                </div>
              )}
              {a.fourPiece && (
                <div style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 9px" }}>
                  <strong>4-Piece:</strong> <span className="muted">{a.fourPiece}</span>
                </div>
              )}
            </div>

            {a.bestCharacters?.length > 0 && (
              <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                <div className="muted" style={{ fontSize: 10.5, textTransform: "uppercase", marginBottom: 6 }}>
                  Best Characters ({a.bestCharacters.length})
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {a.bestCharacters.slice(0, 10).map((bc) => {
                    const chObj = gameData.characters?.[bc.characterId];
                    return (
                      <button
                        key={bc.characterId}
                        className="char-chip-mini"
                        title={`${bc.name} (${bc.comboType} · ${bc.buildLabel}${bc.mainStats ? ` · ${bc.mainStats}` : ""})`}
                        onClick={() => chObj && onOpenChar(chObj, "guide")}
                      >
                        <img src={chObj?.portraitUrl || bc.portraitUrl} alt={bc.name} />
                        <span>{bc.name}</span>
                        {bc.priority === 1 && <span style={{ color: "var(--gold)", fontWeight: 700 }}>BiS</span>}
                        {bc.comboType === "2pc+2pc" && <span className="muted" style={{ fontSize: 10 }}>2pc</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {a.url && (
              <div style={{ marginTop: "auto", fontSize: 11.5 }}>
                <a href={a.url} target="_blank" rel="noreferrer">
                  Game8 Set Page <ExternalLink size={11} />
                </a>
              </div>
            )}
          </div>
        ))}
      </div>

      {filtered.length > visibleSets && (
        <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => setVisibleSets((v) => v + 24)}>
            Showing {visibleSets} of {filtered.length} — Load 24 More
          </button>
          <button className="btn" onClick={() => setVisibleSets(filtered.length)}>
            Show All ({filtered.length})
          </button>
        </div>
      )}
    </div>
  );
}
