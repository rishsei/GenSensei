import React, { useState } from "react";
import {
  HelpCircle,
  RefreshCw,
  Upload,
  ExternalLink,
  Heart,
  Swords,
  Flame,
  Share2,
  Shield,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  BookOpen,
  Copy,
  Check,
  Smartphone,
  X,
} from "lucide-react";
import { ModalPortal, CompanionSticker } from "./CelestiaDecor.jsx";

const GOOD_EXPORTER_URL = "https://chromewebstore.google.com/detail/genshin-good-exporter/pfnmohecpdblhkbhioocgpldafafnpgc";
const HOYOLAB_CHRONICLES_URL = "https://act.hoyolab.com/app/community-game-records-sea/index.html?gid=2#/ys";
export const DONATE_UPI_ID = "rishsei@ybl";
const DONATE_UPI_URI = `upi://pay?pa=${encodeURIComponent(DONATE_UPI_ID)}&pn=GenSensei&cu=INR`;

export function DonateModal({ onClose }) {
  const [copied, setCopied] = useState(false);

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(DONATE_UPI_ID);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Selection fallback on input click
    }
  };

  return (
    <ModalPortal>
      <div className="modal-backdrop" onClick={onClose}>
        <div
          className="modal-box"
          style={{ maxWidth: 440, borderColor: "var(--border-gold)" }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <Heart size={18} />
              <span>Support GenSensei</span>
            </h3>
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
              <X size={15} />
            </button>
          </div>

          <p className="muted" style={{ fontSize: 13, marginTop: 0, lineHeight: 1.5 }}>
            GenSensei is free, ad-free, and built for sharing builds and rotation calcs with friends. If you find it helpful, any small tip helps keep everything updated!
          </p>

          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: "var(--bg-elev)",
              border: "1px solid var(--border-gold)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--gold)", textTransform: "uppercase", letterSpacing: 0.4 }}>
              UPI ID (India · GPay / PhonePe / Paytm / BHIM)
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                className="input num"
                readOnly
                value={DONATE_UPI_ID}
                onFocus={(e) => e.target.select()}
                style={{ flex: 1, fontWeight: 700, fontSize: 14, color: "var(--gold)" }}
              />
              <button type="button" className="btn btn-sm btn-primary" onClick={handleCopyUpi}>
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? "Copied!" : "Copy UPI"}</span>
              </button>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            <a href={DONATE_UPI_URI} className="btn btn-sm">
              <Smartphone size={13} /> Open UPI App
            </a>
            <button type="button" className="btn btn-sm" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

function CreditsContent() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5, lineHeight: 1.55 }} className="muted">
      <div>
        <strong style={{ color: "var(--text)" }}>Theorycraft &amp; Reference Sources:</strong> Build guides, weapon/artifact comparisons, attack combos, tier rankings, progression cost tables, and boss mechanics are referenced from{" "}
        <a href="https://keqingmains.com/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--gold)" }}>KeqingMains</a>
        {" & "}
        <a href="https://library.keqingmains.com/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--gold)" }}>KQM TCL</a>,{" "}
        <a href="https://game8.co/games/Genshin-Impact/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--gold)" }}>Game8</a>, and{" "}
        <a href="https://genshintrack.com/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--gold)" }}>GenshinTrack</a>. Live showcase lookup is powered by{" "}
        <a href="https://enka.network/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--gold)" }}>Enka.Network</a>.
      </div>
      <div>
        <strong style={{ color: "var(--text)" }}>Creator &amp; Curation:</strong> GenSensei web interface, rotation DPS engine, build quality grader, artifact swap optimizer, farming estimator, curated formatting, and friend share-link workflows were built and modified by{" "}
        <strong style={{ color: "var(--text)" }}>rishsei</strong> with AI-assisted development and curation.
      </div>
      <div>
        <strong style={{ color: "var(--text)" }}>Disclaimer:</strong> GenSensei is an unofficial fan-made utility and is not affiliated with HoYoverse / Cognosphere. Genshin Impact™ and all game assets remain the property of their respective owners.
      </div>
    </div>
  );
}

