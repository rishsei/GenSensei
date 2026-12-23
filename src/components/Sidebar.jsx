import React, { useEffect, useState } from "react";
import { celestiaEmblem, celestiaSticker, CELESTIA_THEMES, ModalPortal } from "./CelestiaDecor.jsx";
import {
  Swords,
  Flame,
  CalendarClock,
  Users,
  ListFilter,
  Sword,
  Shield,
  BookOpen,
  Database,
  Share2,
  Sun,
  Moon,
  Trash2,
  Menu,
  X,
  Plus,
  Edit3,
  HelpCircle,
  Cloud,
  Sparkles,
} from "lucide-react";

export default function Sidebar({
  activeTab,
  setActiveTab,
  gameData,
  userProfile,
  profileState,
  onSwitchProfile,
  onCreateProfile,
  onRenameProfile,
  onDeleteProfile,
  savingState,
  cloudSession,
  onOpenCloudLogin,
  onOpenShare,
  onOpenCredits,
  onResetData,
  themeId,
  setThemeId,
  colorMode,
  setColorMode,
}) {
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetScope, setResetScope] = useState("all");
  const [resetUiToo, setResetUiToo] = useState(true);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAddProfile, setShowAddProfile] = useState(false);
  const [showRenameProfile, setShowRenameProfile] = useState(false);
  const [renameProfileVal, setRenameProfileVal] = useState("");
  const [newProfileName, setNewProfileName] = useState("");
  const [cloneOnCreate, setCloneOnCreate] = useState(false);

  const blacklist = new Set(userProfile.blacklist || []);
  const ownedCount = Object.entries(userProfile.ownedCharacters || {}).filter(
    ([cid, c]) => c.owned && !blacklist.has(cid)
  ).length;
  const wlCount = (userProfile.whitelist || []).length;
  const blCount = (userProfile.blacklist || []).length;
  const wishCount = (userProfile.wishlist || []).length;
  const encCount = (gameData?.endgame?.length || 0) + Object.keys(gameData?.bosses || {}).length;

  const sections = [
    {
      label: "Strategy & Planning",
      items: [
        { id: "advisor", label: "Boss & Endgame Advisor", icon: Swords, badge: encCount },
        { id: "dps", label: "Team DPS Calculator", icon: Flame, badge: null },
        { id: "farming", label: "Farming & Resin", icon: CalendarClock, badge: null },
        { id: "chat", label: "AI Sensei Chat", icon: Sparkles, badge: "AI" },
      ],
    },
    {
      label: "Personal Vault",
      items: [
        { id: "roster", label: "My Roster & Builds", icon: Users, badge: ownedCount },
        { id: "lists", label: "Whitelist / Black / Wish", icon: ListFilter, badge: wlCount + blCount + wishCount },
      ],
    },
    {
      label: "Game Archives",
      items: [
        { id: "weapons", label: "Weapons Archive", icon: Sword, badge: gameData?.meta?.counts?.weapons ?? 0 },
        { id: "artifacts", label: "Artifacts Archive", icon: Shield, badge: gameData?.meta?.counts?.artifacts ?? 0 },
        { id: "reference", label: "Teams, Bosses & DB", icon: BookOpen, badge: gameData?.meta?.counts?.teams ?? 0 },
      ],
    },
  ];

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeTab]);

  useEffect(() => {
    if (!showResetModal && !mobileMenuOpen) return;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (showResetModal && !resetBusy) setShowResetModal(false);
      else if (mobileMenuOpen) setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showResetModal, resetBusy, mobileMenuOpen]);

  const activeNavItem = sections.flatMap((s) => s.items).find((i) => i.id === activeTab);

  return (
    <>
      {/* Sticky Compact Mobile Header */}
      <header className="mobile-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "6px 8px" }}
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
          >
            {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
          <img src={celestiaEmblem} alt="" style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover" }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--gold)", fontFamily: "Cinzel, Georgia, serif", lineHeight: 1.1 }}>GENSENSEI</div>
            <div style={{ fontSize: 11, color: "var(--text-soft)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {activeNavItem?.label || "Advisor"}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="mode-toggle-btn"
          onClick={() => setColorMode?.(colorMode === "dark" ? "light" : "dark")}
          aria-label="Toggle Light and Dark Mode"
        >
          {colorMode === "dark" ? <Sun size={12} /> : <Moon size={12} />}
          <span>{colorMode === "dark" ? "Light" : "Dark"}</span>
        </button>
      </header>

      {mobileMenuOpen && (
        <div className="mobile-drawer-backdrop" onClick={() => setMobileMenuOpen(false)} />
      )}

      <aside className={`sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        <div className="brand">
          <div className="brand-crest-row" style={{ justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className="brand-emblem-shell">
                <span className="brand-emblem-halo" aria-hidden="true" />
                <img src={celestiaEmblem} alt="GenSensei Crest" className="brand-emblem-img" />
              </div>
              <div>
                <h1 className="brand-title">GenSensei</h1>
                <p className="brand-subtitle">Online Genshin Sanctum</p>
              </div>
            </div>
            {mobileMenuOpen && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "4px 6px" }}
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close drawer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

      <div className="atmosphere-bar" aria-label="Region theme and Light/Dark mode">
        <div className="region-picker-wrap">
          <span
            className="theme-dot"
            style={{
              background: (CELESTIA_THEMES.find((t) => t.id === themeId) || CELESTIA_THEMES[0]).swatch,
            }}
          />
          <select
            className="region-select"
            aria-label="Region Backdrop"
            title="Choose Genshin Region Theme"
            value={themeId}
            onChange={(e) => setThemeId?.(e.target.value)}
          >
            {CELESTIA_THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="mode-toggle-btn"
          onClick={() => setColorMode?.(colorMode === "dark" ? "light" : "dark")}
          title={colorMode === "dark" ? "Switch to Daylight Parchment Mode" : "Switch to Abyssal Dark Mode"}
          aria-label="Toggle Dark Mode"
        >
          {colorMode === "dark" ? <Sun size={12} /> : <Moon size={12} />}
          <span>{colorMode === "dark" ? "Light" : "Dark"}</span>
        </button>
      </div>

      {sections.map((sec) => (
        <div key={sec.label}>
          <div className="nav-section-label">{sec.label}</div>
          <nav className="nav-list">
            {sec.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  className={`nav-btn ${activeTab === item.id ? "active" : ""}`}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                >
                  <span className="nav-btn-left">
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== null && <span className="pill-count">{item.badge}</span>}
                </button>
              );
            })}
          </nav>
        </div>
      ))}

      <div className="celestia-companion compact" style={{ marginTop: "auto", marginBottom: 8 }}>
        <div className="companion-sticker-wrap">
          <img src={celestiaSticker} alt="Astral Star Companion" className="companion-sticker-img" />
        </div>
        <div className="companion-bubble">
          <strong style={{ color: "var(--gold)", fontSize: 11.5 }}>Astral Guide</strong>
          <div className="muted" style={{ fontSize: 10.5 }}>
            {wlCount > 0 ? `${wlCount} active travelers tracked` : "Add characters to Whitelist"}
          </div>
        </div>
      </div>

      <div className="sidebar-stats" style={{ marginTop: 0 }}>
        {/* Account / Friend Profile Switcher */}
        {profileState?.profiles && (
          <div style={{ paddingBottom: 8, marginBottom: 6, borderBottom: "1px solid var(--border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4, marginBottom: 4 }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--gold)", textTransform: "uppercase", letterSpacing: 0.4 }}>
                Profile
              </span>
              <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${cloudSession?.token ? "btn-primary" : ""}`}
                  style={{
                    padding: "1px 6px",
                    fontSize: 10,
                    maxWidth: 96,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenCloudLogin?.();
                  }}
                  title={
                    cloudSession?.token
                      ? `Signed in as @${cloudSession.username} — click to sync or manage Cloud Account`
                      : "Sign in or create Username + PIN to save & restore across Incognito or devices"
                  }
                >
                  <Cloud size={10} /> {cloudSession?.token ? `@${cloudSession.username}` : "Sign In"}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "1px 5px", fontSize: 10 }}
                  onClick={() => {
                    const activeProf = profileState.profiles.find((p) => p.id === profileState.activeId);
                    setRenameProfileVal(activeProf?.name || "");
                    setShowRenameProfile((v) => !v);
                    setShowAddProfile(false);
                  }}
                  title="Rename current profile"
                >
                  <Edit3 size={10} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "1px 5px", fontSize: 10 }}
                  onClick={() => {
                    setShowAddProfile((v) => !v);
                    setShowRenameProfile(false);
                  }}
                  title="Add friend or alternate account profile"
                >
                  <Plus size={10} /> Add
                </button>
                {profileState.activeId !== "default" && (
                  <button
                    type="button"
                    className="btn btn-sm danger-btn"
                    style={{ padding: "1px 5px", fontSize: 10 }}
                    onClick={() => onDeleteProfile?.(profileState.activeId)}
                    title="Delete current secondary profile"
                  >
                    <Trash2 size={10} />
                  </button>
                )}
              </div>
            </div>
            <select
              className="select"
              style={{ width: "100%", padding: "4px 6px", fontSize: 11.5 }}
              value={profileState.activeId}
              onChange={(e) => onSwitchProfile?.(e.target.value)}
            >
              {profileState.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}{typeof p.ownedCount === "number" ? ` (${p.ownedCount})` : ""}
                </option>
              ))}
            </select>
            {showRenameProfile && (
              <div style={{ marginTop: 6, padding: 6, borderRadius: 7, background: "var(--bg-elev)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 5 }}>
                <input
                  className="input"
                  autoFocus
                  style={{ width: "100%", padding: "4px 6px", fontSize: 11.5 }}
                  placeholder="Profile name..."
                  value={renameProfileVal}
                  onChange={(e) => setRenameProfileVal(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && renameProfileVal.trim()) {
                      e.preventDefault();
                      await onRenameProfile?.(profileState.activeId, renameProfileVal.trim());
                      setShowRenameProfile(false);
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      setShowRenameProfile(false);
                    }
                  }}
                />
                <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                  <button type="button" className="btn btn-sm" style={{ padding: "2px 6px", fontSize: 10.5 }} onClick={() => setShowRenameProfile(false)}>Cancel</button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    style={{ padding: "2px 6px", fontSize: 10.5 }}
                    disabled={!renameProfileVal.trim()}
                    onClick={async () => {
                      await onRenameProfile?.(profileState.activeId, renameProfileVal.trim());
                      setShowRenameProfile(false);
                    }}
                  >
                    Rename
                  </button>
                </div>
              </div>
            )}
            {showAddProfile && (
              <div style={{ marginTop: 6, padding: 6, borderRadius: 7, background: "var(--bg-elev)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 5 }}>
                <input
                  className="input"
                  autoFocus
                  style={{ width: "100%", padding: "4px 6px", fontSize: 11.5 }}
                  placeholder="Friend or Alt name..."
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && newProfileName.trim()) {
                      e.preventDefault();
                      await onCreateProfile?.({ name: newProfileName, cloneCurrent: cloneOnCreate });
                      setNewProfileName("");
                      setCloneOnCreate(false);
                      setShowAddProfile(false);
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      setShowAddProfile(false);
                    }
                  }}
                />
                <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, cursor: "pointer" }}>
                  <input type="checkbox" checked={cloneOnCreate} onChange={(e) => setCloneOnCreate(e.target.checked)} />
                  Clone current data
                </label>
                <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                  <button type="button" className="btn btn-sm" style={{ padding: "2px 6px", fontSize: 10.5 }} onClick={() => setShowAddProfile(false)}>Cancel</button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    style={{ padding: "2px 6px", fontSize: 10.5 }}
                    disabled={!newProfileName.trim()}
                    onClick={async () => {
                      await onCreateProfile?.({ name: newProfileName, cloneCurrent: cloneOnCreate });
                      setNewProfileName("");
                      setCloneOnCreate(false);
                      setShowAddProfile(false);
                    }}
                  >
                    Create
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--gold)", fontWeight: 600 }}>
            <Database size={12} />
            <span>Game Database</span>
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "2px 7px", fontSize: 10.5 }}
            title="Share GenSensei link or roster snapshot with friends"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenShare?.();
            }}
          >
            <Share2 size={10} /> Share
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3px 10px", fontSize: 10.5 }}>
          <div className="sidebar-stat-row" style={{ gap: 4 }}>
            <span>Ch / Boss</span>
            <strong className="num">{gameData?.meta?.counts?.characters ?? 0}/{gameData?.meta?.counts?.bosses ?? 0}</strong>
          </div>
          <div className="sidebar-stat-row" style={{ gap: 4 }}>
            <span>Wp / Art</span>
            <strong className="num">{gameData?.meta?.counts?.weapons ?? 0}/{gameData?.meta?.counts?.artifacts ?? 0}</strong>
          </div>
          <div className="sidebar-stat-row" style={{ gap: 4 }}>
            <span>Teams</span>
            <strong className="num">{gameData?.meta?.counts?.teams ?? 0}</strong>
          </div>
          <div className="sidebar-stat-row" style={{ gap: 4 }}>
            <span>W / L / B</span>
            <strong className="num">{wlCount}/{wishCount}/{blCount}</strong>
          </div>
        </div>
        <div style={{ marginTop: 2, paddingTop: 5, borderTop: "1px solid var(--border)", display: "flex", gap: 4 }}>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === "guide" ? "btn-primary" : ""}`}
            style={{ flex: 1, justifyContent: "center", padding: "3px 5px", fontSize: 10, whiteSpace: "nowrap" }}
            title="Open detailed How to Use & Import Guide"
            onClick={() => {
              setActiveTab("guide");
              setMobileMenuOpen(false);
            }}
          >
            <HelpCircle size={10} /> How to Use
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ flex: 1, justifyContent: "center", padding: "3px 6px", fontSize: 10, whiteSpace: "nowrap" }}
            title="View Credits & Reference Sources"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenCredits?.();
            }}
          >
            <BookOpen size={10} /> Credits
          </button>
        </div>
        <div style={{ paddingTop: 4, borderTop: "1px solid var(--border)", fontSize: 10.5, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <span style={{ color: savingState?.includes("Saving") || savingState?.includes("Resetting") ? "var(--amber)" : "var(--green)" }}>
            Local Save: {savingState}
          </span>
          <button
            type="button"
            className="btn btn-sm danger-btn"
            style={{ padding: "2px 6px", fontSize: 10.5 }}
            onClick={() => {
              setMobileMenuOpen(false);
              setResetNotice("");
              setShowResetModal(true);
            }}
            title="Clear saved user details, roster, lists, or preferences"
          >
            <Trash2 size={10} /> Clear
          </button>
        </div>
      </div>

      {showResetModal && (
        <ModalPortal>
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => !resetBusy && setShowResetModal(false)}>
          <div className="modal-box" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--red)" }}>
                <Trash2 size={17} /> Clear Personal Details &amp; Preferences
              </h3>
              {!resetBusy && (
                <button className="btn btn-sm" onClick={() => setShowResetModal(false)}>Close</button>
              )}
            </div>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
              An automatic recovery snapshot is saved to your browser&apos;s local backups before clearing so you can restore anytime from <strong>My Roster → Backups</strong>.
            </p>
            <div className="field" style={{ marginBottom: 10 }}>
              <label>What to Clear</label>
              <select className="select" value={resetScope} onChange={(e) => setResetScope(e.target.value)}>
                <option value="all">Everything (Roster, Gear, Lists, Farming &amp; Preferences)</option>
                <option value="roster">Owned Characters, Weapons, Artifacts &amp; Materials Only</option>
                <option value="lists">Whitelist, Blacklist, Wishlist &amp; Custom Teams Only</option>
                <option value="preferences">Preferences, Farming Overrides &amp; Pull Budget Only</option>
              </select>
            </div>
            {resetScope === "all" && (
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 12, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={resetUiToo}
                  onChange={(e) => setResetUiToo(e.target.checked)}
                />
                Also reset theme, Light/Dark mode, and collapsed section states
              </label>
            )}
            {resetNotice && (
              <div style={{ fontSize: 12.5, color: "var(--green)", marginBottom: 10 }}>{resetNotice}</div>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="btn btn-sm" disabled={resetBusy} onClick={() => setShowResetModal(false)}>Cancel</button>
              <button
                className="btn btn-sm danger-btn"
                disabled={resetBusy}
                onClick={async () => {
                  setResetBusy(true);
                  setResetNotice("");
                  try {
                    await onResetData?.(resetScope, { resetUi: resetScope === "all" && resetUiToo });
                    setResetNotice("Cleared cleanly (pre-reset backup snapshot saved).");
                    setTimeout(() => setShowResetModal(false), 750);
                  } catch (err) {
                    setResetNotice(`Reset failed: ${err.message}`);
                  } finally {
                    setResetBusy(false);
                  }
                }}
              >
                <Trash2 size={12} /> {resetBusy ? "Clearing..." : "Confirm Clear Data"}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </aside>
    </>
  );
}
