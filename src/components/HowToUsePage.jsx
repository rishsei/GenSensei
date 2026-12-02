import React from "react";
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
  X,
} from "lucide-react";
import { ModalPortal, CompanionSticker } from "./CelestiaDecor.jsx";

const GOOD_EXPORTER_URL = "https://chromewebstore.google.com/detail/genshin-good-exporter/pfnmohecpdblhkbhioocgpldafafnpgc";
const HOYOLAB_CHRONICLES_URL = "https://act.hoyolab.com/app/community-game-records-sea/index.html?gid=2#/ys";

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

export default function HowToUsePage({ onNavigate, onOpenShare }) {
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
            Great when you want to sync your main built teams right away without installing any browser extensions.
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
              Enter your <strong>9- or 10-digit Genshin UID</strong> and click <strong>Sync Now</strong>. GenSensei automatically pulls level, constellation, talents, equipped weapon, all 5 artifacts, and crit/ER substats via Enka.Network.
            </li>
            <li>
              <strong>Syncing more than 12 characters:</strong> Swap new characters into your in-game Showcase, wait ~1–2 minutes for Enka to refresh, and run <strong>Sync UID</strong> again — previous characters stay saved in your browser!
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
            Pulls <strong>all owned characters</strong> (not just 12 in Showcase), talents, weapons, and unequipped artifacts for full Swap Optimizer support.
          </p>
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
              Return to GenSensei → <strong>My Roster &amp; Builds</strong> → click <strong>Import GOOD / Profile</strong> and pick that <code>.json</code> file. All characters, stats, and gear import locally into your browser.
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
    </div>
  );
}
