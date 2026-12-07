import React, { useMemo, useState } from "react";
import { Search, ExternalLink, SlidersHorizontal, CheckCircle2 } from "lucide-react";
import { WeaponTypeIcon } from "./CelestiaDecor.jsx";
import { formatPassiveBullets } from "../utils/formatters.js";

export default function WeaponsArchive({ gameData, userProfile, onOpenChar }) {
  const [search, setSearch] = useState("");
  const [unlockFilter, setUnlockFilter] = useState("all"); // all | Free Unlockable | Wish / Gacha | Battle Pass
  const [typeFilter, setTypeFilter] = useState("all");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(60);
  const [expandedPassives, setExpandedPassives] = useState({});
  const [expandedUsers, setExpandedUsers] = useState({});

  const ownedWeaponsMap = useMemo(() => {
    const map = new Map();
    const pushItem = (wid, holderName, inBag) => {
      if (!wid) return;
      const cur = map.get(wid) || { count: 0, bagCount: 0, holders: [] };
      cur.count += 1;
      if (inBag) cur.bagCount += 1;
      else if (holderName && !cur.holders.includes(holderName)) cur.holders.push(holderName);
      map.set(wid, cur);
    };

    const bagList = userProfile?.weaponInventory || [];
    if (bagList.length > 0) {
      for (const bw of bagList) {
        const holder = bw.location ? gameData?.characters?.[bw.location]?.name || bw.location : "";
        pushItem(bw.weaponId, holder, !bw.location);
      }
    }
    for (const [cid, ent] of Object.entries(userProfile?.ownedCharacters || {})) {
      if (!ent?.owned || !ent?.weaponId) continue;
      // Avoid double-counting if weaponInventory already tracked this holder's equipped weapon
      const holderName = gameData?.characters?.[cid]?.name || cid;
      const existing = map.get(ent.weaponId);
      if (!existing || !existing.holders.includes(holderName)) {
        pushItem(ent.weaponId, holderName, false);
      }
    }
    return map;
  }, [gameData, userProfile]);

  const weapons = useMemo(
    () =>
      Object.values(gameData.weapons || {}).sort(
        (a, b) => (b.rarity || 0) - (a.rarity || 0) || a.name.localeCompare(b.name)
      ),
    [gameData]
  );

  const q = search.toLowerCase();
  const filtered = useMemo(() => {
    return weapons.filter((w) => {
      if (ownedOnly && !ownedWeaponsMap.has(w.id)) return false;
      if (unlockFilter !== "all" && w.unlockCategory !== unlockFilter) return false;
      if (typeFilter !== "all" && w.type !== typeFilter) return false;
      if (rarityFilter !== "all" && String(w.rarity) !== rarityFilter) return false;
      if (q) {
        const hitChar = (w.bestCharacters || []).some((c) => c.name.toLowerCase().includes(q));
        const hitText =
          w.name.toLowerCase().includes(q) ||
          (w.passive || "").toLowerCase().includes(q) ||
          (w.source || "").toLowerCase().includes(q) ||
          (w.substatName || w.substat || "").toLowerCase().includes(q);
        if (!hitChar && !hitText) return false;
      }
      return true;
    });
  }, [weapons, ownedOnly, ownedWeaponsMap, unlockFilter, typeFilter, rarityFilter, q]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Weapons Archive</h2>
          <p>
            Complete archive of unlockable &amp; gacha weapons with Lv. 90 scaling, acquisition source, passive use cases, owned tracking, and best characters.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button
            className={`btn btn-sm ${ownedOnly ? "btn-primary" : ""}`}
            onClick={() => {
              setOwnedOnly((o) => !o);
              setVisibleCount(60);
            }}
          >
            <CheckCircle2 size={13} /> Owned Weapons ({ownedWeaponsMap.size})
          </button>
          <span className="badge badge-gold num">{filtered.length} / {weapons.length} weapons</span>
        </div>
      </div>

      {(() => {
        const extraFilterCount = [unlockFilter, typeFilter, rarityFilter].filter((v) => v !== "all").length;
        const hasAny = Boolean(search) || ownedOnly || extraFilterCount > 0;
        return (
          <>
            <div className="toolbar" style={{ marginBottom: 10 }}>
              <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 280 }}>
                <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--text-muted)" }} />
                <input
                  className="input"
                  style={{ paddingLeft: 30, width: "100%" }}
                  placeholder="Search weapon, effect, or character..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setVisibleCount(60);
                  }}
                />
              </div>

              <button
                className={`btn btn-sm ${showFilters || extraFilterCount > 0 ? "btn-primary" : ""}`}
                onClick={() => setShowFilters((s) => !s)}
              >
                <SlidersHorizontal size={13} /> Filters{extraFilterCount > 0 ? ` (${extraFilterCount})` : ""}
              </button>

              {hasAny && (
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    setSearch("");
                    setOwnedOnly(false);
                    setUnlockFilter("all");
                    setTypeFilter("all");
                    setRarityFilter("all");
                    setVisibleCount(60);
                  }}
                >
                  Reset
                </button>
              )}
            </div>

            {showFilters && (
              <div className="filter-popover-panel">
                <div className="field">
                  <label>Acquisition Method</label>
                  <select
                    className="select"
                    value={unlockFilter}
                    onChange={(e) => {
                      setUnlockFilter(e.target.value);
                      setVisibleCount(60);
                    }}
                  >
                    <option value="all">All Acquisition Methods</option>
                    <option value="Free Unlockable">Free Unlockable (Craft / Event / Shop / Fishing / Quest)</option>
                    <option value="Wish / Gacha">Wish / Gacha</option>
                    <option value="Battle Pass">Battle Pass</option>
                  </select>
                </div>

                <div className="field">
                  <label>Weapon Type</label>
                  <select
                    className="select"
                    value={typeFilter}
                    onChange={(e) => {
                      setTypeFilter(e.target.value);
                      setVisibleCount(60);
                    }}
                  >
                    <option value="all">All Types</option>
                    {["sword", "claymore", "polearm", "bow", "catalyst"].map((t) => (
                      <option key={t} value={t}>{t.toUpperCase()}</option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label>Rarity</label>
                  <select
                    className="select"
                    value={rarityFilter}
                    onChange={(e) => {
                      setRarityFilter(e.target.value);
                      setVisibleCount(60);
                    }}
                  >
                    <option value="all">All Rarities</option>
                    <option value="5">5★</option>
                    <option value="4">4★</option>
                    <option value="3">3★</option>
                    <option value="2">2★</option>
                    <option value="1">1★</option>
                  </select>
                </div>
              </div>
            )}
          </>
        );
      })()}

      <div className="grid-cards">
        {filtered.slice(0, visibleCount).map((w) => {
          const ownInfo = ownedWeaponsMap.get(w.id);
          return (
          <div key={w.id} className={`char-card rarity-${w.rarity || 4}`}>
            <div className="char-head">
              <img
                src={w.imageUrl || w.game8ImageUrl}
                alt={w.name}
                className={`avatar rarity-${w.rarity || 4}`}
                style={{ objectFit: "contain", padding: 4 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <strong style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {w.name}
                  </strong>
                  <span className="badge badge-gold">{w.rarity}★</span>
                </div>
                <div className="muted" style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", fontSize: 11.5, marginTop: 2 }}>
                  <WeaponTypeIcon weaponType={w.type} size={13} />
                  <span>{(w.type || "").toUpperCase()}</span>
                  <span>·</span>
                  <span style={{ color: w.unlockCategory === "Free Unlockable" ? "var(--green)" : "var(--text-soft)" }}>
                    {w.source}
                  </span>
                </div>
                {w.unlockDetail && (
                  <div className="muted" style={{ fontSize: 10.5, marginTop: 1 }}>{w.unlockDetail}</div>
                )}
                {ownInfo && (
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                    <span className="badge badge-ready num" style={{ fontSize: 10.5 }}>
                      Owned ×{ownInfo.count}
                    </span>
                    {ownInfo.holders.length > 0 && (
                      <span className="badge" style={{ fontSize: 10.5 }}>
                        On {ownInfo.holders.slice(0, 2).join(", ")}{ownInfo.holders.length > 2 ? ` +${ownInfo.holders.length - 2}` : ""}
                      </span>
                    )}
                    {ownInfo.bagCount > 0 && (
                      <span className="badge badge-gold" style={{ fontSize: 10.5 }}>
                        {ownInfo.bagCount} in Bag
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="stat-strip" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
              <div className="stat-cell">
                <span>Base ATK (Lv.90)</span>
                <strong>{w.baseAtkLv90 || "—"}</strong>
              </div>
              <div className="stat-cell">
                <span>{w.substatName || "Secondary Stat"}</span>
                <strong>{w.substat || "—"}</strong>
              </div>
            </div>

            {w.useCases?.length > 0 && (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {w.useCases.map((uc) => (
                  <span key={uc} className="badge" style={{ fontSize: 10.5, color: "var(--blue)" }}>{uc}</span>
                ))}
              </div>
            )}

            {w.passive && (() => {
              const formattedPassive = formatPassiveBullets(w.passive);
              const isExp = Boolean(expandedPassives[w.id]);
              const isLong = formattedPassive.length > 180;
              return (
                <div className="muted" style={{ fontSize: 12, lineHeight: 1.48, whiteSpace: "pre-line" }}>
                  {isExp || !isLong ? formattedPassive : `${formattedPassive.slice(0, 180).replace(/\s+\S*$/, "")}…`}
                  {isLong && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ marginLeft: 6, padding: "1px 6px", fontSize: 10.5, verticalAlign: "baseline" }}
                      onClick={() => setExpandedPassives((p) => ({ ...p, [w.id]: !p[w.id] }))}
                    >
                      {isExp ? "Less" : "Read more"}
                    </button>
                  )}
                </div>
              );
            })()}

            {w.bestCharacters?.length > 0 && (() => {
              const showAllUsers = Boolean(expandedUsers[w.id]);
              const visibleUsers = showAllUsers ? w.bestCharacters : w.bestCharacters.slice(0, 5);
              return (
                <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                  <div className="muted" style={{ fontSize: 10.5, textTransform: "uppercase", marginBottom: 6 }}>
                    Best Characters ({w.bestCharacters.length})
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
                    {visibleUsers.map((bc) => {
                      const chObj = gameData.characters?.[bc.characterId];
                      return (
                        <button
                          key={bc.characterId}
                          className="char-chip-mini"
                          title={`${bc.name} (${bc.buildLabel}${bc.note ? ` — ${bc.note}` : ""})`}
                          onClick={() => chObj && onOpenChar(chObj, "guide")}
                        >
                          <img src={chObj?.portraitUrl || bc.portraitUrl} alt={bc.name} />
                          <span>{bc.name}</span>
                          {bc.role === "bis" && <span style={{ color: "var(--gold)", fontWeight: 700 }}>BiS</span>}
                        </button>
                      );
                    })}
                    {w.bestCharacters.length > 5 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 7px", fontSize: 11 }}
                        onClick={() => setExpandedUsers((p) => ({ ...p, [w.id]: !p[w.id] }))}
                      >
                        {showAllUsers ? "Fewer" : `+${w.bestCharacters.length - 5} more`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {w.url && (
              <div style={{ marginTop: "auto", fontSize: 11.5 }}>
                <a href={w.url} target="_blank" rel="noreferrer">
                  Game8 Details <ExternalLink size={11} />
                </a>
              </div>
            )}
          </div>
          );
        })}
      </div>

      {filtered.length > visibleCount && (
        <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => setVisibleCount((v) => v + 60)}>
            Showing {visibleCount} of {filtered.length} — Load 60 More
          </button>
          <button className="btn" onClick={() => setVisibleCount(filtered.length)}>
            Show All ({filtered.length})
          </button>
        </div>
      )}
    </div>
  );
}
