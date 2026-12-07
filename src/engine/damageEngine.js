/**
 * GenSensei Deterministic Genshin Reaction, Synergy & Team Damage Calculator
 * ---------------------------------------------------------------------------
 * Computes both fast comparative Team DPS Index (used by EncounterAdvisor) and
 * True In-Game Hit / Rotation DPS (`Non-Crit`, `CRIT`, `Avg Hit`, `Total / sec`)
 * across all 129 characters, 253 weapons, 60 artifact sets, Elemental Resonances,
 * Reactions, and all 62 Bosses + Endgame stages.
 */
import {
  calculateCharacterStatsFromGear,
  getArtifactSetDamageBonuses,
  getCharacterAndWeaponBaseBreakdown,
} from "./statCalculator.js";

const ALL_ELEMENTS = ["pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro"];
const PECH_ELEMENTS = ["pyro", "hydro", "electro", "cryo"];

// Official Genshin character level multiplier anchors for Transformative & Additive reactions (1..90)
const LV_REACT_CURVE = {
  1: 17.1656,
  20: 80.5848,
  40: 207.382,
  50: 323.597,
  60: 492.885,
  70: 765.64,
  80: 1077.444,
  90: 1446.8534,
};

export function getLevelReactionMultiplier(level = 90) {
  const lv = Math.max(1, Math.min(90, Number(level) || 90));
  const keys = [1, 20, 40, 50, 60, 70, 80, 90];
  if (LV_REACT_CURVE[lv]) return LV_REACT_CURVE[lv];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (lv >= a && lv <= b) {
      const t = (lv - a) / (b - a);
      return LV_REACT_CURVE[a] + (LV_REACT_CURVE[b] - LV_REACT_CURVE[a]) * t;
    }
  }
  return LV_REACT_CURVE[90];
}

// Verified resistance & phase profiles covering bosses without complete KQM TCL tables
const BOSS_EXTRA_PROFILES = {
  "anemo-hypostasis": {
    immune: ["anemo"],
    baseRes: { standard: 10 },
    phases: { normal: {}, stunned: { allDelta: -20 } },
    note: "Immune to Anemo DMG. Vulnerable window when core exposes after attacks.",
  },
  "cryo-hypostasis": {
    immune: ["cryo"],
    baseRes: { standard: 10 },
    phases: { normal: {}, stunned: { allDelta: -20 } },
    note: "Immune to Cryo DMG. Break frost shield using Charged Attacks on Frostfruits.",
  },
  "dendro-hypostasis": {
    immune: ["dendro"],
    baseRes: { standard: 10 },
    phases: { normal: {}, stunned: { allDelta: -20 } },
    note: "Immune to Dendro DMG. Bring Dendro + Electro to cleanse cores at low HP.",
  },
  "electro-hypostasis": {
    immune: ["electro"],
    baseRes: { standard: 10 },
    phases: { normal: {}, stunned: { allDelta: -20 } },
    note: "Immune to Electro DMG. Use Pyro/Cryo/Dendro to break revival prisms.",
  },
  "geo-hypostasis": {
    immune: ["geo"],
    baseRes: { standard: 10 },
    phases: { normal: {}, stunned: { allDelta: -20 } },
    note: "Immune to Geo DMG. Shatter Basalt Columns with Claymore, Geo, or Overload.",
  },
  "hydro-hypostasis": {
    immune: ["hydro"],
    baseRes: { standard: 10 },
    phases: { normal: {}, stunned: { allDelta: -20 } },
    note: "Immune to Hydro DMG. Vaporize or Freeze the healing Water Droplets.",
  },
  "pyro-hypostasis": {
    immune: ["pyro"],
    baseRes: { standard: 10 },
    phases: { normal: {}, armored: { all: 110 }, stunned: { allDelta: -20 } },
    note: "Immune to Pyro DMG. Extinguish Pyro shield with Hydro/Electro/Cryo.",
  },
  "hydro-tulpa": {
    immune: ["hydro"],
    baseRes: { standard: 10 },
    selfAura: "hydro",
    phases: { normal: {}, armored: { all: 55 } },
    note: "Immune to Hydro and maintains permanent Hydro aura (Pyro carries auto-Vaporize).",
  },
  "oceanid": {
    immune: ["hydro"],
    baseRes: { physical: 0, standard: 10 },
    selfAura: "hydro",
    note: "Hydro Mimics are immune to Hydro DMG.",
  },
  "thunder-manifestation": {
    immune: ["electro"],
    baseRes: { standard: 10 },
    selfAura: "electro",
    note: "Immune to Electro and maintains permanent Electro aura.",
  },
  "lupus-boreas": {
    immune: ["cryo", "anemo"],
    baseRes: { standard: 10 },
    note: "Andrius is completely immune to both Cryo and Anemo DMG.",
  },
  "aeonblight-drake": {
    baseRes: { physical: 70, standard: 10 },
    phases: {
      normal: {},
      armored: { elemDelta: 40 },
      stunned: { physical: 30, standard: 10 },
    },
    note: "70% Physical RES; gains +40% RES to absorbed elemental attacks until Bow shoots its weakpoint.",
  },
  "all-devouring-narwhal": {
    baseRes: { hydro: 70, standard: 10 },
    phases: { normal: {}, stunned: { all: -50 } },
    note: "70% Hydro RES; drops to -50% All RES after defeating the Dark Shadow inside.",
  },
  "guardian-of-apeps-oasis": {
    baseRes: { dendro: 70, standard: 10 },
    note: "70% Dendro RES across phases.",
  },
  "emperor-of-fire-and-iron": {
    baseRes: { pyro: 60, standard: 10 },
    phases: {
      normal: { pyro: 60, standard: 10 },
      armored: { pyro: 110, standard: 60 },
      stunned: { pyro: 60, standard: 10 },
    },
    note: "60% Pyro RES (+60% All RES while Pyro Twin-Horn shield is intact).",
  },
  "the-knave-arlecchino": {
    baseRes: { pyro: 70, standard: 10 },
    note: "70% Pyro RES in Weekly Boss encounter.",
  },
  "scaramouche-boss": {
    baseRes: { electro: 50, standard: 30 },
    phases: {
      normal: { electro: 50, standard: 30 },
      armored: { electro: 90, standard: 90 },
      stunned: { electro: -140, standard: -140 },
    },
    note: "Massive -140% All RES window when knocked down in Phase 2.",
  },
  "raiden-shogun": {
    baseRes: { standard: 10 },
    phases: {
      normal: { standard: 10 },
      armored: { standard: 210 },
      stunned: { all: -50 },
    },
    note: "Drops to -50% All RES when Calamity shield breaks.",
  },
  "icewind-suite": {
    baseRes: { cryo: 70, anemo: 70, standard: 10 },
    phases: {
      normal: { cryo: 70, anemo: 70, standard: 10 },
      armored: { cryo: 95, anemo: 95, standard: 35 },
    },
    note: "70% Cryo & Anemo RES (plus Ousia/Pneuma mechanics).",
  },
  "solitary-suanni": {
    baseRes: { hydro: 70, anemo: 70, standard: 10 },
    phases: {
      normal: { hydro: 70, anemo: 70, standard: 10 },
      armored: { all: 210 },
      stunned: { all: -30 },
    },
    note: "70% Hydro & Anemo RES; freeze + shatter Hydro charge to stun.",
  },
  "experimental-field-generator": {
    baseRes: { geo: 70, standard: 10 },
    note: "70% Geo RES; jump & Plunge or Pneuma attack weakens gravity field.",
  },
  "setekh-wenut": {
    baseRes: { anemo: 60, standard: 25 },
    phases: {
      normal: { anemo: 60, standard: 25 },
      armored: { anemo: 90, standard: 90 },
      stunned: { anemo: 60, standard: -20 },
    },
    note: "60% Anemo RES and 25% base RES; swirl Windbite Bullets to shred -45% Swirled RES.",
  },
  "legatus-golem": {
    baseRes: { standard: 10 },
    phases: {
      normal: { standard: 10 },
      armored: { all: 70 },
      stunned: { all: -20 },
    },
    note: "70% All RES while Geo armor is active; use Claymore/Geo/Overload to break.",
  },
  "millennial-pearl-seahorse": {
    baseRes: { electro: 60, standard: 10 },
    phases: {
      normal: { electro: 10, standard: 10 },
      armored: { electro: 140, standard: 70 },
    },
    note: "+60% All RES (+140% Electro) while Xenomare Pearl is active.",
  },
  "perpetual-mechanical-array": {
    baseRes: { physical: 70, standard: 10 },
    phases: {
      normal: { physical: 70, standard: 10 },
      stunned: { physical: 20, standard: -40 },
    },
    note: "70% Physical RES; drops by -50% across all elements when stunned.",
  },
  "golden-wolflord": {
    baseRes: { standard: 25 },
    phases: {
      normal: { standard: 25 },
      armored: { all: 200 },
      stunned: { geo: -20, standard: 25 },
    },
    note: "25% All RES; Geo attacks break Rifthound Skulls and stun.",
  },
  "jadeplume-terrorshroom": {
    baseRes: { dendro: 80, standard: 25 },
    phases: { normal: { dendro: 80, standard: 25 }, stunned: { dendro: 55, standard: 0 } },
    note: "80% Dendro RES, 25% other RES; Electro activates then exhausts it.",
  },
  "primo-geovishap": {
    baseRes: { geo: 50, physical: 30, standard: 10 },
    note: "50% Geo RES & 30% Physical RES (also gains +20% RES to infused element).",
  },
  "azhdaha": {
    baseRes: { geo: 70, physical: 40, standard: 10 },
    note: "70% Geo RES & 40% Physical RES (+absorbed elements gain +60% RES).",
  },
  "childe": {
    baseRes: { hydro: 70, electro: 70, physical: 0, standard: 0 },
    note: "High Hydro/Electro RES in weekly forms.",
  },
  "la-signora": {
    baseRes: { cryo: 50, pyro: 50, standard: 10 },
    note: "50% Cryo RES (Phase 1) / 50% Pyro RES (Phase 2).",
  },
  "ruin-serpent": {
    baseRes: { physical: 70, standard: 10 },
    phases: { normal: { physical: 70, standard: 10 }, armored: { physical: 270, standard: 210 } },
    note: "70% Physical RES.",
  },
  "maguu-kenki": {
    baseRes: { standard: 10 },
    note: "Parries ranged attacks with its mask unless mid-attack; takes normal 10% RES from all elements including Cryo & Anemo.",
  },
  "cryo-regisvine": {
    baseRes: { cryo: 70, physical: 30, standard: 10 },
    phases: { normal: { cryo: 10, standard: 10 }, armored: { cryo: 170, standard: 110 } },
    note: "Corolla/root shield adds +100% All RES until Pyro melts it.",
  },
  "pyro-regisvine": {
    baseRes: { pyro: 70, physical: 30, standard: 10 },
    phases: { normal: { pyro: 10, standard: 10 }, armored: { pyro: 170, standard: 110 } },
    note: "Corolla/root shield adds +100% All RES until Hydro/Electro/Cryo breaks it.",
  },
  "electro-regisvine": {
    baseRes: { electro: 70, physical: 30, standard: 10 },
    phases: { normal: { electro: 10, standard: 10 }, armored: { electro: 170, standard: 110 } },
    note: "Corolla shield adds +100% All RES until Cryo/Pyro/Dendro breaks it.",
  },
  "iniquitous-baptist": {
    baseRes: { standard: 10 },
    phases: { normal: { standard: 10 }, armored: { all: 110 }, stunned: { all: -10 } },
    note: "Cycles 3 elemental shields requiring matching counter reactions.",
  },
  "lava-dragon-statue": {
    baseRes: { pyro: 70, standard: 10 },
    phases: { normal: { pyro: 70, standard: 10 }, armored: { all: 150 }, stunned: { all: -10 } },
    note: "150% All RES in Geohuman form; apply Pyro rapidly to overheat & drop RES.",
  },
  "tenebrous-papilla": {
    baseRes: { standard: 10 },
    phases: { normal: { standard: 10 }, armored: { all: 70 }, stunned: { all: -10 } },
    note: "Void Ward requires high hit-count / Nightsoul elemental hits to break.",
  },
  "secret-source-automaton-configuration-device": {
    baseRes: { physical: 10, standard: 10 },
    phases: { normal: { standard: 10 }, armored: { all: 60 }, stunned: { all: -30 } },
    note: "Use Nightsoul / pillar climbs to break Pillar state and stun (-30% RES).",
  },
  "secret-source-automaton-overseer-device": {
    baseRes: { standard: 10 },
    phases: { normal: { standard: 10 }, armored: { all: 210 }, stunned: { all: -30 } },
    note: "Sweep Mode gains huge RES unless Cryo hits keep Flow Momentum low.",
  },
};

export function resolveBossTargetProfile(bossObj = null, fallbackBaseRes = 10, phase = "normal") {
  const baseDefault = Number.isFinite(Number(fallbackBaseRes)) ? Number(fallbackBaseRes) : 10;
  if (!bossObj) {
    return {
      id: "",
      name: "Standard Abyss / Custom Enemy",
      resistances: {
        pyro: baseDefault,
        hydro: baseDefault,
        electro: baseDefault,
        cryo: baseDefault,
        anemo: baseDefault,
        geo: baseDefault,
        dendro: baseDefault,
        physical: baseDefault,
      },
      immune: new Set(),
      phases: ["normal"],
      selfAura: null,
      note: "",
    };
  }

  const extra = BOSS_EXTRA_PROFILES[bossObj.id] || {};
  const immune = new Set([
    ...((bossObj.immuneElements || []).map((e) => String(e).toLowerCase())),
    ...((extra.immune || []).map((e) => String(e).toLowerCase())),
  ]);
  const res = {};
  const tcl = bossObj.tclResistances || {};

  for (const el of [...ALL_ELEMENTS, "physical"]) {
    const cap = el.charAt(0).toUpperCase() + el.slice(1);
    const raw = tcl[cap] ?? tcl[el];
    if (raw !== undefined && raw !== null && raw !== "") {
      if (String(raw).toLowerCase().includes("immune")) {
        immune.add(el);
        res[el] = 9999;
        continue;
      }
      const parsed = Number(String(raw).replace(/[^0-9.-]/g, ""));
      if (Number.isFinite(parsed)) {
        res[el] = parsed;
        continue;
      }
    }
    if (extra.baseRes && extra.baseRes[el] !== undefined) {
      res[el] = extra.baseRes[el];
    } else if (extra.baseRes?.standard !== undefined) {
      res[el] = extra.baseRes.standard;
    } else if ((bossObj.highResistanceElements || []).map((x) => x.toLowerCase()).includes(el)) {
      res[el] = 60;
    } else {
      res[el] = baseDefault;
    }
  }

  const phaseMod = extra.phases?.[phase];
  if (phaseMod) {
    if (phaseMod.all !== undefined) {
      for (const el of [...ALL_ELEMENTS, "physical"]) res[el] = phaseMod.all;
    }
    if (phaseMod.allDelta !== undefined) {
      for (const el of [...ALL_ELEMENTS, "physical"]) res[el] += phaseMod.allDelta;
    }
    if (phaseMod.elemDelta !== undefined) {
      for (const el of ALL_ELEMENTS) res[el] += phaseMod.elemDelta;
    }
    for (const el of [...ALL_ELEMENTS, "physical"]) {
      if (phaseMod[el] !== undefined) res[el] = phaseMod[el];
    }
    if (phaseMod.standard !== undefined) {
      for (const el of [...ALL_ELEMENTS, "physical"]) {
        if (phaseMod[el] === undefined && extra.baseRes?.[el] === undefined) {
          res[el] = phaseMod.standard;
        }
      }
    }
  }

  for (const el of immune) res[el] = 9999;

  return {
    id: bossObj.id,
    name: bossObj.name,
    resistances: res,
    immune,
    phases: extra.phases ? Object.keys(extra.phases) : ["normal"],
    selfAura: extra.selfAura || null,
    note: extra.note || "",
  };
}

export function getBossTargetOptions(gameData) {
  return Object.values(gameData?.bosses || {}).sort((a, b) => a.name.localeCompare(b.name));
}

export function resolveBossElementRes(bossObj, elem = "pyro", fallbackBaseRes = 10, phase = "normal") {
  const prof = resolveBossTargetProfile(bossObj, fallbackBaseRes, phase);
  const k = String(elem || "pyro").toLowerCase();
  return prof.resistances[k] ?? Number(fallbackBaseRes) ?? 10;
}

