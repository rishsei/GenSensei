import React, { useEffect, useMemo, useState } from "react";
import { X, Star, ShieldAlert, Heart, Sparkles, Calculator, ArrowRightLeft, Lock, Download, Layers, Wrench, Bookmark, Trash2, TrendingUp, Share2, Flame } from "lucide-react";
import { evaluateCharacterBuild } from "../engine/buildEvaluator.js";
import { calculateCharacterStatsFromGear } from "../engine/statCalculator.js";
import { gradeArtifactPiece } from "../engine/artifactGrader.js";
import { analyzeSubstatSensitivity } from "../engine/damageEngine.js";
import {
  findArtifactSwaps,
  applyArtifactSwapToProfile,
  solveFivePieceLoadout,
  applyFivePieceLoadoutToProfile,
  findWeaponSwaps,
  applyWeaponSwapToProfile,
  applyBuildPresetToProfile,
} from "../engine/artifactOptimizer.js";
import { ElementIcon, WeaponTypeIcon, ScoreRing, ModalPortal } from "./CelestiaDecor.jsx";
import CuratedCharacterGuide from "./GuideBlocks.jsx";
import { formatGoodStatKey } from "../utils/formatters.js";

const MAIN_STATS_SANDS = ["", "HP%", "ATK%", "DEF%", "Elemental Mastery", "Energy Recharge"];
const MAIN_STATS_GOBLET = [
  "", "HP%", "ATK%", "DEF%", "Elemental Mastery", "Physical DMG Bonus",
  "Pyro DMG Bonus", "Hydro DMG Bonus", "Electro DMG Bonus", "Cryo DMG Bonus",
  "Anemo DMG Bonus", "Geo DMG Bonus", "Dendro DMG Bonus",
];
const MAIN_STATS_CIRCLET = ["", "HP%", "ATK%", "DEF%", "Elemental Mastery", "CRIT Rate", "CRIT DMG", "Healing Bonus"];