export function CreditsModal({ onClose, onOpenGuide, onOpenDonate }) {
  return (
    <ModalPortal>
      <div className="modal-backdrop" onClick={onClose}>
        <div
          className="modal-box"
          style={{ maxWidth: 520, borderColor: "var(--border-gold)" }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <BookOpen size={18} />
              <span>Credits, References &amp; Sources</span>
            </h3>
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
              <X size={15} />
            </button>
          </div>
          <CreditsContent />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
            {onOpenGuide && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onOpenGuide();
                }}
              >
                <HelpCircle size={13} /> How to Use
              </button>
            )}
            {onOpenDonate && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ borderColor: "var(--border-gold)", color: "var(--gold)" }}
                onClick={() => {
                  onClose();
                  onOpenDonate();
                }}
              >
                <Heart size={13} /> Donate
              </button>
            )}
            <button type="button" className="btn btn-sm btn-primary" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export function WelcomeHowToModal({ onAccept, onDismiss }) {
  return (
    <ModalPortal>
      <div className="modal-backdrop" onClick={onDismiss}>
        <div
          className="modal-box"
          style={{ maxWidth: 440, borderColor: "var(--border-gold)" }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <HelpCircle size={18} />
              <span>How to Use GenSensei?</span>
            </h3>
            <button type="button" className="btn btn-sm" onClick={onDismiss} aria-label="Close">
              <X size={15} />
            </button>
          </div>

          <CompanionSticker
            compact
            message="Welcome! Want a quick guide on importing your roster (via UID or HoYoLAB GOOD JSON) and using the build & team planners?"
          />

          <p className="muted" style={{ fontSize: 12.5, margin: "12px 0 14px", lineHeight: 1.5 }}>
            If you&apos;re new to GenSensei, the setup guide walks step-by-step through adding your characters via{" "}
            <strong>Enka UID Sync</strong> or full-account <strong>GOOD JSON export</strong>.
          </p>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-sm" onClick={onDismiss}>
              No, skip
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={onAccept}>
              <CheckCircle2 size={14} /> Yes, open guide
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export default function HowToUsePage({ onNavigate, onOpenShare, onOpenDonate }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="page-header">
        <div>
          <h2>How to Use GenSensei</h2>
          <p>
            Quick setup guide for importing your Genshin Impact account (Enka UID or full HoYoLAB GOOD JSON), optimizing builds, calculating rotation DPS, and sharing with friends.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate?.("roster")}>
            <Upload size={13} /> Go to My Roster
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate?.("advisor")}>
            <Swords size={13} /> Boss Advisor
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate?.("sandbox")}>
            <Flame size={13} /> Team DPS Lab
          </button>
        </div>
      </div>

      {/* Primary Data Import Guides */}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "stretch" }}>
        {/* Method 1: UID Sync */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <RefreshCw size={18} />
              <span>Method 1: Add Details Using UID</span>
            </h3>
            <span className="badge">Fastest · Showcase (up to 12)</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Great when you want to sync your main built teams or newly released characters right away without installing any browser extensions.
          </p>
          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8, fontSize: 13, lineHeight: 1.5 }}>
            <li>
              In Genshin Impact, open <strong>Paimon Menu → Edit Profile</strong>, turn <strong>Show Character Details</strong>{" "}
              <strong>ON</strong>, and add up to 12 characters to your <strong>Character Showcase</strong>.
            </li>
            <li>
              In GenSensei, open <strong>My Roster &amp; Builds</strong> and click <strong>Sync UID</strong> at the top-right.
            </li>
            <li>
              Enter your <strong>9- or 10-digit Genshin UID</strong> and click <strong>Sync Now</strong>. GenSensei automatically adds new characters and updates existing builds (without removing previous characters).
            </li>
            <li>
              <strong>Syncing more than 12 characters:</strong> Swap new characters into your in-game Showcase, wait ~1–2 minutes for Enka to refresh, and run <strong>Sync UID</strong> again — previously saved characters stay in your roster!
            </li>
          </ol>
          <div style={{ marginTop: "auto", paddingTop: 6 }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate?.("roster")}>
              <RefreshCw size={13} /> Open My Roster to Sync UID
            </button>
          </div>
        </div>

        {/* Method 2: GOOD JSON Export */}
        <div className="card" style={{ borderColor: "var(--border-gold)", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <Upload size={18} />
              <span>Method 2: Full Account via GOOD JSON</span>
            </h3>
            <span className="badge badge-ready">Recommended · Entire Roster</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Pulls <strong>all owned characters</strong> (not just 12 in Showcase), talents, weapons, and unequipped artifacts for full Swap Optimizer support. Importing merges cleanly: new characters are added and existing ones are updated without wiping older saves.
          </p>

          <div
            style={{
              padding: "9px 11px",
              borderRadius: 9,
              background: "rgba(251, 191, 36, 0.08)",
              border: "1px solid rgba(251, 191, 36, 0.35)",
              fontSize: 12,
              lineHeight: 1.45,
              display: "flex",
              gap: 8,
              alignItems: "flex-start",
            }}
          >
            <AlertTriangle size={15} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong style={{ color: "var(--amber)" }}>Extension Coverage Notice:</strong>{" "}
              <span>
                The Chrome extension currently only exports characters up to <strong>Linnea</strong> (released <strong>before April 2026</strong>). For newer characters released after that, either add them manually inside <strong>My Roster &amp; Builds</strong> or put them in your in-game Character Showcase and import via <strong>Method 1 (UID Sync)</strong>.
              </span>
            </div>
          </div>

          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 9, fontSize: 13, lineHeight: 1.5 }}>
            <li>
              Install the Chrome extension{" "}
              <a
                href={GOOD_EXPORTER_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--gold)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                Genshin GOOD Exporter <ExternalLink size={12} />
              </a>
              .
            </li>
            <li>
              Open HoYoLAB&apos;s{" "}
              <a
                href={HOYOLAB_CHRONICLES_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--gold)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                Battle Chronicles → Characters <ExternalLink size={12} />
              </a>{" "}
              page, sign in to your HoYoverse account, and open the <strong>Characters</strong> tab so your roster loads on screen.
            </li>
            <li>
              While staying on that HoYoLAB Characters page, click the <strong>Genshin GOOD Exporter</strong> extension icon in Chrome and export — it extracts and downloads your <code>.json</code> GOOD file.
            </li>
            <li>
              Return to GenSensei → <strong>My Roster &amp; Builds</strong> → click <strong>Import GOOD / Profile</strong> and pick that <code>.json</code> file. All characters, stats, and gear merge locally into your browser.
            </li>
          </ol>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: "auto", paddingTop: 6 }}>
            <a href={GOOD_EXPORTER_URL} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
              <ExternalLink size={12} /> 1. Get Extension
            </a>
            <a href={HOYOLAB_CHRONICLES_URL} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
              <ExternalLink size={12} /> 2. Open Battle Chronicles
            </a>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate?.("roster")}>
              <Upload size={12} /> 3. Import JSON in Roster
            </button>
          </div>
        </div>
      </div>

      {/* Feature Workflow Guide */}
      <div className="card">
        <h3 style={{ margin: "0 0 12px", color: "var(--gold)" }}>What to Do After Importing</h3>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <Heart size={15} color="var(--gold)" /> 1. Set WL / Wish / BL
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Whitelist characters you actively play (boosts them in Advisor &amp; focuses Farming Planner), Blacklist units to ignore, and rank Wishlist pull targets.
            </p>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <Swords size={15} color="var(--gold)" /> 2. Boss &amp; Endgame Advisor
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Pick any Spiral Abyss floor, Imaginarium Theater, Stygian Onslaught, or Weekly Boss to see counter-scored teams using only your built roster.
            </p>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <Flame size={15} color="var(--gold)" /> 3. Team DPS &amp; Gear Swaps
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Click any character to grade artifacts, find upgrades from your bag or idle units, simulate C0–C6/R1–R5 in <strong>Team DPS Calculator</strong>, or download a Showcase PNG.
            </p>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <CalendarClock size={15} color="var(--gold)" /> 4. Farming &amp; Resin Planner
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Check daily Talent Book domain schedules, 40-Resin Boss counts, Weekly Boss drops, and total Mora/EXP/Resin days left for your Whitelist.
            </p>
          </div>
        </div>

        <div
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 10,
            background: "var(--bg-elev)",
            border: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }} className="muted">
            <Shield size={16} color="var(--green)" />
            <span>
              <strong>Private by default:</strong> Your roster, UID, and lists stay exclusively in your own browser storage (IndexedDB). Share builds or teams anytime with friends using compressed URL links.
            </span>
          </div>
          {onOpenShare && (
            <button type="button" className="btn btn-sm" onClick={onOpenShare}>
              <Share2 size={12} /> Share With Friends
            </button>
          )}
        </div>
      </div>

      {/* Credits, References & Support */}
      <div className="card">
        <h3 style={{ margin: "0 0 10px", display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
          <BookOpen size={17} />
          <span>Credits, Data References &amp; Disclaimer</span>
        </h3>
        <CreditsContent />

        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div>
            <strong style={{ fontSize: 13.5, color: "var(--gold)" }}>Enjoying GenSensei?</strong>
            <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
              Support development &amp; hosting via UPI ID: <code className="num" style={{ color: "var(--gold)" }}>{DONATE_UPI_ID}</code>
            </div>
          </div>
          {onOpenDonate && (
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenDonate}>
              <Heart size={13} /> Donate via UPI ({DONATE_UPI_ID})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
