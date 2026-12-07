import React, { useEffect } from "react";
import {
  HelpCircle,
  RefreshCw,
  Upload,
  ExternalLink,
  Heart,
  Swords,
  Share2,
  Shield,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  BookOpen,
  Cloud,
  Database,
  Layers,
  X,
} from "lucide-react";
import { ModalPortal, CompanionSticker } from "./CelestiaDecor.jsx";

const GOOD_EXPORTER_URL = "https://chromewebstore.google.com/detail/genshin-good-exporter/pfnmohecpdblhkbhioocgpldafafnpgc";
const HOYOLAB_CHRONICLES_URL = "https://act.hoyolab.com/app/community-game-records-sea/index.html?gid=2#/ys";
const isNativeMobile = typeof window !== "undefined" && Boolean(window.Capacitor?.isNativePlatform?.());
const APP_VERSION_LABEL = isNativeMobile
  ? "GenSensei Mobile v1.1.0 (Offline Android + gen-sensei.vercel.app Cloud Sync)"
  : "GenSensei Web v2.2.0 (Local IndexedDB + Cloud Vault + Team DPS Calculator)";

function CreditsContent({ gameData }) {
  const counts = gameData?.meta?.counts || {};
  const charsCount = counts.characters ?? 129;
  const weaponsCount = counts.weapons ?? 253;
  const artifactsCount = counts.artifacts ?? 60;
  const bossesCount = counts.bosses ?? 62;
  const endgameCount = counts.endgame ?? 6;
  const teamsCount = counts.teams ?? 1137;
  const matsCount = counts.materials ?? 315;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9, fontSize: 12.5, lineHeight: 1.55 }} className="muted">
      <div>
        <strong style={{ color: "var(--gold)" }}>Current Build &amp; Dataset:</strong>{" "}
        <strong style={{ color: "var(--text)" }}>{APP_VERSION_LABEL}</strong> · Bundled offline database with{" "}
        <strong style={{ color: "var(--text)" }}>{charsCount}</strong> Characters,{" "}
        <strong style={{ color: "var(--text)" }}>{weaponsCount}</strong> Weapons,{" "}
        <strong style={{ color: "var(--text)" }}>{artifactsCount}</strong> Artifact Sets,{" "}
        <strong style={{ color: "var(--text)" }}>{bossesCount}</strong> Bosses +{" "}
        <strong style={{ color: "var(--text)" }}>{endgameCount}</strong> Endgame Modes,{" "}
        <strong style={{ color: "var(--text)" }}>{teamsCount.toLocaleString()}</strong> Star-Rated Meta Teams, and{" "}
        <strong style={{ color: "var(--text)" }}>{matsCount}</strong> Materials.
      </div>
      <div>
        <strong style={{ color: "var(--text)" }}>Current Version Highlights:</strong> Cloud Account Sync with{" "}
        <a href="https://gen-sensei.vercel.app/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--gold)" }}>gen-sensei.vercel.app</a>{" "}
        (Username + PIN multi-profile vault), Character Build Grader (Ready / Usable / Underbuilt status, category counts &amp; swap optimizer),{" "}
        <strong>0–5★</strong> Artifact Farming Progress Grader (Set Fit / Mains / Substats),{" "}
        <strong>1–5★</strong> Star-Rated Meta Teams with <em>How to Use</em> rotation notes, Remaining Upgrade Materials Calculator (Ascension / Talents / Both &amp; Whitelist filter), Team Rotation DPS Lab, and Domain / Strongbox / Sanctifying Elixir ROI Advisor.
      </div>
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
        <strong style={{ color: "var(--text)" }}>Creator &amp; Curation:</strong> GenSensei web &amp; mobile interface, rotation DPS engine, build quality grader, artifact swap optimizer, farming &amp; material planners, curated formatting, and cloud/share workflows were built and curated by{" "}
        <strong style={{ color: "var(--text)" }}>rishsei</strong> with AI-assisted development and curation.
      </div>
      <div>
        <strong style={{ color: "var(--text)" }}>Disclaimer:</strong> GenSensei is an unofficial fan-made utility and is not affiliated with HoYoverse / Cognosphere. Genshin Impact™ and all game assets remain the property of their respective owners.
      </div>
    </div>
  );
}