export function detectPrimaryScaling(charData, build) {
  const blob = `${charData?.overview || ""} ${build?.statThresholds || ""}`.toLowerCase();
  if (blob.includes("hp-scaling") || blob.includes("hp scaling") || blob.includes("max hp")) {
    return "hp";
  }
  if (blob.includes("def-scaling") || blob.includes("def scaling")) {
    return "def";
  }
  if (
    blob.includes("em-scaling") ||
    blob.includes("elemental mastery-scaling") ||
    blob.includes("bloom dps") ||
    blob.includes("lunar-bloom")
  ) {
    return "em";
  }
  return "atk";
}

function getWeaponSupportBuffSpec(weaponId, refinement = 1, wielderStats = {}) {
  const r = Math.max(1, Math.min(5, Number(refinement) || 1));
  const scale = 1 + (r - 1) * 0.25; // Standard 1.0 -> 2.0 across R1-R5
  const em = Number(wielderStats.em) || 0;
  const hp = Number(wielderStats.hp) || 0;
  const def = Number(wielderStats.def) || 0;

  switch (weaponId) {
    case "thrilling-tales-of-dragon-slayers":
      return { target: "carry", pctAtk: 18 + r * 6, label: `TTDS R${r} (+${18 + r * 6}% ATK to Carry)` };
    case "elegy-for-the-end":
      return { target: "team", bonusEm: Math.round(100 * scale), pctAtk: Math.round(20 * scale), label: `Elegy R${r} (+${Math.round(100 * scale)} EM, +${Math.round(20 * scale)}% ATK)` };
    case "freedom-sworn":
      return { target: "team", pctAtk: Math.round(20 * scale), naCaPlungeDmg: Math.round(16 * scale), label: `Freedom-Sworn R${r} (+${Math.round(20 * scale)}% ATK, +${Math.round(16 * scale)}% NA/CA/Plunge)` };
    case "key-of-khaj-nisut": {
      const shareEm = Math.round(hp * (0.002 * scale));
      return { target: "team", bonusEm: shareEm, label: `Key of Khaj-Nisut R${r} (+${shareEm} Party EM)` };
    }
    case "peak-patrol-song": {
      const pct = Math.min(25.6 * scale, Math.round(((def / 1000) * 8 * scale) * 10) / 10);
      return { target: "team", allElemDmg: pct, label: `Peak Patrol Song R${r} (+${pct}% All Elem DMG)` };
    }
    case "hakushin-ring":
      return { target: "team", allElemDmg: Math.round(10 * scale), label: `Hakushin Ring R${r} (+${Math.round(10 * scale)}% Elem DMG)` };
    case "starcallers-watch":
      return { target: "carry", allDmg: Math.round(28 * scale), label: `Starcaller's Watch R${r} (+${Math.round(28 * scale)}% Active DMG)` };
    case "symphonist-of-scents":
      return { target: "carry", pctAtk: Math.round(32 * scale), label: `Symphonist R${r} (+${Math.round(32 * scale)}% ATK)` };
    case "song-of-broken-pines":
      return { target: "team", pctAtk: Math.round(20 * scale), label: `Song of Broken Pines R${r} (+${Math.round(20 * scale)}% ATK)` };
    case "a-thousand-floating-dreams":
      return { target: "team", bonusEm: 38 + r * 2, label: `Thousand Floating Dreams (+${38 + r * 2} Party EM)` };
    case "wandering-evenstar":
    case "makhaira-aquamarine": {
      const shareAtk = Math.round(em * (0.24 * scale) * 0.3);
      return { target: "team", flatAtk: shareAtk, label: `${weaponId === "wandering-evenstar" ? "Wandering Evenstar" : "Makhaira"} R${r} (+${shareAtk} Team ATK)` };
    }
    case "wolfs-gravestone":
      return { target: "team", pctAtk: Math.round(20 * scale), label: `Wolf's Gravestone R${r} (avg +${Math.round(20 * scale)}% Team ATK)` };
    case "sapwood-blade":
      return { target: "carry", bonusEm: 45 + r * 15, label: `Sapwood Leaf R${r} (+${45 + r * 15} EM)` };
    case "moonpiercer":
      return { target: "carry", pctAtk: 12 + r * 4, label: `Moonpiercer Leaf R${r} (+${12 + r * 4}% ATK)` };
    case "xiphos-moonlight": {
      const shareEr = Math.round(em * (0.036 * scale) * 0.3 * 10) / 10;
      return { target: "team", bonusEr: shareEr, label: `Xiphos R${r} (+${shareEr}% Party ER)` };
    }
    default:
      return null;
  }
}

export function resolveWeaponSelfBonus({ charData, weaponData, refinement = 1, stats = {}, slotKey = "skill", memberIds = [] }) {
  if (!weaponData) return { pctAtk: 0, pctHp: 0, pctDef: 0, critRate: 0, critDmg: 0, dmgBonusPct: 0, dmgNaCaPct: 0, dmgSkillPct: 0, dmgBurstPct: 0, dmgPlungePct: 0, extraFlatAtk: 0, hpToAtkRatio: 0, flatDefNaCaRatio: 0, flatDefSkillRatio: 0 };
  const r = Math.max(1, Math.min(5, Number(refinement) || 1));
  const s = 1 + (r - 1) * 0.25;
  const wid = weaponData.id || "";
  const pas = `${weaponData.passive || ""}`.toLowerCase();

  let pctAtk = 0;
  let pctHp = 0;
  let pctDef = 0;
  let critRate = 0;
  let critDmg = 0;
  let dmgBonusPct = 0;
  let dmgNaCaPct = 0;
  let dmgSkillPct = 0;
  let dmgBurstPct = 0;
  let dmgPlungePct = 0;
  let extraFlatAtk = 0;
  let hpToAtkRatio = 0;
  let flatDefNaCaRatio = 0;
  let flatDefSkillRatio = 0;

  if (wid === "staff-of-homa") {
    pctHp += 20 * s;
    hpToAtkRatio = charData?.id === "hu-tao" ? 0.018 * s : 0.012 * s;
  } else if (wid === "aqua-simulacra") {
    pctHp += 16 * s;
    dmgBonusPct += 20 * s;
  } else if (wid === "mistsplitter-reforged") {
    dmgBonusPct += 40 * s;
  } else if (wid === "engulfing-lightning") {
    const excessEr = Math.max(0, (Number(stats.er) || 100) - 100);
    pctAtk += Math.min(80 + (r - 1) * 10, excessEr * (0.28 * s));
  } else if (wid === "tome-of-the-eternal-flow") {
    pctHp += 16 * s;
    dmgNaCaPct += 42 * s;
  } else if (wid === "cashflow-supervision") {
    pctAtk += 16 * s;
    dmgNaCaPct += 30 * s;
  } else if (wid === "crimson-moons-semblance") {
    dmgBonusPct += 36 * s;
  } else if (wid === "absolution") {
    critDmg += 20 * s;
    dmgBonusPct += 48 * s;
  } else if (wid === "uraku-misugiri") {
    pctDef += 20 * s;
    dmgNaCaPct += 32 * s;
    dmgSkillPct += 48 * s;
  } else if (wid === "primordial-jade-cutter") {
    pctHp += 20 * s;
    hpToAtkRatio = 0.012 * s;
  } else if (wid === "cinnabar-spindle") {
    flatDefSkillRatio = 0.4 + 0.1 * r;
  } else if (wid === "harbinger-of-dawn") {
    critRate += 14 + (r - 1) * 3.5;
  } else if (wid === "the-stringless") {
    dmgSkillPct += 24 + (r - 1) * 6;
    dmgBurstPct += 24 + (r - 1) * 6;
  } else if (wid === "verdict") {
    pctAtk += 20 * s;
    dmgSkillPct += 36 * s;
  } else if (wid === "fang-of-the-mountain-king") {
    dmgSkillPct += 30 * s;
    dmgBurstPct += 30 * s;
  } else if (wid === "a-thousand-blazing-suns") {
    critDmg += 20 * s;
    pctAtk += 28 * s;
  } else if (wid === "splendor-of-tranquil-waters") {
    pctHp += 28 * s;
    dmgSkillPct += 24 * s;
  } else if (wid === "serpent-spine") {
    dmgBonusPct += Math.round(30 + (r - 1) * 5);
  } else if (wid === "the-catch") {
    if (slotKey === "burst") {
      critRate += Math.round(6 * s);
      dmgBurstPct += Math.round(16 * s);
    }
  } else if (wid === "the-widsith") {
    // Average across 10s/30s uptime (~33% uptime averaged evenly across 3 buffs)
    pctAtk += Math.round(20 * s);
    dmgBonusPct += Math.round(16 * s);
  } else if (wid === "redhorn-stonethresher") {
    pctDef += 28 * s;
    flatDefNaCaRatio = 0.4 * s;
  } else if (wid === "lumidouce-elegy") {
    pctAtk += 15 * s;
    dmgBonusPct += 36 * s;
  } else if (wid === "crimson-witch" || /normal attack|charged attack|elemental skill|elemental burst|elemental dmg/i.test(pas)) {
    const m = pas.match(/increases?\s+[^.]{0,55}?dmg\s+(?:dealt\s+)?by\s+(\d+(?:\.\d+)?)%/i);
    if (m) dmgBonusPct += Math.min(60, Number(m[1]));
  }

  return {
    pctAtk,
    pctHp,
    pctDef,
    critRate,
    critDmg,
    dmgBonusPct,
    dmgNaCaPct,
    dmgSkillPct,
    dmgBurstPct,
    dmgPlungePct,
    extraFlatAtk,
    hpToAtkRatio,
    flatDefNaCaRatio,
    flatDefSkillRatio,
  };
}

function getTalentScaleRatio(charLvOrBase = 8, low = 0.5, mid = 0.85, high = 1.15) {
  const lv = Math.max(1, Math.min(13, Number(charLvOrBase) || 8));
  if (lv <= 1) return low;
  if (lv <= 10) return low + ((mid - low) * (lv - 1)) / 9;
  return mid + ((high - mid) * (lv - 10)) / 3;
}

