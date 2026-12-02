import React, { useEffect, useMemo, useState } from "react";
import { Flame, Copy, Shield, RefreshCw, Share2 } from "lucide-react";
import { computeTrueTeamDamage } from "../engine/damageEngine.js";
import { ElementIcon, CollapsibleCard, CharSplashBackdrop, normalizeElement } from "./CelestiaDecor.jsx";

function createDefaultSlots(gameData, userProfile, initialTeamIds) {
  let ids = (initialTeamIds || []).filter((id) => gameData?.characters?.[id]).slice(0, 4);
  if (ids.length === 0) {
    const owned = Object.entries(userProfile?.ownedCharacters || {})
      .filter(([, ent]) => ent?.owned)
      .map(([cid]) => gameData?.characters?.[cid])
      .filter(Boolean);
    const carries = owned.filter((c) => (c.roles || []).includes("main-dps"));
    const nonCarries = owned.filter((c) => !(c.roles || []).includes("main-dps"));
    ids = [...carries.slice(0, 1), ...nonCarries.slice(0, 3), ...carries.slice(1)].map((c) => c.id).slice(0, 4);
    if (ids.length < 4) {
      const allIds = Object.keys(gameData?.characters || {});
      for (const id of allIds) {
        if (!ids.includes(id)) ids.push(id);
        if (ids.length >= 4) break;
      }
    }
  }
  while (ids.length < 4) ids.push("");
  return ids.map((cid) => ({
    characterId: cid,
    overrideConfig: {},
    customHits: {},
    customReactions: {},
  }));
}