export function CreditsModal({ gameData, onClose, onOpenGuide }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <ModalPortal>
      <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
        <div
          className="modal-box"
          style={{ maxWidth: 560, borderColor: "var(--border-gold)" }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <BookOpen size={18} />
              <span>Credits, Version &amp; Sources</span>
            </h3>
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
              <X size={15} />
            </button>
          </div>
          <CreditsContent gameData={gameData} />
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
            <button type="button" className="btn btn-sm btn-primary" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export function WelcomeHowToModal({ onAccept, onDismiss }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onDismiss?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onDismiss]);

  return (
    <ModalPortal>
      <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onDismiss}>
        <div
          className="modal-box"
          style={{ maxWidth: 440, borderColor: "var(--border-gold)" }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <HelpCircle size={18} />
              <span>Welcome to GenSensei</span>
            </h3>
            <button type="button" className="btn btn-sm" onClick={onDismiss} aria-label="Close">
              <X size={15} />
            </button>
          </div>

          <CompanionSticker
            compact
            message="Already saved an account on gen-sensei.vercel.app, or starting fresh with UID Sync / GOOD JSON? Check the quick guide!"
          />

          <p className="muted" style={{ fontSize: 12.5, margin: "12px 0 14px", lineHeight: 1.5 }}>
            The setup guide explains how to restore your account via{" "}
            <strong>Cloud Login (gen-sensei.vercel.app)</strong>, <strong>Enka UID Sync</strong>, or{" "}
            <strong>GOOD JSON import</strong>, plus all build, team &amp; farming tools.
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

export default function HowToUsePage({ gameData, onNavigate, onOpenShare, onOpenCloudLogin }) {
  const counts = gameData?.meta?.counts || {};
  const teamsCount = counts.teams ?? 1137;
  const charsCount = counts.characters ?? 129;
  const bossesCount = counts.bosses ?? 62;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="page-header">
        <div>
          <h2>How to Use GenSensei</h2>
          <p>
            Setup guide for restoring your cloud save from <strong>gen-sensei.vercel.app</strong>, syncing your Genshin account via UID or GOOD JSON, rating artifacts &amp; teams, and planning materials offline on mobile.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {onOpenCloudLogin && (
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenCloudLogin}>
              <Cloud size={13} /> Cloud Sign In
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => onNavigate?.("roster")}>
            <Upload size={13} /> My Roster
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate?.("dps")}>
            <Swords size={13} /> Team DPS Calculator
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate?.("advisor")}>
            <Swords size={13} /> Boss Advisor
          </button>
        </div>
      </div>

      {/* Primary Sync & Import Guides */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 14, alignItems: "stretch" }}>
        {/* Method 1: Cloud Sync */}
        <div className="card" style={{ borderColor: "var(--border-gold)", display: "flex", flexDirection: "column", gap: 11 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <Cloud size={18} />
              <span>Method 1: Cloud Login (Vercel Sync)</span>
            </h3>
            <span className="badge badge-ready">Easiest on Phone · Cross-Device</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Already use <strong>gen-sensei.vercel.app</strong>? Sign in with your Username + PIN to pull your entire multi-profile vault directly into the mobile app and stay synced automatically.
          </p>
          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 7, fontSize: 13, lineHeight: 1.5 }}>
            <li>
              Open the navigation menu (top-left on mobile) and tap <strong>Cloud Sync Account</strong> (or tap the button below).
            </li>
            <li>
              Sign in with your existing <strong>Username + PIN</strong> from <strong>gen-sensei.vercel.app</strong>, or create a new cloud account right here.
            </li>
            <li>
              Your saved rosters, Whitelist / Blacklist / Wishlist, build overrides, artifacts, and custom teams load immediately and auto-sync whenever you are online.
            </li>
          </ol>
          {onOpenCloudLogin && (
            <div style={{ marginTop: "auto", paddingTop: 6 }}>
              <button type="button" className="btn btn-sm btn-primary" onClick={onOpenCloudLogin}>
                <Cloud size={13} /> Sign In / Restore Cloud Save
              </button>
            </div>
          )}
        </div>

        {/* Method 2: UID Sync */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 11 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <RefreshCw size={18} />
              <span>Method 2: Live UID Sync (Enka)</span>
            </h3>
            <span className="badge">Fast · Showcase (up to 12)</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Pulls live character levels, constellations, talents, weapons, and equipped artifacts with exact substats straight from your public in-game Character Showcase.
          </p>
          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 7, fontSize: 13, lineHeight: 1.5 }}>
            <li>
              In Genshin Impact, open <strong>Paimon Menu → Edit Profile</strong>, turn <strong>Show Character Details ON</strong>, and place up to 12 characters in your Showcase.
            </li>
            <li>
              Open <strong>My Roster &amp; Builds</strong> → tap <strong>Sync UID</strong>, enter your 9- or 10-digit UID, and tap <strong>Sync Now</strong>.
            </li>
            <li>
              To add more than 12 characters, rotate new units into your Showcase, wait ~1–2 minutes for Enka to refresh, and sync again — existing saved characters are kept.
            </li>
          </ol>
          <div style={{ marginTop: "auto", paddingTop: 6 }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate?.("roster")}>
              <RefreshCw size={13} /> Open My Roster to Sync UID
            </button>
          </div>
        </div>

        {/* Method 3: GOOD JSON Export */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 11 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <Upload size={18} />
              <span>Method 3: Full Account via GOOD JSON</span>
            </h3>
            <span className="badge badge-gold">Entire Bag + Roster</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Imports <strong>all owned characters</strong>, weapons, and unequipped bag artifacts for full 5-piece Swap Optimizer support without wiping older local saves.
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
              <strong style={{ color: "var(--amber)" }}>Extension Coverage Note:</strong>{" "}
              <span>
                The Chrome extension exports up to characters released <strong>before April 2026 (Linnea)</strong>. Add newer characters manually in <strong>My Roster</strong> or import them via <strong>Method 2 (UID Sync)</strong> — on mobile, you can also export on PC, upload to your <strong>gen-sensei.vercel.app</strong> Cloud Account, and sign in here.
              </span>
            </div>
          </div>

          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 7, fontSize: 13, lineHeight: 1.5 }}>
            <li>
              Install{" "}
              <a
                href={GOOD_EXPORTER_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--gold)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                Genshin GOOD Exporter <ExternalLink size={12} />
              </a>{" "}
              on desktop Chrome.
            </li>
            <li>
              Sign in on HoYoLAB{" "}
              <a
                href={HOYOLAB_CHRONICLES_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--gold)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                Battle Chronicles → Characters <ExternalLink size={12} />
              </a>{" "}
              and export your <code>.json</code> file.
            </li>
            <li>
              Go to <strong>My Roster &amp; Builds → Import GOOD / Profile</strong> and pick that file to merge everything cleanly.
            </li>
          </ol>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: "auto", paddingTop: 6 }}>
            <a href={GOOD_EXPORTER_URL} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
              <ExternalLink size={12} /> Extension
            </a>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate?.("roster")}>
              <Upload size={12} /> Import in Roster
            </button>
          </div>
        </div>
      </div>

      {/* Feature Workflow Guide */}
      <div className="card">
        <h3 style={{ margin: "0 0 12px", color: "var(--gold)" }}>All Features in Current Version</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 12 }}>
          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <Shield size={15} color="var(--gold)" /> 1. Build Grader &amp; Swaps
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Scores all {charsCount} characters out of 100 (<strong>Ready</strong> 70+ default, <strong>Usable</strong> 45+, <strong>Underbuilt</strong>), shows roster category counts, runs bag/equipped artifact &amp; weapon swappers, and exports Showcase PNG cards.
            </p>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <Swords size={15} color="var(--gold)" /> 2. Advisor &amp; Rotation DPS Lab
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Analyze Spiral Abyss, Imaginarium Theater (Lv.70+ eligibility), Stygian Onslaught, and {bossesCount} Bosses. Test true Team DPS &amp; What-If artifact/weapon/C0–C6 gear against any Boss + Phases in the DPS Calculator.
            </p>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <CalendarClock size={15} color="var(--gold)" /> 3. Farming &amp; 0–5★ Artifacts
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Track Talent domain days, Boss &amp; Weekly drops, manual level/talent overrides (synced to cloud), Ascension vs Talent scopes, and <strong>0–5★ Artifact progression</strong> (Set Fit, Mains &amp; Substats).
            </p>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <Database size={15} color="var(--gold)" /> 4. {teamsCount.toLocaleString()} Teams &amp; Materials DB
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Browse star-rated (<strong>1–5★</strong>) meta teams with multi-character filtering, usage notes, and <em>How to Use</em> rotations — plus a Remaining Materials Calculator by Whitelist or chosen units.
            </p>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <Heart size={15} color="var(--gold)" /> 5. WL / BL &amp; Pull Roadmap
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Prioritize Whitelisted favorites, exclude Blacklist units, rank Wishlist pull targets by meta value, and plan Primogems/Fates/pity across characters, constellations &amp; 5★ weapons.
            </p>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: "var(--bg-elev)", border: "1px solid var(--border)" }}>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5, marginBottom: 6 }}>
              <Layers size={15} color="var(--gold)" /> 6. Archives &amp; Elixir ROI
            </strong>
            <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              Search all Weapons &amp; Artifact Sets, find your highest-value Resin Artifact Domains, Strongbox &amp; Sanctifying Elixir crafts, and switch between 12 Teyvat themes in Dark or Light mode.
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
            <Shield size={16} color="var(--green)" style={{ flexShrink: 0 }} />
            <span>
              <strong>Offline-ready + Cloud Sync:</strong> All game data and images work completely offline inside this app, your saves persist locally in IndexedDB with automatic backup snapshots, and optional Cloud Login syncs directly with <strong>gen-sensei.vercel.app</strong>.
            </span>
          </div>
          {onOpenShare && (
            <button type="button" className="btn btn-sm" onClick={onOpenShare}>
              <Share2 size={12} /> Share With Friends
            </button>
          )}
        </div>
      </div>

      {/* Credits & References */}
      <div className="card">
        <h3 style={{ margin: "0 0 10px", display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
          <BookOpen size={17} />
          <span>Credits, Version &amp; Sources</span>
        </h3>
        <CreditsContent gameData={gameData} />
      </div>
    </div>
  );
}