export function synthesizeTeamContext({
  members = [],
  memberStates = null,
  gameData,
  userProfile,
  encounter = null,
  bossProfile = null,
}) {
  const activeBuffs = [];
  const buffDetails = [];
  const elemCounts = {};
  const memberIds = [];
  const stateById = {};

  const pushBuff = (source, effect) => {
    const label = `${source}: ${effect}`;
    if (!activeBuffs.includes(label)) {
      activeBuffs.push(label);
      buffDetails.push({ source, effect });
    }
  };

  if (Array.isArray(memberStates) && memberStates.length > 0) {
    for (const st of memberStates) {
      if (!st?.characterId) continue;
      memberIds.push(st.characterId);
      stateById[st.characterId] = st;
      if (st.charData?.element) {
        elemCounts[st.charData.element] = (elemCounts[st.charData.element] || 0) + 1;
      }
    }
  } else {
    for (const m of members) {
      const cid = typeof m === "string" ? m : m?.characterId;
      if (!cid) continue;
      memberIds.push(cid);
      const ch = gameData?.characters?.[cid];
      if (ch?.element) elemCounts[ch.element] = (elemCounts[ch.element] || 0) + 1;
    }
  }

  const memberSet = new Set(memberIds);
  const pechInTeam = PECH_ELEMENTS.filter((el) => (elemCounts[el] || 0) > 0);
  const hasHealer = memberIds.some((cid) => (gameData?.characters?.[cid]?.traits || []).includes("healer"));
  const hasShielder = memberIds.some((cid) => (gameData?.characters?.[cid]?.traits || []).includes("shielder"));
  const hasNightsoul = memberIds.some((cid) => (gameData?.characters?.[cid]?.traits || []).includes("nightsoul"));
  const lunarCount = memberIds.filter((cid) => (gameData?.characters?.[cid]?.traits || []).includes("lunar")).length;

  const ctx = {
    memberIds,
    elemCounts,
    pechInTeam,
    flatAtk: 0,
    pctAtk: 0,
    pctHp: 0,
    pctDef: 0,
    bonusEm: 0,
    bonusEr: 0,
    critRateBonus: 0,
    critDmgBonus: 0,
    dmgBonusPct: 0,
    defShredPct: 0,
    resShredPct: 0, // Back-compat summary max PECH shred for artifactOptimizer
    resShredByElem: { pyro: 0, hydro: 0, electro: 0, cryo: 0, anemo: 0, geo: 0, dendro: 0, physical: 0 },
    dmgBonusByElem: { pyro: 0, hydro: 0, electro: 0, cryo: 0, anemo: 0, geo: 0, dendro: 0, physical: 0 },
    critDmgByElem: { pyro: 0, hydro: 0, electro: 0, cryo: 0, anemo: 0, geo: 0, dendro: 0, physical: 0 },
    moveDmgBonus: { na: 0, ca: 0, plunge: 0, skill: 0, burst: 0 },
    flatMoveDmg: { na: 0, ca: 0, plunge: 0, skill: 0, burst: 0 },
    flatDmgByElem: { pyro: 0, hydro: 0, electro: 0, cryo: 0, anemo: 0, geo: 0, dendro: 0, all: 0 },
    reactionBonusPct: {
      vapeMelt: 0,
      quicken: 0,
      bloom: 0,
      hyperbloom: 0,
      burgeon: 0,
      overload: 0,
      electroCharged: 0,
      swirl: 0,
      lunar: 0,
    },
    infusions: { pyro: false, hydro: false, cryo: false },
    nilouBountifulBonusPct: 0,
    chevreuseValid: false,
    rotationMult: 1.0,
    carryBonusDmgPct: 0,
    carryFlatAtk: 0,
    carryPctAtk: 0,
    carryBonusEm: 0,
    activeBuffs: [],
    buffDetails: [],
  };

  const addElemShred = (elems, amount) => {
    for (const el of elems) {
      ctx.resShredByElem[el] = (ctx.resShredByElem[el] || 0) + amount;
    }
    ctx.resShredPct = Math.max(ctx.resShredPct, ...PECH_ELEMENTS.map((e) => ctx.resShredByElem[e] || 0));
  };

  // 1. Elemental Resonances (True 4-Unit Rules)
  if ((elemCounts.pyro || 0) >= 2) {
    ctx.pctAtk += 25;
    pushBuff("Pyro Resonance", "+25% ATK");
  }
  if ((elemCounts.hydro || 0) >= 2) {
    ctx.pctHp += 25;
    pushBuff("Hydro Resonance", "+25% Max HP");
  }
  if ((elemCounts.cryo || 0) >= 2 && !bossProfile?.immune?.has("cryo")) {
    ctx.critRateBonus += 15;
    pushBuff("Cryo Resonance", "+15% CRIT Rate vs Cryo/Frozen");
  }
  if ((elemCounts.geo || 0) >= 2) {
    ctx.dmgBonusPct += 15;
    addElemShred(["geo"], 20);
    pushBuff("Geo Resonance", "+15% DMG & -20% Geo RES");
  }
  if ((elemCounts.dendro || 0) >= 2) {
    const hasReact =
      (elemCounts.pyro || 0) + (elemCounts.hydro || 0) + (elemCounts.electro || 0) > 0;
    const emAdd = hasReact ? 100 : 50;
    ctx.bonusEm += emAdd;
    pushBuff("Dendro Resonance", `+${emAdd} EM`);
  }
  if ((elemCounts.electro || 0) >= 2) {
    pushBuff("Electro Resonance", "+Energy Particles (-ER Need)");
  }
  if ((elemCounts.anemo || 0) >= 2) {
    ctx.rotationMult *= 1.035;
    pushBuff("Anemo Resonance", "-5% Skill CD (+3.5% Rotation Speed)");
  }

  // Superconduct Physical RES shred if Cryo + Electro present
  if ((elemCounts.cryo || 0) > 0 && (elemCounts.electro || 0) > 0) {
    addElemShred(["physical"], 40);
    pushBuff("Superconduct", "-40% Physical RES");
  }

  // 2. Non-Stackable Team Artifact Sets + Support Weapons
  let appliedNoblesse = false;
  let appliedTenacity = false;
  let appliedInstructor = false;
  let appliedVv = false;
  let appliedDeepwood = false;
  let appliedCinder = false;
  let appliedPetra = false;
  let appliedDaysPast = false;
  let appliedSilkenMoon = false;

  for (const cid of memberIds) {
    const st = stateById[cid];
    const ch = st?.charData || gameData?.characters?.[cid];
    const entry = st || userProfile?.ownedCharacters?.[cid] || {};
    const art1 = entry.artifactSetId || "";
    const art2 = entry.artifactSet2Id || "";
    const hasFourPc = Boolean(art1) && (!art2 || art2 === art1);
    const chEl = ch?.element || "";
    const stats = st?.stats || entry?.stats || {};

    if (hasFourPc) {
      if (art1 === "viridescent-venerer" && !appliedVv && pechInTeam.length > 0) {
        appliedVv = true;
        addElemShred(pechInTeam, 40);
        pushBuff("4pc VV", `-40% ${pechInTeam.map((e) => e.toUpperCase()).join("/")} RES`);
      } else if (art1 === "deepwood-memories" && !appliedDeepwood) {
        appliedDeepwood = true;
        addElemShred(["dendro"], 30);
        pushBuff("4pc Deepwood", "-30% Dendro RES");
      } else if (art1 === "scroll-of-the-hero-of-cinder-city" && !appliedCinder) {
        appliedCinder = true;
        const isNatlan = (ch?.traits || []).includes("nightsoul");
        const grant = isNatlan ? 40 : 12;
        const targetEls = [...new Set([chEl, ...pechInTeam, ...(elemCounts.dendro ? ["dendro"] : [])].filter(Boolean))];
        for (const te of targetEls) ctx.dmgBonusByElem[te] = (ctx.dmgBonusByElem[te] || 0) + grant;
        pushBuff("4pc Cinder City", `+${grant}% ${targetEls.map((e) => e.toUpperCase()).join("/")} DMG`);
      } else if (art1 === "noblesse-oblige" && !appliedNoblesse) {
        appliedNoblesse = true;
        ctx.pctAtk += 20;
        pushBuff("4pc Noblesse", "+20% ATK");
      } else if (art1 === "tenacity-of-the-millelith" && !appliedTenacity) {
        appliedTenacity = true;
        ctx.pctAtk += 20;
        pushBuff("4pc Tenacity", "+20% ATK");
      } else if (art1 === "instructor" && !appliedInstructor) {
        appliedInstructor = true;
        ctx.bonusEm += 120;
        pushBuff("4pc Instructor", "+120 EM");
      } else if (art1 === "archaic-petra" && !appliedPetra && pechInTeam.length > 0) {
        appliedPetra = true;
        for (const pe of pechInTeam) ctx.dmgBonusByElem[pe] = (ctx.dmgBonusByElem[pe] || 0) + 35;
        pushBuff("4pc Archaic Petra", `+35% ${pechInTeam[0].toUpperCase()} Shard DMG`);
      } else if (art1 === "song-of-days-past" && !appliedDaysPast) {
        appliedDaysPast = true;
        ctx.flatDmgByElem.all += 1100;
        pushBuff("4pc Song of Days Past", "+1,100 Flat Active DMG");
      } else if (art1 === "silken-moons-serenade" && !appliedSilkenMoon) {
        appliedSilkenMoon = true;
        const moonsign = Math.min(2, lunarCount);
        const emAdd = moonsign >= 2 ? 120 : 60;
        ctx.bonusEm += emAdd;
        ctx.reactionBonusPct.lunar += 10;
        pushBuff("4pc Silken Moon", `+${emAdd} EM, +10% Lunar DMG`);
      }
    }

    // Team-Buffing Weapons
    const wpnId = st?.weaponId || entry?.weaponId || "";
    const wpnRef = st?.weaponRefinement || entry?.weaponRefinement || 1;
    const wBuff = getWeaponSupportBuffSpec(wpnId, wpnRef, stats);
    if (wBuff) {
      if (wBuff.target === "carry") {
        if (wBuff.pctAtk) ctx.carryPctAtk += wBuff.pctAtk;
        if (wBuff.allDmg) ctx.carryBonusDmgPct += wBuff.allDmg;
        if (wBuff.bonusEm) ctx.carryBonusEm += wBuff.bonusEm;
      } else {
        if (wBuff.pctAtk) ctx.pctAtk += wBuff.pctAtk;
        if (wBuff.flatAtk) ctx.flatAtk += wBuff.flatAtk;
        if (wBuff.bonusEm) ctx.bonusEm += wBuff.bonusEm;
        if (wBuff.bonusEr) ctx.bonusEr += wBuff.bonusEr;
        if (wBuff.naCaPlungeDmg) {
          ctx.moveDmgBonus.na += wBuff.naCaPlungeDmg;
          ctx.moveDmgBonus.ca += wBuff.naCaPlungeDmg;
          ctx.moveDmgBonus.plunge += wBuff.naCaPlungeDmg;
        }
        if (wBuff.allElemDmg) {
          for (const el of ALL_ELEMENTS) ctx.dmgBonusByElem[el] = (ctx.dmgBonusByElem[el] || 0) + wBuff.allElemDmg;
        }
      }
      pushBuff(gameData?.weapons?.[wpnId]?.name || wpnId, wBuff.label);
    }
  }

  // Helper to read member's resolved stats / cons / talent levels cleanly
  const mStats = (id) => stateById[id]?.stats || userProfile?.ownedCharacters?.[id]?.stats || {};
  const mCons = (id) => Number(stateById[id]?.constellation ?? userProfile?.ownedCharacters?.[id]?.constellation ?? 0) || 0;
  const mTal = (id, slot) => Number(stateById[id]?.effectiveTalents?.[slot] ?? userProfile?.ownedCharacters?.[id]?.talents?.[slot] ?? 8) || 8;
  const mBaseAtk = (id) => {
    const st = stateById[id];
    if (st?.baseBreakdown?.totalBaseAtk) return st.baseBreakdown.totalBaseAtk;
    const ch = gameData?.characters?.[id];
    const wId = st?.weaponId || userProfile?.ownedCharacters?.[id]?.weaponId;
    const wData = wId ? gameData?.weapons?.[wId] : null;
    if (ch) {
      return getCharacterAndWeaponBaseBreakdown({
        charData: ch,
        level: st?.level || userProfile?.ownedCharacters?.[id]?.level || 90,
        weaponData: wData,
        weaponLevel: st?.weaponLevel || userProfile?.ownedCharacters?.[id]?.weaponLevel || 90,
      }).totalBaseAtk;
    }
    return 750;
  };

  // 3. Kit-Accurate Character Buffs (Scaled by own Stats, Base ATK, EM, HP, DEF, Talents & Constellations)
  if (memberSet.has("bennett")) {
    const bBase = mBaseAtk("bennett");
    const c = mCons("bennett");
    const bLv = mTal("bennett", "burst");
    const ratio = getTalentScaleRatio(bLv, 0.56, 1.008, 1.19) + (c >= 1 ? 0.2 : 0);
    const buffAtk = Math.round(bBase * ratio);
    ctx.carryFlatAtk += buffAtk;
    if (c >= 6) {
      ctx.dmgBonusByElem.pyro += 15;
      ctx.infusions.pyro = true;
      pushBuff("Bennett C6", `+${buffAtk} Active ATK + 15% Pyro DMG & Infusion`);
    } else {
      pushBuff(`Bennett Burst (C${c} Lv.${bLv})`, `+${buffAtk} Active ATK`);
    }
  }

  if (memberSet.has("furina")) {
    const c = mCons("furina");
    const bLv = mTal("furina", "burst");
    // Fanfare ratio per stack scales from 0.14%..0.25% (+C3 0.31%), stacks avg ~220 C0 with healer / 110 without, C1 +150, C2 easily caps 400
    const fanfarePerStack = getTalentScaleRatio(bLv, 0.0012, 0.0025, 0.0031);
    const maxStacks = c >= 1 ? 400 : 300;
    const avgStacks = c >= 2 ? 400 : hasHealer ? Math.min(maxStacks, (c >= 1 ? 150 : 0) + 230) : Math.min(maxStacks, (c >= 1 ? 150 : 0) + 120);
    const dmgPct = Math.round(avgStacks * fanfarePerStack * 100);
    ctx.dmgBonusPct += dmgPct;
    pushBuff(`Furina Fanfare (C${c} Lv.${bLv})`, `+${dmgPct}% All DMG`);
  }

  if (memberSet.has("kaedehara-kazuha")) {
    const em = Number(mStats("kaedehara-kazuha").em) || 850;
    const c = mCons("kaedehara-kazuha");
    const elemDmg = Math.round(em * 0.04 * 10) / 10;
    const targetPech = pechInTeam.length ? pechInTeam : ALL_ELEMENTS;
    for (const el of targetPech) ctx.dmgBonusByElem[el] += elemDmg;
    if (c >= 2) ctx.carryBonusEm += 200;
    pushBuff(`Kazuha A4 (C${c})`, `+${elemDmg}% ${targetPech.map((e) => e.toUpperCase()).join("/")} DMG${c >= 2 ? " + 200 EM" : ""}`);
  }

  if (memberSet.has("xilonen")) {
    const c = mCons("xilonen");
    const sLv = mTal("xilonen", "skill");
    const shred = Math.round(getTalentScaleRatio(sLv, 9, 36, 45));
    const pechCount = memberIds.filter((id) => PECH_ELEMENTS.includes(gameData?.characters?.[id]?.element)).length;
    if (pechCount >= 2 || pechCount === 0) {
      const targetEls = [...new Set([...pechInTeam, "geo"])];
      addElemShred(targetEls, shred);
      pushBuff(`Xilonen Sampler (C${c} Lv.${sLv})`, `-${shred}% ${targetEls.map((e) => e.toUpperCase()).join("/")} RES`);
    } else {
      pushBuff("Xilonen", "Needs >=2 Pyro/Hydro/Electro/Cryo teammates for off-field RES shred");
    }
    if (c >= 2) {
      ctx.pctAtk += (elemCounts.pyro ? 45 : 0);
      ctx.pctHp += (elemCounts.hydro ? 40 : 0);
      ctx.dmgBonusByElem.geo += 50;
      ctx.critDmgByElem.cryo += (elemCounts.cryo ? 60 : 0);
      pushBuff("Xilonen C2", "Element-matched +45% ATK / +40% HP / +60% Cryo CD / +50% Geo DMG");
    }
  }

  if (memberSet.has("citlali")) {
    const c = mCons("citlali");
    const em = Number(mStats("citlali").em) || 750;
    const shred = c >= 2 ? 40 : 20;
    addElemShred(["pyro", "hydro"], shred);
    if (c >= 2) {
      ctx.carryBonusEm += 250;
    }
    if (c >= 1) {
      ctx.flatDmgByElem.all += Math.round(em * 2.0 * 0.5); // Stellar Blade Quill avg contribution
    }
    pushBuff(`Citlali (C${c})`, `-${shred}% Pyro/Hydro RES${c >= 2 ? " + 250 Active EM" : ""}`);
  }

  if (memberSet.has("chevreuse")) {
    const c = mCons("chevreuse");
    const allPyroElectro = memberIds.every((id) => ["pyro", "electro"].includes(gameData?.characters?.[id]?.element));
    const hasBoth = (elemCounts.pyro || 0) > 0 && (elemCounts.electro || 0) > 0;
    ctx.chevreuseValid = allPyroElectro && hasBoth;
    if (ctx.chevreuseValid) {
      const hp = Number(mStats("chevreuse").hp) || 38000;
      const atkPct = Math.min(40, Math.floor(hp / 1000));
      addElemShred(["pyro", "electro"], 40);
      ctx.pctAtk += atkPct;
      if (c >= 6) {
        ctx.dmgBonusByElem.pyro += 60;
        ctx.dmgBonusByElem.electro += 60;
      }
      pushBuff(`Chevreuse (C${c})`, `-40% Pyro/Electro RES, +${atkPct}% ATK${c >= 6 ? ", +60% Pyro/Electro DMG" : ""}`);
    } else {
      pushBuff("Chevreuse Inactive", "Requires ONLY Pyro & Electro teammates to shred -40% RES");
    }
  }

  if (memberSet.has("escoffier")) {
    const chCount = memberIds.filter((id) => ["cryo", "hydro"].includes(gameData?.characters?.[id]?.element)).length;
    const shred = chCount >= 4 ? 55 : chCount === 3 ? 15 : chCount === 2 ? 10 : 5;
    addElemShred(["cryo", "hydro"], shred);
    pushBuff(`Escoffier (${chCount}/4 Cryo/Hydro)`, `-${shred}% Cryo & Hydro RES`);
  }

  if (memberSet.has("zhongli")) {
    addElemShred([...ALL_ELEMENTS, "physical"], 20);
    pushBuff("Zhongli Jade Shield", "-20% All Elemental & Physical RES");
  }

  if (memberSet.has("nahida")) {
    const c = mCons("nahida");
    const maxTeamEm = Math.max(200, ...memberIds.map((id) => Number(mStats(id).em) || 0));
    const shrineEm = Math.min(250, Math.round(maxTeamEm * 0.25));
    ctx.carryBonusEm += shrineEm;
    if (c >= 2) {
      ctx.defShredPct += 30;
      pushBuff("Nahida Shrine C2", `+${shrineEm} Active EM, -30% DEF (Quicken) & Bloom/HB CRIT`);
    } else {
      pushBuff("Nahida Shrine", `+${shrineEm} Active EM`);
    }
  }

  if (memberSet.has("sucrose")) {
    const c = mCons("sucrose");
    const em = Number(mStats("sucrose").em) || 700;
    const sharedEm = 50 + Math.round(em * 0.2);
    ctx.bonusEm += sharedEm;
    if (c >= 6 && pechInTeam.length > 0) {
      for (const pe of pechInTeam) ctx.dmgBonusByElem[pe] += 20;
    }
    pushBuff(`Sucrose (C${c})`, `+${sharedEm} Team EM${c >= 6 && pechInTeam.length ? " & +20% Burst Elem DMG" : ""}`);
  }

  if (memberSet.has("kujou-sara")) {
    const c = mCons("kujou-sara");
    const sLv = mTal("kujou-sara", "skill");
    const buffAtk = Math.round(mBaseAtk("kujou-sara") * getTalentScaleRatio(sLv, 0.43, 0.77, 0.91));
    ctx.carryFlatAtk += buffAtk;
    if (c >= 6) ctx.critDmgByElem.electro += 60;
    pushBuff(`Kujou Sara (C${c} Lv.${sLv})`, `+${buffAtk} Active ATK${c >= 6 ? " & +60% Electro CRIT DMG" : ""}`);
  }

  if (memberSet.has("iansan")) {
    const c = mCons("iansan");
    const bLv = mTal("iansan", "burst");
    const ownAtk = Number(mStats("iansan").atk) || 2200;
    const cap = Math.round(getTalentScaleRatio(bLv, 380, 690, 810));
    const buffAtk = Math.min(cap, Math.round(ownAtk * getTalentScaleRatio(bLv, 0.16, 0.27, 0.32)));
    ctx.carryFlatAtk += buffAtk;
    if (c >= 2) ctx.carryPctAtk += 30;
    if (c >= 6) ctx.carryBonusDmgPct += 25;
    pushBuff(`Iansan (C${c} Lv.${bLv})`, `+${buffAtk} Active ATK${c >= 2 ? " + 30% ATK" : ""}${c >= 6 ? " + 25% DMG" : ""}`);
  }

  if (memberSet.has("faruzan")) {
    const c = mCons("faruzan");
    const bLv = mTal("faruzan", "burst");
    const dmg = Math.round(getTalentScaleRatio(bLv, 18, 32.4, 38.2));
    addElemShred(["anemo"], 30);
    ctx.dmgBonusByElem.anemo += dmg;
    ctx.flatDmgByElem.anemo += Math.round(mBaseAtk("faruzan") * 0.32);
    if (c >= 6) ctx.critDmgByElem.anemo += 40;
    pushBuff(`Faruzan (C${c} Lv.${bLv})`, `-30% Anemo RES, +${dmg}% Anemo DMG${c >= 6 ? ", +40% Anemo CD" : ""}`);
  }

  if (memberSet.has("gorou")) {
    const c = mCons("gorou");
    const sLv = mTal("gorou", "skill");
    const geoCt = elemCounts.geo || 0;
    const flatDef = Math.round(getTalentScaleRatio(sLv, 206, 371, 438));
    if (geoCt >= 1) ctx.pctDef += 25; // Burst + flat DEF approximated cleanly cleanly
    ctx.flatAtk += 0;
    if (geoCt >= 3) ctx.dmgBonusByElem.geo += 15;
    if (c >= 6) ctx.critDmgByElem.geo += geoCt >= 3 ? 40 : geoCt === 2 ? 20 : 10;
    pushBuff(`Gorou (${geoCt} Geo, C${c})`, `+${flatDef} DEF / +25% DEF${geoCt >= 3 ? " + 15% Geo DMG" : ""}${c >= 6 ? ` + ${geoCt >= 3 ? 40 : 20}% Geo CD` : ""}`);
  }

  if (memberSet.has("shenhe")) {
    const c = mCons("shenhe");
    const sLv = mTal("shenhe", "skill");
    const ownAtk = Number(mStats("shenhe").atk) || 2800;
    const quillFlat = Math.round(ownAtk * getTalentScaleRatio(sLv, 0.45, 0.77, 0.91));
    ctx.flatDmgByElem.cryo += Math.round(quillFlat * 0.55); // Weighted across team hits (~7 quills over rotation)
    addElemShred(["cryo", "physical"], Math.round(getTalentScaleRatio(mTal("shenhe", "burst"), 6, 15, 18)));
    ctx.dmgBonusByElem.cryo += 15;
    ctx.moveDmgBonus.skill += 15;
    ctx.moveDmgBonus.burst += 15;
    pushBuff(`Shenhe (C${c})`, `+${quillFlat} Cryo Quills, +15% DMG, -15% Cryo/Phys RES`);
  }

  if (memberSet.has("xianyun")) {
    const c = mCons("xianyun");
    const atk = Number(mStats("xianyun").atk) || 3000;
    const basePlunge = Math.min(9000, Math.round(atk * 2.0));
    const bonusPlunge = c >= 2 ? basePlunge * 2 : basePlunge;
    ctx.flatMoveDmg.plunge += bonusPlunge;
    ctx.critRateBonus += 6; // A1 avg CR on plunged enemies
    pushBuff(`Xianyun (C${c})`, `+${bonusPlunge.toLocaleString()} Flat Plunge DMG & Enables Plunge`);
  }

  if (memberSet.has("yun-jin")) {
    const c = mCons("yun-jin");
    const bLv = mTal("yun-jin", "burst");
    const def = Number(mStats("yun-jin").def) || 2200;
    const flatNa = Math.round(def * getTalentScaleRatio(bLv, 0.32, 0.58, 0.68));
    ctx.flatMoveDmg.na += flatNa;
    if (c >= 2) ctx.moveDmgBonus.na += 15;
    pushBuff(`Yun Jin (C${c})`, `+${flatNa} Flat NA DMG${c >= 2 ? " + 15% NA DMG" : ""}`);
  }

  if (memberSet.has("mona")) {
    const bLv = mTal("mona", "burst");
    const omen = Math.round(getTalentScaleRatio(bLv, 42, 60, 60));
    // Omen uptime (~8s/20s -> ~45% avg rotation, full on Nuke Burst!)
    const avgOmen = Math.round(omen * 0.5);
    ctx.dmgBonusPct += avgOmen;
    if (mCons("mona") >= 1) ctx.reactionBonusPct.vapeMelt += 15;
    pushBuff("Mona Omen", `+${omen}% Peak / +${avgOmen}% Avg DMG Bonus`);
  }

  if (memberSet.has("mavuika")) {
    ctx.carryBonusDmgPct += 28;
    pushBuff("Mavuika A4", "+28% Avg Active DMG Bonus");
  }

  if (memberSet.has("nilou")) {
    const onlyHydroDendro = memberIds.every((id) => ["hydro", "dendro"].includes(gameData?.characters?.[id]?.element));
    if (onlyHydroDendro && (elemCounts.hydro || 0) > 0 && (elemCounts.dendro || 0) > 0) {
      const hp = Number(mStats("nilou").hp) || 60000;
      ctx.nilouBountifulBonusPct = Math.min(400, Math.max(0, Math.round(((hp - 30000) / 1000) * 9)));
      ctx.bonusEm += 100;
      pushBuff("Nilou Bountiful Bloom", `+${ctx.nilouBountifulBonusPct}% Bloom DMG & +100 EM`);
    }
  }

  if (memberSet.has("baizhu")) {
    const hp = Number(mStats("baizhu").hp) || 45000;
    const k = Math.min(50, hp / 1000);
    ctx.reactionBonusPct.bloom += Math.round(k * 2);
    ctx.reactionBonusPct.hyperbloom += Math.round(k * 2);
    ctx.reactionBonusPct.burgeon += Math.round(k * 2);
    ctx.reactionBonusPct.quicken += Math.round(k * 0.8);
    pushBuff("Baizhu A4", `+${Math.round(k * 2)}% Bloom/HB/Burgeon & +${Math.round(k * 0.8)}% Quicken`);
  }

  if (memberSet.has("candace")) {
    const hp = Number(mStats("candace").hp) || 32000;
    const naBonus = Math.round(20 + (hp / 1000) * 0.5);
    ctx.moveDmgBonus.na += naBonus;
    ctx.infusions.hydro = true;
    pushBuff("Candace Burst", `+${naBonus}% Elem NA DMG + Hydro Infusion`);
  }

  if (memberSet.has("chongyun")) {
    ctx.infusions.cryo = true;
    pushBuff("Chongyun Field", "Cryo Melee Infusion + ATK SPD");
  }

  if (memberSet.has("mika")) {
    const c = mCons("mika");
    ctx.dmgBonusByElem.physical += 30;
    if (c >= 6) ctx.critDmgByElem.physical += 60;
    pushBuff(`Mika (C${c})`, `+30% Phys DMG${c >= 6 ? " + 60% Phys CD" : ""}`);
  }

  if (memberSet.has("rosaria")) {
    const ownCr = Math.min(100, Number(mStats("rosaria").critRate) || 60);
    const share = Math.min(15, Math.round(ownCr * 0.15 * 10) / 10);
    ctx.critRateBonus += share;
    pushBuff("Rosaria A4", `+${share}% Party CRIT Rate`);
  }

  if (memberSet.has("raiden-shogun")) {
    const sLv = mTal("raiden-shogun", "skill");
    const eCostAvg = 70;
    const burstDmg = Math.round(eCostAvg * getTalentScaleRatio(sLv, 0.22, 0.3, 0.32));
    ctx.moveDmgBonus.burst += burstDmg;
    pushBuff("Raiden Eye", `+${burstDmg}% Burst DMG & Team Energy`);
  }

  if (memberSet.has("lisa")) {
    ctx.defShredPct += 15;
    pushBuff("Lisa A4", "-15% Enemy DEF");
  }

  if (memberSet.has("klee") && mCons("klee") >= 2) {
    ctx.defShredPct += 23;
    pushBuff("Klee C2", "-23% Enemy DEF");
  }

  if (memberSet.has("ayaka") && mCons("ayaka") >= 4) {
    ctx.defShredPct += 30;
    pushBuff("Ayaka C4", "-30% Enemy DEF");
  }

  if (memberSet.has("tartaglia")) {
    pushBuff("Tartaglia Passive", "+1 Normal Attack Talent Lv");
  }

  // New / Special Lunar, Hexerei & Nightsoul Buffers
  if (memberSet.has("lauma")) {
    addElemShred(["dendro", "hydro"], 25);
    ctx.reactionBonusPct.bloom += 25;
    ctx.reactionBonusPct.lunar += 20;
    pushBuff("Lauma", "-25% Dendro/Hydro RES & +20% Lunar-Bloom");
  }
  if (memberSet.has("columbina")) {
    ctx.reactionBonusPct.lunar += 30;
    ctx.bonusEm += 120;
    pushBuff("Columbina", "+30% Lunar Reaction DMG & +120 EM");
  }
  if (memberSet.has("ineffa")) {
    ctx.reactionBonusPct.lunar += 20;
    ctx.reactionBonusPct.electroCharged += 30;
    pushBuff("Ineffa", "+20% Lunar-Charged & Shield");
  }
  if (memberSet.has("aino")) {
    ctx.bonusEm += 80;
    ctx.reactionBonusPct.lunar += 15;
    pushBuff("Aino", "+80 EM & Lunar Reaction Buff");
  }
  if (memberSet.has("illuga") || memberSet.has("linnea")) {
    ctx.dmgBonusByElem.geo += 20;
    ctx.reactionBonusPct.lunar += 20;
    pushBuff(memberSet.has("linnea") ? "Linnea" : "Illuga", "+20% Geo & Lunar-Crystallize DMG");
  }
  if (memberSet.has("nicole")) {
    ctx.carryFlatAtk += 600;
    pushBuff("Nicole", "+600 Active ATK & Shield");
  }
  if (memberSet.has("durin")) {
    addElemShred(["pyro", "hydro", "cryo"], 15);
    pushBuff("Durin White Form", "-15% Pyro/Hydro/Cryo RES");
  }
  if (memberSet.has("vodyanitsa")) {
    addElemShred(["hydro", "cryo"], 25);
    pushBuff("Vodyanitsa", "-25% Hydro & Cryo RES");
  }
  if (memberSet.has("alyosha")) {
    ctx.pctAtk += 25;
    pushBuff("Alyosha", "+25% Team ATK");
  }
  if (memberSet.has("valeriy")) {
    ctx.dmgBonusByElem.electro += 25;
    pushBuff("Valeriy", "+25% Electro/Stellar DMG");
  }

  ctx.activeBuffs = activeBuffs;
  ctx.buffDetails = buffDetails;
  return ctx;
}

