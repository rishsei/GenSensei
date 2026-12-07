import React, { useEffect, useMemo, useState } from "react";
import {
  Flame,
  Copy,
  Shield,
  RefreshCw,
  Share2,
  AlertTriangle,
  Zap,
  Target,
  Sparkles,
  Search,
} from "lucide-react";
import {
  computeTrueTeamDamage,
  getBossTargetOptions,
  resolveBossTargetProfile,
} from "../engine/damageEngine.js";
import { ElementIcon, CollapsibleCard, CharSplashBackdrop, normalizeElement, EditableNumInput } from "./CelestiaDecor.jsx";

const ELEM_DISPLAY_ORDER = [
  { key: "pyro", label: "Pyro" },
  { key: "hydro", label: "Hydro" },
  { key: "electro", label: "Electro" },
  { key: "cryo", label: "Cryo" },
  { key: "anemo", label: "Anemo" },
  { key: "geo", label: "Geo" },
  { key: "dendro", label: "Dendro" },
  { key: "physical", label: "Phys" },
];

const SANDS_OPTIONS = ["HP%", "ATK%", "DEF%", "Elemental Mastery", "Energy Recharge"];
const GOBLET_OPTIONS = [
  "Pyro DMG Bonus",
  "Hydro DMG Bonus",
  "Electro DMG Bonus",
  "Cryo DMG Bonus",
  "Anemo DMG Bonus",
  "Geo DMG Bonus",
  "Dendro DMG Bonus",
  "Physical DMG Bonus",
  "HP%",
  "ATK%",
  "DEF%",
  "Elemental Mastery",
];
const CIRCLET_OPTIONS = ["CRIT Rate", "CRIT DMG", "HP%", "ATK%", "DEF%", "Elemental Mastery", "Healing Bonus"];

const PHASE_LABELS = {
  normal: "Standard Phase",
  armored: "Armored / Shielded Phase",
  stunned: "Stunned / Weakened Window",
};

function buildSeededSlots(gameData, userProfile, initialSeed) {
  let ids = (Array.isArray(initialSeed) ? initialSeed : initialSeed?.ids || initialSeed?.memberIds || [])
    .filter((id) => gameData?.characters?.[id])
    .slice(0, 4);

  if (ids.length === 0) {
    const owned = Object.entries(userProfile?.ownedCharacters || {})
      .filter(([, ent]) => ent?.owned)
      .map(([cid]) => gameData?.characters?.[cid])
      .filter(Boolean);
    const carries = owned.filter((c) => (c.roles || []).includes("main-dps"));
    const nonCarries = owned.filter((c) => !(c.roles || []).includes("main-dps"));
    ids = [...carries.slice(0, 1), ...nonCarries.slice(0, 3), ...carries.slice(1)].map((c) => c.id).slice(0, 4);
    if (ids.length < 4) {
      for (const id of Object.keys(gameData?.characters || {})) {
        if (!ids.includes(id)) ids.push(id);
        if (ids.length >= 4) break;
      }
    }
  }
  while (ids.length < 4) ids.push("");

  const ovMap = {};
  if (initialSeed && !Array.isArray(initialSeed) && Array.isArray(initialSeed.overrides)) {
    for (const item of initialSeed.overrides) {
      if (item?.cid && item?.ov) ovMap[item.cid] = { ...item.ov };
    }
  }

  return ids.map((cid) => ({
    characterId: cid,
    overrideConfig: cid && ovMap[cid] ? { ...ovMap[cid] } : {},
    customHits: {},
    customReactions: {},
  }));
}

function hasAnyOverride(sl) {
  const ov = sl?.overrideConfig || {};
  return Boolean(
    ov.level !== undefined ||
      ov.constellation !== undefined ||
      ov.weaponId !== undefined ||
      ov.weaponRefinement !== undefined ||
      ov.artifactSetId !== undefined ||
      ov.artifactSet2Id !== undefined ||
      ov.sandsStat !== undefined ||
      ov.gobletStat !== undefined ||
      ov.circletStat !== undefined ||
      ov.subTier !== undefined ||
      ov.bonusCr ||
      ov.bonusCd ||
      ov.bonusEm ||
      ov.naLv !== undefined ||
      ov.skillLv !== undefined ||
      ov.burstLv !== undefined
  );
}

function formatConciseBuff(label) {
  const idx = label.indexOf(":");
  if (idx < 0) return label;
  const src = label.slice(0, idx).trim();
  const eff = label.slice(idx + 1).trim();
  // Avoid redundant "Freedom-Sworn: Freedom-Sworn R1 (...)" repetition
  if (eff.toLowerCase().startsWith(src.toLowerCase().slice(0, Math.min(8, src.length)))) {
    return eff;
  }
  return `${src}: ${eff}`;
}

