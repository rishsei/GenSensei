import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight } from "lucide-react";
import celestiaEmblem from "../assets/celestia-emblem.png";
import celestiaSticker from "../assets/sticker-celestia.png";

export { celestiaEmblem, celestiaSticker };

export const CELESTIA_THEMES = [
  {
    id: "mondstadt",
    label: "Mondstadt",
    fullName: "Mondstadt — City of Freedom",
    image: "/images/regions/mondstadt.webp",
    swatch: "linear-gradient(135deg, #2dd4bf 0%, #6ee7b7 100%)",
  },
  {
    id: "liyue",
    label: "Liyue",
    fullName: "Liyue — Harbor of Stone",
    image: "/images/regions/liyue.webp",
    swatch: "linear-gradient(135deg, #0d9488 0%, #f59e0b 100%)",
  },
  {
    id: "inazuma",
    label: "Inazuma",
    fullName: "Inazuma — Narukami Sakura",
    image: "/images/regions/inazuma.webp",
    swatch: "linear-gradient(135deg, #7e22ce 0%, #f472b6 100%)",
  },
  {
    id: "sumeru",
    label: "Sumeru",
    fullName: "Sumeru — Land of Wisdom",
    image: "/images/regions/sumeru.webp",
    swatch: "linear-gradient(135deg, #16a34a 0%, #a3e635 100%)",
  },
  {
    id: "fontaine",
    label: "Fontaine",
    fullName: "Fontaine — Court of Waters",
    image: "/images/regions/fontaine.webp",
    swatch: "linear-gradient(135deg, #0284c7 0%, #fbbf24 100%)",
  },
  {
    id: "natlan",
    label: "Natlan",
    fullName: "Natlan — Stadium of Sacred Flame",
    image: "/images/regions/natlan.webp",
    swatch: "linear-gradient(135deg, #ea580c 0%, #facc15 100%)",
  },
  {
    id: "nod-krai",
    label: "Nod-Krai",
    fullName: "Nod-Krai — Northern Frontier",
    image: "/images/regions/nod-krai.webp",
    swatch: "linear-gradient(135deg, #4f46e5 0%, #38bdf8 100%)",
  },
  {
    id: "snezhnaya",
    label: "Snezhnaya",
    fullName: "Snezhnaya — Frozen Heartland",
    image: "/images/regions/snezhnaya.webp",
    swatch: "linear-gradient(135deg, #60a5fa 0%, #e0f2fe 100%)",
  },
  {
    id: "dragonspine",
    label: "Dragonspine",
    fullName: "Dragonspine — Frostbound Peak",
    image: "/images/regions/dragonspine.webp",
    swatch: "linear-gradient(135deg, #38bdf8 0%, #bae6fd 100%)",
  },
  {
    id: "chasm",
    label: "The Chasm",
    fullName: "The Chasm — Cinnabar Cliffs",
    image: "/images/regions/chasm.webp",
    swatch: "linear-gradient(135deg, #b45309 0%, #fb923c 100%)",
  },
  {
    id: "enkanomiya",
    label: "Enkanomiya",
    fullName: "Enkanomiya — Dainichi Mikoshi",
    image: "/images/regions/enkanomiya.webp",
    swatch: "linear-gradient(135deg, #312e81 0%, #7dd3fc 100%)",
  },
  {
    id: "celestia",
    label: "Celestia",
    fullName: "Celestia — Floating Citadel",
    image: "/images/regions/celestia.webp",
    swatch: "linear-gradient(135deg, #1d356b 0%, #e6b86a 100%)",
  },
];

const VALID_ELEMENTS = new Set(["pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro"]);
const VALID_WEAPONS = new Set(["sword", "claymore", "polearm", "bow", "catalyst"]);

export function normalizeElement(element) {
  const clean = String(element || "").trim().toLowerCase();
  return VALID_ELEMENTS.has(clean) ? clean : "";
}

export function normalizeWeaponType(weaponType) {
  const clean = String(weaponType || "").trim().toLowerCase();
  return VALID_WEAPONS.has(clean) ? clean : "";
}