function resolveMoveElement({ charData, slotKey = "na", lineLabel = "", teamCtx = null }) {
  const chEl = (charData?.element || "pyro").toLowerCase();
  const id = charData?.id || "";
  if (slotKey !== "na") return chEl;
  if (charData?.weaponType === "catalyst") return chEl;
  if (charData?.weaponType === "bow" && /aimed|charged|frostflake|prophecy|shadowhunt/i.test(lineLabel)) return chEl;

  // Inherent on-field elemental infusion carries (always deal elemental DMG during main window)
  const selfInfused = new Set([
    "hu-tao",
    "arlecchino",
    "kamisato-ayaka",
    "kamisato-ayato",
    "keqing",
    "alhaitham",
    "yoimiya",
    "clorinde",
    "raiden-shogun",
    "tartaglia",
    "cyno",
    "arataki-itto",
    "noelle",
    "navia",
    "kinich",
    "mualani",
    "varesa",
    "mavuika",
    "skirk",
    "wriothesley",
    "xiao",
    "gaming",
    "zibai",
    "flins",
    "nefer",
    "varka",
    "vesna",
    "lohen",
    "kaveh",
    "traveler-pyro",
    "traveler-cryo",
  ]);
  if (
    selfInfused.has(id) ||
    /equitable|blossom|spiritbreath|surging blade|kesagiri|saichimonji|mistsplitter/i.test(lineLabel) ||
    /infus|converting|override|bond of life|nightsoul/i.test(charData?.overview || "")
  ) {
    return chEl;
  }

  // External melee infusions (Sword / Claymore / Polearm)
  if (["sword", "claymore", "polearm"].includes(charData?.weaponType || "")) {
    if (teamCtx?.infusions?.pyro) return "pyro";
    if (teamCtx?.infusions?.cryo) return "cryo";
    if (teamCtx?.infusions?.hydro) return "hydro";
  }

  return "physical";
}

function getMoveCategory(slotKey, label = "", charId = "") {
  const lbl = label.toLowerCase();
  if (/flamestrider charged/i.test(lbl)) return "ca";
  if (/flamestrider normal/i.test(lbl)) return "na";
  if ((charId === "skirk" || charId === "flins") && slotKey === "skill" && /\d-hit|charged/.test(lbl)) {
    return /charged/.test(lbl) ? "ca" : "na";
  }
  if (slotKey === "skill") return "skill";
  if (slotKey === "burst") return "burst";
  if (/plunge/.test(lbl)) return "plunge";
  if (/charged|aimed|frostflake|equitable|kesagiri/.test(lbl)) return "ca";
  return "na";
}

export function computeCharacterTeamDamage({
  charData,
  userEntry,
  evalRes = null,
  stats = {},
  teamContext = null,
  gameData = null,
  bossProfile = null,
}) {
  if (!charData || !userEntry?.owned) {
    return { dmgProxy: 0, reaction: "Unowned" };
  }
  const chEl = (charData.element || "pyro").toLowerCase();
  if (bossProfile?.immune?.has(chEl)) {
    return { dmgProxy: 0, reaction: "Immune", critMult: 1, scaling: "immune" };
  }
  const build = evalRes?.primaryBuild || charData.builds?.[0] || {};
  const scaling = detectPrimaryScaling(charData, build);
  const ctx =
    teamContext ||
    synthesizeTeamContext({
      members: [charData.id],
      gameData,
      userProfile: { ownedCharacters: { [charData.id]: userEntry } },
      bossProfile,
    });

  const isCarry = (charData.roles || []).includes("main-dps");
  const effFlatAtk = ctx.flatAtk + (isCarry ? ctx.carryFlatAtk : ctx.carryFlatAtk * 0.25);
  const effPctAtk = ctx.pctAtk + (isCarry ? ctx.carryPctAtk : 0);
  const totalEm = (Number(stats.em) || 0) + ctx.bonusEm + (isCarry ? ctx.carryBonusEm : 0);

  const effAtk = (Number(stats.atk) || 1400) * (1 + effPctAtk / 100) + effFlatAtk;
  const effHp = (Number(stats.hp) || 16000) * (1 + ctx.pctHp / 100);
  const effDef = (Number(stats.def) || 850) * (1 + ctx.pctDef / 100);

  const lvMult = 0.45 + 0.55 * (Math.min(90, Number(userEntry.level) || 1) / 90);
  const t = userEntry.talents || { na: 1, skill: 1, burst: 1 };
  const topTalent = Math.max(Number(t.na) || 1, Number(t.skill) || 1, Number(t.burst) || 1);
  const talentMult = 0.52 + 0.48 * (Math.min(12, topTalent) / 9);

  const wRank = (build.weaponOptions || []).findIndex((w) => w.weaponId === userEntry.weaponId);
  const weaponFitMult = wRank === 0 ? 1.14 : wRank === 1 ? 1.08 : wRank === 2 ? 1.03 : userEntry.weaponId ? 0.96 : 0.72;
  const refMult = 1 + (Math.max(1, Number(userEntry.weaponRefinement) || 1) - 1) * 0.032;

  const gobletNorm = normalizeMainStatKey(userEntry.gobletStat, "");
  const gobletBonus = gobletNorm === `${chEl}_dmg_` ? 46.6 : gobletNorm === "physical_dmg_" ? 25 : 0;
  let extraSetBonus = 0;
  const a1 = userEntry.artifactSetId || "";
  if (a1 === "emblem-of-severed-fate" && (!userEntry.artifactSet2Id || userEntry.artifactSet2Id === a1)) {
    extraSetBonus = Math.min(75, Math.round((Number(stats.er) || 100) * 0.25));
  }
  const dmgMult = 1 + (gobletBonus + ctx.dmgBonusPct + (ctx.dmgBonusByElem[chEl] || 0) + (isCarry ? ctx.carryBonusDmgPct : 0) + extraSetBonus) / 100;

  const noCrit = charData.id === "sangonomiya-kokomi" || `${charData.overview || ""}`.toLowerCase().includes("cannot crit");
  const rawCr = Number(evalRes?.effectiveStats?.critRate ?? stats.critRate) || 5;
  const cr = noCrit ? 0 : Math.min(100, Math.max(5, rawCr + ctx.critRateBonus)) / 100;
  const cd = noCrit ? 0 : Math.max(50, (Number(stats.critDmg) || 50) + (ctx.critDmgByElem[chEl] || 0)) / 100;
  const critMult = 1 + cr * cd;

  const statPool =
    scaling === "hp"
      ? effHp / 1000
      : scaling === "def"
      ? effDef / 80
      : scaling === "em"
      ? 12 + totalEm / 35
      : effAtk / 100;

  const elemCounts = { ...(ctx.elemCounts || {}) };
  if (bossProfile?.selfAura) {
    elemCounts[bossProfile.selfAura] = Math.max(1, elemCounts[bossProfile.selfAura] || 0);
  }
  const ampEmBonus = 1 + (2.78 * totalEm) / (totalEm + 1400);
  const transEmBonus = 1 + (5 * totalEm) / (totalEm + 1200);
  let rx = { label: "Raw Element", mult: 1.0 };
  if (chEl === "pyro" && (elemCounts.hydro || 0) > 0) rx = { label: "Vaporize", mult: 1.42 * ampEmBonus };
  else if (chEl === "pyro" && (elemCounts.cryo || 0) > 0) rx = { label: "Melt", mult: 1.6 * ampEmBonus };
  else if (chEl === "hydro" && (elemCounts.pyro || 0) > 0) rx = { label: "Fwd Vaporize", mult: 1.55 * ampEmBonus };
  else if (chEl === "cryo" && (elemCounts.pyro || 0) > 0) rx = { label: "Rev Melt", mult: 1.42 * ampEmBonus };
  else if ((chEl === "electro" || chEl === "dendro") && (elemCounts.electro || 0) > 0 && (elemCounts.dendro || 0) > 0) {
    rx = { label: (elemCounts.hydro || 0) > 0 ? "Quickbloom" : "Catalyze", mult: 1 + 0.38 * transEmBonus };
  } else if ((elemCounts.hydro || 0) > 0 && (elemCounts.dendro || 0) > 0) {
    rx = { label: "Bloom", mult: 1 + 0.36 * transEmBonus };
  }

  const targetRes = bossProfile?.resistances?.[chEl] !== undefined ? bossProfile.resistances[chEl] : 10;
  const resMult = calcResMultiplier(targetRes, ctx.resShredByElem[chEl] ?? ctx.resShredPct);
  const defMult = calcEnemyDefMult(userEntry.level || 90, 95, ctx.defShredPct, 0);
  const roleWeight = isCarry ? 1.0 : (charData.roles || []).includes("sub-dps") ? 0.68 : 0.35;

  const dmgProxy = statPool * lvMult * talentMult * weaponFitMult * refMult * dmgMult * critMult * rx.mult * resMult * (defMult / 0.5) * roleWeight * (ctx.rotationMult || 1);
  return {
    dmgProxy: Math.round(dmgProxy * 10) / 10,
    reaction: rx.label,
    critMult: Math.round(critMult * 100) / 100,
    scaling,
  };
}

