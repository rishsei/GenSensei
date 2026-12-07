import React, { useEffect, useState } from "react";
import { Cloud, CloudOff, Eye, EyeOff, LogOut, RefreshCw, UploadCloud, DownloadCloud, UserPlus, LogIn, X } from "lucide-react";
import { ModalPortal } from "./CelestiaDecor.jsx";
import {
  hasMeaningfulProfileData,
  loginCloudAccountClient,
  probeCloudStatus,
  pullCloudProfileClient,
  pushCloudProfileClient,
  registerCloudAccountClient,
} from "../engine/storageAdapter.js";

export default function CloudLoginModal({
  userProfile,
  profileState,
  cloudSession,
  onSignedIn,
  onProfilePulled,
  onSignedOut,
  onClose,
}) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState(cloudSession?.username || "");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [includeOrMergeLocal, setIncludeOrMergeLocal] = useState(() => mode === "register");
  const [cloudStatus, setCloudStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const profileList = profileState?.profiles || [{ id: "default", name: "Main Account" }];
  const activeProfileName =
    profileList.find((p) => p.id === profileState?.activeId)?.name || "Main Account";
  const hasLocalData =
    hasMeaningfulProfileData(userProfile) ||
    profileList.some((p) => (p.ownedCount || 0) > 0);
  const ownedCount = Object.values(userProfile?.ownedCharacters || {}).filter((c) => c?.owned).length;
  const wlCount = (userProfile?.whitelist || []).length;
  const blCount = (userProfile?.blacklist || []).length;
  const wishCount = (userProfile?.wishlist || []).length;

  useEffect(() => {
    let active = true;
    probeCloudStatus().then((st) => {
      if (active) setCloudStatus(st);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setIncludeOrMergeLocal(mode === "register");
    setError("");
    setNotice("");
  }, [mode]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");

    const cleanUser = username.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,24}$/.test(cleanUser)) {
      setError("Username must be 3–24 chars (letters, numbers, '.', '_' or '-').");
      return;
    }
    if (pin.trim().length < 4 || pin.trim().length > 24) {
      setError("PIN must be 4–24 characters long.");
      return;
    }
    if (mode === "register" && pin !== confirmPin) {
      setError("PIN confirmation does not match.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "register") {
        const res = await registerCloudAccountClient({
          username: cleanUser,
          pin,
          includeLocal: includeOrMergeLocal,
        });
        setNotice(`Account @${res.session.username} created and synced to cloud.`);
        onSignedIn?.(res);
      } else {
        const res = await loginCloudAccountClient({
          username: cleanUser,
          pin,
          mergeLocal: hasLocalData ? includeOrMergeLocal : false,
        });
        setNotice(`Signed in as @${res.session.username}. Your roster, WL, BL & Wishlist are loaded.`);
        onSignedIn?.(res);
      }
      setPin("");
      setConfirmPin("");
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const handlePushNow = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await pushCloudProfileClient(userProfile);
      onProfilePulled?.({ session: res.session });
      setNotice("Current roster, WL, BL & Wishlist uploaded to cloud.");
    } catch (err) {
      setError(err.message || "Cloud upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const handlePullNow = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await pullCloudProfileClient({ applyToLocal: true });
      onProfilePulled?.(res);
      setNotice("Downloaded latest saved data from cloud.");
    } catch (err) {
      setError(err.message || "Cloud download failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = () => {
    setError("");
    setNotice("");
    onSignedOut?.();
  };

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
        <div className="modal-box" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Cloud size={19} color="var(--gold)" />
              <h3 style={{ margin: 0, fontFamily: "Cinzel, Georgia, serif" }}>Cloud Sync Account</h3>
            </div>
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close Cloud Account modal">
              <X size={14} />
            </button>
          </div>

          <p className="muted" style={{ fontSize: 12.5, marginTop: 0, lineHeight: 1.5 }}>
            Sign in to load &amp; sync your <strong>Roster, Whitelist, Blacklist, Wishlist &amp; Resin</strong> directly with{" "}
            <strong>gen-sensei.vercel.app</strong> using your Username + PIN.
          </p>

          {cloudStatus && !cloudStatus.configured && (
            <div
              style={{
                padding: "9px 11px",
                borderRadius: 9,
                marginBottom: 12,
                background: "var(--amber-soft)",
                border: "1px solid var(--border-gold)",
                fontSize: 12,
                lineHeight: 1.45,
              }}
            >
              <strong style={{ color: "var(--amber)", display: "flex", alignItems: "center", gap: 6 }}>
                <CloudOff size={14} />{" "}
                {cloudStatus.networkError ? "Offline or Unreachable Server" : "Cloud KV Database Not Linked Yet"}
              </strong>
              <div style={{ marginTop: 4 }}>
                {cloudStatus.networkError
                  ? "Could not reach gen-sensei.vercel.app. Check your internet connection — you can still try signing in once online."
                  : "Cloud storage service is currently unavailable on the server."}
              </div>
            </div>
          )}

          {cloudSession?.token ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  padding: 12,
                  borderRadius: 11,
                  background: "var(--bg-elev)",
                  border: "1px solid var(--border-gold)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--gold)", textTransform: "uppercase", fontWeight: 700 }}>
                      Signed In
                    </div>
                    <strong style={{ fontSize: 16 }}>@{cloudSession.username}</strong>
                  </div>
                  <span className="badge badge-ready">Auto-Sync Active</span>
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                  <strong>{profileList.length}</strong> {profileList.length === 1 ? "Profile" : "Profiles"} synced · Active (
                  <strong>{activeProfileName}</strong>): <strong>{ownedCount}</strong> Chars ·{" "}
                  <strong>{wlCount}</strong> WL · <strong>{wishCount}</strong> Wish · <strong>{blCount}</strong> BL
                </div>
                {cloudSession.updatedAt && (
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 3 }}>
                    Last cloud sync: {new Date(cloudSession.updatedAt).toLocaleString()}
                  </div>
                )}
              </div>

              {error && <div className="badge badge-blacklist" style={{ padding: "8px 10px", borderRadius: 8 }}>{error}</div>}
              {notice && <div className="badge badge-ready" style={{ padding: "8px 10px", borderRadius: 8 }}>{notice}</div>}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={busy} onClick={handlePushNow}>
                  <UploadCloud size={14} /> {busy ? "Syncing..." : "Upload Now"}
                </button>
                <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={handlePullNow}>
                  <DownloadCloud size={14} /> Refresh from Cloud
                </button>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 2 }}>
                <span className="muted" style={{ fontSize: 11.5 }}>All profiles &amp; edits auto-sync while signed in.</span>
                <button type="button" className="btn btn-sm danger-btn" onClick={handleSignOut}>
                  <LogOut size={12} /> Sign Out
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${mode === "login" ? "btn-primary" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setMode("login")}
                >
                  <LogIn size={13} /> Sign In
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${mode === "register" ? "btn-primary" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setMode("register")}
                >
                  <UserPlus size={13} /> Create Account
                </button>
              </div>

              <div>
                <label className="muted" style={{ fontSize: 12, display: "block", marginBottom: 4 }}>
                  Username
                </label>
                <input
                  className="input"
                  style={{ width: "100%" }}
                  autoFocus
                  autoComplete="username"
                  placeholder="e.g. furina_main"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>

              <div>
                <label className="muted" style={{ fontSize: 12, display: "block", marginBottom: 4 }}>
                  {mode === "register" ? "Create PIN or Passcode (4+ chars)" : "PIN / Passcode"}
                </label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    type={showPin ? "text" : "password"}
                    inputMode="numeric"
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    placeholder="Enter 4–8 digit PIN..."
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowPin((v) => !v)}
                    aria-label={showPin ? "Hide PIN" : "Show PIN"}
                  >
                    {showPin ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              {mode === "register" && (
                <div>
                  <label className="muted" style={{ fontSize: 12, display: "block", marginBottom: 4 }}>
                    Confirm PIN
                  </label>
                  <input
                    className="input"
                    style={{ width: "100%" }}
                    type={showPin ? "text" : "password"}
                    inputMode="numeric"
                    autoComplete="new-password"
                    placeholder="Re-enter PIN..."
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                  />
                </div>
              )}

              {hasLocalData && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "var(--bg-elev)",
                    border: "1px solid var(--border)",
                    fontSize: 12,
                    lineHeight: 1.4,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={includeOrMergeLocal}
                    onChange={(e) => setIncludeOrMergeLocal(e.target.checked)}
                    style={{ marginTop: 2 }}
                  />
                  <span>
                    {mode === "register"
                      ? `Upload all ${profileList.length} local ${profileList.length === 1 ? "profile" : "profiles"} (${ownedCount} chars, ${wlCount} WL, ${wishCount} Wish, ${blCount} BL on ${activeProfileName}) into this new account.`
                      : `Also merge current browser data (${profileList.length} ${profileList.length === 1 ? "profile" : "profiles"}, ${ownedCount} chars on ${activeProfileName}) into cloud save (otherwise replaces local view; a local backup snapshot is saved first).`}
                  </span>
                </label>
              )}

              {error && <div className="badge badge-blacklist" style={{ padding: "8px 10px", borderRadius: 8 }}>{error}</div>}
              {notice && <div className="badge badge-ready" style={{ padding: "8px 10px", borderRadius: 8 }}>{notice}</div>}

              <button type="submit" className="btn btn-primary" disabled={busy}>
                <RefreshCw size={14} className={busy ? "spin" : ""} />
                <span>
                  {busy
                    ? mode === "register"
                      ? "Creating & Syncing..."
                      : "Signing In..."
                    : mode === "register"
                    ? "Create Cloud Account"
                    : "Sign In & Restore Save"}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
