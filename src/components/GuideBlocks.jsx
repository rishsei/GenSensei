import React, { useMemo, useState } from "react";
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Swords,
  Shield,
  Zap,
  Users,
  Layers,
  Star,
  BookOpen,
  ExternalLink,
  HelpCircle,
  ChevronDown,
  ChevronRight,
  Compass,
} from "lucide-react";
import { ElementIcon, WeaponTypeIcon } from "./CelestiaDecor.jsx";

function cleanGuideBulletList(items = [], excludeSet = null) {
  const seen = new Set();
  const out = [];
  for (const raw of items || []) {
    if (!raw || typeof raw !== "string") continue;
    const parts = raw
      .split(/\s*(?:•|\n+\s*[\*\-•])\s*/)
      .map((s) => s.replace(/^[\s•*\-–]+/, "").trim())
      .filter((s) => s.length >= 12);
    for (const p of parts) {
      const norm = p.toLowerCase();
      if (excludeSet && excludeSet.has(norm)) continue;
      if (seen.has(norm)) continue;
      seen.add(norm);
      out.push(p);
    }
  }
  return out;
}

function classifyComboToken(tok) {
  if (!tok) return "neutral";
  if (tok === "→" || tok === ">" || tok === "/") return "arrow";
  if (tok === "D" || tok === "J" || tok === "W") return "cancel";
  if (/^(?:h\d*E|tE|s[EQC]|E|Q)/i.test(tok)) return "skill";
  if (tok.startsWith("(") || tok.startsWith("[")) return "group";
  if (tok === "Team") return "team";
  return "attack";
}

export function ComboSequence({ sequence, tokens = [], legend = [] }) {
  const legendMap = useMemo(() => {
    const m = {};
    for (const item of legend || []) {
      if (item?.symbol) m[item.symbol] = item.meaning;
    }
    return m;
  }, [legend]);

  const list = tokens?.length > 0 ? tokens : sequence ? [sequence] : [];
  if (list.length === 0) return null;

  return (
    <span className="combo-seq" title={sequence}>
      {list.map((tok, i) => {
        const cls = classifyComboToken(tok);
        if (cls === "arrow") {
          return (
            <span key={i} className="combo-arrow" aria-hidden="true">
              {tok === ">" ? "→" : tok}
            </span>
          );
        }
        const tip = legendMap[tok] || legendMap[tok.replace(/\d+$/, "")] || tok;
        return (
          <kbd key={i} className={`combo-keycap combo-keycap-${cls}`} title={tip}>
            {tok}
          </kbd>
        );
      })}
    </span>
  );
}