export function estimateTeamRotationDamage({ members = [], gameData, userProfile, encounter = null }) {
  const bossProfile = encounter && !encounter.isEndgame ? resolveBossTargetProfile(encounter) : null;
  const ctx = synthesizeTeamContext({ members, gameData, userProfile, encounter, bossProfile });
  let teamDpsScore = 0;
  const memberBreakdown = [];

  for (const m of members) {
    const cid = typeof m === "string" ? m : m?.characterId;
    const ch = gameData?.characters?.[cid];
    const entry = userProfile?.ownedCharacters?.[cid];
    if (!ch || !entry?.owned) {
      memberBreakdown.push({ characterId: cid, name: ch?.name || cid, dmgProxy: 0, reaction: "Missing" });
      continue;
    }
    const res = computeCharacterTeamDamage({
      charData: ch,
      userEntry: entry,
      evalRes: m.eval || null,
      stats: entry.stats || {},
      teamContext: ctx,
      gameData,
      bossProfile,
    });
    teamDpsScore += res.dmgProxy;
    memberBreakdown.push({
      characterId: cid,
      name: ch.name,
      dmgProxy: res.dmgProxy,
      reaction: res.reaction,
    });
  }

  return {
    teamDpsScore: Math.round(teamDpsScore * 10) / 10,
    memberBreakdown,
    activeBuffs: ctx.activeBuffs,
    erAlerts: computeTeamErAlerts({ members, gameData, userProfile, encounter, teamCtx: ctx }),
  };
}

export function estimateTeamErRequirement({
  charData,
  members = [],
  gameData,
  userProfile,
  isZeroEnergyMode = false,
  teamCtx = null,
}) {
  const entry = userProfile?.ownedCharacters?.[charData?.id];
  const baseTarget = charData?.statTargets?.er || { min: 115, max: 135 };
  const baseMin = Number(baseTarget.min) || 115;
  const baseMax = Number(baseTarget.max) || Math.max(baseMin, baseMin + 15);

  let reduction = 0;
  const notes = [];
  let sameElCount = 0;
  let favoniusCount = 0;
  let electroCount = 0;

  for (const m of members) {
    const mid = typeof m === "string" ? m : m?.characterId;
    if (!mid) continue;
    const mc = gameData?.characters?.[mid];
    const mEntry = userProfile?.ownedCharacters?.[mid];
    if (mc?.element === "electro") electroCount += 1;
    if (mid !== charData?.id) {
      if (mc?.element && mc.element === charData?.element) sameElCount += 1;
      const mWep = mEntry?.weaponId ? gameData?.weapons?.[mEntry.weaponId]?.name || "" : "";
      if (/favonius/i.test(mWep)) favoniusCount += 1;
      if (mid === "raiden-shogun") {
        reduction += 20;
        notes.push("Raiden battery (-20% ER)");
      }
    }
  }

  if (sameElCount >= 1) {
    const red = sameElCount >= 2 ? 22 : 12;
    reduction += red;
    notes.push(`${sameElCount}× same-element battery (-${red}% ER)`);
  }
  if (favoniusCount > 0) {
    const red = Math.min(24, favoniusCount * 12);
    reduction += red;
    notes.push(`${favoniusCount}× Favonius (-${red}% ER)`);
  }
  if (electroCount >= 2) {
    reduction += 8;
    notes.push("Electro Resonance (-8% ER)");
  }
  if (teamCtx?.bonusEr > 0) {
    notes.push(`Xiphos (+${teamCtx.bonusEr}% shared ER)`);
  }

  let zeroEnergyPenalty = 0;
  if (isZeroEnergyMode && baseMin >= 135) {
    zeroEnergyPenalty = 18;
    notes.push("0-Energy opening (+18% ER needed)");
  }

  const adjMin = Math.max(100, Math.round(baseMin - reduction + zeroEnergyPenalty));
  const adjMax = Math.max(adjMin + 10, Math.round(baseMax - reduction + zeroEnergyPenalty));
  const currentEr = Math.round(((Number(entry?.stats?.er) || 100) + (teamCtx?.bonusEr || 0)) * 10) / 10;

  return {
    currentEr,
    adjMin,
    adjMax,
    isShort: Boolean(entry?.owned && currentEr < adjMin - 4 && baseMin >= 130),
    deficit: Math.max(0, Math.round(adjMin - currentEr)),
    notes,
  };
}

function computeTeamErAlerts({ members = [], gameData, userProfile, encounter = null, teamCtx = null }) {
  const isZeroEnergyMode = /stygian/i.test(encounter?.name || "");
  const alerts = [];
  for (const m of members) {
    const mid = typeof m === "string" ? m : m?.characterId;
    const ch = gameData?.characters?.[mid];
    if (!ch) continue;
    const erInfo = estimateTeamErRequirement({
      charData: ch,
      members,
      gameData,
      userProfile,
      isZeroEnergyMode,
      teamCtx,
    });
    if (erInfo.isShort) {
      alerts.push({
        characterId: ch.id,
        name: ch.name,
        currentEr: erInfo.currentEr,
        targetEr: erInfo.adjMin,
        deficit: erInfo.deficit,
        notes: erInfo.notes,
      });
    }
  }
  return alerts;
}

export function analyzeSubstatSensitivity({
  charData,
  userEntry,
  stats = {},
  evalRes = null,
  teamContext = null,
  gameData = null,
}) {
  if (!charData || !userEntry?.owned) return null;
  const build = evalRes?.primaryBuild || charData.builds?.[0] || {};
  const scaling = detectPrimaryScaling(charData, build);
  const base = computeCharacterTeamDamage({ charData, userEntry, evalRes, stats, teamContext, gameData });
  if (!base.dmgProxy || base.dmgProxy <= 0) return null;

  const noCrit =
    charData.id === "sangonomiya-kokomi" || `${charData.overview || ""}`.toLowerCase().includes("cannot crit");

  const candidates = [];
  if (!noCrit) {
    candidates.push({
      stat: "CRIT Rate (+3.3%)",
      delta: { ...stats, critRate: (Number(stats.critRate) || 5) + 3.3 },
    });
    candidates.push({
      stat: "CRIT DMG (+6.6%)",
      delta: { ...stats, critDmg: (Number(stats.critDmg) || 50) + 6.6 },
    });
  }
  if (scaling === "atk") {
    const baseAtkApprox = Number(charData.stats?.lv90?.ATK || 280) + 560;
    candidates.push({
      stat: "ATK% (+5.0%)",
      delta: { ...stats, atk: (Number(stats.atk) || 1400) + baseAtkApprox * 0.05 },
    });
  } else if (scaling === "hp") {
    const baseHpApprox = Number(charData.stats?.lv90?.HP || 12500);
    candidates.push({
      stat: "HP% (+5.0%)",
      delta: { ...stats, hp: (Number(stats.hp) || 16000) + baseHpApprox * 0.05 },
    });
  } else if (scaling === "def") {
    const baseDefApprox = Number(charData.stats?.lv90?.DEF || 780);
    candidates.push({
      stat: "DEF% (+6.2%)",
      delta: { ...stats, def: (Number(stats.def) || 850) + baseDefApprox * 0.062 },
    });
  }
  candidates.push({
    stat: "Elemental Mastery (+20)",
    delta: { ...stats, em: (Number(stats.em) || 0) + 20 },
  });

  const gains = candidates
    .map((c) => {
      const next = computeCharacterTeamDamage({
        charData,
        userEntry,
        evalRes,
        stats: c.delta,
        teamContext,
        gameData,
      });
      const pctGain = Math.round(((next.dmgProxy - base.dmgProxy) / base.dmgProxy) * 1000) / 10;
      return { stat: c.stat, pctGain };
    })
    .filter((g) => g.pctGain > 0.05)
    .sort((a, b) => b.pctGain - a.pctGain);

  return {
    scaling: scaling.toUpperCase(),
    reaction: base.reaction,
    topGains: gains,
  };
}

// =========================================================================
// TRUE IN-GAME HIT DAMAGE & ROTATION DPS ENGINE
// =========================================================================

export function calcEnemyDefMult(charLv = 90, enemyLv = 90, defShredPct = 0, defIgnorePct = 0) {
  const c = (Number(charLv) || 90) + 100;
  const e = ((Number(enemyLv) || 90) + 100) * Math.max(0, 1 - defShredPct / 100) * Math.max(0, 1 - defIgnorePct / 100);
  return c / (c + e);
}

export function calcResMultiplier(baseRes = 10, shred = 0) {
  if (Number(baseRes) >= 999) return 0; // Immune
  const net = (Number(baseRes) - Number(shred || 0)) / 100;
  if (net < 0) return 1 - net / 2;
  if (net >= 0.75) return 1 / (4 * net + 1);
  return 1 - net;
}

const STAT_LABEL_TO_MAIN_KEY = {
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
  "Pyro DMG%": "pyro_dmg_",
  "Hydro DMG Bonus": "hydro_dmg_",
  "Electro DMG Bonus": "electro_dmg_",
  "Cryo DMG Bonus": "cryo_dmg_",
  "Anemo DMG Bonus": "anemo_dmg_",
  "Geo DMG Bonus": "geo_dmg_",
  "Dendro DMG Bonus": "dendro_dmg_",
};

function normalizeMainStatKey(val, fallback = "atk_") {
  if (!val) return fallback;
  if (STAT_LABEL_TO_MAIN_KEY[val]) return STAT_LABEL_TO_MAIN_KEY[val];
  const s = String(val).trim();
  const known = new Set([
    "hp_", "atk_", "def_", "eleMas", "enerRech_", "critRate_", "critDMG_", "heal_",
    "physical_dmg_", "pyro_dmg_", "hydro_dmg_", "electro_dmg_", "cryo_dmg_", "anemo_dmg_", "geo_dmg_", "dendro_dmg_",
  ]);
  if (known.has(s)) return s;
  const low = s.toLowerCase();
  for (const el of [...ALL_ELEMENTS, "physical"]) {
    if (low.includes(el)) return `${el}_dmg_`;
  }
  if (low.includes("crit rate")) return "critRate_";
  if (low.includes("crit dmg")) return "critDMG_";
  if (low.includes("energy")) return "enerRech_";
  if (low.includes("mastery") || low === "em") return "eleMas";
  if (low.includes("heal")) return "heal_";
  if (low.includes("hp")) return "hp_";
  if (low.includes("def")) return "def_";
  if (low.includes("atk")) return "atk_";
  return fallback;
}