const STARLIGHT_MOTES = [
  { left: "8%", top: "16%", delay: "0s", dur: "9s", size: 3.5 },
  { left: "18%", top: "74%", delay: "1.4s", dur: "11s", size: 3 },
  { left: "27%", top: "32%", delay: "2.8s", dur: "13s", size: 4 },
  { left: "38%", top: "82%", delay: "0.9s", dur: "10s", size: 2.5 },
  { left: "49%", top: "14%", delay: "3.2s", dur: "12s", size: 3.5 },
  { left: "58%", top: "61%", delay: "1.8s", dur: "9.5s", size: 3 },
  { left: "69%", top: "24%", delay: "4.1s", dur: "14s", size: 4 },
  { left: "77%", top: "76%", delay: "2.2s", dur: "10.5s", size: 3 },
  { left: "85%", top: "19%", delay: "0.5s", dur: "11.5s", size: 4.5 },
  { left: "92%", top: "48%", delay: "3.6s", dur: "12.5s", size: 3.5 },
  { left: "14%", top: "51%", delay: "5.1s", dur: "13s", size: 2.5 },
  { left: "63%", top: "88%", delay: "4.6s", dur: "11s", size: 3.5 }
];

export function CelestiaBackdrop({ themeId = "liyue" }) {
  const active = CELESTIA_THEMES.find((t) => t.id === themeId) || CELESTIA_THEMES[0];

  return (
    <div className="celestia-backdrop" aria-hidden="true">
      <div
        className="celestia-backdrop-art"
        style={{ backgroundImage: `url(${active.image})` }}
      />
      <div className="celestia-backdrop-vignette" />
      <svg
        className="celestia-astrolabe-orbit"
        viewBox="0 0 600 600"
        fill="none"
      >
        <g className="orbit-ring-slow">
          <circle cx="300" cy="300" r="275" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="6 10" />
          <circle cx="300" cy="300" r="230" stroke="currentColor" strokeOpacity="0.12" strokeWidth="1" />
          <polygon
            points="300,34 328,272 566,300 328,328 300,566 272,328 34,300 272,272"
            stroke="currentColor"
            strokeOpacity="0.11"
            strokeWidth="1"
          />
        </g>
        <g className="orbit-ring-reverse">
          <circle cx="300" cy="300" r="180" stroke="currentColor" strokeOpacity="0.17" strokeWidth="1" strokeDasharray="2 12" />
          <circle cx="300" cy="300" r="126" stroke="currentColor" strokeOpacity="0.13" strokeWidth="0.9" />
          <circle cx="300" cy="120" r="3" fill="currentColor" fillOpacity="0.45" />
          <circle cx="480" cy="300" r="3" fill="currentColor" fillOpacity="0.45" />
          <circle cx="300" cy="480" r="3" fill="currentColor" fillOpacity="0.45" />
          <circle cx="120" cy="300" r="3" fill="currentColor" fillOpacity="0.45" />
        </g>
      </svg>
      <div className="celestia-starfield">
        {STARLIGHT_MOTES.map((mote, i) => (
          <span
            key={i}
            className="celestia-mote"
            style={{
              left: mote.left,
              top: mote.top,
              width: `${mote.size}px`,
              height: `${mote.size}px`,
              animationDelay: mote.delay,
              animationDuration: mote.dur
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function ElementIcon({ element, size = 16, className = "" }) {
  const norm = normalizeElement(element);
  if (!norm) return null;
  return (
    <img
      src={`/images/elements/${norm}.svg`}
      alt={element}
      width={size}
      height={size}
      className={`genshin-element-icon el-tint-${norm} ${className}`.trim()}
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}

export function WeaponTypeIcon({ weaponType, size = 16, className = "" }) {
  const norm = normalizeWeaponType(weaponType);
  if (!norm) return null;
  return (
    <img
      src={`/images/weapon_types/${norm}.webp`}
      alt={weaponType}
      width={size}
      height={size}
      className={`genshin-weapon-type-icon ${className}`.trim()}
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}

export function ScoreRing({ value, max = 100, size = 46, stroke = 3.5, suffix = "%", color }) {
  const numeric = Math.max(0, Math.min(max, Number(value) || 0));
  const pct = max > 0 ? (numeric / max) * 100 : 0;
  const r = 19;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  const ringColor = color || (pct >= 76 ? "var(--green)" : pct >= 48 ? "var(--gold)" : "var(--amber)");

  return (
    <div
      className="celestia-score-ring"
      style={{ width: size, height: size }}
      title={`${Math.round(numeric)}${suffix}`}
    >
      <svg viewBox="0 0 46 46" className="celestia-score-svg">
        <circle
          cx="23"
          cy="23"
          r={r}
          fill="var(--ring-track-fill)"
          stroke="var(--ring-track-stroke)"
          strokeWidth={stroke}
        />
        <circle
          cx="23"
          cy="23"
          r={r}
          fill="none"
          stroke={ringColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{
            transform: "rotate(-90deg)",
            transformOrigin: "23px 23px",
          }}
        />
      </svg>
      <span className="celestia-score-text" style={{ color: ringColor }}>
        {Math.round(numeric)}
        {suffix && <small>{suffix}</small>}
      </span>
    </div>
  );
}

export function CelestiaDivider({ label }) {
  return (
    <div className="celestia-divider" role="separator">
      <span className="divider-line" />
      <span className="divider-gem" aria-hidden="true">✦</span>
      {label && <span className="divider-label">{label}</span>}
      {label && <span className="divider-gem" aria-hidden="true">✦</span>}
      <span className="divider-line" />
    </div>
  );
}

export function CompanionSticker({ message, mood = "cheer", compact = false }) {
  return (
    <div className={`celestia-companion ${compact ? "compact" : ""} mood-${mood}`}>
      <div className="companion-sticker-wrap">
        <img src={celestiaSticker} alt="GenSensei Astral Guide" className="companion-sticker-img" />
      </div>
      {message && <div className="companion-bubble">{message}</div>}
    </div>
  );
}

function readCollapseStore() {
  try {
    return JSON.parse(
      localStorage.getItem("gensensei_collapsed_map") ||
      localStorage.getItem("celestia_collapsed_map") ||
      "{}"
    );
  } catch {
    return {};
  }
}

export function broadcastGroupCollapse(group, open) {
  window.dispatchEvent(new CustomEvent("celestia-sections-toggle", { detail: { group, open } }));
}

export function CollapsibleCard({
  id,
  group = "default",
  title,
  subtitle,
  icon = null,
  badge = null,
  headerRight = null,
  defaultOpen = true,
  className = "",
  style = undefined,
  children,
}) {
  const [open, setOpen] = useState(() => {
    if (!id) return defaultOpen;
    const store = readCollapseStore();
    return typeof store[id] === "boolean" ? store[id] : defaultOpen;
  });

  useEffect(() => {
    const handler = (ev) => {
      if (!ev?.detail || ev.detail.group !== group) return;
      const next = Boolean(ev.detail.open);
      setOpen(next);
      if (id) {
        const store = readCollapseStore();
        store[id] = next;
        try {
          localStorage.setItem("gensensei_collapsed_map", JSON.stringify(store));
        } catch {
          // Ignore storage errors
        }
      }
    };
    window.addEventListener("celestia-sections-toggle", handler);
    return () => window.removeEventListener("celestia-sections-toggle", handler);
  }, [group, id]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (id) {
      const store = readCollapseStore();
      store[id] = next;
      try {
        localStorage.setItem("gensensei_collapsed_map", JSON.stringify(store));
      } catch {
        // Ignore storage errors
      }
    }
  };

  return (
    <div className={`card collapsible-card ${open ? "is-open" : "is-collapsed"} ${className}`.trim()} style={style}>
      <div className="collapsible-header">
        <div className="collapsible-title-wrap" onClick={toggle} style={{ cursor: "pointer" }}>
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {icon}
            <span>{title}</span>
          </h3>
          {subtitle && (
            <p className="muted" style={{ margin: "3px 0 0", fontSize: 12 }}>
              {subtitle}
            </p>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", maxWidth: "100%", minWidth: 0 }}>
          {badge}
          {headerRight}
          <button
            type="button"
            className="btn btn-sm collapse-toggle-btn"
            onClick={toggle}
            aria-expanded={open}
            title={open ? "Collapse section" : "Expand section"}
          >
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span>{open ? "Collapse" : "Expand"}</span>
          </button>
        </div>
      </div>
      {open && <div className="collapsible-body">{children}</div>}
    </div>
  );
}

export function ModalPortal({ children }) {
  if (typeof document === "undefined") return children;
  return createPortal(children, document.body);
}

export function StarRating({ value = 0, max = 5, size = 13, showValue = true, suffix = "/5" }) {
  const clamped = Math.max(0, Math.min(max, Number(value) || 0));
  const pct = Math.max(0, Math.min(100, (clamped / max) * 100));
  const tierColor =
    clamped >= 4.5
      ? "var(--gold)"
      : clamped >= 4.0
      ? "var(--green)"
      : clamped >= 3.0
      ? "var(--blue)"
      : "var(--amber)";

  return (
    <span
      className="num"
      style={{ display: "inline-flex", alignItems: "center", gap: 5, verticalAlign: "middle" }}
      title={`${clamped.toFixed(1)} out of ${max} stars`}
    >
      <span
        aria-hidden="true"
        style={{
          position: "relative",
          display: "inline-block",
          fontSize: size,
          lineHeight: 1,
          letterSpacing: 1,
          color: "rgba(148, 163, 184, 0.35)",
          userSelect: "none",
        }}
      >
        <span>★★★★★</span>
        <span
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: `${pct}%`,
            overflow: "hidden",
            whiteSpace: "nowrap",
            color: tierColor,
          }}
        >
          ★★★★★
        </span>
      </span>
      {showValue && (
        <strong style={{ fontSize: Math.max(11, size - 1), color: tierColor }}>
          {clamped.toFixed(1)}
          {suffix && <span style={{ fontWeight: 500, opacity: 0.78 }}>{suffix}</span>}
        </strong>
      )}
    </span>
  );
}

export function CharSplashBackdrop({ character }) {
  const src = character?.cardSplashUrl || character?.splashUrl || character?.game8IconUrl;
  const imgRef = useRef(null);
  const [shouldLoad, setShouldLoad] = useState(
    () => typeof window === "undefined" || typeof IntersectionObserver === "undefined"
  );

  useEffect(() => {
    if (shouldLoad) return;
    const node = imgRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "140px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLoad]);

  if (!src) return null;
  return (
    <img
      ref={imgRef}
      src={shouldLoad ? src : undefined}
      alt=""
      loading="lazy"
      decoding="async"
      fetchPriority="low"
      aria-hidden="true"
      className="char-card-splash-bg"
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}

/**
 * Number input that retains an un-coerced draft string while focused so clearing
 * (e.g. "0" -> "" -> "15") never flashes a leading "015" prefix.
 */
export function EditableNumInput({
  value,
  onCommit,
  min = -Infinity,
  max = Infinity,
  fallback = 0,
  emptyCommit = undefined,
  step,
  style,
  className = "input",
  ariaLabel,
  disabled = false,
}) {
  const [draft, setDraft] = useState(null);
  const clamp = (raw) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  return (
    <input
      className={className}
      type="number"
      step={step}
      min={Number.isFinite(min) ? min : undefined}
      max={Number.isFinite(max) ? max : undefined}
      aria-label={ariaLabel}
      disabled={disabled}
      style={style}
      value={draft !== null ? draft : String(value ?? fallback)}
      onFocus={() => {
        setDraft(String(value ?? fallback));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === "" || raw.trim() === "-") {
          if (emptyCommit !== undefined) onCommit(emptyCommit);
          return;
        }
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          onCommit(Math.min(max, Math.max(min, parsed)));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (draft === null) return;
        if (draft.trim() === "" || draft.trim() === "-") {
          onCommit(clamp(fallback));
        } else {
          onCommit(clamp(draft));
        }
        setDraft(null);
      }}
    />
  );
}