export function ComboLegendToggle({ legend = [] }) {
  const [open, setOpen] = useState(false);
  if (!legend?.length) return null;

  return (
    <div style={{ marginTop: 6 }}>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => setOpen((v) => !v)}
        style={{ fontSize: 11.5 }}
      >
        <HelpCircle size={12} /> {open ? "Hide" : "Show"} Combo Notation Key ({legend.length})
      </button>
      {open && (
        <div className="guide-legend-grid">
          {legend.map((it) => (
            <div key={it.symbol} className="guide-legend-item">
              <kbd className="combo-keycap combo-keycap-skill">{it.symbol}</kbd>
              <span className="muted">{it.meaning}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function FormattedGuideTable({ headers = [], rows = [], caption }) {
  if (!headers?.length && !rows?.length) return null;
  return (
    <div className="guide-table-block">
      {caption && <div className="guide-sublabel">{caption}</div>}
      <div className="table-wrap guide-table-wrap">
        <table className="guide-table">
          {headers?.length > 0 && (
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((r, rIdx) => (
              <tr key={rIdx}>
                {r.map((cell, cIdx) => (
                  <td key={cIdx} className={cIdx === 0 ? "guide-table-lead" : "num"}>
                    {cell || "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ArtifactMainStatTriplet({ mainStats }) {
  if (!mainStats) return null;
  const slots = [
    ["Sands", mainStats.sands],
    ["Goblet", mainStats.goblet],
    ["Circlet", mainStats.circlet],
  ];
  return (
    <div className="mainstat-triplet-wrap">
      <div className="mainstat-triplet">
        {slots.map(([lbl, val]) => (
          <div key={lbl} className="mainstat-cell">
            <span className="guide-sublabel">{lbl}</span>
            <strong>{val || "Flexible"}</strong>
          </div>
        ))}
      </div>
      {mainStats.substatPriority && (
        <div className="substat-prio-row">
          <span className="badge badge-gold">Substats</span>
          <span>{mainStats.substatPriority}</span>
        </div>
      )}
    </div>
  );
}

export function CuratedBossDossier({ boss, onJumpToAdvisor, compact = false }) {
  if (!boss) return null;
  const cg = boss.curatedGuide || {};
  const bring = cg.bring || [];
  const avoid = cg.avoid || [];
  const resProfile = cg.resProfile || [];
  const tactics = cg.tactics || [];

  return (
    <div className="curated-boss-dossier">
      {(bring.length > 0 || avoid.length > 0) && (
        <div className="counter-banner-grid">
          {bring.length > 0 && (
            <div className="counter-box counter-box-bring">
              <div className="guide-sublabel" style={{ color: "var(--green)" }}>
                <CheckCircle2 size={12} /> Bring / Win Condition
              </div>
              <ul className="guide-bullet-list">
                {bring.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}
          {avoid.length > 0 && (
            <div className="counter-box counter-box-avoid">
              <div className="guide-sublabel" style={{ color: "var(--red)" }}>
                <AlertTriangle size={12} /> Resistances &amp; Warnings
              </div>
              <ul className="guide-bullet-list">
                {avoid.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {resProfile.length > 0 && (
        <div className="res-meter-section">
          <div className="guide-sublabel">Elemental &amp; Physical RES Profile</div>
          <div className="res-meter-grid">
            {resProfile.map((r) => (
              <div key={r.element} className={`res-meter-chip res-tone-${r.tone}`}>
                <span className="res-el">{r.element}</span>
                <strong className="num">{r.display}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {tactics.length > 0 && (
        <div className={compact ? "tactics-grid-compact" : "tactics-grid"}>
          {tactics.map((t, idx) => (
            <div key={idx} className="tactic-card">
              <div className="tactic-title">{t.title}</div>
              {t.points?.map((pt, pIdx) => (
                <p key={pIdx} className="tactic-body">
                  {pt}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}

      {!compact && boss.drops?.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="guide-sublabel">Boss Ascension &amp; Material Drops</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
            {boss.drops.map((d, i) => (
              <span key={i} className="badge">{d}</span>
            ))}
          </div>
        </div>
      )}

      {!compact && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
          <div style={{ display: "flex", gap: 12, fontSize: 12 }}>
            {boss.url && (
              <a href={boss.url} target="_blank" rel="noreferrer">
                Game8 Boss Page <ExternalLink size={11} />
              </a>
            )}
            {boss.tclUrl && (
              <a href={boss.tclUrl} target="_blank" rel="noreferrer">
                KQM TCL Data <ExternalLink size={11} />
              </a>
            )}
          </div>
          {onJumpToAdvisor && (
            <button className="btn btn-sm btn-primary" onClick={() => onJumpToAdvisor(boss.id)}>
              <Compass size={13} /> Open in Encounter Advisor
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function CuratedCharacterGuide({
  character,
  gameData,
  initialSection = "summary",
  onOpenChar,
}) {
  const [subTab, setSubTab] = useState(initialSection || "summary");
  const [showRawKqm, setShowRawKqm] = useState(false);

  const cg = character?.curatedGuide || {};
  const builds = character?.builds || [];
  const primaryBuild = builds[0] || null;
  const comboLegend = gameData?.meta?.comboNotationLegend || [];
  const kqm = character?.kqm || {};

  const sectionTabs = [
    ["summary", "Quick Dossier", BookOpen],
    ["gear", "Gear & ER Matrix", Layers],
    ["combos", "Combos & Talents", Swords],
    ["constellations", "Constellations", Star],
    ["teams", "Teammates & Comps", Users],
    ["sources", "Scaling & Sources", HelpCircle],
  ];

  const renderTeammateButton = (cid, label, isStarred, keyPrefix) => {
    const targetChar = cid ? gameData?.characters?.[cid] : null;
    if (!targetChar) {
      return (
        <span key={keyPrefix} className="badge" style={{ fontSize: 11.5 }}>
          {label}
        </span>
      );
    }
    return (
      <button
        key={keyPrefix}
        type="button"
        className={`char-chip-mini ${isStarred ? "char-chip-starred" : ""}`}
        onClick={() => onOpenChar && onOpenChar(targetChar, "guide")}
        title={`Inspect ${targetChar.name}'s guide`}
      >
        {(targetChar.portraitUrl || targetChar.game8IconUrl) && (
          <img src={targetChar.portraitUrl || targetChar.game8IconUrl} alt={targetChar.name} />
        )}
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Sub-navigation bar */}
      <div className="guide-subnav">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {sectionTabs.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              className={`btn-chip ${subTab === id ? "active" : ""}`}
              onClick={() => setSubTab(id)}
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Icon size={12} /> {label}
            </button>
          ))}
        </div>
        {cg.patch && <span className="badge badge-gold">KQM Patch {cg.patch}</span>}
      </div>

      {/* 1. QUICK DOSSIER (Concise curated cheat sheet + TL;DR) */}
      {subTab === "summary" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
              <strong style={{ color: "var(--gold)" }}>Role &amp; Kit Overview</strong>
              {cg.talents?.recLevels?.na != null && (
                <span className="badge badge-gold num">
                  Target Lv.{primaryBuild?.recLevel || 90} · Talents {cg.talents.recLevels.na}/{cg.talents.recLevels.skill}/{cg.talents.recLevels.burst}
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>
              {cg.overview || character.overview || "No curated overview available."}
            </p>
            {cg.talents?.priority?.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                <span className="guide-sublabel" style={{ margin: 0 }}>Talent Priority:</span>
                {cg.talents.priority.map((tp, idx) => (
                  <React.Fragment key={tp}>
                    {idx > 0 && <span className="muted">›</span>}
                    <span className="badge badge-gold">{tp}</span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          {cg.playstyles?.length > 0 && (
            <div className="guide-playstyle-grid">
              {cg.playstyles.map((ps, idx) => (
                <div key={idx} className="card" style={{ padding: 14 }}>
                  <strong style={{ color: "var(--gold)", fontSize: 13.5, display: "block", marginBottom: 4 }}>
                    {ps.name}
                  </strong>
                  {ps.summary && <p style={{ margin: 0, fontSize: 13, color: "var(--text-soft)" }}>{ps.summary}</p>}
                </div>
              ))}
            </div>
          )}

          {(cg.pros?.length > 0 || cg.cons?.length > 0) && (() => {
            const cleanCons = cleanGuideBulletList(cg.cons);
            const consSet = new Set(cleanCons.map((s) => s.toLowerCase()));
            const cleanPros = cleanGuideBulletList(cg.pros, consSet);
            return (cleanPros.length > 0 || cleanCons.length > 0) && (
            <div className="card">
              <div className="pros-cons-grid">
                <div>
                  <div className="guide-sublabel" style={{ color: "var(--green)" }}>
                    <CheckCircle2 size={12} /> Strengths
                  </div>
                  <ul className="guide-bullet-list">
                    {cleanPros.slice(0, 6).map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="guide-sublabel" style={{ color: "var(--red)" }}>
                    <AlertTriangle size={12} /> Weaknesses &amp; Caveats
                  </div>
                  <ul className="guide-bullet-list">
                    {cleanCons.slice(0, 6).map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
            );
          })()}

          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
              <strong style={{ color: "var(--gold)" }}>Core Build Blueprint</strong>
              <button type="button" className="btn btn-sm" onClick={() => setSubTab("gear")}>
                Full Gear &amp; ER Details →
              </button>
            </div>
            <ArtifactMainStatTriplet mainStats={cg.gear?.mainStats} />

            {primaryBuild && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10, marginTop: 12 }}>
                <div>
                  <div className="guide-sublabel">Top Weapons</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {(primaryBuild.weaponOptions || []).slice(0, 3).map((wo, idx) => (
                      <div key={idx} className="guide-mini-item">
                        {wo.imageUrl && <img src={wo.imageUrl} alt={wo.name} />}
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 12.5 }}>{wo.name}</div>
                          <div className="muted" style={{ fontSize: 11 }}>
                            {wo.role?.toUpperCase()} · R{wo.recRefinement || 1} · {wo.substat || ""}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="guide-sublabel">Recommended Sets</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {(primaryBuild.artifactOptions || []).slice(0, 3).map((ao, idx) => (
                      <div key={idx} className="guide-mini-item">
                        {ao.imageUrl && <img src={ao.imageUrl} alt={ao.setName} />}
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                            {ao.setName}{ao.setName2 ? ` + ${ao.setName2}` : ""}
                          </div>
                          <div className="muted" style={{ fontSize: 11 }}>Priority #{idx + 1}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {(cg.combos?.items?.length > 0 || cg.c1VsR1) && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
                <strong style={{ color: "var(--gold)" }}>Signature Combos &amp; Pull Verdict</strong>
                <button type="button" className="btn btn-sm" onClick={() => setSubTab("combos")}>
                  All Combos &amp; Rotations →
                </button>
              </div>
              {cg.c1VsR1 && (
                <div className="guide-callout" style={{ marginBottom: cg.combos?.items?.length ? 10 : 0 }}>
                  <strong style={{ color: "var(--gold)", fontSize: 12 }}>C1 vs. Signature R1:</strong>{" "}
                  <span>{cg.c1VsR1}</span>
                </div>
              )}
              {cg.combos?.items?.slice(0, 3).map((cb, idx) => (
                <div key={idx} className="combo-row-card">
                  <div style={{ marginBottom: 4 }}>
                    {cb.isNotation ? (
                      <ComboSequence sequence={cb.sequence} tokens={cb.tokens} legend={comboLegend} />
                    ) : (
                      <span className="badge badge-gold">{cb.sequence}</span>
                    )}
                  </div>
                  <div className="muted" style={{ fontSize: 12.5 }}>{cb.note}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. GEAR & ER MATRIX */}
      {subTab === "gear" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card">
            <strong style={{ color: "var(--gold)", display: "block", marginBottom: 10 }}>
              Main Stats &amp; Substat Targets
            </strong>
            <ArtifactMainStatTriplet mainStats={cg.gear?.mainStats} />
            {cg.gear?.mainStats?.notes?.length > 0 && (
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }} className="muted">
                {cg.gear.mainStats.notes.map((n, i) => (
                  <p key={i} style={{ margin: 0 }}>{n}</p>
                ))}
              </div>
            )}
            {cg.gear?.statThresholds && (
              <div className="guide-callout" style={{ marginTop: 10 }}>
                <strong style={{ display: "block", marginBottom: 4, fontSize: 12.5, color: "var(--gold)" }}>
                  Endgame Stat Benchmarks
                </strong>
                <div style={{ whiteSpace: "pre-line", fontSize: 12.5 }}>{cg.gear.statThresholds}</div>
              </div>
            )}
          </div>

          {cg.er?.table && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
                <strong style={{ color: "var(--gold)", display: "flex", alignItems: "center", gap: 6 }}>
                  <Zap size={15} /> Energy Recharge Requirements
                </strong>
                {cg.er.patch && <span className="badge">Calcs v{cg.er.patch}</span>}
              </div>
              <FormattedGuideTable headers={cg.er.table.headers} rows={cg.er.table.rows} />
              {cg.er.notes?.length > 0 && (
                <ul className="guide-bullet-list" style={{ marginTop: 10 }}>
                  {cg.er.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {builds.map((b) => (
            <div key={b.id} className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <strong>Build Variant: {b.label}</strong>
                <span className="badge badge-gold num">
                  Rec Lv.{b.recLevel} · Talents {b.talentNormalRec}/{b.talentSkillRec}/{b.talentBurstRec}
                </span>
              </div>

              {b.weaponOptions?.length > 0 && (
                <div>
                  <div className="guide-sublabel">Ranked Weapon Choices</div>
                  <div className="guide-cards-2col">
                    {b.weaponOptions.map((wo, idx) => (
                      <div key={idx} className="guide-mini-item" style={{ alignItems: "flex-start" }}>
                        {wo.imageUrl && <img src={wo.imageUrl} alt={wo.name} />}
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>
                            #{wo.priority || idx + 1} {wo.name}
                          </div>
                          <div className="muted" style={{ fontSize: 11.5 }}>
                            {wo.rarity}★ · {wo.role?.toUpperCase()} · R{wo.recRefinement || 1} · {wo.substat || ""} ({wo.source})
                          </div>
                          {wo.note && <div style={{ fontSize: 12, marginTop: 4, color: "var(--text-soft)" }}>{wo.note}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {b.artifactOptions?.length > 0 && (
                <div>
                  <div className="guide-sublabel">Structured Set Recommendations</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {b.artifactOptions.map((ao, idx) => (
                      <div key={idx} className="guide-mini-item">
                        {ao.imageUrl && <img src={ao.imageUrl} alt={ao.setName} />}
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>
                            #{idx + 1} {ao.setName}{ao.setName2 ? ` + ${ao.setName2}` : ""}
                          </div>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {ao.sandsStat} / {ao.gobletStat} / {ao.circletStat} · Substats: {(ao.subStats || []).join(" > ")}
                          </div>
                          {(ao.sandsNote || ao.gobletNote || ao.circletNote || ao.note) && (
                            <div style={{ fontSize: 12, marginTop: 3, color: "var(--text-soft)" }}>
                              {ao.sandsNote || ao.gobletNote || ao.circletNote || ao.note}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}

          {(cg.gear?.artifactSets?.length > 0 || cg.gear?.weaponNotes?.length > 0) && (
            <div className="card">
              {cg.gear.artifactSets?.length > 0 && (
                <>
                  <strong style={{ color: "var(--gold)", display: "block", marginBottom: 8 }}>
                    KQM Artifact Set Comparisons
                  </strong>
                  <div className="guide-entry-list">
                    {cg.gear.artifactSets.map((es, i) => (
                      <div key={i} className="guide-entry-row">
                        <span className="badge badge-gold">{es.title}</span>
                        <span className="muted" style={{ fontSize: 12.5 }}>{es.note}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {cg.gear.weaponNotes?.length > 0 && (
                <div style={{ marginTop: cg.gear.artifactSets?.length ? 14 : 0 }}>
                  <strong style={{ color: "var(--gold)", display: "block", marginBottom: 8 }}>
                    KQM Weapon Evaluation Notes
                  </strong>
                  <div className="guide-entry-list">
                    {cg.gear.weaponNotes.map((ew, i) => (
                      <div key={i} className="guide-entry-row">
                        <span className="badge">{ew.title}</span>
                        <span className="muted" style={{ fontSize: 12.5 }}>{ew.note}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. COMBOS & TALENTS */}
      {subTab === "combos" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card">
            <strong style={{ color: "var(--gold)", display: "block", marginBottom: 8 }}>
              Optimal Combos &amp; Rotation Execution
            </strong>
            {cg.combos?.items?.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {cg.combos.items.map((cb, idx) => (
                  <div key={idx} className="combo-row-card">
                    <div style={{ marginBottom: 5 }}>
                      {cb.isNotation ? (
                        <ComboSequence sequence={cb.sequence} tokens={cb.tokens} legend={comboLegend} />
                      ) : (
                        <span className="badge badge-gold">{cb.sequence}</span>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: "var(--text-soft)" }}>{cb.note}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="muted" style={{ fontSize: 13 }}>No specialized KQM combo sequences documented for this unit.</div>
            )}
            {cg.combos?.notes?.length > 0 && (
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }} className="muted">
                {cg.combos.notes.map((n, i) => (
                  <p key={i} style={{ margin: 0 }}>{n}</p>
                ))}
              </div>
            )}
            <ComboLegendToggle legend={comboLegend} />
          </div>

          {cg.mechanics?.length > 0 && (
            <div className="card">
              <strong style={{ color: "var(--gold)", display: "block", marginBottom: 8 }}>Kit Mechanics Deep Dive</strong>
              {cg.mechanics.map((mc, i) => (
                <div key={i} style={{ marginBottom: i < cg.mechanics.length - 1 ? 10 : 0 }}>
                  <div className="guide-sublabel">{mc.title}</div>
                  <div style={{ whiteSpace: "pre-line", fontSize: 13, color: "var(--text-soft)" }}>{mc.body}</div>
                </div>
              ))}
            </div>
          )}

          <div className="card">
            <strong style={{ color: "var(--gold)", display: "block", marginBottom: 8 }}>
              Talent Priority &amp; Kit Notes
            </strong>
            {cg.talents?.notes?.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, marginBottom: 12 }} className="muted">
                {cg.talents.notes.map((n, i) => (
                  <p key={i} style={{ margin: 0 }}>{n}</p>
                ))}
              </div>
            )}
            {cg.talents?.skillInsights?.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
                {cg.talents.skillInsights.map((sk, idx) => (
                  <div key={idx} className="tactic-card">
                    <div className="tactic-title">{sk.slot} — {sk.name}</div>
                    <p className="tactic-body" style={{ whiteSpace: "pre-line" }}>{sk.notes}</p>
                  </div>
                ))}
              </div>
            )}
            {character.skills?.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {character.skills.map((sk) => (
                  <div key={sk.slot} style={{ fontSize: 13, borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                    <span className="badge">{sk.slot?.toUpperCase()}</span> <strong>{sk.name}</strong>
                    <div className="muted" style={{ whiteSpace: "pre-line", marginTop: 3 }}>{sk.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. CONSTELLATIONS & C1 VS R1 */}
      {subTab === "constellations" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {cg.c1VsR1 && (
            <div className="card" style={{ borderColor: "var(--border-gold)" }}>
              <strong style={{ color: "var(--gold)", display: "block", marginBottom: 6 }}>
                Investment Verdict: C1 vs. Signature Weapon (R1)
              </strong>
              <p style={{ margin: 0, fontSize: 13.5 }}>{cg.c1VsR1}</p>
            </div>
          )}

          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
              <strong style={{ color: "var(--gold)" }}>Constellations Breakdown (C1–C6)</strong>
              {character.constellationPriority && (
                <span className="badge badge-gold">Pull Value: {character.constellationPriority.toUpperCase()}</span>
              )}
            </div>
            <div className="constellation-list">
              {(cg.constellations || []).map((c) => (
                <div key={c.level} className="constellation-card">
                  <div className="constellation-head">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="badge badge-gold">C{c.level}</span>
                      <strong>{c.name}</strong>
                    </div>
                    {c.ratingText && (
                      <span className={`badge ${c.stars >= 3 ? "badge-ready" : ""}`} title="Game8 pull value rating">
                        {c.ratingText}
                      </span>
                    )}
                  </div>
                  {c.description && (
                    <div style={{ fontSize: 13, color: "var(--text-soft)", marginTop: 6 }}>{c.description}</div>
                  )}
                  {c.kqmVerdict && (
                    <div className="guide-callout" style={{ marginTop: 8 }}>
                      <strong style={{ color: "var(--gold)", fontSize: 11.5 }}>KQM Verdict:</strong>{" "}
                      <span>{c.kqmVerdict}</span>
                    </div>
                  )}
                  {!c.kqmVerdict && c.merits && (
                    <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{c.merits}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. TEAMMATES & ARCHETYPES */}
      {subTab === "teams" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {cg.teambuilding?.summary && (
            <div className="card">
              <strong style={{ color: "var(--gold)", display: "block", marginBottom: 6 }}>Teambuilding Philosophy</strong>
              <div style={{ whiteSpace: "pre-line", fontSize: 13, color: "var(--text-soft)" }}>
                {cg.teambuilding.summary}
              </div>
            </div>
          )}

          {cg.teambuilding?.teammateGroups?.map((grp, gIdx) => (
            <div key={gIdx} className="card">
              <strong style={{ color: "var(--gold)", display: "block", marginBottom: 4 }}>{grp.groupTitle}</strong>
              {grp.intro && <p className="muted" style={{ fontSize: 12.5, margin: "0 0 8px" }}>{grp.intro}</p>}

              {grp.chips?.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: grp.units?.length ? 10 : 0 }}>
                  {grp.chips.map((chp, cIdx) =>
                    renderTeammateButton(chp.characterId, chp.label, chp.starred, `${gIdx}-chip-${cIdx}`)
                  )}
                </div>
              )}

              {grp.units?.length > 0 && (
                <div className="guide-teammates-list">
                  {grp.units.map((u, uIdx) => (
                    <div key={uIdx} className="guide-teammate-row">
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 4 }}>
                        {(u.characterIds?.length ? u.characterIds : [u.characterId]).map((cid, ci) =>
                          renderTeammateButton(
                            cid,
                            ci === 0 && !u.characterIds?.length ? u.label : (gameData?.characters?.[cid]?.name || u.label) + (u.starred ? " ★" : ""),
                            u.starred,
                            `${gIdx}-u-${uIdx}-${ci}`
                          )
                        )}
                      </div>
                      <div className="muted" style={{ fontSize: 12.5 }}>{u.note}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}

          {cg.teambuilding?.archetypes?.map((arc, aIdx) => (
            <div key={aIdx} className="card">
              <strong style={{ color: "var(--gold)", display: "block", marginBottom: 6 }}>{arc.title}</strong>
              {arc.table && <FormattedGuideTable headers={arc.table.headers} rows={arc.table.rows} />}
              {arc.body && (
                <div style={{ whiteSpace: "pre-line", fontSize: 12.5, marginTop: arc.table ? 8 : 0 }} className="muted">
                  {arc.body}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 6. SCALING & RAW SOURCES */}
      {subTab === "sources" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
              <strong>Reference Attribution &amp; Links</strong>
              <div style={{ display: "flex", gap: 12, fontSize: 12, flexWrap: "wrap" }}>
                {character.genshintrackUrl && (
                  <a href={character.genshintrackUrl} target="_blank" rel="noreferrer">
                    GenshinTrack <ExternalLink size={11} />
                  </a>
                )}
                {kqm.quickGuideUrl && (
                  <a href={kqm.quickGuideUrl} target="_blank" rel="noreferrer">
                    KQM Quick Guide <ExternalLink size={11} />
                  </a>
                )}
                {kqm.extendedGuideUrl && (
                  <a href={kqm.extendedGuideUrl} target="_blank" rel="noreferrer">
                    KQM Extended <ExternalLink size={11} />
                  </a>
                )}
                {kqm.tclUrl && (
                  <a href={kqm.tclUrl} target="_blank" rel="noreferrer">
                    KQM TCL <ExternalLink size={11} />
                  </a>
                )}
                {character.game8?.url && (
                  <a href={character.game8.url} target="_blank" rel="noreferrer">
                    Game8 <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </div>

            {Object.keys(character.stats?.lv90 || {}).length > 0 && (
              <div className="table-wrap guide-table-wrap">
                <table className="guide-table">
                  <thead>
                    <tr>
                      <th>Base Stat</th>
                      <th>Lv. 20</th>
                      <th>Lv. 90 (Max)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.keys(character.stats?.lv90 || {}).map((k) => (
                      <tr key={k}>
                        <td className="guide-table-lead">{k}</td>
                        <td className="num">{character.stats?.lv20?.[k] || "—"}</td>
                        <td className="num"><strong>{character.stats?.lv90?.[k] || "—"}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {character.stats?.tclTable?.length > 0 && (
            <div className="card">
              <strong style={{ color: "var(--gold)", display: "block", marginBottom: 8 }}>
                KQM TCL Ascension Table (Lv. 1 / 90 / 100)
              </strong>
              <FormattedGuideTable
                headers={Object.keys(character.stats.tclTable[0])}
                rows={character.stats.tclTable.map((row) => Object.values(row))}
              />
            </div>
          )}

          {kqm.infographicUrl && (
            <div className="card">
              <strong style={{ color: "var(--gold)", display: "block", marginBottom: 8 }}>KQM Infographic</strong>
              <img
                src={kqm.infographicUrl}
                alt={`${character.name} KQM Infographic`}
                style={{ width: "100%", borderRadius: 10, border: "1px solid var(--border)" }}
              />
            </div>
          )}

          {Object.keys(kqm.sections || {}).length > 0 && (
            <div className="card">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowRawKqm((v) => !v)}
                style={{ width: "100%", justifyContent: "space-between" }}
              >
                <span>Reference KQM Sections ({Object.keys(kqm.sections).length})</span>
                {showRawKqm ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
              {showRawKqm && (
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                  {Object.entries(kqm.sections).map(([h, body]) => (
                    <div key={h} className="tactic-card">
                      <div className="tactic-title">{h}</div>
                      <div style={{ whiteSpace: "pre-line", fontSize: 12 }} className="muted">{body}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