export function resolveSandboxMemberState({ characterId, gameData, userProfile, overrideConfig = null, teamSize = 4 }) {
  const ch = gameData?.characters?.[characterId];
  if (!ch) return null;
  const entry = userProfile?.ownedCharacters?.[characterId];
  const isOwned = Boolean(entry?.owned);
  const ov = overrideConfig || {};
  const primaryBuild =
    (entry?.selectedBuildId && (ch.builds || []).find((b) => b.id === entry.selectedBuildId)) ||
    ch.builds?.[0] ||
    {};

  const level = Math.min(90, Math.max(1, Number(ov.level ?? (isOwned ? entry.level : 90)) || 90));
  const constellation = Math.min(6, Math.max(0, Number(ov.constellation ?? (isOwned ? entry.constellation : 0)) || 0));
  const weaponId = ov.weaponId ?? (isOwned && entry.weaponId ? entry.weaponId : primaryBuild.weaponOptions?.[0]?.weaponId || "");
  const weaponData = weaponId ? gameData.weapons?.[weaponId] || null : null;
  const weaponLevel = Math.min(90, Math.max(1, Number(ov.weaponLevel ?? (isOwned ? entry.weaponLevel : 90)) || 90));
  const weaponRefinement = Math.min(5, Math.max(1, Number(ov.weaponRefinement ?? (isOwned ? entry.weaponRefinement : 1)) || 1));

  const artifactSetId = ov.artifactSetId ?? (isOwned ? entry.artifactSetId : primaryBuild.artifactOptions?.[0]?.setId || "");
  const artifactSet2Id = ov.artifactSet2Id ?? (isOwned ? entry.artifactSet2Id : primaryBuild.artifactOptions?.[0]?.setId2 || "");
  const sandsStat = ov.sandsStat ?? (isOwned && entry.sandsStat ? entry.sandsStat : primaryBuild.artifactOptions?.[0]?.sandsStat?.split(" or ")[0] || "");
  const gobletStat = ov.gobletStat ?? (isOwned && entry.gobletStat ? entry.gobletStat : primaryBuild.artifactOptions?.[0]?.gobletStat?.split(" or ")[0] || "");
  const circletStat = ov.circletStat ?? (isOwned && entry.circletStat ? entry.circletStat : primaryBuild.artifactOptions?.[0]?.circletStat?.split(" or ")[0] || "");

  const baseNa = Number(ov.naLv ?? (isOwned ? entry.talents?.na : primaryBuild.talentNormalRec || 8)) || 8;
  const baseSkill = Number(ov.skillLv ?? (isOwned ? entry.talents?.skill : primaryBuild.talentSkillRec || 8)) || 8;
  const baseBurst = Number(ov.burstLv ?? (isOwned ? entry.talents?.burst : primaryBuild.talentBurstRec || 8)) || 8;

  const tBonuses = ch.talentConstellationBonuses || {};
  const bonusNa = 0;
  const bonusSkill =
    (constellation >= 3 && tBonuses.c3Slot === "skill") ||
    (constellation >= 5 && tBonuses.c5Slot === "skill") ||
    (Number(ch.rarity) === 4 && constellation >= 6 && tBonuses.c3Slot !== "burst" && tBonuses.c5Slot !== "burst" && !tBonuses.c3Slot)
      ? 3
      : 0;
  const bonusBurst =
    (constellation >= 3 && tBonuses.c3Slot === "burst") ||
    (constellation >= 5 && tBonuses.c5Slot === "burst")
      ? 3
      : 0;

  const baseBreakdown = getCharacterAndWeaponBaseBreakdown({
    charData: ch,
    level,
    ascension: null,
    weaponData,
    weaponLevel,
  });

  const artSetChanged =
    (ov.artifactSetId !== undefined && ov.artifactSetId !== entry?.artifactSetId) ||
    (ov.artifactSet2Id !== undefined && ov.artifactSet2Id !== entry?.artifactSet2Id) ||
    (ov.sandsStat !== undefined && ov.sandsStat !== entry?.sandsStat) ||
    (ov.gobletStat !== undefined && ov.gobletStat !== entry?.gobletStat) ||
    (ov.circletStat !== undefined && ov.circletStat !== entry?.circletStat);

  const hasStatOverride =
    !isOwned ||
    !entry?.stats?.atk ||
    ov.level !== undefined ||
    (ov.subTier && ov.subTier !== "profile") ||
    (ov.weaponId !== undefined && ov.weaponId !== entry?.weaponId) ||
    (ov.weaponLevel !== undefined && ov.weaponLevel !== entry?.weaponLevel) ||
    artSetChanged;

  let stats = { ...(entry?.stats || {}) };
  const goodArtifacts = !artSetChanged && !(ov.subTier && ov.subTier !== "profile") && entry?.goodArtifacts?.length ? entry.goodArtifacts : null;

  if (hasStatOverride) {
    let synthArts = goodArtifacts;
    if (!synthArts) {
      const a0 = primaryBuild.artifactOptions?.[0] || {};
      const sandsKey = normalizeMainStatKey(sandsStat, normalizeMainStatKey(a0.sandsStat?.split(" or ")[0], "atk_"));
      const gobletKey = normalizeMainStatKey(gobletStat, `${ch.element || "pyro"}_dmg_`);
      const circletKey = normalizeMainStatKey(circletStat, normalizeMainStatKey(a0.circletStat?.split(" or ")[0], "critRate_"));

      const tierMult = ov.subTier === "speedrun" ? 1.45 : ov.subTier === "high" ? 1.22 : 1.0;

      // Smart KQM 20-substat template (scaled cleanly by 20-sub / 28-sub / 36-sub investment preset)
      const priScale = detectPrimaryScaling(ch, primaryBuild);
      const isPureEm = sandsKey === "eleMas" || circletKey === "eleMas";
      const chDesc = `${ch.overview || ""} ${(ch.roles || []).join(" ")}`.toLowerCase();
      const needsEm = isPureEm || ["hu-tao", "mavuika", "alhaitham", "tighnari", "mualani", "gaming", "diluc", "cyno", "yae-miko", "arlecchino", "yoimiya", "xiangling"].includes(ch.id) || /quicken|spread|aggravate|vaporize|melt|bloom|swirl/.test(chDesc);

      const scaleSubKey = priScale === "hp" ? "hp_" : priScale === "def" ? "def_" : "atk_";
      const erNeeded = Math.max(0, (Number(ch.statTargets?.er?.min) || 110) - 100);
      const erSubEach = erNeeded >= 50 ? 11.0 : erNeeded >= 25 ? 6.5 : 4.5;

      const flowerSubs = isPureEm
        ? [{ key: "eleMas", value: 42 * tierMult }, { key: "enerRech_", value: erSubEach }, { key: scaleSubKey, value: 9.9 * tierMult }]
        : [{ key: "critRate_", value: 7.0 * tierMult }, { key: "critDMG_", value: 14.0 * tierMult }, { key: scaleSubKey, value: 9.9 * tierMult }, { key: needsEm ? "eleMas" : "enerRech_", value: needsEm ? 40 * tierMult : erSubEach }];
      const plumeSubs = isPureEm
        ? [{ key: "eleMas", value: 42 * tierMult }, { key: "enerRech_", value: erSubEach }, { key: "critRate_", value: 6.6 * tierMult }]
        : [{ key: "critRate_", value: 7.0 * tierMult }, { key: "critDMG_", value: 14.0 * tierMult }, { key: scaleSubKey, value: 9.9 * tierMult }, { key: needsEm ? "eleMas" : "enerRech_", value: needsEm ? 40 * tierMult : erSubEach }];
      const sandsSubs = isPureEm
        ? [{ key: "critRate_", value: 6.6 * tierMult }, { key: "critDMG_", value: 13.2 * tierMult }, { key: "enerRech_", value: erSubEach }]
        : [{ key: "critRate_", value: 6.6 * tierMult }, { key: "critDMG_", value: 14.0 * tierMult }, { key: needsEm ? "eleMas" : scaleSubKey, value: needsEm ? 40 * tierMult : 5.0 * tierMult }];
      const gobletSubs = isPureEm
        ? [{ key: "critRate_", value: 6.6 * tierMult }, { key: "enerRech_", value: erSubEach }, { key: scaleSubKey, value: 9.9 * tierMult }]
        : [{ key: "critRate_", value: 6.6 * tierMult }, { key: "critDMG_", value: 14.0 * tierMult }, { key: "enerRech_", value: erSubEach }];
      const circletSubs = isPureEm
        ? [{ key: "critRate_", value: 6.6 * tierMult }, { key: "enerRech_", value: erSubEach }, { key: scaleSubKey, value: 9.9 * tierMult }]
        : [{ key: circletKey === "critRate_" ? "critDMG_" : "critRate_", value: (circletKey === "critRate_" ? 21.0 : 10.5) * tierMult }, { key: scaleSubKey, value: 9.9 * tierMult }, { key: "enerRech_", value: erSubEach }];

      synthArts = [
        { slotKey: "flower", setId: artifactSetId, rarity: 5, level: 20, mainStatKey: "hp", substats: flowerSubs },
        { slotKey: "plume", setId: artifactSetId, rarity: 5, level: 20, mainStatKey: "atk", substats: plumeSubs },
        { slotKey: "sands", setId: artifactSet2Id || artifactSetId, rarity: 5, level: 20, mainStatKey: sandsKey, substats: sandsSubs },
        { slotKey: "goblet", setId: artifactSet2Id || artifactSetId, rarity: 5, level: 20, mainStatKey: gobletKey, substats: gobletSubs },
        { slotKey: "circlet", setId: artifactSetId, rarity: 5, level: 20, mainStatKey: circletKey, substats: circletSubs },
      ];
    }
    stats = calculateCharacterStatsFromGear({
      charData: ch,
      level,
      ascension: null,
      weaponData,
      weaponLevel,
      artifacts: synthArts,
      gameData,
    });
  }

  // Apply direct What-If substat nudges (Bonus CR%, CD%, EM) cleanly
  if (ov.bonusCr || ov.bonusCd || ov.bonusEm) {
    stats = {
      ...stats,
      critRate: Math.round(((Number(stats.critRate) || 5) + (Number(ov.bonusCr) || 0)) * 10) / 10,
      critDmg: Math.round(((Number(stats.critDmg) || 50) + (Number(ov.bonusCd) || 0)) * 10) / 10,
      em: Math.round((Number(stats.em) || 0) + (Number(ov.bonusEm) || 0)),
    };
  }

  const artSetSummary = getArtifactSetDamageBonuses({
    artifactSetId,
    artifactSet2Id,
    artifacts: goodArtifacts,
    gameData,
  });

  // Ensure Na/Skill/Burst levels account for any global passive (e.g. Childe +1 NA added in calc)
  return {
    characterId,
    charData: ch,
    isOwned,
    primaryBuild,
    level,
    constellation,
    weaponId,
    weaponData,
    weaponLevel,
    weaponRefinement,
    artifactSetId,
    artifactSet2Id,
    sandsStat,
    gobletStat,
    circletStat,
    artSetSummary,
    baseBreakdown,
    stats,
    talents: {
      na: baseNa,
      skill: baseSkill,
      burst: baseBurst,
    },
    effectiveTalents: {
      na: Math.min(13, Math.max(1, baseNa + bonusNa)),
      skill: Math.min(13, Math.max(1, baseSkill + bonusSkill)),
      burst: Math.min(13, Math.max(1, baseBurst + bonusBurst)),
    },
  };
}

function getAmplifyingReactionFactor(reactionMode, charElem, em, bonusReactPct = 0) {
  const ampEmBonus = 1 + (2.78 * em) / (em + 1400) + bonusReactPct / 100;
  if (reactionMode === "vaporize") {
    const base = charElem === "hydro" ? 2.0 : charElem === "pyro" ? 1.5 : 1.0;
    return base > 1 ? { mult: base * ampEmBonus, label: base === 2.0 ? "2.0x Fwd Vape" : "1.5x Rev Vape" } : { mult: 1.0, label: "" };
  }
  if (reactionMode === "melt") {
    const base = charElem === "pyro" ? 2.0 : charElem === "cryo" ? 1.5 : 1.0;
    return base > 1 ? { mult: base * ampEmBonus, label: base === 2.0 ? "2.0x Fwd Melt" : "1.5x Rev Melt" } : { mult: 1.0, label: "" };
  }
  return { mult: 1.0, label: "" };
}

function resolveSelfArtifact4pcEffects({ fourPcId, moveElem, moveCat, charData, stats, teamCtx }) {
  const res = { pctAtk: 0, pctDef: 0, bonusEm: 0, critRate: 0, critDmg: 0, dmgBonus: 0, vapeMeltPct: 0, defIgnore: 0 };
  if (!fourPcId) return res;
  const elemCounts = teamCtx?.elemCounts || {};
  const chEl = (charData?.element || "pyro").toLowerCase();

  switch (fourPcId) {
    case "emblem-of-severed-fate":
      if (moveCat === "burst") {
        res.dmgBonus += Math.min(75, Math.round(((Number(stats.er) || 100) + (teamCtx?.bonusEr || 0)) * 0.25));
      }
      break;
    case "golden-troupe":
      if (moveCat === "skill") {
        const isMainCarry = (charData?.roles || []).includes("main-dps");
        res.dmgBonus += isMainCarry ? 45 : 70;
      }
      break;
    case "marechaussee-hunter":
      res.critRate += 36;
      break;
    case "obsidian-codex":
      res.dmgBonus += 15;
      res.critRate += 40;
      break;
    case "fragment-of-harmonic-whimsy":
      res.dmgBonus += 54;
      break;
    case "crimson-witch-of-flames":
      res.vapeMeltPct += 15;
      if (chEl === "pyro") res.dmgBonus += 15; // 2 stacks average
      break;
    case "thundering-fury":
      // Additive Aggravate +20% handled cleanly in quicken bonus
      break;
    case "blizzard-strayer":
      if ((elemCounts.cryo || 0) > 0) {
        res.critRate += (elemCounts.hydro || 0) > 0 ? 40 : 20;
      }
      break;
    case "wanderers-troupe":
      if (moveCat === "ca" && ["bow", "catalyst"].includes(charData?.weaponType)) res.dmgBonus += 35;
      break;
    case "shimenawas-reminiscence":
      if (moveCat === "na" || moveCat === "ca" || moveCat === "plunge") res.dmgBonus += 50;
      break;
    case "gladiators-finale":
      if (moveCat === "na" && ["sword", "claymore", "polearm"].includes(charData?.weaponType)) res.dmgBonus += 35;
      break;
    case "heart-of-depth":
      if (moveCat === "na" || moveCat === "ca") res.dmgBonus += 30;
      break;
    case "husk-of-opulent-dreams":
      res.pctDef += 24;
      res.dmgBonus += moveElem === "geo" ? 24 : 0;
      break;
    case "gilded-dreams": {
      const sameOther = Math.max(0, (elemCounts[chEl] || 1) - 1);
      const diffCount = Math.min(3, Math.max(0, (teamCtx?.memberIds?.length || 1) - 1 - sameOther));
      res.pctAtk += sameOther * 14;
      res.bonusEm += diffCount * 50;
      break;
    }
    case "desert-pavilion-chronicle":
      if (moveCat === "na" || moveCat === "ca" || moveCat === "plunge") res.dmgBonus += 40;
      break;
    case "nymphs-dream":
      res.pctAtk += 25;
      if (moveElem === "hydro") res.dmgBonus += 15;
      break;
    case "nighttime-whispers-in-the-echoing-woods":
      if (moveElem === "geo") res.dmgBonus += 50;
      break;
    case "unfinished-reverie":
      if ((elemCounts.pyro || 0) > 0 && (elemCounts.dendro || 0) > 0) res.dmgBonus += 50;
      break;
    case "vermillion-hereafter":
      res.pctAtk += 48;
      break;
    case "pale-flame":
      res.pctAtk += 18;
      if (moveElem === "physical") res.dmgBonus += 25;
      break;
    case "retracing-bolide":
      if (moveCat === "na" || moveCat === "ca") res.dmgBonus += 40;
      break;
    case "long-nights-oath":
      if (moveCat === "plunge") res.dmgBonus += 75;
      break;
    case "finale-of-the-deep-galleries":
      if (moveCat === "na" || moveCat === "burst") res.dmgBonus += 60;
      break;
    case "night-of-the-skys-unveiling":
      res.critRate += (teamCtx?.memberIds || []).length >= 2 ? 30 : 15;
      break;
    case "lavawalker":
      if ((elemCounts.pyro || 0) > 0) res.dmgBonus += 35;
      break;
    case "thundersoother":
      if ((elemCounts.electro || 0) > 0) res.dmgBonus += 35;
      break;
    default:
      break;
  }
  return res;
}