export default function CharacterModal({
  character,
  gameData,
  userProfile,
  onSaveEntry,
  onApplySwap,
  onReplaceProfile,
  onToggleList,
  onOpenChar,
  onShareChar,
  onOpenInDps,
  sharedEntryOverride = null,
  onClose,
  initialTab = "mybuild",
}) {
  const normalizedTab =
    initialTab === "genshintrack" || initialTab === "kqm" || initialTab === "game8"
      ? "guide"
      : initialTab;
  const initialGuideSection =
    initialTab === "kqm" ? "combos" : initialTab === "game8" ? "sources" : "summary";
  const [tab, setTab] = useState(normalizedTab);
  const [includeEquippedSwaps, setIncludeEquippedSwaps] = useState(true);
  const [swapNotice, setSwapNotice] = useState("");
  const [exportingCard, setExportingCard] = useState(false);
  const [presetLabel, setPresetLabel] = useState("");
  const [comparePresetId, setComparePresetId] = useState("");
  const existing = sharedEntryOverride || userProfile.ownedCharacters?.[character.id] || {};
  const isAlreadyOwned = Boolean(existing.owned);
  const minReadyScore = userProfile.preferences?.minReadyScore || 70;
  const buildInitialForm = () => ({
    owned: isAlreadyOwned,
    level: existing.level ?? (isAlreadyOwned ? 1 : 90),
    constellation: existing.constellation ?? 0,
    selectedBuildId: existing.selectedBuildId || character.builds?.[0]?.id || "",
    weaponId: existing.weaponId || "",
    weaponLevel: existing.weaponLevel ?? (isAlreadyOwned ? 1 : 90),
    weaponRefinement: existing.weaponRefinement ?? 1,
    artifactSetId: existing.artifactSetId || "",
    artifactSet2Id: existing.artifactSet2Id || "",
    sandsStat: existing.sandsStat || "",
    gobletStat: existing.gobletStat || "",
    circletStat: existing.circletStat || "",
    talents: {
      na: existing.talents?.na ?? (isAlreadyOwned ? 1 : 6),
      skill: existing.talents?.skill ?? (isAlreadyOwned ? 1 : 8),
      burst: existing.talents?.burst ?? (isAlreadyOwned ? 1 : 8),
    },
    stats: {
      hp: existing.stats?.hp ?? "",
      atk: existing.stats?.atk ?? "",
      def: existing.stats?.def ?? "",
      em: existing.stats?.em ?? "",
      critRate: existing.stats?.critRate ?? "",
      critDmg: existing.stats?.critDmg ?? "",
      er: existing.stats?.er ?? "",
    },
    useManualRating: Boolean(existing.useManualRating),
    manualRating: existing.manualRating ?? "",
  });
  const [form, setForm] = useState(buildInitialForm);
  const [showDiscardBanner, setShowDiscardBanner] = useState(false);

  const initialFormJson = useMemo(() => JSON.stringify(buildInitialForm()), [character.id]);

  const isDirty = JSON.stringify(form) !== initialFormJson;

  const attemptClose = () => {
    if (isDirty) {
      setShowDiscardBanner(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") attemptClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDirty]);

  const evalRes = evaluateCharacterBuild(
    character,
    form,
    userProfile.preferences?.minReadyScore || 70,
    gameData
  );

  const swapAnalysis = useMemo(
    () =>
      tab === "swaps"
        ? findArtifactSwaps({
            targetCharId: character.id,
            gameData,
            userProfile,
            includeEquippedSwaps,
            limit: 10,
          })
        : { supported: false, swaps: [] },
    [tab, character.id, gameData, userProfile, includeEquippedSwaps]
  );

  const fivePieceAnalysis = useMemo(
    () =>
      tab === "swaps"
        ? solveFivePieceLoadout({
            targetCharId: character.id,
            gameData,
            userProfile,
            includeOtherEquipped: includeEquippedSwaps,
          })
        : { supported: false },
    [tab, character.id, gameData, userProfile, includeEquippedSwaps]
  );

  const weaponSwapAnalysis = useMemo(
    () =>
      tab === "swaps"
        ? findWeaponSwaps({
            targetCharId: character.id,
            gameData,
            userProfile,
            includeEquippedSwaps,
          })
        : { supported: false, swaps: [] },
    [tab, character.id, gameData, userProfile, includeEquippedSwaps]
  );

  const gradedPieces = useMemo(() => {
    const pieces = existing.goodArtifacts || [];
    if (!pieces.length) return [];
    const order = { flower: 0, plume: 1, sands: 2, goblet: 3, circlet: 4 };
    return [...pieces]
      .sort((a, b) => (order[a.slotKey] ?? 9) - (order[b.slotKey] ?? 9))
      .map((p) => ({
        piece: p,
        gradeInfo: gradeArtifactPiece(p, character, evalRes.primaryBuild),
      }));
  }, [existing.goodArtifacts, character, evalRes.primaryBuild]);

  const substatSensitivity = useMemo(
    () =>
      form.owned
        ? analyzeSubstatSensitivity({
            charData: character,
            userEntry: { ...existing, ...form, level: Number(form.level) || 90, owned: true },
            stats: form.stats,
            evalRes,
            gameData,
          })
        : null,
    [form.owned, character, existing, form, evalRes, gameData]
  );

  const rvBenchmark = useMemo(() => {
    if (!gradedPieces.length) return null;
    const totalRv = gradedPieces.reduce((a, g) => a + g.gradeInfo.rvPct, 0);
    const totalCv = Math.round(gradedPieces.reduce((a, g) => a + g.gradeInfo.cv, 0) * 10) / 10;
    const tier =
      totalRv >= 2750
        ? "Top ~1% Mythic"
        : totalRv >= 2350
        ? "Top ~5% Elite"
        : totalRv >= 1950
        ? "Top ~15% Strong"
        : totalRv >= 1500
        ? "Solid Built"
        : "Developing";
    return { totalRv, totalCv, tier };
  }, [gradedPieces]);

  const charPresets = userProfile.buildPresets?.[character.id] || [];

  const handleSaveBuildPreset = () => {
    if (!form.owned || !onReplaceProfile) return;
    const wObj = form.weaponId ? gameData.weapons?.[form.weaponId] : null;
    const sObj = form.artifactSetId ? gameData.artifacts?.[form.artifactSetId] : null;
    const name =
      presetLabel.trim() ||
      `${evalRes.primaryBuild?.label || "Loadout"} (${sObj?.name || wObj?.name || "Custom"})`;
    const newPreset = {
      id: `preset-${Date.now()}`,
      name,
      selectedBuildId: form.selectedBuildId,
      level: Number(form.level) || 1,
      constellation: Number(form.constellation) || 0,
      talents: {
        na: Number(form.talents?.na) || 1,
        skill: Number(form.talents?.skill) || 1,
        burst: Number(form.talents?.burst) || 1,
      },
      weaponId: form.weaponId,
      weaponLevel: Number(form.weaponLevel) || 1,
      weaponRefinement: Number(form.weaponRefinement) || 1,
      artifactSetId: form.artifactSetId || "",
      artifactSet2Id: form.artifactSet2Id || "",
      sandsStat: form.sandsStat || "",
      gobletStat: form.gobletStat || "",
      circletStat: form.circletStat || "",
      stats: { ...(form.stats || {}) },
      setSummary: `${wObj?.name || "No Weapon"} · ${sObj?.name || "No Set"}`,
      artifactIds: (existing.goodArtifacts || []).map((a) => a.id).filter(Boolean),
      createdAt: new Date().toISOString(),
    };
    const nextMap = {
      ...(userProfile.buildPresets || {}),
      [character.id]: [newPreset, ...charPresets].slice(0, 8),
    };
    onReplaceProfile({ ...userProfile, buildPresets: nextMap }, { reason: "save-build-preset" });
    setPresetLabel("");
    setSwapNotice(`Saved loadout preset "${name}".`);
  };

  const handleApplyBuildPreset = (preset) => {
    const nextProf = applyBuildPresetToProfile(userProfile, character.id, preset, gameData);
    onApplySwap?.(nextProf);
    syncFormFromUpdatedProfile(nextProf);
    setSwapNotice(`Equipped saved preset "${preset.name}" and recalculated stats.`);
  };

  const handleDeleteBuildPreset = (presetId) => {
    if (!onReplaceProfile) return;
    const nextMap = {
      ...(userProfile.buildPresets || {}),
      [character.id]: charPresets.filter((p) => p.id !== presetId),
    };
    onReplaceProfile({ ...userProfile, buildPresets: nextMap });
  };

  const fivePieceTeammateImpacts = useMemo(() => {
    if (!fivePieceAnalysis?.supported || !fivePieceAnalysis.moves?.some((m) => m.ownerCharId)) return [];
    const simProf = applyFivePieceLoadoutToProfile(userProfile, character.id, fivePieceAnalysis.selectedPieces, gameData);
    const seen = new Set();
    const impacts = [];
    for (const mv of fivePieceAnalysis.moves) {
      if (!mv.ownerCharId || seen.has(mv.ownerCharId)) continue;
      seen.add(mv.ownerCharId);
      const partnerChar = gameData.characters?.[mv.ownerCharId];
      const beforeEnt = userProfile.ownedCharacters?.[mv.ownerCharId];
      const afterEnt = simProf.ownedCharacters?.[mv.ownerCharId];
      if (!partnerChar || !beforeEnt || !afterEnt) continue;
      const bEv = evaluateCharacterBuild(partnerChar, beforeEnt, minReadyScore, gameData);
      const aEv = evaluateCharacterBuild(partnerChar, afterEnt, minReadyScore, gameData);
      impacts.push({
        id: mv.ownerCharId,
        name: partnerChar.name,
        beforeScore: bEv.score,
        afterScore: aEv.score,
        delta: aEv.score - bEv.score,
      });
    }
    return impacts;
  }, [fivePieceAnalysis, userProfile, character.id, gameData]);

  const comparePreview = useMemo(() => {
    if (!form.owned) return null;
    const picked = charPresets.find((p) => p.id === comparePresetId) || charPresets[0];
    if (!picked) return null;
    const effectiveProfile = {
      ...userProfile,
      ownedCharacters: {
        ...(userProfile.ownedCharacters || {}),
        [character.id]: {
          ...existing,
          ...form,
          owned: true,
        },
      },
    };
    const simProf = applyBuildPresetToProfile(effectiveProfile, character.id, picked, gameData);
    const simEnt = simProf.ownedCharacters?.[character.id];
    if (!simEnt) return null;
    const simEv = evaluateCharacterBuild(character, simEnt, minReadyScore, gameData);
    return {
      preset: picked,
      stats: simEnt.stats || {},
      score: simEv.score,
      status: simEv.status,
      weaponName: simEnt.weaponId ? gameData.weapons?.[simEnt.weaponId]?.name || simEnt.weaponId : "None",
      setName: simEnt.artifactSetId ? gameData.artifacts?.[simEnt.artifactSetId]?.name || simEnt.artifactSetId : "Mixed",
    };
  }, [form, existing, charPresets, comparePresetId, userProfile, character, minReadyScore, gameData]);

  const syncFormFromUpdatedProfile = (nextProf) => {
    const updated = nextProf.ownedCharacters?.[character.id];
    if (updated) {
      setForm((prev) => ({
        ...prev,
        level: updated.level ?? prev.level,
        constellation: updated.constellation ?? prev.constellation,
        talents: updated.talents ? { ...prev.talents, ...updated.talents } : prev.talents,
        selectedBuildId: updated.selectedBuildId || prev.selectedBuildId,
        weaponId: updated.weaponId || prev.weaponId,
        weaponLevel: updated.weaponLevel ?? prev.weaponLevel,
        weaponRefinement: updated.weaponRefinement ?? prev.weaponRefinement,
        artifactSetId: updated.artifactSetId || prev.artifactSetId,
        artifactSet2Id: updated.artifactSet2Id || "",
        sandsStat: updated.sandsStat || prev.sandsStat,
        gobletStat: updated.gobletStat || prev.gobletStat,
        circletStat: updated.circletStat || prev.circletStat,
        stats: updated.stats || prev.stats,
      }));
    }
  };

  const handleApplyPieceSwap = (swap) => {
    const nextProf = applyArtifactSwapToProfile(userProfile, character.id, swap, gameData);
    onApplySwap?.(nextProf);
    syncFormFromUpdatedProfile(nextProf);
    setSwapNotice(
      `Applied ${swap.slotKey.toUpperCase()} swap (${swap.kind === "bag" ? "Inventory" : `with ${swap.partnerName}`}) and recalculated stats.`
    );
  };

  const handleApplyFivePieceLoadout = () => {
    if (!fivePieceAnalysis?.selectedPieces?.length) return;
    const nextProf = applyFivePieceLoadoutToProfile(userProfile, character.id, fivePieceAnalysis.selectedPieces, gameData);
    onApplySwap?.(nextProf);
    syncFormFromUpdatedProfile(nextProf);
    setSwapNotice(
      `Applied optimized 5-piece loadout (${fivePieceAnalysis.beforeTarget.evalRes.score}% → ${fivePieceAnalysis.bestTarget.evalRes.score}%, Eff. DMG ${fivePieceAnalysis.dmgPctGain >= 0 ? "+" : ""}${fivePieceAnalysis.dmgPctGain}%).`
    );
  };

  const handleApplyWeaponSwap = (sw) => {
    const nextProf = applyWeaponSwapToProfile(userProfile, character.id, sw, gameData);
    onApplySwap?.(nextProf);
    syncFormFromUpdatedProfile(nextProf);
    setSwapNotice(`Equipped ${sw.weapon.name} (${sw.sourceName}) and recalculated stats.`);
  };

  const handleExportShowcaseCard = async () => {
    setExportingCard(true);
    try {
      const loadImage = (src) =>
        new Promise((resolve) => {
          if (!src) return resolve(null);
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = src;
        });

      const w = 1200;
      const h = 630;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");

      // Background cosmic obsidian gradient
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#0b1120");
      bg.addColorStop(0.55, "#151e34");
      bg.addColorStop(1, "#0d1322");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle gold outer frame
      ctx.strokeStyle = "rgba(214, 178, 94, 0.55)";
      ctx.lineWidth = 3;
      ctx.strokeRect(16, 16, w - 32, h - 32);

      // Splash/Portrait watermark
      const splashImg = await loadImage(character.splashUrl || character.portraitUrl);
      if (splashImg) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        const scale = Math.max(h / splashImg.height, 420 / splashImg.width);
        const dw = splashImg.width * scale;
        const dh = splashImg.height * scale;
        ctx.drawImage(splashImg, -30, (h - dh) / 2, dw, dh);
        ctx.restore();
      }

      // Vignette overlay over splash edge
      const vig = ctx.createLinearGradient(0, 0, 560, 0);
      vig.addColorStop(0, "rgba(11,17,32,0.18)");
      vig.addColorStop(1, "rgba(11,17,32,0.95)");
      ctx.fillStyle = vig;
      ctx.fillRect(18, 18, 560, h - 36);

      // Character portrait circle
      const portraitImg = await loadImage(character.portraitUrl || character.game8IconUrl);
      if (portraitImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(112, 112, 58, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(portraitImg, 54, 54, 116, 116);
        ctx.restore();
        ctx.strokeStyle = "#d6b25e";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(112, 112, 59, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Title + Element + Score
      ctx.fillStyle = "#f4efe2";
      ctx.font = "bold 36px Georgia, serif";
      ctx.fillText(character.name, 192, 95);
      ctx.fillStyle = "#d6b25e";
      ctx.font = "600 18px system-ui, sans-serif";
      const subHeader = `${(character.element || "").toUpperCase()} · ${(character.weaponType || "").toUpperCase()} · ${character.rarity || 5}★ · C${form.constellation} Lv.${form.level}`;
      ctx.fillText(subHeader, 192, 128);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 15px system-ui, sans-serif";
      ctx.fillText(
        `Talents ${form.talents.na}/${form.talents.skill}/${form.talents.burst} · Build Quality: ${form.owned ? `${evalRes.score}% (${evalRes.status})` : "Showcase"}`,
        192,
        154
      );

      // GenSensei watermark pill
      ctx.fillStyle = "rgba(214, 178, 94, 0.14)";
      ctx.fillRect(w - 220, 40, 176, 36);
      ctx.strokeStyle = "rgba(214, 178, 94, 0.45)";
      ctx.lineWidth = 1;
      ctx.strokeRect(w - 220, 40, 176, 36);
      ctx.fillStyle = "#f1d78f";
      ctx.font = "bold 14px Georgia, serif";
      ctx.fillText("GENSENSEI", w - 186, 63);

      // Weapon + Stats box (Left lower half)
      const wObj = form.weaponId ? gameData.weapons?.[form.weaponId] : null;
      ctx.fillStyle = "rgba(18, 27, 46, 0.85)";
      ctx.fillRect(52, 200, 440, 108);
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.strokeRect(52, 200, 440, 108);
      ctx.fillStyle = "#d6b25e";
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillText("EQUIPPED WEAPON", 70, 226);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 20px system-ui, sans-serif";
      ctx.fillText(wObj ? `${wObj.name} (${wObj.rarity}★)` : "None Equipped", 70, 256);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "14px system-ui, sans-serif";
      ctx.fillText(`Lv.${form.weaponLevel} · R${form.weaponRefinement} · ${wObj?.substatType || "Standard"}`, 70, 282);

      // Key Stats box
      ctx.fillStyle = "rgba(18, 27, 46, 0.85)";
      ctx.fillRect(52, 326, 440, 250);
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.strokeRect(52, 326, 440, 250);
      ctx.fillStyle = "#d6b25e";
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillText("CHARACTER ATTRIBUTES", 70, 354);
      const statRows = [
        ["Max HP", form.stats.hp || "-"],
        ["Total ATK", form.stats.atk || "-"],
        ["Total DEF", form.stats.def || "-"],
        ["Elemental Mastery", form.stats.em || "0"],
        ["CRIT Rate", form.stats.critRate ? `${form.stats.critRate}%` : "-"],
        ["CRIT DMG", form.stats.critDmg ? `${form.stats.critDmg}%` : "-"],
        ["Energy Recharge", form.stats.er ? `${form.stats.er}%` : "-"],
      ];
      statRows.forEach(([lbl, val], idx) => {
        const y = 384 + idx * 27;
        ctx.fillStyle = "#94a3b8";
        ctx.font = "14px system-ui, sans-serif";
        ctx.fillText(lbl, 70, y);
        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 15px system-ui, sans-serif";
        ctx.fillText(String(val), 360, y);
      });

      // Artifacts Grid (Right Column)
      ctx.fillStyle = "#d6b25e";
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillText(
        gradedPieces.length > 0 ? "ARTIFACTS & ROLL VALUE (RV% / CV)" : "ARTIFACT SETS & MAIN STATS",
        524,
        214
      );
      if (gradedPieces.length > 0) {
        gradedPieces.slice(0, 5).forEach(({ piece, gradeInfo }, i) => {
          const y = 230 + i * 70;
          ctx.fillStyle = "rgba(18, 27, 46, 0.85)";
          ctx.fillRect(524, y, 624, 60);
          ctx.strokeStyle = gradeInfo.grade === "SS" || gradeInfo.grade === "S" ? "rgba(214, 178, 94, 0.5)" : "rgba(255,255,255,0.1)";
          ctx.strokeRect(524, y, 624, 60);

          const setName = gameData.artifacts?.[piece.setId]?.name || piece.setKey || "Artifact";
          ctx.fillStyle = "#f8fafc";
          ctx.font = "bold 14px system-ui, sans-serif";
          ctx.fillText(`${piece.slotKey.toUpperCase()} · ${setName} (+${piece.level})`, 540, y + 23);

          ctx.fillStyle = "#cbd5e1";
          ctx.font = "12px system-ui, sans-serif";
          const subs = gradeInfo.substatDetails.map((s) => `${s.label} ${s.value}`).join(" · ");
          ctx.fillText(`${piece.mainStatKey}  |  ${subs}`, 540, y + 44);

          ctx.fillStyle = gradeInfo.grade === "SS" || gradeInfo.grade === "S" ? "#facc15" : "#34d399";
          ctx.font = "bold 14px system-ui, sans-serif";
          ctx.fillText(`${gradeInfo.grade} · RV ${gradeInfo.rvPct}% · CV ${gradeInfo.cv}`, 965, y + 23);
        });
      } else {
        const s1 = gameData.artifacts?.[form.artifactSetId]?.name || "None";
        const s2 = form.artifactSet2Id ? gameData.artifacts?.[form.artifactSet2Id]?.name : "";
        ctx.fillStyle = "#f8fafc";
        ctx.font = "16px system-ui, sans-serif";
        ctx.fillText(`Set: ${s1}${s2 ? ` + ${s2}` : ""}`, 524, 255);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "14px system-ui, sans-serif";
        ctx.fillText(`Sands: ${form.sandsStat || "Unset"}`, 524, 290);
        ctx.fillText(`Goblet: ${form.gobletStat || "Unset"}`, 524, 320);
        ctx.fillText(`Circlet: ${form.circletStat || "Unset"}`, 524, 350);
      }

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `gensensei_${character.id}_showcase.png`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } finally {
      setExportingCard(false);
    }
  };

  const isWhitelisted = (userProfile.whitelist || []).includes(character.id);
  const isBlacklisted = (userProfile.blacklist || []).includes(character.id);
  const isWishlisted = (userProfile.wishlist || []).includes(character.id);

  const matchingWeapons = Object.values(gameData.weapons || {})
    .filter((w) => !character.weaponType || w.type === character.weaponType)
    .sort((a, b) => (b.rarity || 0) - (a.rarity || 0) || a.name.localeCompare(b.name));

  const allArtifacts = Object.values(gameData.artifacts || {}).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  const handleSave = () => {
    onSaveEntry(character.id, {
      ...existing,
      ...form,
      level: Number(form.level) || 1,
      constellation: Number(form.constellation) || 0,
      weaponLevel: Number(form.weaponLevel) || 1,
      weaponRefinement: Number(form.weaponRefinement) || 1,
      talents: {
        na: Number(form.talents.na) || 1,
        skill: Number(form.talents.skill) || 1,
        burst: Number(form.talents.burst) || 1,
      },
      stats: Object.fromEntries(
        Object.entries(form.stats).map(([k, v]) => [k, v === "" ? "" : Number(v)])
      ),
      manualRating: form.manualRating === "" ? "" : Number(form.manualRating),
    });
    onClose();
  };

  const handleRecalculateStats = () => {
    const labelToMainKey = {
      "HP%": "hp_",
      "ATK%": "atk_",
      "DEF%": "def_",
      "Elemental Mastery": "eleMas",
      "Energy Recharge": "enerRech_",
      "CRIT Rate": "critRate_",
      "CRIT DMG": "critDMG_",
      "Healing Bonus": "heal_",
      "Physical DMG Bonus": "physical_dmg_",
      "Pyro DMG Bonus": "pyro_dmg_",
      "Hydro DMG Bonus": "hydro_dmg_",
      "Electro DMG Bonus": "electro_dmg_",
      "Cryo DMG Bonus": "cryo_dmg_",
      "Anemo DMG Bonus": "anemo_dmg_",
      "Geo DMG Bonus": "geo_dmg_",
      "Dendro DMG Bonus": "dendro_dmg_",
    };
    const artifactsForCalc =
      existing.goodArtifacts?.length > 0
        ? existing.goodArtifacts
        : [
            { slotKey: "flower", setId: form.artifactSetId, rarity: 5, level: 20, mainStatKey: "hp", substats: [] },
            { slotKey: "plume", setId: form.artifactSetId, rarity: 5, level: 20, mainStatKey: "atk", substats: [] },
            ...(form.sandsStat ? [{ slotKey: "sands", setId: form.artifactSet2Id || form.artifactSetId, rarity: 5, level: 20, mainStatKey: labelToMainKey[form.sandsStat], substats: [] }] : []),
            ...(form.gobletStat ? [{ slotKey: "goblet", setId: form.artifactSet2Id || form.artifactSetId, rarity: 5, level: 20, mainStatKey: labelToMainKey[form.gobletStat], substats: [] }] : []),
            ...(form.circletStat ? [{ slotKey: "circlet", setId: form.artifactSetId, rarity: 5, level: 20, mainStatKey: labelToMainKey[form.circletStat], substats: [] }] : []),
          ];

    const computed = calculateCharacterStatsFromGear({
      charData: character,
      level: Number(form.level) || 90,
      ascension: existing.ascension ?? null,
      weaponData: form.weaponId ? gameData.weapons?.[form.weaponId] : null,
      weaponLevel: Number(form.weaponLevel) || 90,
      artifacts: artifactsForCalc,
      gameData,
    });
    setForm((prev) => ({ ...prev, stats: computed }));
  };

  const applyGuidePreset = (build) => {
    if (!build) return;
    setForm((prev) => ({
      ...prev,
      owned: true,
      selectedBuildId: build.id,
      level: build.recLevel || 90,
      weaponId: build.weaponOptions?.[0]?.weaponId || prev.weaponId,
      weaponLevel: 90,
      artifactSetId: build.artifactOptions?.[0]?.setId || prev.artifactSetId,
      artifactSet2Id: build.artifactOptions?.[0]?.setId2 || "",
      sandsStat: build.artifactOptions?.[0]?.sandsStat?.split(" or ")[0] || prev.sandsStat,
      gobletStat: build.artifactOptions?.[0]?.gobletStat?.split(" or ")[0] || prev.gobletStat,
      circletStat: build.artifactOptions?.[0]?.circletStat?.split(" or ")[0] || prev.circletStat,
      talents: {
        na: build.talentNormalRec || prev.talents.na,
        skill: build.talentSkillRec || prev.talents.skill,
        burst: build.talentBurstRec || prev.talents.burst,
      },
    }));
  };

  return (
    <ModalPortal>
    <div className="modal-backdrop" onClick={attemptClose} role="dialog" aria-modal="true" aria-label={`${character.name} Character Details`}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        {showDiscardBanner && (
          <div style={{ marginBottom: 10, padding: "9px 12px", borderRadius: 10, background: "var(--amber-soft)", border: "1px solid var(--border-gold)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12.5 }}>
            <strong style={{ color: "var(--amber)" }}>You have unsaved build edits for {character.name}.</strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="btn btn-sm" onClick={() => setShowDiscardBanner(false)}>Keep Editing</button>
              <button type="button" className="btn btn-sm danger-btn" onClick={onClose}>Discard &amp; Close</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={handleSave}>Save &amp; Close</button>
            </div>
          </div>
        )}
        <div className="modal-splash-hero">
          {character.splashUrl && (
            <img
              src={character.splashUrl}
              alt=""
              className="modal-splash-bg"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )}
          <div className="modal-hero-row" style={{ position: "relative", zIndex: 1, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div className="modal-hero-identity" style={{ display: "flex", gap: 12, alignItems: "center", flex: "1 1 220px", minWidth: 0 }}>
              <img
                src={character.portraitUrl || character.game8IconUrl}
                alt={character.name}
                className={`avatar rarity-${character.rarity || 5}`}
                style={{ width: 62, height: 62, flexShrink: 0 }}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0 }}>{character.name}</h2>
                  <span className={`element-pill-chip el-${character.element}`}>
                    <ElementIcon element={character.element} size={14} />
                    <span>{character.element?.toUpperCase()}</span>
                  </span>
                  <span className="element-pill-chip">
                    <WeaponTypeIcon weaponType={character.weaponType} size={14} />
                    <span>{character.weaponType?.toUpperCase()}</span>
                  </span>
                  <span className="badge badge-gold">{character.rarity}★</span>
                  {Object.entries(character.tierRatings || {}).map(([role, tier]) => (
                    <span key={role} className="badge">{role}: {tier}</span>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  <button
                    className={`btn btn-sm ${isWhitelisted ? "badge-whitelist" : ""}`}
                    onClick={() => onToggleList("whitelist", character.id)}
                  >
                    <Heart size={13} /> {isWhitelisted ? "Whitelisted" : "Whitelist"}
                  </button>
                  <button
                    className={`btn btn-sm ${isBlacklisted ? "badge-blacklist" : ""}`}
                    onClick={() => onToggleList("blacklist", character.id)}
                  >
                    <ShieldAlert size={13} /> {isBlacklisted ? "Blacklisted" : "Blacklist"}
                  </button>
                  <button
                    className={`btn btn-sm ${isWishlisted ? "badge-wishlist" : ""}`}
                    onClick={() => onToggleList("wishlist", character.id)}
                  >
                    <Sparkles size={13} /> {isWishlisted ? "Wishlisted" : "Wishlist"}
                  </button>
                </div>
              </div>
            </div>
            <div className="modal-hero-actions" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "100%" }}>
              {onOpenInDps && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onOpenInDps(character.id)}
                  title={`Open ${character.name} directly in Team DPS Calculator`}
                >
                  <Flame size={13} /> Test in DPS
                </button>
              )}
              {onShareChar && (
                <button
                  className="btn btn-sm"
                  onClick={() => onShareChar(character, form)}
                  title="Generate a shareable link for this character build"
                >
                  <Share2 size={13} /> Share Build
                </button>
              )}
              <button
                className="btn btn-sm"
                onClick={handleExportShowcaseCard}
                disabled={exportingCard}
                title="Download shareable GenSensei character showcase card PNG"
              >
                <Download size={13} /> {exportingCard ? "Rendering..." : "Showcase PNG"}
              </button>
              {form.owned && <ScoreRing value={evalRes.score} size={50} />}
              <button className="btn btn-sm modal-close-btn" onClick={attemptClose} aria-label="Close"><X size={16} /></button>
            </div>
          </div>
        </div>

        <div className="tabs">
          <button className={`btn-chip ${tab === "mybuild" ? "active" : ""}`} onClick={() => setTab("mybuild")}>
            My Build &amp; Quality ({!form.owned ? "Unowned" : `${evalRes.score}/100`})
          </button>
          <button className={`btn-chip ${tab === "swaps" ? "active" : ""}`} onClick={() => setTab("swaps")}>
            Gear &amp; Swaps
          </button>
          <button className={`btn-chip ${tab === "guide" ? "active" : ""}`} onClick={() => setTab("guide")}>
            Strategy &amp; Guide
          </button>
        </div>

        {tab === "swaps" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
                  <ArrowRightLeft size={16} color="var(--gold)" /> Equipped &amp; Bag Artifact Swapper
                </h4>
                <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
                  Checks unequipped bag pieces ({(userProfile.artifactInventory || []).length} stored) and swaps with other owned characters for higher build quality &amp; effective damage.
                </div>
              </div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={includeEquippedSwaps}
                  onChange={(e) => setIncludeEquippedSwaps(e.target.checked)}
                />
                Include swaps with other equipped characters
              </label>
            </div>

            {swapNotice && (
              <div className="card" style={{ borderColor: "var(--green)", fontSize: 12.5, color: "var(--green)" }}>
                {swapNotice}
              </div>
            )}

            {/* Saved Build Loadout Presets (True 1-Click Piece + Weapon Hot-Swapper) */}
            {form.owned && (
              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                  <div>
                    <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                      <Bookmark size={15} color="var(--gold)" />
                      <span>Saved Loadout Presets ({charPresets.length})</span>
                      <span className="badge badge-ready" style={{ fontSize: 10 }}>Auto-saved on equip</span>
                    </h4>
                    <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                      Save your current weapon &amp; 5 equipped artifact IDs so you can 1-click hot-swap back anytime (even across Stygian Onslaught or Abyss teams).
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: charPresets.length > 0 ? 10 : 0 }}>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 180 }}
                    placeholder="Preset label (e.g. Vaporize Carry)"
                    value={presetLabel}
                    onChange={(e) => setPresetLabel(e.target.value)}
                  />
                  <button className="btn btn-sm btn-primary" onClick={handleSaveBuildPreset}>
                    + Save Current Loadout
                  </button>
                </div>
                {charPresets.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {charPresets.map((pr) => (
                      <div key={pr.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "7px 10px", background: "var(--bg-elev)", borderRadius: 9, border: "1px solid var(--border)" }}>
                        <div style={{ fontSize: 12 }}>
                          <strong>{pr.name}</strong>
                          <div className="muted" style={{ fontSize: 11 }}>
                            {pr.setSummary} · {(pr.artifactIds || []).length} tracked piece IDs
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className="btn btn-sm btn-primary" onClick={() => handleApplyBuildPreset(pr)}>
                            Equip Preset
                          </button>
                          <button className="btn btn-sm" onClick={() => setComparePresetId(pr.id)} title="Compare side-by-side against current build">
                            Compare
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => handleDeleteBuildPreset(pr.id)}
                            title="Delete preset"
                            aria-label={`Delete preset ${pr.name}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {comparePreview && (
                  <div style={{ marginTop: 10, padding: 10, background: "var(--bg-elev)", borderRadius: 10, border: "1px solid var(--border-gold)", fontSize: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                      <strong style={{ color: "var(--gold)" }}>Side-by-Side Build Compare: Current vs &ldquo;{comparePreview.preset.name}&rdquo;</strong>
                      <span className="badge num">
                        Score: {evalRes.score}% → {comparePreview.score}% ({comparePreview.score - evalRes.score >= 0 ? "+" : ""}{comparePreview.score - evalRes.score}%)
                      </span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))", gap: 6 }}>
                      {[
                        ["ATK", Number(form.stats?.atk) || 0, Number(comparePreview.stats?.atk) || 0, ""],
                        ["HP", Number(form.stats?.hp) || 0, Number(comparePreview.stats?.hp) || 0, ""],
                        ["EM", Number(form.stats?.em) || 0, Number(comparePreview.stats?.em) || 0, ""],
                        ["CRIT Rate", Number(form.stats?.critRate) || 0, Number(comparePreview.stats?.critRate) || 0, "%"],
                        ["CRIT DMG", Number(form.stats?.critDmg) || 0, Number(comparePreview.stats?.critDmg) || 0, "%"],
                        ["ER", Number(form.stats?.er) || 100, Number(comparePreview.stats?.er) || 100, "%"],
                      ].map(([lbl, curVal, nextVal, unit]) => {
                        const d = Math.round((nextVal - curVal) * 10) / 10;
                        return (
                          <div key={lbl} style={{ padding: "5px 7px", borderRadius: 7, background: "var(--bg-surface)", border: "1px solid var(--border)" }}>
                            <div className="muted" style={{ fontSize: 10 }}>{lbl}</div>
                            <div className="num" style={{ fontWeight: 700, fontSize: 11.5 }}>
                              {curVal}{unit} → {nextVal}{unit}
                            </div>
                            <div className="num" style={{ fontSize: 10.5, color: d > 0 ? "var(--green)" : d < 0 ? "var(--red)" : "var(--text-muted)" }}>
                              {d > 0 ? `+${d}${unit}` : d < 0 ? `${d}${unit}` : "0"}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Full 5-Piece Loadout Solver */}
            {fivePieceAnalysis.supported && (
              <div className="card" style={{ borderColor: fivePieceAnalysis.improved ? "var(--border-gold)" : "var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 8 }}>
                  <div>
                    <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
                      <Layers size={16} color="var(--gold)" /> Full 5-Piece Best Set Solver
                    </h4>
                    <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                      Combinatorial 5-slot solver preserving 4-piece / 2+2 set bonuses, ER thresholds, and Crit ratio simultaneously.
                    </div>
                  </div>
                  {fivePieceAnalysis.improved && (
                    <button className="btn btn-sm btn-primary" onClick={handleApplyFivePieceLoadout}>
                      Apply 5-Piece Loadout
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: fivePieceAnalysis.moves?.length ? 8 : 0 }}>
                  <span className="badge badge-ready num">
                    Score: {fivePieceAnalysis.beforeTarget.evalRes.score}% → {fivePieceAnalysis.bestTarget.evalRes.score}% ({fivePieceAnalysis.scoreGain >= 0 ? "+" : ""}{fivePieceAnalysis.scoreGain}%)
                  </span>
                  <span className="badge badge-gold num">
                    Eff. DMG: {fivePieceAnalysis.dmgPctGain >= 0 ? "+" : ""}{fivePieceAnalysis.dmgPctGain}%
                  </span>
                  <span className="badge num">
                    CR {fivePieceAnalysis.bestTarget.stats.critRate}% · CD {fivePieceAnalysis.bestTarget.stats.critDmg}% · ER {fivePieceAnalysis.bestTarget.stats.er}%
                  </span>
                </div>
                {fivePieceAnalysis.moves?.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12 }}>
                    {fivePieceAnalysis.moves.map((mv, idx) => (
                      <div key={idx} className="muted">
                        • <strong>{mv.slotKey.toUpperCase()}</strong>: {gameData.artifacts?.[mv.incomingPiece.setId]?.name || mv.incomingPiece.setKey} ({formatGoodStatKey(mv.incomingPiece.mainStatKey)}) —{" "}
                        {mv.sourceKind === "bag" ? "From Inventory" : `From ${mv.ownerName}`}
                      </div>
                    ))}
                    <div className="muted num" style={{ fontSize: 11.5, marginTop: 2 }}>
                      Stat Delta: ATK {fivePieceAnalysis.beforeTarget.stats.atk} → {fivePieceAnalysis.bestTarget.stats.atk} ·{" "}
                      HP {fivePieceAnalysis.beforeTarget.stats.hp} → {fivePieceAnalysis.bestTarget.stats.hp} ·{" "}
                      EM {fivePieceAnalysis.beforeTarget.stats.em} → {fivePieceAnalysis.bestTarget.stats.em}
                    </div>
                    {fivePieceTeammateImpacts.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                        {fivePieceTeammateImpacts.map((ti) => (
                          <span key={ti.id} className={`badge num ${ti.delta < 0 ? "badge-underbuilt" : "badge-ready"}`} style={{ fontSize: 11 }}>
                            Teammate Impact · {ti.name}: {ti.beforeScore}% → {ti.afterScore}% ({ti.delta >= 0 ? "+" : ""}{ti.delta}%)
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="muted" style={{ fontSize: 12 }}>Your current 5-piece artifact arrangement is already optimal among tested candidates.</div>
                )}
              </div>
            )}

            {/* Owned Weapon Swapper */}
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <div>
                  <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
                    <Wrench size={15} color="var(--gold)" /> Owned Weapon Swapper
                  </h4>
                  <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {(userProfile.weaponInventory || []).length > 0
                      ? `Checks unequipped & transferable weapons (${userProfile.weaponInventory.length} imported) matching ${character.weaponType?.toUpperCase()}.`
                      : `Checks unequipped & transferable weapons from your imported bag matching ${character.weaponType?.toUpperCase()}.`}
                  </div>
                </div>
              </div>
              {!weaponSwapAnalysis.supported || weaponSwapAnalysis.swaps.length === 0 ? (
                <div className="muted" style={{ fontSize: 12 }}>
                  {(userProfile.weaponInventory || []).length === 0
                    ? "Import GOOD JSON (with weapons) in Roster Manager to inspect bag & transferable weapon upgrades."
                    : `No strictly stronger weapon swap available for ${character.name} right now.`}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {weaponSwapAnalysis.swaps.map((sw) => (
                    <div key={sw.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "8px 10px", borderRadius: 9, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
                      <div style={{ fontSize: 12.5 }}>
                        <strong>{sw.weapon.name}</strong> ({sw.weapon.rarity}★ · {sw.guideRank}) ·{" "}
                        <span className="muted">{sw.sourceName}</span> ·{" "}
                        <span style={{ color: "var(--green)" }}>
                          Build {sw.scoreGain >= 0 ? "+" : ""}{sw.scoreGain}% · Eff. DMG {sw.dmgPctGain >= 0 ? "+" : ""}{sw.dmgPctGain}%
                        </span>
                      </div>
                      <button className="btn btn-sm btn-primary" onClick={() => handleApplyWeaponSwap(sw)}>
                        Equip Weapon
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {!swapAnalysis.supported ? (
              <div className="card muted" style={{ fontSize: 13 }}>
                {swapAnalysis.reason}
              </div>
            ) : swapAnalysis.swaps.length === 0 ? (
              <div className="card muted" style={{ fontSize: 13 }}>
                No strictly beneficial bag or cross-character artifact swaps found for {character.name} right now.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {swapAnalysis.swaps.map((sw) => {
                  const setName = gameData.artifacts?.[sw.incomingPiece.setId]?.name || sw.incomingPiece.setKey;
                  const outName = sw.outgoingPiece
                    ? gameData.artifacts?.[sw.outgoingPiece.setId]?.name || sw.outgoingPiece.setKey
                    : "Empty slot";
                  return (
                    <div key={sw.id} className="card" style={{ padding: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span className="badge badge-gold">{sw.slotKey.toUpperCase()}</span>
                          <strong>{setName} · {formatGoodStatKey(sw.incomingPiece.mainStatKey)} (+{sw.incomingPiece.level})</strong>
                          <span className={`badge ${sw.kind === "bag" ? "badge-ready" : "badge-usable"}`}>
                            {sw.kind === "bag" ? "From Inventory" : `Swap with ${sw.partnerName}`}
                          </span>
                        </div>
                        <button className="btn btn-sm btn-primary" onClick={() => handleApplyPieceSwap(sw)}>
                          Apply Swap
                        </button>
                      </div>

                      <div className="muted num" style={{ fontSize: 12, marginBottom: 6 }}>
                        Substats:{" "}
                        {(sw.incomingPiece.substats || []).map((s) => `${formatGoodStatKey(s.key)}: ${s.value}`).join(" · ") || "None"}
                        {sw.outgoingPiece && <span> | Replacing: {outName} ({formatGoodStatKey(sw.outgoingPiece.mainStatKey)})</span>}
                      </div>

                      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12 }}>
                        <span className="badge badge-ready num">
                          {character.name}: {sw.targetBefore.evalRes.score}% → {sw.targetAfter.evalRes.score}% (
                          {sw.scoreGain >= 0 ? "+" : ""}{sw.scoreGain}%) · Eff. DMG {sw.dmgPctGain >= 0 ? "+" : ""}{sw.dmgPctGain}%
                        </span>
                        <span className="badge num">
                          CR {sw.targetBefore.stats.critRate}% → {sw.targetAfter.stats.critRate}% · CD {sw.targetBefore.stats.critDmg}% → {sw.targetAfter.stats.critDmg}% · ER {sw.targetBefore.stats.er}% → {sw.targetAfter.stats.er}%
                        </span>
                        {sw.kind === "swap" && (
                          <span className={`badge num ${sw.partnerScoreDelta < 0 ? "badge-underbuilt" : "badge-ready"}`}>
                            {sw.partnerName}: {sw.partnerBefore.evalRes.score}% → {sw.partnerAfter.evalRes.score}% ({sw.partnerScoreDelta >= 0 ? "+" : ""}{sw.partnerScoreDelta}%)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "mybuild" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={form.owned}
                        onChange={(e) => setForm({ ...form, owned: e.target.checked })}
                      />
                      I own {character.name}
                    </label>
                    <span className={`badge badge-${evalRes.status.toLowerCase()}`}>
                      {evalRes.status} · {evalRes.score}/100
                    </span>
                    <span className="badge">
                      Talent Cap: {character.rarity === 4 && Number(form.constellation) >= 6 ? "C6 4★ up to Lv.12 (Skill/Burst)" : `${character.rarity}★ up to Lv.9`}
                    </span>
                  </div>
                  {evalRes.constraints?.length > 0 && (
                    <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 3 }}>
                      {evalRes.constraints.map((c, i) => (
                        <div key={i} style={{ fontSize: 12, color: c.includes("overcap") ? "var(--red)" : "var(--blue)" }}>
                          • {c}
                        </div>
                      ))}
                    </div>
                  )}
                  {evalRes.gaps.length > 0 && (
                    <ul className="gap-list">
                      {evalRes.gaps.map((g, i) => <li key={i}>{g}</li>)}
                    </ul>
                  )}
                </div>
                {character.builds?.[0] && (
                  <button
                    className="btn btn-sm"
                    disabled={!form.owned}
                    title={!form.owned ? "Mark character as Owned first to edit gear/stats" : "Fill recommended gear and target talents"}
                    onClick={() => applyGuidePreset(evalRes.primaryBuild || character.builds[0])}
                  >
                    <Star size={13} /> Fill Target Build Preset
                  </button>
                )}
              </div>

              {!form.owned && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 11px", borderRadius: 9, background: "var(--gold-soft)", border: "1px solid var(--border-gold)", fontSize: 12.5, color: "var(--gold)" }}>
                  <Lock size={14} />
                  <span>Stats &amp; Equipment Locked — Check <strong>I own {character.name}</strong> above to unlock and edit progression or stats.</span>
                </div>
              )}

              {form.owned && evalRes.buildEvaluations?.length > 1 && (
                <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10 }}>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 6, textTransform: "uppercase" }}>
                    Multi-Build Quality Comparison ({evalRes.buildEvaluations.length} Playstyles)
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {evalRes.buildEvaluations.map((be) => (
                      <button
                        key={be.buildId}
                        className={`btn btn-sm ${form.selectedBuildId === be.buildId ? "btn-primary" : ""}`}
                        onClick={() => setForm({ ...form, selectedBuildId: be.buildId })}
                      >
                        <span>{be.buildLabel}:</span>
                        <strong>{be.score}% ({be.status})</strong>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className={`card ${!form.owned ? "locked-panel" : ""}`}>
              <h4 style={{ margin: "0 0 10px", display: "flex", alignItems: "center", gap: 7 }}>
                <span>Progression &amp; Equipment</span>
                {!form.owned && <span className="badge"><Lock size={11} /> Locked (Unowned)</span>}
              </h4>
              <div className="form-grid">
                <div className="field">
                  <label>Guide Target Build</label>
                  <select
                    className="select"
                    disabled={!form.owned}
                    value={form.selectedBuildId}
                    onChange={(e) => setForm({ ...form, selectedBuildId: e.target.value })}
                  >
                    {(character.builds || []).map((b) => (
                      <option key={b.id} value={b.id}>{b.label}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Level (1–90)</label>
                  <input className="input" disabled={!form.owned} type="number" min="1" max="90" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} />
                </div>
                <div className="field">
                  <label>Constellation (0–6)</label>
                  <input className="input" disabled={!form.owned} type="number" min="0" max="6" value={form.constellation} onChange={(e) => setForm({ ...form, constellation: e.target.value })} />
                </div>
                <div className="field">
                  <label>Normal Attack Lv</label>
                  <input className="input" disabled={!form.owned} type="number" min="1" max="13" value={form.talents.na} onChange={(e) => setForm({ ...form, talents: { ...form.talents, na: e.target.value } })} />
                </div>
                <div className="field">
                  <label>Skill Lv</label>
                  <input className="input" disabled={!form.owned} type="number" min="1" max="13" value={form.talents.skill} onChange={(e) => setForm({ ...form, talents: { ...form.talents, skill: e.target.value } })} />
                </div>
                <div className="field">
                  <label>Burst Lv</label>
                  <input className="input" disabled={!form.owned} type="number" min="1" max="13" value={form.talents.burst} onChange={(e) => setForm({ ...form, talents: { ...form.talents, burst: e.target.value } })} />
                </div>
                <div className="field">
                  <label>Equipped Weapon</label>
                  <select className="select" disabled={!form.owned} value={form.weaponId} onChange={(e) => setForm({ ...form, weaponId: e.target.value })}>
                    <option value="">-- Select Weapon --</option>
                    {matchingWeapons.map((w) => (
                      <option key={w.id} value={w.id}>{w.name} ({w.rarity}★)</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Weapon Lv (1–90)</label>
                  <input className="input" disabled={!form.owned} type="number" min="1" max="90" value={form.weaponLevel} onChange={(e) => setForm({ ...form, weaponLevel: e.target.value })} />
                </div>
                <div className="field">
                  <label>Refinement (1–5)</label>
                  <input className="input" disabled={!form.owned} type="number" min="1" max="5" value={form.weaponRefinement} onChange={(e) => setForm({ ...form, weaponRefinement: e.target.value })} />
                </div>
                <div className="field">
                  <label>Artifact Set 1</label>
                  <select className="select" disabled={!form.owned} value={form.artifactSetId} onChange={(e) => setForm({ ...form, artifactSetId: e.target.value })}>
                    <option value="">-- Select Set --</option>
                    {allArtifacts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Artifact Set 2 (optional 2+2)</label>
                  <select className="select" disabled={!form.owned} value={form.artifactSet2Id} onChange={(e) => setForm({ ...form, artifactSet2Id: e.target.value })}>
                    <option value="">-- None / 4-Piece --</option>
                    {allArtifacts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Sands Main Stat</label>
                  <select className="select" disabled={!form.owned} value={form.sandsStat} onChange={(e) => setForm({ ...form, sandsStat: e.target.value })}>
                    {MAIN_STATS_SANDS.map((s) => <option key={s} value={s}>{s || "-- Any --"}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Goblet Main Stat</label>
                  <select className="select" disabled={!form.owned} value={form.gobletStat} onChange={(e) => setForm({ ...form, gobletStat: e.target.value })}>
                    {MAIN_STATS_GOBLET.map((s) => <option key={s} value={s}>{s || "-- Any --"}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Circlet Main Stat</label>
                  <select className="select" disabled={!form.owned} value={form.circletStat} onChange={(e) => setForm({ ...form, circletStat: e.target.value })}>
                    {MAIN_STATS_CIRCLET.map((s) => <option key={s} value={s}>{s || "-- Any --"}</option>)}
                  </select>
                </div>
              </div>
            </div>

            <div className={`card ${!form.owned ? "locked-panel" : ""}`}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                <div>
                  <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
                    <span>Entered Character Stats &amp; Manual Rating</span>
                    {!form.owned && <span className="badge"><Lock size={11} /> Locked</span>}
                  </h4>
                  {existing.statsSource && (
                    <span className="muted" style={{ fontSize: 11 }}>
                      Source: {existing.statsSource === "good-direct" ? "Directly imported from GOOD JSON" : "Calculated from Character + Weapon + Artifacts"}
                    </span>
                  )}
                </div>
                <button className="btn btn-sm" disabled={!form.owned} onClick={handleRecalculateStats} title="Calculate HP, ATK, DEF, EM, CRIT & ER from Game8/KQM character, weapon & artifact stat tables">
                  <Calculator size={13} /> Calculate Stats from Gear
                </button>
              </div>
              <div className="form-grid">
                {[
                  ["hp", "Total HP"],
                  ["atk", "Total ATK"],
                  ["def", "Total DEF"],
                  ["em", "Elemental Mastery"],
                  ["critRate", "CRIT Rate (%)"],
                  ["critDmg", "CRIT DMG (%)"],
                  ["er", "Energy Recharge (%)"],
                ].map(([key, label]) => (
                  <div className="field" key={key}>
                    <label>{label}</label>
                    <input
                      className="input"
                      disabled={!form.owned}
                      type="number"
                      step="0.1"
                      placeholder={
                        character.statTargets?.[key]
                          ? `Target ${character.statTargets[key].min}–${character.statTargets[key].max}`
                          : ""
                      }
                      value={form.stats[key]}
                      onChange={(e) =>
                        setForm({ ...form, stats: { ...form.stats, [key]: e.target.value } })
                      }
                    />
                  </div>
                ))}
                <div className="field">
                  <label>Manual Rating Override (0–100)</label>
                  <input
                    className="input"
                    disabled={!form.owned}
                    type="number"
                    min="0"
                    max="100"
                    value={form.manualRating}
                    onChange={(e) => setForm({ ...form, manualRating: e.target.value })}
                  />
                </div>
              </div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 13, cursor: form.owned ? "pointer" : "not-allowed" }}>
                <input
                  type="checkbox"
                  disabled={!form.owned}
                  checked={form.useManualRating}
                  onChange={(e) => setForm({ ...form, useManualRating: e.target.checked })}
                />
                Use my manual rating override instead of auto-calculated build score
              </label>
            </div>

            {substatSensitivity?.topGains?.length > 0 && (
              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                  <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
                    <TrendingUp size={15} color="var(--gold)" /> Substat Upgrade Priority (+1 Max Roll Sensitivity)
                  </h4>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <span className="badge">{substatSensitivity.scaling}-Scaling</span>
                    {rvBenchmark && (
                      <span className="badge badge-gold num">
                        {rvBenchmark.tier} (Total RV {rvBenchmark.totalRv}% · CV {rvBenchmark.totalCv})
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))", gap: 8 }}>
                  {substatSensitivity.topGains.map((g, idx) => (
                    <div key={g.stat} style={{ background: "var(--bg-elev)", border: idx === 0 ? "1px solid var(--border-gold)" : "1px solid var(--border)", borderRadius: 9, padding: "8px 10px", fontSize: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong>#{idx + 1} {g.stat}</strong>
                        <span style={{ color: "var(--green)", fontWeight: 700 }} className="num">+{g.pctGain}% DPS</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {gradedPieces.length > 0 && (
              <div className="card">
                <h4 style={{ margin: "0 0 10px", display: "flex", alignItems: "center", gap: 7 }}>
                  <span>Equipped Artifacts Substat Quality (Roll Value &amp; Crit Value)</span>
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8 }}>
                  {gradedPieces.map(({ piece, gradeInfo }) => (
                    <div key={piece.id || piece.slotKey} style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 10, padding: "9px 11px", fontSize: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                        <strong style={{ textTransform: "uppercase", fontSize: 11 }}>{piece.slotKey} (+{piece.level})</strong>
                        <span className={`badge num ${gradeInfo.grade === "SS" || gradeInfo.grade === "S" ? "badge-gold" : "badge-ready"}`}>
                          {gradeInfo.grade} · RV {gradeInfo.rvPct}% · CV {gradeInfo.cv}
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: 11.5, marginBottom: 4 }}>
                        {gameData.artifacts?.[piece.setId]?.name || piece.setKey} · <strong>{formatGoodStatKey(piece.mainStatKey)}</strong>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        {gradeInfo.substatDetails.map((sd, idx) => (
                          <div key={idx} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: sd.useful ? "var(--text)" : "var(--text-muted)" }}>
                            <span>{sd.useful ? "✦ " : "· "}{sd.label}</span>
                            <span className="num">{sd.value} ({sd.rolls}r)</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div
              className="modal-footer-bar"
              style={{
                position: "sticky",
                bottom: -16,
                zIndex: 6,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
                padding: "10px 14px",
                marginTop: 4,
                borderRadius: 10,
                background: "var(--bg-elev)",
                border: "1px solid var(--border-gold)",
                boxShadow: "0 -6px 24px rgba(0, 0, 0, 0.28)",
              }}
            >
              <span style={{ fontSize: 12, color: isDirty ? "var(--amber)" : "var(--text-muted)" }}>
                {isDirty ? "• Unsaved changes" : "All changes match saved profile"}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-sm" onClick={attemptClose}>Cancel</button>
                <button className="btn btn-sm btn-primary" onClick={handleSave}>Save Character Data</button>
              </div>
            </div>
          </div>
        )}

        {tab === "guide" && (
          <CuratedCharacterGuide
            character={character}
            gameData={gameData}
            initialSection={initialGuideSection}
            onOpenChar={onOpenChar}
          />
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
