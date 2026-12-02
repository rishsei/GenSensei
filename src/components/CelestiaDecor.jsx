import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight } from "lucide-react";
import celestiaBg from "../assets/celestia-bg.jpg";
import themeLiyue from "../assets/theme-liyue.jpg";
import themeInazuma from "../assets/theme-inazuma.jpg";
import themeFontaine from "../assets/theme-fontaine.jpg";
import celestiaEmblem from "../assets/celestia-emblem.png";
import celestiaSticker from "../assets/sticker-celestia.png";

export { celestiaEmblem, celestiaSticker };

export const CELESTIA_THEMES = [
  {
    id: "liyue",
    label: "Liyue",
    fullName: "Liyue Lanterns",
    image: themeLiyue,
    swatch: "linear-gradient(135deg, #0d9488 0%, #f59e0b 100%)",
  },
  {
    id: "fontaine",
    label: "Fontaine",
    fullName: "Fontaine Waters",
    image: themeFontaine,
    swatch: "linear-gradient(135deg, #0284c7 0%, #fbbf24 100%)",
  },
  {
    id: "inazuma",
    label: "Inazuma",
    fullName: "Narukami Sakura",
    image: themeInazuma,
    swatch: "linear-gradient(135deg, #7e22ce 0%, #f472b6 100%)",
  },
  {
    id: "celestia",
    label: "Celestia",
    fullName: "Celestia Sanctum",
    image: celestiaBg,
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
        <img src={celestiaSticker} alt="GenShensei Astral Guide" className="companion-sticker-img" />
      </div>
      {message && <div className="companion-bubble">{message}</div>}
    </div>
  );
}

function readCollapseStore() {
  try {
    return JSON.parse(
      localStorage.getItem("genshensei_collapsed_map") ||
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
          localStorage.setItem("genshensei_collapsed_map", JSON.stringify(store));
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
        localStorage.setItem("genshensei_collapsed_map", JSON.stringify(store));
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
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flexShrink: 0 }}>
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

export function CharSplashBackdrop({ character }) {
  const src = character?.splashUrl || character?.game8IconUrl;
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      aria-hidden="true"
      className="char-card-splash-bg"
      onError={(e) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}