export function calcTalentLineHitDamage({
  memberState,
  line,
  slotKey = "skill",
  reactionMode = "none",
  teamContext = null,
  extraBuffs = {},
  enemyLv = 90,
  enemyResPct = 10,
  bossProfile = null,
}) {
  if (!memberState || !line?.terms?.length) {
    return { nonCritDmg: 0, critDmg: 0, avgDmg: 0, talentLv: 1, reactionLabel: "", moveElem: "physical", isImmune: false };
  }
  const ch = memberState.charData;
  const ctx = teamContext || synthesizeTeamContext({ members: [ch.id], gameData: null, userProfile: null });
  const s = memberState.stats || {};
  const eb = extraBuffs || {};

  const moveElem = resolveMoveElement({ charData: ch, slotKey, lineLabel: line.label || "", teamCtx: ctx });
  const moveCat = getMoveCategory(slotKey, line.label || "", ch.id);

  // Resolve exact Boss RES / Immunity for THIS move's element (overrides generic enemyResPct if bossProfile passed!)
  const targetRes = bossProfile?.resistances?.[moveElem] !== undefined ? bossProfile.resistances[moveElem] : enemyResPct;
  const isImmune = Boolean(bossProfile?.immune?.has(moveElem) || targetRes >= 999);
  if (isImmune) {
    return {
      nonCritDmg: 0,
      critDmg: 0,
      avgDmg: 0,
      talentLv: memberState.effectiveTalents?.[slotKey] || 8,
      formulaSummary: "IMMUNE (0 DMG)",
      reactionLabel: "",
      moveElem,
      isPhysLine: moveElem === "physical",
      isImmune: true,
    };
  }

  // Talent Lv (+ Childe +1 NA talent passive)
  const childeNaBonus = slotKey === "na" && (ctx.memberIds || []).includes("tartaglia") && ch.id !== "tartaglia" ? 1 : 0;
  const talentLv = Math.min(13, (memberState.effectiveTalents?.[slotKey] || 8) + childeNaBonus);

  const isCarry = (ch.roles || []).includes("main-dps") || (ctx.memberIds?.[0] === ch.id);
  const baseAtkTotal = memberState.baseBreakdown?.totalBaseAtk || 750;
  const charBaseAtk = memberState.baseBreakdown?.charBaseAtk || 280;
  const charBaseHp = memberState.baseBreakdown?.charBaseHp || 12000;
  const charBaseDef = memberState.baseBreakdown?.charBaseDef || 750;

  const wSelf = resolveWeaponSelfBonus({
    charData: ch,
    weaponData: memberState.weaponData,
    refinement: memberState.weaponRefinement,
    stats: s,
    slotKey,
    memberIds: ctx.memberIds || [],
  });
  const art4pc = resolveSelfArtifact4pcEffects({
    fourPcId: memberState.artSetSummary?.fourPieceSetId || "",
    moveElem,
    moveCat,
    charData: ch,
    stats: s,
    teamCtx: ctx,
  });

  // 1) Stat percentage modifiers before HP/DEF->ATK self-conversions
  let convPctHp = 0;
  let convPctAtk = 0;
  let convFlatAtk = 0;
  let convDmgBonus = 0;
  let convCritRate = 0;
  let convCritDmg = 0;
  let convDefIgnore = 0;
  let specialA1Multiplier = 1.0;

  if (ch.id === "yelan") {
    const uniqEls = Object.keys(ctx.elemCounts || {}).length;
    convPctHp += uniqEls >= 4 ? 30 : uniqEls === 3 ? 18 : uniqEls === 2 ? 12 : 6;
  } else if (ch.id === "furina") {
    if (memberState.constellation >= 2) convPctHp += 140;
  } else if (ch.id === "hu-tao") {
    convDmgBonus += 33; // A4 <50% HP Pyro DMG
  } else if (ch.id === "arataki-itto" && (slotKey === "na" || /kesagiri|saichimonji/i.test(line.label || ""))) {
    if (memberState.constellation >= 6 && /kesagiri/i.test(line.label || "")) convCritDmg += 70;
  } else if (ch.id === "raiden-shogun") {
    const erExcess = Math.max(0, (Number(s.er) || 100) + (ctx.bonusEr || 0) - 100);
    convDmgBonus += erExcess * 0.4;
    if (memberState.constellation >= 2 && slotKey === "burst") convDefIgnore += 60;
  } else if (ch.id === "mona") {
    convDmgBonus += Math.round(((Number(s.er) || 100) + (ctx.bonusEr || 0)) * 0.2);
  } else if (ch.id === "xiao" && moveCat === "plunge") {
    convDmgBonus += 95; // Bane of All Evil Burst Plunge/NA DMG Bonus
  } else if (ch.id === "neuvillette" && /equitable/i.test(line.label || "")) {
    const hasReactCount = ["pyro", "electro", "cryo", "dendro", "anemo", "geo"].filter((e) => (ctx.elemCounts?.[e] || 0) > 0).length;
    const stacks = Math.min(3, hasReactCount + (memberState.constellation >= 1 ? 1 : 0));
    specialA1Multiplier = stacks >= 3 ? 1.6 : stacks === 2 ? 1.25 : stacks === 1 ? 1.1 : 1.0;
  } else if (ch.id === "clorinde") {
    convCritRate += 20;
  }

  // Final Effective HP & DEF (includes Hydro Resonance, Gorou, Husk, Homa/Aqua/Redhorn +%)
  const addPctHp = ctx.pctHp + wSelf.pctHp + convPctHp + (eb.pctHp || 0);
  const addPctDef = ctx.pctDef + wSelf.pctDef + art4pc.pctDef + (eb.pctDef || 0);
  const effHp = (Number(s.hp) || 16000) + charBaseHp * (addPctHp / 100);
  const effDef = (Number(s.def) || 850) + charBaseDef * (addPctDef / 100);

  // 2) HP/DEF -> Flat ATK & HP -> Skill DMG% self-conversions (evaluated AFTER effHp/effDef!)
  if (wSelf.hpToAtkRatio > 0) {
    convFlatAtk += effHp * wSelf.hpToAtkRatio;
  }
  if (ch.id === "furina" && slotKey === "skill") {
    convDmgBonus += Math.min(28, (effHp / 1000) * 0.7);
  } else if (ch.id === "hu-tao") {
    const ratio = getTalentScaleRatio(memberState.effectiveTalents?.skill || 8, 0.0384, 0.0626, 0.0715);
    const maxCap = baseAtkTotal * 4.0;
    convFlatAtk += Math.min(maxCap, effHp * ratio);
  } else if (ch.id === "arataki-itto" && (slotKey === "na" || /kesagiri|saichimonji/i.test(line.label || ""))) {
    const ratio = getTalentScaleRatio(memberState.effectiveTalents?.burst || 8, 0.576, 1.0368, 1.224);
    convFlatAtk += effDef * ratio;
  } else if (ch.id === "noelle" && slotKey === "na") {
    const ratio = getTalentScaleRatio(memberState.effectiveTalents?.burst || 8, 0.4, 0.72, 0.85) + (memberState.constellation >= 6 ? 0.5 : 0);
    convFlatAtk += effDef * ratio;
  }

  // Final Effective ATK & EM
  const addPctAtk = ctx.pctAtk + (isCarry ? ctx.carryPctAtk : 0) + wSelf.pctAtk + art4pc.pctAtk + convPctAtk + (eb.pctAtk || 0);
  const addFlatAtk = ctx.flatAtk + (isCarry ? ctx.carryFlatAtk : ctx.carryFlatAtk * 0.2) + wSelf.extraFlatAtk + convFlatAtk + (eb.flatAtk || 0);

  const effAtk = (Number(s.atk) || 1400) + baseAtkTotal * (addPctAtk / 100) + addFlatAtk;
  const totalEm = (Number(s.em) || 0) + ctx.bonusEm + (isCarry ? ctx.carryBonusEm : 0) + art4pc.bonusEm + (eb.bonusEm || 0);

  // Additional scaling after final EM
  if (ch.id === "nahida" && slotKey === "skill") {
    const excessEm = Math.max(0, totalEm - 200);
    convDmgBonus += Math.min(80, excessEm * 0.1);
    convCritRate += Math.min(24, excessEm * 0.03);
  } else if (ch.id === "alhaitham" && (slotKey === "skill" || slotKey === "burst")) {
    convDmgBonus += Math.min(100, totalEm * 0.1);
  } else if (ch.id === "tighnari" && (moveCat === "ca" || slotKey === "burst")) {
    convDmgBonus += Math.min(60, totalEm * 0.06);
  } else if (ch.id === "yae-miko" && slotKey === "skill") {
    convDmgBonus += totalEm * 0.15;
  }

  let rawSkillDmg = 0;
  const pctLabels = [];
  for (const term of line.terms) {
    let lvRatio = Number(term.levels?.[String(talentLv)] ?? term.levels?.["9"] ?? term.levels?.["8"] ?? 0);
    // Add inherent scaling passives (Raiden Resolve, Arlecchino Masque BoL, Mualani Sharky Bite stacks)
    if (ch.id === "raiden-shogun" && slotKey === "burst") {
      const resolveStacks = memberState.constellation >= 1 ? 60 : 48;
      if (/musou no hitotachi/i.test(line.label || "")) lvRatio += resolveStacks * 0.066;
      else lvRatio += resolveStacks * 0.0124;
    } else if (ch.id === "arlecchino" && slotKey === "na") {
      lvRatio += 1.35 * getTalentScaleRatio(talentLv, 1.2, 2.38, 2.8); // ~135% avg Bond of Life Masque
    } else if (ch.id === "mualani" && /sharky.*bite/i.test(line.label || "")) {
      lvRatio *= 2.15; // 3 Momentum stacks Wave bonus
    }
    const statVal =
      term.stat === "hp" ? effHp : term.stat === "def" ? effDef : term.stat === "em" ? totalEm : effAtk;
    const hits = Number(term.hits) || 1;
    rawSkillDmg += statVal * lvRatio * hits * specialA1Multiplier;
    pctLabels.push(`${(lvRatio * 100).toFixed(1)}%${hits > 1 ? `×${hits}` : ""} ${term.stat.toUpperCase()}`);
  }

  // Cyno A4 & Weapon Flat DEF Additions (Redhorn Stonethresher, Cinnabar Spindle)
  let flatCharBonus = 0;
  if (ch.id === "cyno" && slotKey === "burst") {
    flatCharBonus += /bolt/i.test(line.label || "") ? totalEm * 2.5 : totalEm * 1.5;
  }
  if (wSelf.flatDefNaCaRatio > 0 && (moveCat === "na" || moveCat === "ca")) {
    flatCharBonus += effDef * wSelf.flatDefNaCaRatio;
  }
  if (wSelf.flatDefSkillRatio > 0 && moveCat === "skill") {
    flatCharBonus += effDef * wSelf.flatDefSkillRatio;
  }

  // External Team Flat DMG Additions (Xianyun Plunge, Yun Jin NA, Shenhe Cryo Quill, Song of Days Past)
  const flatMoveBonus =
    (moveCat === "plunge" ? ctx.flatMoveDmg.plunge : 0) +
    (moveCat === "na" ? ctx.flatMoveDmg.na : 0) +
    (ctx.flatDmgByElem[moveElem] || 0) +
    (ctx.flatDmgByElem.all || 0);

  // Additive Quicken (Aggravate / Spread) flat bonus
  let flatAdditiveBonus = 0;
  let quickenLabel = "";
  const lvReactBase = getLevelReactionMultiplier(memberState.level || 90);
  const transEmBonus = 1 + (5 * totalEm) / (totalEm + 1200) + ((ctx.reactionBonusPct.quicken || 0) + (memberState.artSetSummary?.fourPieceSetId === "thundering-fury" ? 20 : 0)) / 100;
  if (reactionMode === "aggravate" && moveElem === "electro") {
    flatAdditiveBonus = lvReactBase * 1.15 * transEmBonus;
    quickenLabel = "Aggravate";
  } else if (reactionMode === "spread" && moveElem === "dendro") {
    flatAdditiveBonus = lvReactBase * 1.25 * transEmBonus;
    quickenLabel = "Spread";
  }

  // Goblet, Ascension & 2-Piece Elemental/Move DMG Bonuses
  const gobletKeyNorm = normalizeMainStatKey(memberState.gobletStat, "");
  const isPhysLine = moveElem === "physical";
  const gobletMatch = isPhysLine
    ? gobletKeyNorm === "physical_dmg_" ? 58.3 : 0
    : gobletKeyNorm === `${moveElem}_dmg_` ? 46.6 : 0;

  const ascElemMatch = memberState.baseBreakdown?.ascKey === `${moveElem}_dmg_`
    ? Number(memberState.baseBreakdown.ascVal) || 0
    : 0;

  const twoPcBonuses = memberState.artSetSummary?.dmgBonuses || {};
  const twoPcMatch =
    (twoPcBonuses[`${moveElem}_dmg_`] || 0) +
    (moveCat === "skill" ? twoPcBonuses.skill_dmg_ || 0 : 0) +
    (moveCat === "burst" ? twoPcBonuses.burst_dmg_ || 0 : 0) +
    (moveCat === "plunge" ? twoPcBonuses.plunge_dmg_ || 0 : 0) +
    (moveCat === "na" || moveCat === "ca" ? twoPcBonuses.na_ca_dmg_ || 0 : 0);

  const weaponMoveDmg =
    wSelf.dmgBonusPct +
    (moveCat === "na" || moveCat === "ca" ? wSelf.dmgNaCaPct : 0) +
    (moveCat === "skill" ? wSelf.dmgSkillPct : 0) +
    (moveCat === "burst" ? wSelf.dmgBurstPct : 0) +
    (moveCat === "plunge" ? wSelf.dmgPlungePct : 0);

  const teamDmgBonus =
    ctx.dmgBonusPct +
    (ctx.dmgBonusByElem[moveElem] || 0) +
    (ctx.moveDmgBonus[moveCat] || 0) +
    (isCarry ? ctx.carryBonusDmgPct : 0);

  const totalDmgPct =
    gobletMatch + ascElemMatch + twoPcMatch + art4pc.dmgBonus + weaponMoveDmg + teamDmgBonus + convDmgBonus + (eb.dmgBonusPct || 0);
  const dmgMult = 1 + totalDmgPct / 100;

  const noCrit = ch.id === "sangonomiya-kokomi" || `${ch.overview || ""}`.toLowerCase().includes("cannot crit");
  const totalCr = (Number(s.critRate) || 5) + art4pc.critRate + wSelf.critRate + ctx.critRateBonus + convCritRate + (eb.critRateBonus || 0);
  const totalCd = (Number(s.critDmg) || 50) + (ctx.critDmgByElem[moveElem] || 0) + wSelf.critDmg + convCritDmg;
  const cr = noCrit ? 0 : Math.min(1, Math.max(0.05, totalCr / 100));
  const cd = noCrit ? 0 : Math.max(0.5, totalCd / 100);

  const defMult = calcEnemyDefMult(memberState.level, enemyLv, ctx.defShredPct + (eb.defShredPct || 0), convDefIgnore);
  const shredForElem = ctx.resShredByElem[moveElem] || 0;
  const resMult = calcResMultiplier(targetRes, shredForElem + (eb.resShredPct || 0));
  const amp = getAmplifyingReactionFactor(
    reactionMode,
    moveElem,
    totalEm,
    (ctx.reactionBonusPct.vapeMelt || 0) + art4pc.vapeMeltPct
  );

  const basePreMult = rawSkillDmg + flatCharBonus + flatMoveBonus + flatAdditiveBonus;
  const nonCritDmg = Math.round(basePreMult * dmgMult * defMult * resMult * amp.mult);
  const critDmg = Math.round(nonCritDmg * (1 + cd));
  const avgDmg = Math.round(nonCritDmg * (1 + cr * cd));

  return {
    nonCritDmg,
    critDmg,
    avgDmg,
    talentLv,
    formulaSummary: pctLabels.join(" + "),
    reactionLabel: amp.label || quickenLabel,
    moveElem,
    isPhysLine,
    isImmune: false,
  };
}

export function buildDefaultRotationForMember(charData, talentEntry, teamElemCounts = {}, teamContext = null, isSlotCarry = null) {
  const slots = talentEntry?.slots || {};
  const roles = charData?.roles || [];
  const isCarry = isSlotCarry !== null ? isSlotCarry : roles.includes("main-dps");
  const isSub = roles.includes("sub-dps");
  const charEl = charData?.element || "";
  const id = charData?.id || "";
  const linesOut = [];

  const hasXianyun = (teamContext?.memberIds || []).includes("xianyun");
  const isPlungeCarry = isCarry && (id === "xiao" || id === "gaming" || id === "varesa" || (hasXianyun && ["diluc", "hu-tao", "kamisato-ayaka", "navia", "bennett"].includes(id)));

  const canVape =
    (charEl === "pyro" && (teamElemCounts.hydro || 0) > 0) ||
    (charEl === "hydro" && isCarry && (teamElemCounts.pyro || 0) > 0);
  const canMelt =
    (charEl === "pyro" && (teamElemCounts.cryo || 0) > 0) ||
    (charEl === "cryo" && isCarry && (teamElemCounts.pyro || 0) > 0);
  const canQuicken =
    (charEl === "electro" && (teamElemCounts.dendro || 0) > 0) ||
    (charEl === "dendro" && (teamElemCounts.electro || 0) > 0);
  const defaultRx =
    canVape ? "vaporize" : canMelt ? "melt" : canQuicken ? (charEl === "electro" ? "aggravate" : "spread") : "none";

  for (const slotKey of ["na", "skill", "burst"]) {
    const slotLines = slots[slotKey]?.lines || [];
    for (let i = 0; i < slotLines.length; i++) {
      const ln = slotLines[i];
      const lbl = ln.label || "";
      let defaultHits = 0;

      if (slotKey === "na" && isCarry) {
        if (id === "mavuika" || id === "clorinde" || id === "skirk" || id === "kinich" || id === "mualani" || id === "raiden-shogun") {
          defaultHits = 0; // Main DPS hits live in their Skill or Burst stance
        } else if (id === "neuvillette") {
          if (/equitable judgment/i.test(lbl)) defaultHits = 24;
        } else if (/equitable judgment/i.test(lbl)) defaultHits = 24;
        else if (/kesagiri combo/i.test(lbl)) defaultHits = 8;
        else if (/kesagiri final/i.test(lbl)) defaultHits = 2;
        else if (isPlungeCarry && /low\/high plunge/i.test(lbl)) defaultHits = id === "xiao" ? 11 : 7;
        else if (/charged|frostflake|aimed.*full/i.test(lbl) && ["catalyst", "bow", "claymore", "polearm"].includes(charData.weaponType)) {
          if (["hu-tao", "ganyu", "lyney", "tighnari", "chasca", "yanfei", "nefer", "klee", "wanderer", "wriothesley"].includes(id) || i <= 5) {
            defaultHits = id === "hu-tao" ? 9 : id === "yanfei" ? 7 : id === "ganyu" || id === "lyney" ? 5 : 4;
          }
        } else if (!isPlungeCarry && id !== "hu-tao" && id !== "ganyu" && id !== "lyney" && /1-hit|2-hit|3-hit/i.test(lbl)) defaultHits = 5;
        else if (!isPlungeCarry && id !== "hu-tao" && id !== "ganyu" && id !== "lyney" && /4-hit/i.test(lbl)) defaultHits = 3;
      } else if (slotKey === "skill") {
        if (id === "mavuika" && isCarry) {
          if (/flamestrider charged attack cyclic/i.test(lbl)) defaultHits = 8;
          else if (/flamestrider charged attack final/i.test(lbl)) defaultHits = 1;
        } else if (id === "clorinde" && isCarry) {
          if (/swift hunt/i.test(lbl)) defaultHits = 16;
          else if (/impale the night/i.test(lbl)) defaultHits = 5;
        } else if (id === "skirk" && isCarry) {
          if (/1-hit|2-hit|3-hit/i.test(lbl)) defaultHits = 5;
          else if (/4-hit/i.test(lbl)) defaultHits = 3;
        } else if (id === "kinich" && isCarry) {
          if (/loop shot/i.test(lbl)) defaultHits = 10;
          else if (/scalespiker cannon/i.test(lbl)) defaultHits = 4;
        } else if (id === "mualani" && isCarry) {
          if (/sharky.*bite/i.test(lbl)) defaultHits = 3;
        } else if (id === "flins" && isCarry) {
          if (/northland spearstorm/i.test(lbl)) defaultHits = 4;
          else if (/1-hit|2-hit|3-hit/i.test(lbl)) defaultHits = 3;
        } else if (id === "alhaitham") {
          if (/3-mirror projection/i.test(lbl)) defaultHits = 6;
          else if (/rush attack/i.test(lbl)) defaultHits = 1;
        } else if (id === "furina") {
          if (/gentilhomme/i.test(lbl)) defaultHits = 5;
          else if (/chevalmarin/i.test(lbl)) defaultHits = 10;
          else if (/crabaletta/i.test(lbl)) defaultHits = 4;
        } else if (/oz|coordinated|turret|bloom|stele|mirror|projection|pulse|sesshou|tri-karma|lumidouce|lumi|ring of searing|tamoto/i.test(lbl)) {
          defaultHits = isCarry ? 6 : 8;
        } else if (i === 0) {
          defaultHits = isSub || !isCarry ? 2 : 1;
        }
      } else if (slotKey === "burst") {
        if (id === "xingqiu" && /sword rain/i.test(lbl)) defaultHits = 34;
        else if (id === "yelan" && /exquisite throw/i.test(lbl)) defaultHits = 12; // 12 waves × 3 dice in term.hits = 36 hits
        else if (id === "hu-tao" && /low hp skill dmg/i.test(lbl)) defaultHits = 1;
        else if (id === "hu-tao" && /^skill dmg$/i.test(lbl)) defaultHits = 0;
        else if (id === "varesa" && /volcano kablam/i.test(lbl)) defaultHits = 2;
        else if (id === "skirk" && /slash dmg/i.test(lbl)) defaultHits = /final/i.test(lbl) ? 1 : 4;
        else if (id === "flins" && (/lunar-charged/i.test(lbl) || /thunderous symphony/i.test(lbl))) {
          defaultHits = /final|symphony dmg/i.test(lbl) ? 2 : 3;
        } else if (id === "raiden-shogun") {
          if (/musou no hitotachi/i.test(lbl)) defaultHits = 1;
          else if (/1-hit|2-hit|3-hit/i.test(lbl)) defaultHits = 4;
          else if (/charged attack/i.test(lbl)) defaultHits = 3;
        } else if (/pyronado|lightning|coordinated|single-instance|bolt|dot|sword rain|water ball|wave|fiery|collapse|ooyoroi|spiritvein|dragon breath/i.test(lbl)) {
          defaultHits = 10;
        } else if (i === 0) {
          defaultHits = 1;
        } else if (isCarry && /1-hit|2-hit|3-hit|slashing|additional/i.test(lbl)) {
          defaultHits = 5;
        }
      }

      const moveElem = resolveMoveElement({ charData, slotKey, lineLabel: lbl, teamCtx: teamContext });
      const canReactMove = moveElem !== "physical";

      linesOut.push({
        key: `${slotKey}:${ln.id || i}`,
        slotKey,
        line: ln,
        hits: defaultHits,
        reactionMode:
          defaultHits <= 0 || !canReactMove
            ? "none"
            : slotKey !== "na"
            ? (id === "hu-tao" || id === "xingqiu" || id === "yelan" || id === "furina" || id === "mavuika"
                ? defaultRx
                : "none")
            : /1-hit|4-hit|charged|equitable|frostflake|kesagiri|plunge|flamestrider|impale|sharky|scalespiker/i.test(lbl) ||
              defaultRx === "aggravate" ||
              defaultRx === "spread"
            ? defaultRx
            : "none",
      });
    }
  }

  return linesOut;
}