export default function DamageSandbox({ gameData, userProfile, initialTeamIds = null, onOpenChar, onShareTeam }) {
  const [teamASlots, setTeamASlots] = useState(() => buildSeededSlots(gameData, userProfile, initialTeamIds));
  const [compareMode, setCompareMode] = useState(false);
  const [teamBSlots, setTeamBSlots] = useState(() => buildSeededSlots(gameData, userProfile, initialTeamIds));

  const [enemyLv, setEnemyLv] = useState(() => initialTeamIds?.env?.enemyLv ?? 100);
  const [bossId, setBossId] = useState(() => initialTeamIds?.env?.bossId ?? "");
  const [bossPhase, setBossPhase] = useState(() => initialTeamIds?.env?.bossPhase ?? "normal");
  const [baseResPct, setBaseResPct] = useState(() => initialTeamIds?.env?.baseResPct ?? 10);
  const [durationSec, setDurationSec] = useState(() => initialTeamIds?.env?.durationSec ?? 20);
  const [extraBuffs, setExtraBuffs] = useState({ ttds: false, abyssCard: false });
  const [inspectorTarget, setInspectorTarget] = useState({ team: "A", idx: 0 });
  const [showZeroHitLines, setShowZeroHitLines] = useState(false);
  const [showAllBuffs, setShowAllBuffs] = useState(false);
  const [showBossMatrix, setShowBossMatrix] = useState(false);
  const [matrixFilter, setMatrixFilter] = useState("all"); // all | weekly | field | immune
  const [matrixSearch, setMatrixSearch] = useState("");
  const [matrixSort, setMatrixSort] = useState({ field: "default", dir: "desc" }); // default | dps | rel | name

  useEffect(() => {
    const ids = Array.isArray(initialTeamIds) ? initialTeamIds : initialTeamIds?.ids || initialTeamIds?.memberIds;
    if (ids?.length) {
      const seededA = buildSeededSlots(gameData, userProfile, initialTeamIds);
      setTeamASlots(seededA);
      setTeamBSlots(
        seededA.map((s) => ({ ...s, overrideConfig: { ...(s.overrideConfig || {}) }, customHits: {}, customReactions: {} }))
      );
      setInspectorTarget({ team: "A", idx: 0 });
    }
    if (initialTeamIds && !Array.isArray(initialTeamIds) && initialTeamIds?.env) {
      if (initialTeamIds.env.enemyLv !== undefined) setEnemyLv(initialTeamIds.env.enemyLv);
      if (initialTeamIds.env.bossId !== undefined) setBossId(initialTeamIds.env.bossId);
      setBossPhase(initialTeamIds.env.bossPhase || "normal");
      if (initialTeamIds.env.baseResPct !== undefined) setBaseResPct(initialTeamIds.env.baseResPct);
      if (initialTeamIds.env.durationSec !== undefined) setDurationSec(initialTeamIds.env.durationSec);
    }
  }, [initialTeamIds, gameData, userProfile]);

  const allChars = useMemo(
    () => Object.values(gameData?.characters || {}).sort((a, b) => a.name.localeCompare(b.name)),
    [gameData]
  );

  const allArtifacts = useMemo(
    () =>
      Object.values(gameData?.artifacts || {}).sort(
        (a, b) => (b.rarityMax || 5) - (a.rarityMax || 5) || a.name.localeCompare(b.name)
      ),
    [gameData]
  );

  const allBossOptions = useMemo(() => getBossTargetOptions(gameData), [gameData]);

  const currentBossObj = bossId ? gameData?.bosses?.[bossId] || null : null;
  const previewBossProfile = useMemo(
    () => resolveBossTargetProfile(currentBossObj, baseResPct, bossPhase),
    [currentBossObj, baseResPct, bossPhase]
  );

  // Reset phase when changing bosses if that boss doesn't have the selected phase
  useEffect(() => {
    if (!previewBossProfile.phases.includes(bossPhase)) {
      setBossPhase("normal");
    }
  }, [bossId, previewBossProfile.phases, bossPhase]);

  const resA = useMemo(
    () =>
      computeTrueTeamDamage({
        slots: teamASlots,
        gameData,
        userProfile,
        enemyLv,
        bossId,
        bossPhase,
        baseResPct,
        durationSec,
        extraBuffs,
      }),
    [teamASlots, gameData, userProfile, enemyLv, bossId, bossPhase, baseResPct, durationSec, extraBuffs]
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
            bossPhase,
            baseResPct,
            durationSec,
            extraBuffs,
          })
        : null,
    [compareMode, teamBSlots, gameData, userProfile, enemyLv, bossId, bossPhase, baseResPct, durationSec, extraBuffs]
  );

  // Full General + All 62 Boss Matchup Matrix (computed cleanly on demand when panel is open)
  const bossMatchups = useMemo(() => {
    if (!showBossMatrix) return [];
    const baseline = computeTrueTeamDamage({
      slots: teamASlots,
      gameData,
      userProfile,
      enemyLv: 100,
      bossId: "",
      baseResPct: 10,
      durationSec,
      extraBuffs,
    });
    const baseDps = Math.max(1, baseline.teamDps || 1);

    const presets = [
      { key: "gen:ow90", label: "General: Overworld / Domain", cat: "General", enemyLv: 90, baseResPct: 10, bossId: "" },
      { key: "gen:abyss12", label: "General: Abyss Floor 12 (10% RES)", cat: "General", enemyLv: 100, baseResPct: 10, bossId: "" },
      { key: "gen:abyss_hi", label: "General: High-RES Abyss (30% RES)", cat: "General", enemyLv: 100, baseResPct: 30, bossId: "" },
      { key: "gen:stygian", label: "General: Stygian Dire (Lv.105)", cat: "General", enemyLv: 105, baseResPct: 10, bossId: "" },
    ];

    const runTargetSim = (slots, target) =>
      computeTrueTeamDamage({
        slots,
        gameData,
        userProfile,
        enemyLv: target.enemyLv,
        bossId: target.bossId,
        bossPhase: "normal",
        baseResPct: target.baseResPct,
        durationSec,
        extraBuffs,
      });

    const rows = presets.map((p) => {
      const sim = runTargetSim(teamASlots, p);
      const simB = compareMode ? runTargetSim(teamBSlots, p) : null;
      return {
        ...p,
        bossPhase: "normal",
        totalDmg: sim.totalTeamDamage,
        teamDps: sim.teamDps,
        teamBDps: simB ? simB.teamDps : null,
        diffBDps: simB ? simB.teamDps - sim.teamDps : null,
        relPct: Math.round((sim.teamDps / baseDps) * 100),
        immuneNames: [],
        selfAura: null,
        note: `Lv.${p.enemyLv}, ${p.baseResPct}% All RES`,
      };
    });

    for (const b of allBossOptions) {
      const target = { enemyLv: 100, baseResPct: 10, bossId: b.id };
      const sim = runTargetSim(teamASlots, target);
      const simB = compareMode ? runTargetSim(teamBSlots, target) : null;
      const immuneNames = sim.members.filter((m) => m.directImmune).map((m) => m.state.charData.name);
      rows.push({
        key: `boss:${b.id}`,
        label: b.name,
        cat: b.type || "Boss",
        enemyLv: 100,
        baseResPct: 10,
        bossId: b.id,
        bossPhase: "normal",
        totalDmg: sim.totalTeamDamage,
        teamDps: sim.teamDps,
        teamBDps: simB ? simB.teamDps : null,
        diffBDps: simB ? simB.teamDps - sim.teamDps : null,
        relPct: Math.round((sim.teamDps / baseDps) * 100),
        immuneNames,
        selfAura: sim.bossProfile?.selfAura || null,
        note: sim.bossProfile?.note || "",
      });
    }
    return rows;
  }, [showBossMatrix, teamASlots, teamBSlots, compareMode, gameData, userProfile, durationSec, extraBuffs, allBossOptions]);

  const filteredMatchups = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    const list = bossMatchups.filter((row) => {
      if (matrixFilter === "weekly" && row.cat !== "Weekly Boss") return false;
      if (matrixFilter === "field" && row.cat !== "Field Boss" && row.cat !== "General") return false;
      if (matrixFilter === "immune" && row.immuneNames.length === 0 && row.relPct >= 85) return false;
      if (q && !row.label.toLowerCase().includes(q) && !row.cat.toLowerCase().includes(q)) return false;
      return true;
    });
    if (matrixSort.field === "default") return list;
    const factor = matrixSort.dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (matrixSort.field === "dps") return (a.teamDps - b.teamDps) * factor;
      if (matrixSort.field === "rel") return (a.relPct - b.relPct) * factor;
      if (matrixSort.field === "name") return a.label.localeCompare(b.label) * factor;
      return 0;
    });
  }, [bossMatchups, matrixFilter, matrixSearch, matrixSort]);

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
  const inspectedMember =
    activeRes?.members?.find((m) => m.characterId === inspectedSlot?.characterId) || activeRes?.members?.[inspectorTarget.idx];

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
      if (out.length >= 80) break;
    }
    return out;
  }, [gameData]);

  const applyTeamPreset = (teamKey, presetKey) => {
    const found = [...savedTeamPresets, ...curatedTeamPresets].find((p) => p.key === presetKey);
    if (!found) return;
    const next = buildSeededSlots(gameData, userProfile, found.memberIds);
    if (teamKey === "A") setTeamASlots(next);
    else setTeamBSlots(next);
  };

  const resetTeamSlots = (teamKey) => {
    const next = buildSeededSlots(gameData, userProfile, null);
    if (teamKey === "A") setTeamASlots(next);
    else setTeamBSlots(next);
  };

  const diffPct =
    resB && resA.teamDps > 0 ? Math.round(((resB.teamDps - resA.teamDps) / resA.teamDps) * 1000) / 10 : null;

  const renderTeamBlock = (teamKey, slotsArr, teamResult, label) => {
    const usedIds = slotsArr.map((s) => s.characterId).filter(Boolean);
    const idCounts = usedIds.reduce((acc, id) => ({ ...acc, [id]: (acc[id] || 0) + 1 }), {});
    const dupNames = Object.entries(idCounts)
      .filter(([, ct]) => ct > 1)
      .map(([id]) => gameData.characters?.[id]?.name || id);
    const formattedBuffs = (teamResult.activeBuffs || []).map(formatConciseBuff);
    const visibleBuffs = showAllBuffs ? formattedBuffs : formattedBuffs.slice(0, 6);

    return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Flame size={18} color="var(--gold)" />
            <span>{label}</span>
          </h3>
          <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
            {teamResult.bossName} (Lv.{teamResult.enemyLv}
            {bossId ? ` · ${PHASE_LABELS[bossPhase] || bossPhase}` : ""}) · {teamResult.durationSec}s rotation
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
            <optgroup label="Curated Meta Teams (Top 80)">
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
                  label: teamResult.members.map((m) => m.state?.charData?.name).filter(Boolean).slice(0, 4).join(" / "),
                  slots: slotsArr,
                  env: { bossId, bossPhase, enemyLv, baseResPct, durationSec },
                })
              }
              title="Copy a shareable GenSensei link for this exact team & boss setup"
            >
              <Share2 size={12} /> Share Team
            </button>
          )}
          <span className="badge num" style={{ fontSize: 12 }}>
            {durationSec}s DMG: {teamResult.totalTeamDamage.toLocaleString()}
          </span>
          <span className="dps-headline-pill">
            <strong>{teamResult.teamDps.toLocaleString()}</strong>
            <span style={{ fontSize: 11.5, fontWeight: 700 }}>DPS</span>
          </span>
        </div>
      </div>

      {dupNames.length > 0 && (
        <div
          className="badge badge-underbuilt"
          style={{ marginBottom: 10, padding: "6px 10px", fontSize: 12, whiteSpace: "normal", display: "flex", gap: 6, width: "100%" }}
        >
          <AlertTriangle size={14} style={{ flexShrink: 0 }} />
          <span>Duplicate character in squad ({dupNames.join(", ")}). Swap duplicate slots for valid Genshin 4-unit simulation.</span>
        </div>
      )}

      {/* 4 Slot Picker & Share Summary */}
      <div className="dps-team-row" style={{ marginBottom: 12 }}>
        {slotsArr.map((sl, idx) => {
          const cid = sl.characterId;
          const ch = cid ? gameData.characters?.[cid] : null;
          const mRes = teamResult.members.find((m) => m.characterId === cid);
          const isInspected = inspectorTarget.team === teamKey && inspectorTarget.idx === idx;
          const elNorm = normalizeElement(ch?.element);
          const hasWhatIf = hasAnyOverride(sl);
          const isDup = Boolean(cid && idCounts[cid] > 1);
          const artLabel = mRes?.state?.artifactSetId
            ? mRes.state.artifactSet2Id && mRes.state.artifactSet2Id !== mRes.state.artifactSetId
              ? `${gameData?.artifacts?.[mRes.state.artifactSetId]?.name || mRes.state.artifactSetId} + ${gameData?.artifacts?.[mRes.state.artifactSet2Id]?.name || mRes.state.artifactSet2Id}`
              : `4pc ${gameData?.artifacts?.[mRes.state.artifactSetId]?.name || mRes.state.artifactSetId}`
            : "";

          return (
            <div
              key={`${teamKey}-${idx}`}
              className={`team-slot dps-slot-card ${mRes?.directImmune || isDup ? "missing" : mRes?.state?.isOwned ? "ready" : ""} ${elNorm ? `el-border-${elNorm}` : ""}`}
              style={{
                borderColor: isInspected ? "var(--gold)" : undefined,
                boxShadow: isInspected ? "0 0 0 1px var(--gold)" : undefined,
                cursor: "pointer",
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
                {allChars.map((c) => {
                  const usedElsewhere = slotsArr.some((other, oi) => oi !== idx && other.characterId === c.id);
                  return (
                    <option key={c.id} value={c.id} disabled={usedElsewhere}>
                      {c.name}{userProfile?.ownedCharacters?.[c.id]?.owned ? " ✓" : ""}{usedElsewhere ? " (In Team)" : ""}
                    </option>
                  );
                })}
              </select>

              {ch && mRes && (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", minWidth: 0 }}>
                    <img
                      src={ch.portraitUrl || ch.game8IconUrl}
                      alt={ch.name}
                      style={{ width: 38, height: 38, borderRadius: 8, objectFit: "cover", flexShrink: 0 }}
                    />
                    <div style={{ textAlign: "left", minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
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
                      {artLabel && (
                        <div
                          className="muted"
                          style={{ fontSize: 10, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                          title={artLabel}
                        >
                          {artLabel}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ width: "100%", minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}>
                      <strong className="num" style={{ color: mRes.totalBlocked ? "var(--red)" : "var(--green)" }}>
                        {mRes.memberDps.toLocaleString()}/s
                      </strong>
                      <span className="badge badge-gold num" style={{ fontSize: 10, padding: "1px 5px" }}>{mRes.sharePct}%</span>
                    </div>
                    <div className="score-bar-track">
                      <div
                        className="score-bar-fill"
                        style={{ width: `${Math.min(100, mRes.sharePct)}%`, background: "var(--gold)" }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "flex-start" }}>
                    {mRes.directImmune && (
                      <span className="badge badge-blacklist" style={{ fontSize: 9.5 }}>
                        <AlertTriangle size={10} /> {ch.element?.toUpperCase()} IMMUNE{!mRes.totalBlocked ? " · Phys/React Only" : ""}
                      </span>
                    )}
                    {!mRes.state.isOwned && <span className="badge badge-wishlist" style={{ fontSize: 9.5 }}>Sim Build</span>}
                    {hasWhatIf && <span className="badge badge-gold" style={{ fontSize: 9.5 }}>What-If</span>}
                    {mRes.transformativeLabel && (
                      <span className="badge badge-usable" style={{ fontSize: 9.5 }} title={`${Number(mRes.transformativeDmg || 0).toLocaleString()} Reaction DMG`}>
                        {mRes.transformativeLabel}
                      </span>
                    )}
                    {mRes.erInfo && (
                      <span
                        className={`badge num ${mRes.erInfo.isShort ? "badge-underbuilt" : "badge-ready"}`}
                        style={{ fontSize: 9.5 }}
                        title={mRes.erInfo.notes?.join(", ") || "Team Energy Recharge readiness"}
                      >
                        <Zap size={9} /> ER {mRes.erInfo.currentEr}/{mRes.erInfo.adjMin}%
                      </span>
                    )}
                    {idx === 0 ? (
                      <span className="badge badge-gold" style={{ fontSize: 9.5 }} title="Receives Single-Target On-Field Buffs (Bennett / Sara / TTDS / Cinder)">
                        ★ On-Field Lead
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "1px 6px", fontSize: 9.5, minHeight: 20, whiteSpace: "nowrap" }}
                        title="Swap into Slot #1 as On-Field Lead"
                        onClick={(e) => {
                          e.stopPropagation();
                          const setter = teamKey === "A" ? setTeamASlots : setTeamBSlots;
                          setter((prev) => {
                            const copy = [...prev];
                            const tmp = copy[0];
                            copy[0] = copy[idx];
                            copy[idx] = tmp;
                            return copy;
                          });
                          setInspectorTarget({ team: teamKey, idx: 0 });
                        }}
                      >
                        ⇄ Make Lead
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Concise Active Resonances, Buffs & Synergy Strip */}
      {formattedBuffs.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
          {visibleBuffs.map((b, bi) => (
            <span
              key={bi}
              className={`badge ${/inactive/i.test(b) ? "badge-underbuilt" : ""}`}
              style={{ fontSize: 11 }}
            >
              ✦ {b}
            </span>
          ))}
          {formattedBuffs.length > 6 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "2px 8px", fontSize: 11, minHeight: 22 }}
              onClick={() => setShowAllBuffs((v) => !v)}
            >
              {showAllBuffs ? "Show Fewer" : `+${formattedBuffs.length - 6} More Buffs`}
            </button>
          )}
        </div>
      )}
    </div>
    );
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Team Damage &amp; Rotation DPS Calculator</h2>
          <p>
            Simulates full 4-character rotation DPS accounting for Lv.1–13 Talent Multipliers, Stats, Constellations, Weapon R1–R5 passives, 2pc/4pc Artifacts, Resonances, Buff Kits, Transformative &amp; Amplifying Reactions across General stages and all 62 Bosses.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={`btn btn-sm ${showBossMatrix ? "btn-primary" : ""}`}
            onClick={() => setShowBossMatrix((v) => !v)}
            title="Predict your squad's Team DPS and check Elemental Immunity across General Abyss / Stygian and all 62 Bosses"
          >
            <Target size={13} /> {showBossMatrix ? "Hide All-Boss Predictor" : "Predict vs All 62 Bosses"}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${compareMode ? "btn-primary" : ""}`}
            onClick={() => (compareMode ? setCompareMode(false) : cloneAToB())}
          >
            <Copy size={13} /> {compareMode ? "Hide Team B" : "Compare vs Team B"}
          </button>
          {compareMode && (
            <button type="button" className="btn btn-sm" onClick={cloneAToB} title="Copy Team A setup & overrides into Team B">
              Clone A → B
            </button>
          )}
        </div>
      </div>

      {/* Enemy Target & Combat Environment Card */}
      <CollapsibleCard
        id="sandbox-env-v3"
        defaultOpen={true}
        title="Enemy Target, Boss Phases & Combat Buffs"
        icon={<Shield size={17} color="var(--gold)" />}
        badge={
          <span className="badge badge-gold num">
            Lv.{enemyLv} · {bossId ? `${currentBossObj?.name} (${PHASE_LABELS[bossPhase] || bossPhase})` : `General ${baseResPct}% RES`} · {durationSec}s
            {extraBuffs.ttds ? " · +TTDS" : ""}
            {extraBuffs.abyssCard ? " · +Abyss" : ""}
          </span>
        }
        style={{ marginBottom: 14 }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: bossId ? 10 : 0 }}>
          <div className="field">
            <label>Target Encounter (General or Any of 62 Bosses)</label>
            <select
              className="select"
              style={{ minWidth: "min(240px, 100%)", maxWidth: "100%" }}
              value={bossId}
              onChange={(e) => setBossId(e.target.value)}
            >
              <option value="">General Target (Abyss / Domain / Custom {baseResPct}% RES)</option>
              {allBossOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.type || "Boss"})
                </option>
              ))}
            </select>
          </div>
          {bossId && previewBossProfile.phases.length > 1 && (
            <div className="field">
              <label>Boss Phase</label>
              <select
                className="select"
                value={bossPhase}
                onChange={(e) => setBossPhase(e.target.value)}
              >
                {previewBossProfile.phases.map((ph) => (
                  <option key={ph} value={ph}>
                    {PHASE_LABELS[ph] || ph}
                  </option>
                ))}
              </select>
            </div>
          )}
          {!bossId && (
            <div className="field">
              <label>Base RES (%)</label>
              <EditableNumInput
                style={{ width: 85 }}
                min={-50}
                max={200}
                fallback={10}
                value={baseResPct}
                onCommit={(v) => setBaseResPct(v)}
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
            <label>Rotation (Sec)</label>
            <EditableNumInput
              min={10}
              max={40}
              fallback={20}
              style={{ width: 85 }}
              value={durationSec}
              onCommit={(v) => setDurationSec(v)}
            />
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, paddingBottom: 6, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={extraBuffs.ttds}
              onChange={(e) => setExtraBuffs((b) => ({ ...b, ttds: e.target.checked }))}
            />
            Manual TTDS (+48% ATK)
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

        {/* Live Target RES Strip (Base → Net After Shreds for Both General & Boss Targets) */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 10, marginTop: 8, borderTop: "1px solid var(--border)" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <span className="muted" style={{ fontSize: 11.5, fontWeight: 700 }}>
              {bossId ? "Boss RES (Base → Net):" : "Target RES (Base → Net):"}
            </span>
            {ELEM_DISPLAY_ORDER.map(({ key, label }) => {
              const baseVal = bossId ? (previewBossProfile.resistances?.[key] ?? 10) : baseResPct;
              const shred = resA.resShredByElem?.[key] || 0;
              const netVal = resA.netResByElem?.[key] ?? (baseVal - shred);
              const isImm = (bossId && previewBossProfile.immune.has(key)) || baseVal >= 999;
              const badgeCls = isImm
                ? "badge-blacklist"
                : netVal >= 40
                ? "badge-underbuilt"
                : netVal < 0
                ? "badge-ready"
                : "";
              return (
                <span
                  key={key}
                  className={`badge num ${badgeCls}`}
                  style={{ fontSize: 11 }}
                  title={isImm ? `Target is immune to ${label}` : `Base ${baseVal}% RES${shred > 0 ? ` − ${shred}% team shred = ${netVal}% Net RES` : ""}`}
                >
                  {key !== "physical" && <ElementIcon element={key} size={11} />}
                  {label}: {isImm ? "IMMUNE" : shred > 0 ? `${baseVal}%→${netVal}%` : `${netVal}%`}
                </span>
              );
            })}
          </div>
          {bossId && previewBossProfile.note && (
            <div className="muted" style={{ fontSize: 11.5 }}>
              <strong style={{ color: "var(--gold)" }}>Boss Note:</strong> {previewBossProfile.note}
            </div>
          )}
        </div>
      </CollapsibleCard>

      {/* General + All 62 Bosses Matchup Predictor */}
      {showBossMatrix && (
        <div className="card" style={{ marginBottom: 14, borderColor: "var(--border-gold)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
            <div>
              <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <Target size={17} color="var(--gold)" />
                <span>Predicted Damage: General Modes &amp; All {allBossOptions.length} Bosses</span>
              </h3>
              <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                Benchmarks Active Team A {compareMode ? "& Team B " : ""}across General Endgame tiers and every Boss (accounting for Immunities, RES spikes, and Self-Auras).
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ position: "relative" }}>
                <Search size={13} style={{ position: "absolute", left: 8, top: 8, color: "var(--text-muted)" }} />
                <input
                  className="input"
                  type="text"
                  placeholder="Filter boss..."
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  style={{ paddingLeft: 26, fontSize: 12, width: 165 }}
                />
              </div>
              {[
                ["all", `All (${bossMatchups.length})`],
                ["weekly", "Weekly Bosses"],
                ["field", "Field + General"],
                ["immune", "Counters / Low DPS"],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`btn btn-sm ${matrixFilter === k ? "btn-primary" : ""}`}
                  onClick={() => setMatrixFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="table-wrap" style={{ maxHeight: 360, overflowY: "auto" }}>
            <table className="dps-table">
              <thead>
                <tr>
                  <th>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "1px 6px", fontSize: 11.5 }}
                      onClick={() => setMatrixSort((s) => ({ field: "name", dir: s.field === "name" && s.dir === "asc" ? "desc" : "asc" }))}
                    >
                      Target {matrixSort.field === "name" ? (matrixSort.dir === "asc" ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "1px 6px", fontSize: 11.5 }}
                      onClick={() => setMatrixSort((s) => ({ field: "dps", dir: s.field === "dps" && s.dir === "desc" ? "asc" : "desc" }))}
                    >
                      {durationSec}s DPS {matrixSort.field === "dps" ? (matrixSort.dir === "asc" ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "1px 6px", fontSize: 11.5 }}
                      onClick={() => setMatrixSort((s) => ({ field: "rel", dir: s.field === "rel" && s.dir === "desc" ? "asc" : "desc" }))}
                    >
                      Abyss % {matrixSort.field === "rel" ? (matrixSort.dir === "asc" ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  {compareMode && <th>Team B</th>}
                  <th>Immunities / Notes</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredMatchups.map((row) => (
                  <tr key={row.key}>
                    <td>
                      <strong>{row.label}</strong>
                      <div className="muted" style={{ fontSize: 11 }}>
                        {row.cat}
                        {row.selfAura && (
                          <span className="badge badge-usable" style={{ marginLeft: 6, fontSize: 9.5 }}>
                            {row.selfAura.toUpperCase()} AURA
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="num">
                      <div style={{ fontWeight: 700, color: row.relPct >= 95 ? "var(--green)" : row.relPct < 70 ? "var(--red)" : "var(--gold)" }}>
                        {row.teamDps.toLocaleString()}/s
                      </div>
                      <div className="muted" style={{ fontSize: 11 }}>{row.totalDmg.toLocaleString()}</div>
                    </td>
                    <td className="num">
                      <span className={`badge num ${row.relPct >= 100 ? "badge-ready" : row.relPct >= 80 ? "badge-gold" : "badge-blacklist"}`}>
                        {row.relPct}%
                      </span>
                    </td>
                    {compareMode && (
                      <td className="num">
                        <div style={{ fontWeight: 600 }}>{(row.teamBDps || 0).toLocaleString()}/s</div>
                        <div style={{ fontSize: 10.5, color: (row.diffBDps || 0) >= 0 ? "var(--green)" : "var(--red)" }}>
                          {(row.diffBDps || 0) >= 0 ? `+${(row.diffBDps || 0).toLocaleString()}` : (row.diffBDps || 0).toLocaleString()}
                        </div>
                      </td>
                    )}
                    <td style={{ fontSize: 11.5 }}>
                      {row.immuneNames.length > 0 ? (
                        <span className="badge badge-blacklist" style={{ fontSize: 10.5 }}>
                          Immune: {row.immuneNames.join(", ")}
                        </span>
                      ) : (
                        <span className="muted">{row.note || "Full team active"}</span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ whiteSpace: "nowrap" }}
                        onClick={() => {
                          setBossId(row.bossId);
                          setBossPhase(row.bossPhase || "normal");
                          setEnemyLv(row.enemyLv);
                          setBaseResPct(row.baseResPct);
                        }}
                      >
                        Load
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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

      {/* Selected Character What-If Controls (Weapon, Artifacts, Mainstats, C0-C6, Lv, Talents) + Full Talent Hit Table */}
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
                  <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    <span>
                      Team {inspectorTarget.team} Slot #{inspectorTarget.idx + 1}: {inspectedMember.state.charData.name}
                    </span>
                    <ElementIcon element={inspectedMember.state.charData.element} size={15} />
                    {inspectedMember.directImmune && (
                      <span className="badge badge-blacklist" style={{ fontSize: 11 }}>
                        Target Immune to {inspectedMember.state.charData.element?.toUpperCase()}
                      </span>
                    )}
                  </h3>
                  <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
                    ATK {inspectedMember.state.stats.atk} · HP {inspectedMember.state.stats.hp} · DEF {inspectedMember.state.stats.def} · EM {inspectedMember.state.stats.em} · CR {inspectedMember.state.stats.critRate}% / CD {inspectedMember.state.stats.critDmg}% · ER {inspectedMember.erInfo?.currentEr}% (Need {inspectedMember.erInfo?.adjMin}%)
                    {" · "}Talents {inspectedMember.state.effectiveTalents.na}/{inspectedMember.state.effectiveTalents.skill}/{inspectedMember.state.effectiveTalents.burst}
                    {" (after C3/C5)"}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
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
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenChar?.(inspectedMember.state.charData, "mybuild")}
                >
                  Open Character Sheet
                </button>
              </div>
            </div>

            {/* Full What-If Override Grid: Character Lv, C0-C6, Weapon, Refine, Artifact Sets 1 & 2, Mainstats, Talents */}
            <div key={`${inspectorTarget.team}-${inspectorTarget.idx}-${inspectedSlot.characterId}`} className="form-grid" style={{ marginBottom: 12 }}>
              <div className="field">
                <label>Char Level (1–90)</label>
                <EditableNumInput
                  min={1}
                  max={90}
                  fallback={90}
                  value={inspectedSlot.overrideConfig?.level ?? inspectedMember.state.level}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, level: v },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Constellation (C0–C6)</label>
                <EditableNumInput
                  min={0}
                  max={6}
                  fallback={0}
                  emptyCommit={0}
                  value={inspectedSlot.overrideConfig?.constellation ?? inspectedMember.state.constellation}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, constellation: v },
                    }))
                  }
                />
              </div>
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
                <EditableNumInput
                  min={1}
                  max={5}
                  fallback={1}
                  value={inspectedSlot.overrideConfig?.weaponRefinement ?? inspectedMember.state.weaponRefinement}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, weaponRefinement: v },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Artifact Set 1 (4pc or 2pc)</label>
                <select
                  className="select"
                  value={inspectedSlot.overrideConfig?.artifactSetId ?? inspectedMember.state.artifactSetId}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, artifactSetId: e.target.value },
                    }))
                  }
                >
                  {allArtifacts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Artifact Set 2 (Optional 2pc Mix)</label>
                <select
                  className="select"
                  value={inspectedSlot.overrideConfig?.artifactSet2Id ?? inspectedMember.state.artifactSet2Id ?? ""}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, artifactSet2Id: e.target.value },
                    }))
                  }
                >
                  <option value="">Full 4pc of Set 1</option>
                  {allArtifacts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Sands Mainstat</label>
                <select
                  className="select"
                  value={inspectedSlot.overrideConfig?.sandsStat ?? inspectedMember.state.sandsStat}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, sandsStat: e.target.value },
                    }))
                  }
                >
                  {SANDS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Goblet Mainstat</label>
                <select
                  className="select"
                  value={inspectedSlot.overrideConfig?.gobletStat ?? inspectedMember.state.gobletStat}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, gobletStat: e.target.value },
                    }))
                  }
                >
                  {GOBLET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Circlet Mainstat</label>
                <select
                  className="select"
                  value={inspectedSlot.overrideConfig?.circletStat ?? inspectedMember.state.circletStat}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, circletStat: e.target.value },
                    }))
                  }
                >
                  {CIRCLET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Base NA Lv</label>
                <EditableNumInput
                  min={1}
                  max={10}
                  fallback={9}
                  value={inspectedSlot.overrideConfig?.naLv ?? inspectedMember.state.talents.na}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, naLv: v },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Base Skill Lv</label>
                <EditableNumInput
                  min={1}
                  max={10}
                  fallback={9}
                  value={inspectedSlot.overrideConfig?.skillLv ?? inspectedMember.state.talents.skill}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, skillLv: v },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Base Burst Lv</label>
                <EditableNumInput
                  min={1}
                  max={10}
                  fallback={9}
                  value={inspectedSlot.overrideConfig?.burstLv ?? inspectedMember.state.talents.burst}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, burstLv: v },
                    }))
                  }
                />
              </div>
            </div>

            <div
              key={`sub-${inspectorTarget.team}-${inspectorTarget.idx}-${inspectedSlot.characterId}`}
              style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 10, marginBottom: 14 }}
            >
              <div className="field">
                <label>Substat Investment</label>
                <select
                  className="select"
                  value={inspectedSlot.overrideConfig?.subTier ?? "profile"}
                  onChange={(e) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, subTier: e.target.value },
                    }))
                  }
                >
                  <option value="profile">{inspectedMember.state.isOwned ? "Saved Profile / 20-Sub" : "Standard (20-Sub KQM)"}</option>
                  <option value="high">High Invest (28-Sub)</option>
                  <option value="speedrun">Top 1% Speedrun (36-Sub)</option>
                </select>
              </div>
              <div className="field">
                <label>Bonus CRIT Rate (%)</label>
                <EditableNumInput
                  step={1}
                  min={-50}
                  max={50}
                  fallback={0}
                  emptyCommit={0}
                  value={inspectedSlot.overrideConfig?.bonusCr ?? 0}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, bonusCr: v },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Bonus CRIT DMG (%)</label>
                <EditableNumInput
                  step={5}
                  min={-100}
                  max={150}
                  fallback={0}
                  emptyCommit={0}
                  value={inspectedSlot.overrideConfig?.bonusCd ?? 0}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, bonusCd: v },
                    }))
                  }
                />
              </div>
              <div className="field">
                <label>Bonus EM</label>
                <EditableNumInput
                  step={20}
                  min={-200}
                  max={500}
                  fallback={0}
                  emptyCommit={0}
                  value={inspectedSlot.overrideConfig?.bonusEm ?? 0}
                  onCommit={(v) =>
                    updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                      ...s,
                      overrideConfig: { ...s.overrideConfig, bonusEm: v },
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
              <button type="button" className="btn btn-sm" onClick={() => setShowZeroHitLines((v) => !v)}>
                {showZeroHitLines ? "Hide Inactive (0-hit) Moves" : `Show All ${inspectedMember.lineBreakdown.length} Moves`}
              </button>
            </div>

            <div className="table-wrap">
              <table className="dps-table">
                <thead>
                  <tr>
                    <th>Move &amp; MV%</th>
                    <th>Reaction</th>
                    <th>Non-Crit / CRIT</th>
                    <th>Avg Hit</th>
                    <th>Hits</th>
                    <th>Rot Total</th>
                  </tr>
                </thead>
                <tbody>
                  {inspectedMember.lineBreakdown
                    .filter((ln) => showZeroHitLines || ln.hits > 0 || inspectedSlot.customHits?.[ln.key] !== undefined)
                    .map((ln) => (
                      <tr key={ln.key}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span className="badge" style={{ textTransform: "uppercase", fontSize: 9.5, padding: "1px 5px" }}>{ln.slotKey} Lv.{ln.talentLv}</span>
                            <strong>{ln.label}</strong>
                          </div>
                          <div className="muted num" style={{ fontSize: 11, marginTop: 2 }}>
                            {ln.formulaSummary} · <span style={{ textTransform: "capitalize" }}>{ln.moveElem}</span>
                          </div>
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ padding: "3px 6px", fontSize: 11.5 }}
                            value={ln.reactionMode}
                            disabled={ln.isImmune}
                            onChange={(e) =>
                              updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                                ...s,
                                customReactions: { ...(s.customReactions || {}), [ln.key]: e.target.value },
                              }))
                            }
                          >
                            <option value="none">None</option>
                            <option value="vaporize">Vaporize</option>
                            <option value="melt">Melt</option>
                            <option value="aggravate">Aggravate</option>
                            <option value="spread">Spread</option>
                          </select>
                        </td>
                        <td className="num">
                          <span className="muted">{ln.isImmune ? "IMMUNE" : ln.nonCritDmg.toLocaleString()}</span>
                          {" / "}
                          <span style={{ color: ln.isImmune ? "var(--red)" : "var(--gold)", fontWeight: 700 }}>
                            {ln.isImmune ? "0" : ln.critDmg.toLocaleString()}
                          </span>
                        </td>
                        <td className="num">{ln.isImmune ? "0" : ln.avgDmg.toLocaleString()}</td>
                        <td>
                          <EditableNumInput
                            key={`hits-${inspectorTarget.team}-${inspectorTarget.idx}-${ln.key}`}
                            className="input num"
                            min={0}
                            max={40}
                            fallback={0}
                            emptyCommit={0}
                            ariaLabel={`Hits for ${ln.label}`}
                            style={{ width: 54, padding: "3px 5px", fontSize: 12 }}
                            value={ln.hits}
                            onCommit={(v) =>
                              updateSlot(inspectorTarget.team, inspectorTarget.idx, (s) => ({
                                ...s,
                                customHits: { ...(s.customHits || {}), [ln.key]: v },
                              }))
                            }
                          />
                        </td>
                        <td className="num" style={{ fontWeight: 700, color: ln.rotationSubtotal > 0 ? "var(--green)" : "var(--text-muted)" }}>
                          {ln.rotationSubtotal.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  {inspectedMember.transformativeDmg > 0 && (
                    <tr style={{ background: "rgba(52, 211, 153, 0.08)" }}>
                      <td colSpan={5}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span className="badge badge-usable" style={{ fontSize: 10 }}>
                            <Sparkles size={10} /> REACT
                          </span>
                          <strong>{inspectedMember.transformativeLabel}</strong>
                        </div>
                        <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                          Scaled by Character Lv.{inspectedMember.state.level}, Total EM + Team EM Buffs, Artifact Set Bonus &amp; Target Elemental RES
                        </div>
                      </td>
                      <td className="num" style={{ fontWeight: 700, color: "var(--green)" }}>
                        {inspectedMember.transformativeDmg.toLocaleString()}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
