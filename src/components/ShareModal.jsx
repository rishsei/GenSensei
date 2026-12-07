import React, { useEffect, useState } from "react";
import { Share2, Copy, Check, Users, Swords, Sparkles, X, Download } from "lucide-react";
import { ModalPortal, ElementIcon } from "./CelestiaDecor.jsx";
import { createShareUrl, buildRosterSharePayload, getPublicShareBaseUrl } from "../utils/shareCodec.js";

/**
 * Unified Outgoing Share & Incoming Friend Link Modal.
 * - Outgoing (`mode === "export"`): generates compressed URL links (#share=...) for Team, Character, Roster, or Invite.
 * - Incoming (`mode === "incoming"`): previews shared data opened via URL and lets a friend load/import without overwriting their Main Account.
 */
export default function ShareModal({
  mode = "export",
  sharePayload = null,
  shareTitle = "Share with Friends",
  shareSubtitle = "",
  userProfile,
  profileState,
  gameData,
  onClose,
  onOpenTeamFromShare,
  onOpenCharFromShare,
  onImportFriendProfile,
  onDownloadJson,
}) {
  const [shareUrl, setShareUrl] = useState("");
  const [fromName, setFromName] = useState(() => {
    const active = profileState?.profiles?.find((p) => p.id === profileState.activeId);
    return active?.name && active.name !== "Main Account" ? active.name : "Friend";
  });
  const [includeSiteOnly, setIncludeSiteOnly] = useState(false);
  const [copied, setCopied] = useState(false);
  const [encoding, setEncoding] = useState(false);
  const [importBusy, setImportBusy] = useState(false);

  const effectivePayload =
    mode === "export"
      ? sharePayload || buildRosterSharePayload({ userProfile, fromName })
      : sharePayload;

  useEffect(() => {
    if (mode !== "export") return;
    let cancelled = false;
    setEncoding(true);
    setCopied(false);
    if (includeSiteOnly) {
      setShareUrl(getPublicShareBaseUrl());
      setEncoding(false);
      return;
    }
    const stamped = { ...(effectivePayload || {}), fromName };
    createShareUrl(stamped)
      .then((u) => {
        if (!cancelled) setShareUrl(u);
      })
      .finally(() => {
        if (!cancelled) setEncoding(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, sharePayload, fromName, includeSiteOnly, userProfile]);

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Selection fallback below
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (mode === "incoming" && effectivePayload) {
    const t = effectivePayload.t;
    const sender = effectivePayload.fromName || "A Friend";
    return (
      <ModalPortal>
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
          <div className="modal-box" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
                <Share2 size={18} />
                <span>
                  {t === "team"
                    ? `${sender} shared a Team Setup`
                    : t === "char"
                    ? `${sender} shared a Character Build`
                    : `${sender} shared a Roster Snapshot`}
                </span>
              </h3>
              <button className="btn btn-sm" onClick={onClose} aria-label="Close">
                <X size={15} />
              </button>
            </div>

            {t === "team" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  <strong>{effectivePayload.label || "Shared Team"}</strong> —{" "}
                  {onOpenTeamFromShare
                    ? "open directly in GenSensei's Team DPS Calculator to compare rotation DPS and test builds."
                    : "preview the shared 4-character squad below."}{" "}
                  Your own saved account stays untouched.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
                  {(effectivePayload.ids || []).map((cid) => {
                    const ch = gameData?.characters?.[cid];
                    return (
                      <div key={cid} className="card" style={{ padding: 8, textAlign: "center" }}>
                        {ch && (
                          <img
                            src={ch.portraitUrl || ch.game8IconUrl}
                            alt={ch.name}
                            style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover" }}
                          />
                        )}
                        <div style={{ fontSize: 12, fontWeight: 600, marginTop: 4 }}>{ch?.name || cid}</div>
                        {ch?.element && (
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11 }} className="muted">
                            <ElementIcon element={ch.element} size={11} /> {ch.element}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button className="btn btn-sm" onClick={onClose}>Dismiss</button>
                  {onOpenTeamFromShare && (
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => onOpenTeamFromShare(effectivePayload)}
                    >
                      <Swords size={13} /> Open in Team DPS Lab
                    </button>
                  )}
                </div>
              </div>
            )}

            {t === "char" && (() => {
              const ch = gameData?.characters?.[effectivePayload.id];
              const b = effectivePayload.build || {};
              const w = b.weaponId ? gameData?.weapons?.[b.weaponId] : null;
              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div className="card" style={{ display: "flex", gap: 12, alignItems: "center", padding: 12 }}>
                    {ch && (
                      <img
                        src={ch.portraitUrl || ch.game8IconUrl}
                        alt={ch.name}
                        className={`avatar rarity-${ch.rarity || 5}`}
                        style={{ width: 56, height: 56 }}
                      />
                    )}
                    <div>
                      <strong style={{ fontSize: 15 }}>{ch?.name || effectivePayload.id}</strong>
                      <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>
                        Lv.{b.level || 90} · C{b.constellation ?? 0} · Talents {b.talents?.na || 1}/{b.talents?.skill || 1}/{b.talents?.burst || 1}
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                        {w ? `${w.name} (R${b.weaponRefinement || 1})` : "No weapon"}
                        {b.stats?.critRate ? ` · CR ${b.stats.critRate}% / CD ${b.stats.critDmg || 0}%` : ""}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
                    <button className="btn btn-sm" onClick={onClose}>Dismiss</button>
                    <button
                      className="btn btn-sm"
                      disabled={importBusy}
                      onClick={async () => {
                        setImportBusy(true);
                        await onImportFriendProfile?.(`${sender}'s ${ch?.name || "Build"}`, {
                          ownedCharacters: { [effectivePayload.id]: b },
                        });
                        setImportBusy(false);
                      }}
                    >
                      <Users size={13} /> Save in Friend Profile
                    </button>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => onOpenCharFromShare?.(ch, effectivePayload.build)}
                    >
                      <Sparkles size={13} /> Inspect Character Guide
                    </button>
                  </div>
                </div>
              );
            })()}

            {t === "roster" && (() => {
              const ownedEntries = Object.keys(effectivePayload.ownedCharacters || {});
              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                    Includes <strong>{ownedEntries.length}</strong> built characters,{" "}
                    <strong>{(effectivePayload.whitelist || []).length}</strong> Whitelisted, and{" "}
                    <strong>{(effectivePayload.wishlist || []).length}</strong> Wishlisted characters.
                    Importing creates a separate Friend Profile in your browser without touching your Main Account!
                  </p>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
                    <button className="btn btn-sm" onClick={onClose}>Cancel</button>
                    <button
                      className="btn btn-sm btn-primary"
                      disabled={importBusy}
                      onClick={async () => {
                        setImportBusy(true);
                        await onImportFriendProfile?.(sender, effectivePayload);
                        setImportBusy(false);
                      }}
                    >
                      <Users size={13} /> {importBusy ? "Importing..." : `Load as "${sender}" Profile`}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </ModalPortal>
    );
  }

  return (
    <ModalPortal>
      <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
        <div className="modal-box" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, color: "var(--gold)" }}>
              <Share2 size={18} />
              <span>{shareTitle}</span>
            </h3>
            <button className="btn btn-sm" onClick={onClose} aria-label="Close">
              <X size={15} />
            </button>
          </div>
          <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>
            {shareSubtitle || "Generate a link any friend can open in GenSensei without needing an account or server database. Personal UID & bag clutter are never included."}
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {!sharePayload && (
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={includeSiteOnly}
                  onChange={(e) => setIncludeSiteOnly(e.target.checked)}
                />
                Share blank GenSensei site invite link instead of my roster snapshot
              </label>
            )}

            {!includeSiteOnly && (
              <div className="field">
                <label>Your Display Name on Shared Link</label>
                <input
                  className="input"
                  value={fromName}
                  maxLength={32}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder="Friend"
                />
              </div>
            )}

            <div className="field">
              <label>Shareable Link ({encoding ? "compressing..." : `${shareUrl.length.toLocaleString()} chars`})</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input num"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.target.select()}
                  style={{ flex: 1, fontSize: 11.5 }}
                />
                <button className="btn btn-sm btn-primary" onClick={handleCopy} disabled={!shareUrl || encoding}>
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copied ? "Copied!" : "Copy"}</span>
                </button>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, paddingTop: 4 }}>
              {onDownloadJson ? (
                <button className="btn btn-sm" onClick={onDownloadJson}>
                  <Download size={13} /> Download Full Backup .json
                </button>
              ) : (
                <span className="muted" style={{ fontSize: 11.5 }}>
                  Works offline &amp; online via compressed URL state
                </span>
              )}
              <button className="btn btn-sm" onClick={onClose}>Done</button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