function computeMemberTransformativeReactions({ memberState, isCarry, teamCtx, bossProfile, baseResPct, extraBuffs = {} }) {
  const chEl = (memberState.charData?.element || "").toLowerCase();
  const id = memberState.characterId;
  const s = memberState.stats || {};
  const totEm = (Number(s.em) || 0) + teamCtx.bonusEm + (isCarry ? teamCtx.carryBonusEm : 0) + (extraBuffs.bonusEm || 0);
  const emScale = (16 * totEm) / (totEm + 2000);
  const lvBase = getLevelReactionMultiplier(memberState.level || 90);
  const fourPc = memberState.artSetSummary?.fourPieceSetId || "";
  const elemCounts = teamCtx.elemCounts || {};

  const hasPyro = (elemCounts.pyro || 0) > 0;
  const hasHydro = (elemCounts.hydro || 0) > 0;
  const hasElectro = (elemCounts.electro || 0) > 0;
  const hasCryo = (elemCounts.cryo || 0) > 0;
  const hasDendro = (elemCounts.dendro || 0) > 0;

  let dmg = 0;
  const tags = [];

  const getResMultFor = (dmgElem) => {
    const base = bossProfile?.resistances?.[dmgElem] !== undefined ? bossProfile.resistances[dmgElem] : baseResPct;
    if (bossProfile?.immune?.has(dmgElem) || base >= 999) return 0;
    return calcResMultiplier(base, (teamCtx.resShredByElem[dmgElem] || 0) + (extraBuffs.resShredPct || 0));
  };

  // Anemo Swirl (only PECH elements present)
  if (chEl === "anemo" && teamCtx.pechInTeam?.length > 0) {
    const vvBonus = fourPc === "viridescent-venerer" ? 60 : 0;
    const swirlEl = teamCtx.pechInTeam[0];
    const resM = getResMultFor(swirlEl);
    if (resM > 0) {
      const procs = isCarry ? 12 : 6;
      const hitDmg = lvBase * 0.6 * (1 + emScale + (vvBonus + (teamCtx.reactionBonusPct.swirl || 0)) / 100) * resM;
      dmg += Math.round(hitDmg * procs);
      tags.push(`${procs}× Swirl`);
    }
  }

  // Hyperbloom (Electro trigger on Hydro + Dendro team)
  if (chEl === "electro" && hasHydro && hasDendro && (totEm >= 240 || ["kuki-shinobu", "raiden-shogun", "ineffa", "flins", "fischl", "mitya"].includes(id))) {
    const resM = getResMultFor("dendro");
    if (resM > 0) {
      const setB = fourPc === "flower-of-paradise-lost" || fourPc === "thundering-fury" ? 40 : 0;
      const bonus = (setB + (teamCtx.reactionBonusPct.hyperbloom || 0)) / 100;
      const procs = id === "kuki-shinobu" || id === "raiden-shogun" ? ((elemCounts.hydro || 0) >= 2 ? 18 : 14) : 8;
      dmg += Math.round(lvBase * 3.0 * (1 + emScale + bonus) * resM * procs);
      tags.push(`${procs}× Hyperbloom`);
    }
  } else if (chEl === "pyro" && hasHydro && hasDendro && (totEm >= 240 || id === "thoma" || id === "dehya")) {
    // Burgeon
    const resM = getResMultFor("dendro");
    if (resM > 0) {
      const setB = fourPc === "flower-of-paradise-lost" || fourPc === "crimson-witch-of-flames" ? 40 : 0;
      const procs = 12;
      dmg += Math.round(lvBase * 3.0 * (1 + emScale + (setB + (teamCtx.reactionBonusPct.burgeon || 0)) / 100) * resM * procs);
      tags.push(`${procs}× Burgeon`);
    }
  } else if (hasHydro && hasDendro && !hasElectro && !hasPyro && (chEl === "hydro" || chEl === "dendro") && (id === "nilou" || isCarry || id === "sangonomiya-kokomi")) {
    // Nilou Bountiful Bloom (or standard Bloom)
    const resM = getResMultFor("dendro");
    if (resM > 0) {
      const procs = id === "sangonomiya-kokomi" ? 12 : id === "nilou" || teamCtx.nilouBountifulBonusPct > 0 ? 8 : 4;
      const setB = fourPc === "flower-of-paradise-lost" ? 40 : 0;
      const lunarMult = (teamCtx.reactionBonusPct.lunar || 0) > 0 ? 1.15 : 1;
      const bonus = (setB + (teamCtx.reactionBonusPct.bloom || 0) + (teamCtx.nilouBountifulBonusPct || 0)) / 100;
      dmg += Math.round(lvBase * 2.0 * (1 + emScale + bonus) * resM * procs * lunarMult);
      tags.push(teamCtx.nilouBountifulBonusPct > 0 ? `${procs}× Bountiful Bloom` : `${procs}× Bloom`);
    }
  }

  // Overloaded in Pyro+Electro (especially Chevreuse teams)
  if ((chEl === "pyro" || chEl === "electro") && hasPyro && hasElectro && teamCtx.chevreuseValid) {
    const resM = getResMultFor("pyro");
    if (resM > 0 && isCarry) {
      const setB = fourPc === "crimson-witch-of-flames" || fourPc === "thundering-fury" ? 40 : 0;
      dmg += Math.round(lvBase * 2.75 * (1 + emScale + setB / 100) * resM * 5);
      tags.push("5× Overloaded");
    }
  }

  // Electro-Charged / Lunar-Charged
  if ((chEl === "electro" || chEl === "hydro") && hasElectro && hasHydro && !hasDendro && (totEm >= 160 || ["flins", "ineffa", "ororon", "fischl", "columbina"].includes(id))) {
    const resM = getResMultFor("electro");
    if (resM > 0) {
      const isLunarEc = (teamCtx.reactionBonusPct.lunar || 0) > 0;
      const procs = isLunarEc ? 8 : 6;
      const cr = isLunarEc ? Math.min(1, (Number(s.critRate) || 50) / 100) : 0;
      const cd = isLunarEc ? Math.max(0.5, (Number(s.critDmg) || 100) / 100) : 0;
      const lunarCrit = isLunarEc ? 1 + cr * cd : 1;
      dmg += Math.round(lvBase * 2.0 * (1 + emScale + (teamCtx.reactionBonusPct.electroCharged || 0) / 100) * resM * procs * lunarCrit);
      tags.push(isLunarEc ? `${procs}× Lunar-Charged` : `${procs}× Electro-Charged`);
    }
  }

  // Burning tick damage for Emilie / Kinich Burning teams
  if (chEl === "pyro" && hasPyro && hasDendro && !hasHydro && (memberState.charData?.roles || []).includes("sub-dps")) {
    const resM = getResMultFor("pyro");
    if (resM > 0) {
      dmg += Math.round(lvBase * 0.25 * (1 + emScale) * resM * 14);
      tags.push("14× Burning");
    }
  }

  return { dmg, label: tags.join(" · ") };
}

export function computeTrueTeamDamage({
  slots = [], // [{ characterId, overrideConfig, customHits: { [lineKey]: n }, customReactions: { [lineKey]: mode } }]
  gameData,
  userProfile,
  enemyLv = 100,
  bossId = "",
  bossPhase = "normal",
  baseResPct = 10,
  durationSec = 20,
  extraBuffs = {},
}) {
  const validSlots = slots.filter((s) => s?.characterId && gameData?.characters?.[s.characterId]);
  const memberIds = validSlots.map((s) => s.characterId);
  const bossObj = bossId ? gameData?.bosses?.[bossId] || null : null;
  const bossProfile = resolveBossTargetProfile(bossObj, baseResPct, bossPhase);

  const memberStates = validSlots.map((s) =>
    resolveSandboxMemberState({
      characterId: s.characterId,
      gameData,
      userProfile,
      overrideConfig: s.overrideConfig,
      teamSize: validSlots.length,
    })
  );

  // Build synthetic profile overlay with resolved slot configs
  const overlayProfile = {
    ...userProfile,
    ownedCharacters: { ...(userProfile?.ownedCharacters || {}) },
  };
  for (const st of memberStates) {
    if (!st) continue;
    overlayProfile.ownedCharacters[st.characterId] = {
      ...(overlayProfile.ownedCharacters[st.characterId] || {}),
      owned: true,
      weaponId: st.weaponId,
      artifactSetId: st.artifactSetId,
      artifactSet2Id: st.artifactSet2Id,
      stats: st.stats,
      constellation: st.constellation,
      level: st.level,
      talents: st.talents,
    };
  }

  const teamCtx = synthesizeTeamContext({
    members: memberIds,
    memberStates,
    gameData,
    userProfile: overlayProfile,
    encounter: null,
    bossProfile,
  });

  const activeBuffs = [...teamCtx.activeBuffs];
  if (extraBuffs?.ttds) {
    teamCtx.carryPctAtk += 48;
    activeBuffs.push("Manual Buff: TTDS (+48% Active ATK)");
  }
  if (extraBuffs?.abyssCard) {
    teamCtx.critRateBonus += 8;
    teamCtx.dmgBonusPct += 20;
    activeBuffs.push("Manual Buff: Abyss Card (+8% CR / +20% DMG)");
  }
  if (bossProfile.selfAura === "hydro") {
    activeBuffs.push("Boss Self-Aura: Permanent Hydro (Pyro Auto-Vapes)");
  } else if (bossProfile.selfAura === "electro") {
    activeBuffs.push("Boss Self-Aura: Permanent Electro");
  }

  const dur = Math.max(10, Math.min(40, Number(durationSec) || 20));
  const memberResults = [];
  let totalTeamDamage = 0;

  for (let idx = 0; idx < validSlots.length; idx++) {
    const slotSpec = validSlots[idx];
    const state = memberStates[idx];
    if (!state) continue;

    const tEntry = gameData?.talentMultipliers?.[state.characterId];
    const effectiveCounts = { ...teamCtx.elemCounts };
    if (bossProfile.selfAura) {
      effectiveCounts[bossProfile.selfAura] = Math.max(1, effectiveCounts[bossProfile.selfAura] || 0);
    }

    const isCarry =
      idx === 0 ||
      ((state.charData.roles || []).includes("main-dps") && !validSlots.some((s, si) => si < idx && (gameData?.characters?.[s.characterId]?.roles || []).includes("main-dps")));
    const rotLines = buildDefaultRotationForMember(state.charData, tEntry, effectiveCounts, teamCtx, isCarry);

    let memberTotalDmg = 0;
    let memberImmuneBlocked = bossProfile.immune.has((state.charData.element || "").toLowerCase());
    const lineBreakdown = [];

    for (const rl of rotLines) {
      const hits =
        slotSpec.customHits?.[rl.key] !== undefined ? Math.max(0, Number(slotSpec.customHits[rl.key]) || 0) : rl.hits;
      const rxMode = slotSpec.customReactions?.[rl.key] ?? rl.reactionMode;
      const dmg = calcTalentLineHitDamage({
        memberState: state,
        line: rl.line,
        slotKey: rl.slotKey,
        reactionMode: rxMode,
        teamContext: teamCtx,
        extraBuffs,
        enemyLv,
        enemyResPct: baseResPct,
        bossProfile,
      });
      const subTotal = dmg.avgDmg * hits;
      memberTotalDmg += subTotal;
      lineBreakdown.push({
        key: rl.key,
        slotKey: rl.slotKey,
        label: rl.line.label,
        hits,
        reactionMode: rxMode,
        ...dmg,
        rotationSubtotal: subTotal,
      });
    }

    const trans = computeMemberTransformativeReactions({
      memberState: state,
      isCarry,
      teamCtx,
      bossProfile,
      baseResPct,
      extraBuffs,
    });
    memberTotalDmg += trans.dmg;
    const adjustedMemberDmg = Math.round(memberTotalDmg * (teamCtx.rotationMult || 1));
    totalTeamDamage += adjustedMemberDmg;

    memberResults.push({
      characterId: state.characterId,
      state,
      memberTotalDmg: adjustedMemberDmg,
      memberDps: Math.round(adjustedMemberDmg / dur),
      transformativeDmg: trans.dmg,
      transformativeLabel: trans.label,
      directImmune: memberImmuneBlocked,
      isImmune: memberImmuneBlocked,
      totalBlocked: adjustedMemberDmg === 0,
      lineBreakdown,
      erInfo: estimateTeamErRequirement({
        charData: state.charData,
        members: memberIds,
        gameData,
        userProfile: overlayProfile,
        isZeroEnergyMode: Number(enemyLv) >= 105,
        teamCtx,
      }),
    });
  }

  for (const mr of memberResults) {
    mr.sharePct = totalTeamDamage > 0 ? Math.round((mr.memberTotalDmg / totalTeamDamage) * 1000) / 10 : 0;
  }

  const netResByElem = {};
  const shredByElem = {};
  for (const el of [...ALL_ELEMENTS, "physical"]) {
    const base = bossProfile?.resistances?.[el] !== undefined ? bossProfile.resistances[el] : baseResPct;
    const shred = (teamCtx.resShredByElem?.[el] || 0) + (extraBuffs?.resShredPct || 0);
    shredByElem[el] = Math.round(shred * 10) / 10;
    netResByElem[el] = bossProfile?.immune?.has(el) || base >= 999 ? 9999 : Math.round((base - shred) * 10) / 10;
  }

  return {
    totalTeamDamage: Math.round(totalTeamDamage),
    teamDps: Math.round(totalTeamDamage / dur),
    durationSec: dur,
    enemyLv,
    bossProfile,
    bossName: bossObj?.name || "Standard Abyss / Custom Enemy",
    activeBuffs: [...new Set(activeBuffs)],
    buffDetails: teamCtx.buffDetails,
    elemCounts: teamCtx.elemCounts,
    resShredByElem: shredByElem,
    netResByElem,
    members: memberResults,
    hasMultipliers: Object.keys(gameData?.talentMultipliers || {}).length > 0,
  };
}