export default function DamageSandbox({ gameData, userProfile, initialTeamIds = null, onOpenChar, onShareTeam }) {
  const initialArr = Array.isArray(initialTeamIds) ? initialTeamIds : initialTeamIds?.ids || null;
  const [teamASlots, setTeamASlots] = useState(() => createDefaultSlots(gameData, userProfile, initialArr));
  const [compareMode, setCompareMode] = useState(false);
  const [teamBSlots, setTeamBSlots] = useState(() => createDefaultSlots(gameData, userProfile, initialArr));

  const [enemyLv, setEnemyLv] = useState(() => initialTeamIds?.env?.enemyLv ?? 100);
  const [bossId, setBossId] = useState(() => initialTeamIds?.env?.bossId ?? "");
  const [baseResPct, setBaseResPct] = useState(() => initialTeamIds?.env?.baseResPct ?? 10);
  const [durationSec, setDurationSec] = useState(() => initialTeamIds?.env?.durationSec ?? 20);
  const [extraBuffs, setExtraBuffs] = useState({ ttds: false, abyssCard: false });
  const [inspectorTarget, setInspectorTarget] = useState({ team: "A", idx: 0 });
  const [showZeroHitLines, setShowZeroHitLines] = useState(false);

  useEffect(() => {
    const ids = Array.isArray(initialTeamIds) ? initialTeamIds : initialTeamIds?.ids;
    if (ids?.length) {
      const ovMap = {};
      if (!Array.isArray(initialTeamIds) && Array.isArray(initialTeamIds?.overrides)) {
        for (const item of initialTeamIds.overrides) {
          if (item?.cid && item?.ov) ovMap[item.cid] = item.ov;
        }
      }
      const seeded = createDefaultSlots(gameData, userProfile, ids).map((s) => ({
        ...s,
        overrideConfig: ovMap[s.characterId] || {},
      }));
      setTeamASlots(seeded);
      setTeamBSlots(seeded.map((s) => ({ ...s, overrideConfig: { ...(s.overrideConfig || {}) }, customHits: {}, customReactions: {} })));
      if (!Array.isArray(initialTeamIds) && initialTeamIds?.env) {
        if (initialTeamIds.env.enemyLv !== undefined) setEnemyLv(initialTeamIds.env.enemyLv);
        if (initialTeamIds.env.bossId !== undefined) setBossId(initialTeamIds.env.bossId);
        if (initialTeamIds.env.baseResPct !== undefined) setBaseResPct(initialTeamIds.env.baseResPct);
        if (initialTeamIds.env.durationSec !== undefined) setDurationSec(initialTeamIds.env.durationSec);
      }
    }
  }, [initialTeamIds]);

  const allChars = useMemo(
    () => Object.values(gameData?.characters || {}).sort((a, b) => a.name.localeCompare(b.name)),
    [gameData]
  );

  const bossesWithRes = useMemo(
    () =>
      Object.values(gameData?.bosses || {})
        .filter((b) => b.tclResistances && Object.keys(b.tclResistances).length > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [gameData]
  );

  const resA = useMemo(
    () =>
      computeTrueTeamDamage({
        slots: teamASlots,
        gameData,
        userProfile,
        enemyLv,
        bossId,
        baseResPct,
        durationSec,
        extraBuffs,
      }),
    [teamASlots, gameData, userProfile, enemyLv, bossId, baseResPct, durationSec, extraBuffs]
  );

  const resB = useMemo(
    () =>
      compareMode
        ? computeTrueTeamDamage({
            slots: teamBSlots,
            gameData,
            userProfile,
            enemyLv,
            bossId,
            baseResPct,
            durationSec,
            extraBuffs,
          })
        : null,
    [compareMode, teamBSlots, gameData, userProfile, enemyLv, bossId, baseResPct, durationSec, extraBuffs]
  );

  const cloneAToB = () => {
    setTeamBSlots(
      teamASlots.map((s) => ({
        characterId: s.characterId,
        overrideConfig: { ...(s.overrideConfig || {}) },
        customHits: { ...(s.customHits || {}) },
        customReactions: { ...(s.customReactions || {}) },
      }))
    );
    setCompareMode(true);
  };

  const updateSlot = (teamKey, idx, updater) => {
    const setter = teamKey === "A" ? setTeamASlots : setTeamBSlots;
    setter((prev) => prev.map((s, i) => (i === idx ? updater(s) : s)));
  };

  const activeSlots = inspectorTarget.team === "B" && compareMode ? teamBSlots : teamASlots;
  const activeRes = inspectorTarget.team === "B" && compareMode ? resB : resA;
  const inspectedSlot = activeSlots[inspectorTarget.idx];
  const inspectedMember = activeRes?.members?.find((m) => m.characterId === inspectedSlot?.characterId) || activeRes?.members?.[inspectorTarget.idx];

  const matchingWeapons = useMemo(() => {
    const ch = inspectedMember?.state?.charData;
    if (!ch) return [];
    return Object.values(gameData?.weapons || {})
      .filter((w) => !ch.weaponType || w.type === ch.weaponType)
      .sort((a, b) => (b.rarity || 0) - (a.rarity || 0) || a.name.localeCompare(b.name));
  }, [gameData, inspectedMember?.state?.charData]);

  const savedTeamPresets = useMemo(
    () =>
      (Array.isArray(userProfile?.savedTeams) ? userProfile.savedTeams : [])
        .filter((t) => Array.isArray(t?.members) && t.members.length > 0)
        .map((t) => ({
          key: `saved:${t.id || t.name}`,
          label: t.name || "Saved Team",
          memberIds: t.members.map((m) => (typeof m === "string" ? m : m?.characterId)).filter(Boolean),
        })),
    [userProfile?.savedTeams]
  );

  const curatedTeamPresets = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const t of gameData?.teams || []) {
      const ids = (t?.members || []).map((m) => (typeof m === "string" ? m : m?.characterId)).filter((id) => gameData?.characters?.[id]);
      if (ids.length < 3) continue;
      const sig = ids.slice(0, 4).join(",");
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({
        key: `curated:${out.length}:${t.id || sig}`,
        label: t.name || ids.map((id) => gameData.characters?.[id]?.name || id).join(" / "),
        memberIds: ids.slice(0, 4),
      });
      if (out.length >= 60) break;
    }
    return out;
  }, [gameData]);

  const applyTeamPreset = (teamKey, presetKey) => {
    const found = [...savedTeamPresets, ...curatedTeamPresets].find((p) => p.key === presetKey);
    if (!found) return;
    const next = createDefaultSlots(gameData, userProfile, found.memberIds);
    if (teamKey === "A") setTeamASlots(next);
    else setTeamBSlots(next);
  };

  const resetTeamSlots = (teamKey) => {
    const next = createDefaultSlots(gameData, userProfile, null);
    if (teamKey === "A") setTeamASlots(next);
    else setTeamBSlots(next);
  };

  const diffPct =
    resB && resA.teamDps > 0 ? Math.round(((resB.teamDps - resA.teamDps) / resA.teamDps) * 1000) / 10 : null;

  const renderTeamBlock = (teamKey, slotsArr, teamResult, label) => (
    <div className="card" style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Flame size={18} color="var(--gold)" />
            <span>{label}</span>
          </h3>
          <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
            {teamResult.bossName} (Lv.{teamResult.enemyLv}) · {teamResult.durationSec}s rotation
          </div>
        </div>
        <div className="dps-hero-strip" style={{ flexWrap: "wrap" }}>
          <select
            className="select"
            aria-label={`Load Team Preset for ${label}`}
            value=""
            onChange={(e) => {
              if (e.target.value) applyTeamPreset(teamKey, e.target.value);
            }}
            style={{ fontSize: 12, padding: "4px 8px", maxWidth: 210 }}
          >
            <option value="">Load Team Preset...</option>
            {savedTeamPresets.length > 0 && (
              <optgroup label="Saved Custom Teams">
                {savedTeamPresets.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </optgroup>
            )}
            <optgroup label="Curated Teams (Top 60)">
              {curatedTeamPresets.map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </optgroup>
          </select>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => resetTeamSlots(teamKey)}
            title="Reset team slots and clear What-If overrides"
          >
            <RefreshCw size={12} /> Reset
          </button>
          {onShareTeam && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onShareTeam({
                  label: `${teamResult.members.map((m) => m.character?.name).filter(Boolean).slice(0, 4).join(" / ")}`,
                  slots: slotsArr,
                  env: { bossId, enemyLv, baseResPct, durationSec },
                })
              }
              title="Copy a shareable GenShensei link for this exact team setup"
            >
              <Share2 size={12} /> Share Team
            </button>
          )}
          <span className="badge num" style={{ fontSize: 12 }}>
            Total DMG: {teamResult.totalTeamDamage.toLocaleString()}
          </span>
          <span className="dps-headline-pill">
            <strong>{teamResult.teamDps.toLocaleString()}</strong>
            <span style={{ fontSize: 11.5, fontWeight: 700 }}>DPS</span>
          </span>
        </div>
      </div>

      {/* 4 Slot Picker & Share Summary */}
      <div className="team-row" style={{ marginBottom: 12 }}>
        {slotsArr.map((sl, idx) => {
          const cid = sl.characterId;
          const ch = cid ? gameData.characters?.[cid] : null;
          const mRes = teamResult.members.find((m) => m.characterId === cid);
          const isInspected = inspectorTarget.team === teamKey && inspectorTarget.idx === idx;
          const elNorm = normalizeElement(ch?.element);
          const hasWhatIf =
            sl.overrideConfig?.level !== undefined ||
            sl.overrideConfig?.constellation !== undefined ||
            sl.overrideConfig?.weaponId !== undefined ||
            sl.overrideConfig?.naLv !== undefined ||
            sl.overrideConfig?.skillLv !== undefined ||
            sl.overrideConfig?.burstLv !== undefined;

          return (
            <div
              key={`${teamKey}-${idx}`}
              className={`team-slot ${mRes?.state?.isOwned ? "ready" : ""} ${elNorm ? `el-border-${elNorm}` : ""}`}
              style={{
                borderColor: isInspected ? "var(--gold)" : undefined,
                boxShadow: isInspected ? "0 0 0 1px var(--gold)" : undefined,
                padding: 10,
                gap: 6,
              }}
              onClick={() => setInspectorTarget({ team: teamKey, idx })}
            >
              <select
                className="select"
                style={{ width: "100%", fontSize: 12, padding: "4px 6px" }}
                value={cid}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) =>
                  updateSlot(teamKey, idx, () => ({
                    characterId: e.target.value,
                    overrideConfig: {},
                    customHits: {},
                    customReactions: {},
                  }))
                }
              >
                <option value="">-- Empty Slot --</option>
                {allChars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{userProfile?.ownedCharacters?.[c.id]?.owned ? " ✓" : ""}
                  </option>
                ))}
              </select>

              {ch && mRes && (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <img
                      src={ch.portraitUrl || ch.game8IconUrl}
                      alt={ch.name}
                      style={{ width: 38, height: 38, borderRadius: 8, objectFit: "cover" }}
                    />
                    <div style={{ textAlign: "left", minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
                        <ElementIcon element={ch.element} size={12} />
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ch.name}</span>
                      </div>
                      <div
                        className="muted num"
                        style={{ fontSize: 10.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                        title={`Lv.${mRes.state.level} C${mRes.state.constellation} · ${mRes.state.weaponData?.name || "None"} (R${mRes.state.weaponRefinement})`}
                      >
                        Lv.{mRes.state.level} C{mRes.state.constellation} · {mRes.state.weaponData?.name || "None"} (R{mRes.state.weaponRefinement})
                      </div>
                    </div>
                  </div>

                  <div style={{ width: "100%" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}>
                      <strong className="num" style={{ color: "var(--green)" }}>{mRes.memberDps.toLocaleString()}/s</strong>
                      <span className="badge badge-gold num" style={{ fontSize: 10, padding: "1px 5px" }}>{mRes.sharePct}%</span>
                    </div>
                    <div className="score-bar-track">
                      <div
                        className="score-bar-fill"
                        style={{ width: `${Math.min(100, mRes.sharePct)}%`, background: "var(--gold)" }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "center" }}>
                    {!mRes.state.isOwned && <span className="badge badge-wishlist" style={{ fontSize: 9.5 }}>Sim Build</span>}
                    {hasWhatIf && <span className="badge badge-gold" style={{ fontSize: 9.5 }}>What-If</span>}
                    {mRes.transformativeLabel && <span className="badge" style={{ fontSize: 9.5 }}>{mRes.transformativeLabel}</span>}
                    {mRes.erInfo?.isShort && (
                      <span className="badge badge-underbuilt" style={{ fontSize: 9.5 }} title={mRes.erInfo.notes?.join(", ")}>
                        ⚡ ER {mRes.erInfo.currentEr}/{mRes.erInfo.adjMin}%
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Active Buffs & Synergy Strip */}
      {teamResult.activeBuffs.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
          {teamResult.activeBuffs.map((b, bi) => (
            <span key={bi} className="badge" style={{ fontSize: 11 }}>✦ {b}</span>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Team Damage &amp; Rotation DPS Lab</h2>
          <p>
            Calculates true in-game single-hit (Non-Crit / CRIT / Avg) and full rotation DPS using scraped Lv.1–13 Talent Multipliers, Enemy DEF/RES, Reactions, and What-If C0–C6 / R1–R5 overrides.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            className={`btn btn-sm ${compareMode ? "btn-primary" : ""}`}
            onClick={() => (compareMode ? setCompareMode(false) : cloneAToB())}
          >
            <Copy size={13} /> {compareMode ? "Hide Team B Comparison" : "Compare vs Team B"}
          </button>
          {compareMode && (
            <button className="btn btn-sm" onClick={cloneAToB} title="Copy Team A setup & overrides into Team B">
              Clone A → B
            </button>
          )}
        </div>
      </div>

      {/* Compact Enemy Target & Buff Controls (collapsed cleanly by default so Team + DPS stay above the fold) */}
      <CollapsibleCard
        id="sandbox-env-v2"
        defaultOpen={false}
        title="Enemy Target & Buff Environment"
        icon={<Shield size={17} color="var(--gold)" />}
        badge={
          <span className="badge badge-gold num">
            Lv.{enemyLv} · {bossId ? gameData?.bosses?.[bossId]?.name : `${baseResPct}% RES`} · {durationSec}s
            {extraBuffs.ttds ? " · +TTDS" : ""}
            {extraBuffs.abyssCard ? " · +Abyss" : ""}
          </span>
        }
        style={{ marginBottom: 14 }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
          <div className="field">
            <label>Boss / Target Resistances</label>
            <select
              className="select"
              style={{ minWidth: 210 }}
              value={bossId}
              onChange={(e) => setBossId(e.target.value)}
            >
              <option value="">Standard Abyss / Custom Enemy ({baseResPct}% RES)</option>
              {bossesWithRes.map((b) => (
                <option key={b.id} value={b.id}>{b.name} (Scraped TCL RES)</option>
              ))}
            </select>
          </div>
          {!bossId && (
            <div className="field">
              <label>Base Elemental RES (%)</label>
              <input
                className="input"
                type="number"
                style={{ width: 90 }}
                value={baseResPct}
                onChange={(e) => setBaseResPct(Number(e.target.value) || 0)}
              />
            </div>
          )}
          <div className="field">
            <label>Enemy Level</label>
            <select className="select" value={enemyLv} onChange={(e) => setEnemyLv(Number(e.target.value) || 90)}>
              <option value={90}>Lv. 90 (Overworld / Domain)</option>
              <option value={95}>Lv. 95 (Abyss Floor 11)</option>
              <option value={100}>Lv. 100 (Abyss Floor 12)</option>
              <option value={103}>Lv. 103 (Theater / Event)</option>
              <option value={105}>Lv. 105 (Stygian Dire)</option>
            </select>
          </div>
          <div className="field">
            <label>Rotation Length (Sec)</label>
            <input
              className="input"
              type="number"
              min="10"
              max="40"
              style={{ width: 90 }}
              value={durationSec}
              onChange={(e) => setDurationSec(Math.max(10, Math.min(40, Number(e.target.value) || 20)))}
            />
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, paddingBottom: 6, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={extraBuffs.ttds}
              onChange={(e) => setExtraBuffs((b) => ({ ...b, ttds: e.target.checked }))}
            />
            Thrilling Tales (+48% ATK)
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, paddingBottom: 6, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={extraBuffs.abyssCard}
              onChange={(e) => setExtraBuffs((b) => ({ ...b, abyssCard: e.target.checked }))}
            />
            Abyss Blessing (+8% CR / +20% DMG)
          </label>
        </div>
      </CollapsibleCard>

      {/* Team A */}
      {renderTeamBlock("A", teamASlots, resA, compareMode ? "Team A (Baseline)" : "Active 4-Character Squad")}

      {/* Optional Team B + Head-to-Head Diff */}
      {compareMode && resB && (
        <>
          <div className="card" style={{ marginBottom: 16, borderColor: diffPct >= 0 ? "rgba(52, 211, 153, 0.5)" : "rgba(248, 113, 113, 0.5)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <strong>Team A vs Team B Comparison</strong>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <span className="badge num">A: {resA.teamDps.toLocaleString()} DPS</span>
                <span className="badge num">B: {resB.teamDps.toLocaleString()} DPS</span>
                <span className={`badge num ${diffPct >= 0 ? "badge-ready" : "badge-blacklist"}`} style={{ fontSize: 13 }}>
                  Team B is {diffPct >= 0 ? `+${diffPct}% (+${(resB.teamDps - resA.teamDps).toLocaleString()} DPS)` : `${diffPct}% (${(resB.teamDps - resA.teamDps).toLocaleString()} DPS)`}
                </span>
              </div>
            </div>
          </div>
          {renderTeamBlock("B", teamBSlots, resB, "Team B (What-If / Variant)")}
        </>
      )}

      {/* Selected Character What-If Controls + Full Talent Hit Table */}
      {inspectedMember && inspectedSlot && (
        <div className="card" style={{ position: "relative", overflow: "hidden" }}>
          <CharSplashBackdrop character={inspectedMember.state.charData} />
          <div style={{ position: "relative", zIndex: 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <img
                  src={inspectedMember.state.charData.portraitUrl || inspectedMember.state.charData.game8IconUrl}
                  alt={inspectedMember.state.charData.name}
                  className={`avatar rarity-${inspectedMember.state.charData.rarity || 5}`}
                  style={{ width: 46, height: 46 }}
                />
                <div>
                  <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
                    <span>
                      Team {inspectorTarget.team} Slot #{inspectorTarget.idx + 1}: {inspectedMember.state.charData.name}
                    </span>
                    <ElementIcon element={inspectedMember.state.charData.element} size={15} />
                  </h3>
                  <div className="muted num" style={{ fontSize: 12 }}>
                    ATK {inspectedMember.state.stats.atk} · HP {inspectedMember.state.stats.hp} · EM {inspectedMember.state.stats.em} · CR {inspectedMember.state.stats.critRate}% / CD {inspectedMember.state.stats.critDmg}%
                    {" · "}Talents {inspectedMember.state.effectiveTalents.na}/{inspectedMember.state.effectiveTalents.skill}/{inspectedMember.state.effectiveTalents.burst}
                    {" (after C3/C5)"}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: {},
                      customHits: {},
                      customReactions: {},
                    }))
                  }
                >
                  <RefreshCw size={12} /> Reset Overrides
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => onOpenChar?.(inspectedMember.state.charData, "mybuild")}
                >
                  Open Character Sheet
                </button>
              </div>
            </div>

            {/* What-If Override Row */}
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>What-If Weapon</label>
                <select
                  className="select"
                  value={inspectedSlot.overrideConfig?.weaponId ?? inspectedMember.state.weaponId}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, weaponId: e.target.value },
                    }))
                  }
                >
                  {matchingWeapons.map((w) => (
                    <option key={w.id} value={w.id}>{w.name} ({w.rarity}★)</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Weapon Refine (R1–R5)</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="5"
                  value={inspectedSlot.overrideConfig?.weaponRefinement ?? inspectedMember.state.weaponRefinement}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, weaponRefinement: Math.min(5, Math.max(1, Number(e.target.value) || 1)) },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Constellation (C0–C6)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="6"
                  value={inspectedSlot.overrideConfig?.constellation ?? inspectedMember.state.constellation}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, constellation: Math.min(6, Math.max(0, Number(e.target.value) || 0)) },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Base NA Lv</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="10"
                  value={inspectedSlot.overrideConfig?.naLv ?? inspectedMember.state.talents.na}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, naLv: Math.min(10, Math.max(1, Number(e.target.value) || 1)) },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Base Skill Lv</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="10"
                  value={inspectedSlot.overrideConfig?.skillLv ?? inspectedMember.state.talents.skill}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, skillLv: Math.min(10, Math.max(1, Number(e.target.value) || 1)) },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Base Burst Lv</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="10"
                  value={inspectedSlot.overrideConfig?.burstLv ?? inspectedMember.state.talents.burst}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, burstLv: Math.min(10, Math.max(1, Number(e.target.value) || 1)) },
                    }))
                  }
                />
              </div>
            </div>

            {/* Single-Hit & Rotation Hits Breakdown */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
              <strong style={{ fontSize: 13, color: "var(--gold)" }}>
                Talent Multipliers &amp; Single-Hit Damage Table ({inspectedMember.lineBreakdown.length} moves)
              </strong>
              <button className="btn btn-sm" onClick={() => setShowZeroHitLines((v) => !v)}>
                {showZeroHitLines ? "Hide Inactive (0-hit) Moves" : `Show All ${inspectedMember.lineBreakdown.length} Moves`}
              </button>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Slot</th>
                    <th>Move Name &amp; MV%</th>
                    <th>Reaction</th>
                    <th>Non-Crit</th>
                    <th>CRIT Hit</th>
                    <th>Avg Hit</th>
                    <th>Hits / Rot</th>
                    <th>Rot Total</th>
                  </tr>
                </thead>
                <tbody>
                  {inspectedMember.lineBreakdown
                    .filter((ln) => showZeroHitLines || ln.hits > 0)
                    .map((ln) => (
                      <tr key={ln.key}>
                        <td>
                          <span className="badge" style={{ textTransform: "uppercase", fontSize: 10 }}>{ln.slotKey} Lv.{ln.talentLv}</span>
                        </td>
                        <td>
                          <strong>{ln.label}</strong>
                          <div className="muted num" style={{ fontSize: 11 }}>{ln.formulaSummary}</div>
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ padding: "3px 6px", fontSize: 11.5 }}
                            value={ln.reactionMode}
                            onChange={(e) =>
                              updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                                ...s,
                                customReactions: { ...(s.customReactions || {}), [ln.key]: e.target.value },
                              }))
                            }
                          >
                            <option value="none">None (Raw)</option>
                            <option value="vaporize">Vaporize</option>
                            <option value="melt">Melt</option>
                            <option value="aggravate">Aggravate</option>
                            <option value="spread">Spread</option>
                          </select>
                        </td>
                        <td className="num muted">{ln.nonCritDmg.toLocaleString()}</td>
                        <td className="num" style={{ color: "var(--gold)", fontWeight: 700 }}>{ln.critDmg.toLocaleString()}</td>
                        <td className="num">{ln.avgDmg.toLocaleString()}</td>
                        <td>
                          <input
                            className="input num"
                            type="number"
                            min="0"
                            max="40"
                            style={{ width: 58, padding: "3px 6px", fontSize: 12 }}
                            value={ln.hits}
                            onChange={(e) =>
                              updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                                ...s,
                                customHits: { ...(s.customHits || {}), [ln.key]: Math.max(0, Number(e.target.value) || 0) },
                              }))
                            }
                          />
                        </td>
                        <td className="num" style={{ fontWeight: 700, color: ln.rotationSubtotal > 0 ? "var(--green)" : "var(--text-muted)" }}>
                          {ln.rotationSubtotal.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
