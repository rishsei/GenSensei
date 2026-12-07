import React, { useMemo, useState } from "react";
import {
  Heart,
  ShieldAlert,
  Sparkles,
  Search,
  Plus,
  X,
  Trophy,
  Sword,
  Compass,
  SlidersHorizontal,
  Users,
  Layers,
} from "lucide-react";
import {
  rankWishlistCharacters,
  getBestCharTierInfo,
  rankWhitelistFiveStarWeapons,
  computePullRoadmap,
} from "../engine/teamMatcher.js";
import { ElementIcon, WeaponTypeIcon, CollapsibleCard, CharSplashBackdrop, broadcastGroupCollapse, normalizeElement, EditableNumInput } from "./CelestiaDecor.jsx";

export default function ListsManager({
  gameData,
  userProfile,
  onToggleList,
  onUpdatePrefs,
  onUpdatePullBudget,
  onReplaceProfile,
  onOpenChar,
}) {
  const [search, setSearch] = useState("");
  const [targetList, setTargetList] = useState("whitelist");
  const [listsTab, setListsTab] = useState("lists"); // "lists" | "roadmap" | "upgrades"

  const whitelist = userProfile.whitelist || [];
  const blacklist = userProfile.blacklist || [];
  const wishlist = userProfile.wishlist || [];
  const bonus = userProfile.preferences?.nonEndgameWhitelistBonus ?? 12;
  const minReadyScore = userProfile.preferences?.minReadyScore ?? 70;

  const allChars = useMemo(
    () => Object.values(gameData.characters || {}).sort((a, b) => a.name.localeCompare(b.name)),
    [gameData]
  );

  const searchMatches = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return allChars.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 12);
  }, [allChars, search]);

  const wishlistTeamsPreview = useMemo(() => {
    const wSet = new Set(wishlist);
    const bSet = new Set(blacklist);
    if (wSet.size === 0) return [];
    return (gameData.teams || [])
      .filter((t) => {
        const ids = (t.members || []).map((m) => m.characterId);
        return ids.some((id) => wSet.has(id)) && !ids.some((id) => bSet.has(id));
      })
      .slice(0, 16);
  }, [gameData, wishlist, blacklist]);

  const rankedWishlist = useMemo(
    () => rankWishlistCharacters(gameData, userProfile),
    [gameData, userProfile]
  );
  const rankedWishlistIds = useMemo(
    () => rankedWishlist.map((r) => r.character.id),
    [rankedWishlist]
  );

  const whitelistedEarlyConstellations = useMemo(() => {
    const bSet = new Set(blacklist);
    const allTeams = gameData.teams || [];
    const results = [];
    for (const cid of whitelist) {
      if (bSet.has(cid)) continue;
      const ch = gameData.characters?.[cid];
      if (!ch || ch.rarity !== 5 || cid.startsWith("traveler-")) continue;
      const ownedEntry = userProfile.ownedCharacters?.[cid];
      const currentCons = ownedEntry?.owned ? Number(ownedEntry.constellation || 0) : -1;
      const earlyList = (ch.earlyConstellations || []).filter((ec) => {
        if (ec.level > 2) return false;
        if (currentCons >= ec.level) return false;
        return ec.stars >= 3 || (ec.stars >= 2 && ch.constellationPriority === "high") || ch.constellationPriority === "high";
      });
      if (earlyList.length > 0 && (ch.constellationPriority === "high" || earlyList.some((e) => e.stars >= 3))) {
        const { bestTierLabel, bestMetaWeight, bestRole } = getBestCharTierInfo(ch);
        const maxStars = Math.max(0, ...earlyList.map((e) => Number(e.stars) || 0));
        const prioWeight = ch.constellationPriority === "high" ? 12 : ch.constellationPriority === "medium" ? 6 : 0;
        const metaTeamCount = allTeams.filter((t) => (t.members || []).some((m) => m.characterId === cid)).length;
        const consSortScore = bestMetaWeight * 1.4 + maxStars * 6 + prioWeight + Math.min(18, metaTeamCount * 0.4);
        results.push({
          character: ch,
          currentCons,
          isWishlisted: wishlist.includes(cid),
          constellations: earlyList,
          metaTier: bestTierLabel,
          bestRole,
          consSortScore,
        });
      }
    }
    results.sort((a, b) => b.consSortScore - a.consSortScore || a.character.name.localeCompare(b.character.name));
    return results.map((item, idx) => ({ ...item, rank: idx + 1 }));
  }, [gameData, whitelist, blacklist, wishlist, userProfile.ownedCharacters]);

  const fiveStarWeaponPlan = useMemo(
    () => rankWhitelistFiveStarWeapons(gameData, userProfile),
    [gameData, userProfile]
  );

  const roadmap = useMemo(
    () => computePullRoadmap(gameData, userProfile),
    [gameData, userProfile]
  );

  const whitelistAllOwned = () => {
    const bSet = new Set(blacklist);
    const nextWl = new Set(whitelist);
    for (const [cid, ent] of Object.entries(userProfile.ownedCharacters || {})) {
      if (ent?.owned && !bSet.has(cid)) nextWl.add(cid);
    }
    onReplaceProfile?.({ ...userProfile, whitelist: [...nextWl] });
  };

  const renderBucket = (title, icon, desc, ids, listName, badgeClass) => {
    const Icon = icon;
    return (
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon size={17} />
            <strong>{title}</strong>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className={`badge ${badgeClass}`}>{ids.length}</span>
            {ids.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 6px", fontSize: 10.5 }}
                onClick={() => onReplaceProfile?.({ ...userProfile, [listName]: [] })}
                title={`Clear ${title}`}
              >
                Clear
              </button>
            )}
          </div>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>{desc}</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {ids.length === 0 && <span className="muted" style={{ fontSize: 12 }}>None added yet.</span>}
          {ids.map((cid) => {
            const ch = gameData.characters?.[cid];
            if (!ch) return null;
            return (
              <div
                key={cid}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "4px 8px",
                  borderRadius: 9,
                  background: "var(--bg-elev)",
                  border: "1px solid var(--border)",
                }}
              >
                <img
                  src={ch.portraitUrl || ch.game8IconUrl}
                  alt={ch.name}
                  style={{ width: 24, height: 24, borderRadius: 6, objectFit: "cover", cursor: "pointer" }}
                  onClick={() => onOpenChar(ch, "mybuild")}
                />
                <span style={{ fontSize: 12.5, cursor: "pointer" }} onClick={() => onOpenChar(ch, "mybuild")}>
                  {ch.name}
                </span>
                <button
                  className="btn btn-sm"
                  style={{ padding: "1px 4px" }}
                  onClick={() => onToggleList(listName, cid)}
                  title="Remove"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="page-header">
        <div>
          <h2>Whitelist, Blacklist &amp; Pull Roadmap</h2>
          <p>
            Manage favorites, excluded units, Wishlist Meta priority, Pull Budget vs Constellations vs unowned 5★ BiS Weapons.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-sm" onClick={() => broadcastGroupCollapse("lists", true)}>Expand All</button>
          <button className="btn btn-sm" onClick={() => broadcastGroupCollapse("lists", false)}>Collapse All</button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="chip-strip">
        {[
          { id: "lists", label: "My Lists", count: `${(userProfile.whitelist || []).length}/${(userProfile.wishlist || []).length}/${(userProfile.blacklist || []).length}` },
          { id: "roadmap", label: "Pull Roadmap" },
          { id: "upgrades", label: "Constellations & Weapons" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            className={`btn-chip ${listsTab === t.id ? "active" : ""}`}
            onClick={() => setListsTab(t.id)}
          >
            <span>{t.label}</span>
            {t.count && <span className="muted" style={{ fontSize: 10.5, marginLeft: 6 }}>({t.count})</span>}
          </button>
        ))}
      </div>

      {listsTab === "lists" && (
        <>

      {/* 1. Quick Add & List Preferences */}
      <CollapsibleCard
        id="lists-controls"
        group="lists"
        title="Quick Add, Batch Actions &amp; Scoring Preferences"
        icon={<SlidersHorizontal size={16} color="var(--gold)" />}
        headerRight={
          <button className="btn btn-sm" onClick={whitelistAllOwned}>
            + Whitelist All Owned
          </button>
        }
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
          <div className="field" style={{ minWidth: "min(240px, 100%)", flex: 1 }}>
            <label>Quick Add Character to List</label>
            <div style={{ position: "relative" }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: 10, color: "var(--text-muted)" }} />
              <input
                className="input"
                style={{ width: "100%", paddingLeft: 30 }}
                placeholder="Type character name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label>Target List</label>
            <select className="select" value={targetList} onChange={(e) => setTargetList(e.target.value)}>
              <option value="whitelist">Whitelist (Non-Endgame Bonus)</option>
              <option value="blacklist">Blacklist (Exclude Suggestions)</option>
              <option value="wishlist">Wishlist (Future Unlocks)</option>
            </select>
          </div>
          <div className="field">
            <label>Non-Endgame Whitelist Bonus (+pts/unit)</label>
            <EditableNumInput
              min={0}
              max={50}
              fallback={12}
              emptyCommit={0}
              value={bonus}
              onCommit={(v) => onUpdatePrefs({ nonEndgameWhitelistBonus: v })}
            />
          </div>
          <div className="field">
            <label>Ready Build Score Threshold</label>
            <EditableNumInput
              min={40}
              max={95}
              fallback={70}
              value={minReadyScore}
              onCommit={(v) => onUpdatePrefs({ minReadyScore: v })}
            />
          </div>
        </div>

        {searchMatches.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            {searchMatches.map((ch) => {
              const active = (userProfile[targetList] || []).includes(ch.id);
              return (
                <button
                  key={ch.id}
                  className={`btn btn-sm ${active ? "btn-primary" : ""}`}
                  onClick={() => onToggleList(targetList, ch.id)}
                >
                  <img src={ch.portraitUrl || ch.game8IconUrl} alt={ch.name} style={{ width: 20, height: 20, borderRadius: 4 }} />
                  {ch.name}
                  {active ? " ✓" : <Plus size={12} />}
                </button>
              );
            })}
          </div>
        )}
      </CollapsibleCard>

      {/* 2. List Buckets */}
      <CollapsibleCard
        id="lists-buckets"
        group="lists"
        title="Roster Lists (Whitelist / Blacklist / Wishlist)"
        icon={<Users size={16} color="var(--gold)" />}
        badge={<span className="badge num">WL {whitelist.length} · BL {blacklist.length} · Wish {wishlist.length}</span>}
      >
        <div className="grid-cards">
          {renderBucket(
            "Whitelist (Favorites)",
            Heart,
            `Given a +${bonus} point priority bonus per character on non-endgame encounters.`,
            whitelist,
            "whitelist",
            "badge-whitelist"
          )}
          {renderBucket(
            "Blacklist (Excluded)",
            ShieldAlert,
            "Hidden from My Roster and never suggested in advisor or farming tools.",
            blacklist,
            "blacklist",
            "badge-blacklist"
          )}
          {renderBucket(
            "Wishlist (Meta-Ranked)",
            Sparkles,
            "Sorted automatically by Meta tier, curated team synergy, and early constellation value.",
            rankedWishlistIds.length ? rankedWishlistIds : wishlist,
            "wishlist",
            "badge-wishlist"
          )}
        </div>
      </CollapsibleCard>
        </>
      )}

      {listsTab === "roadmap" && (
        <>
      {/* 3. Unified Pull & Primogem Roadmap */}
      <CollapsibleCard
        id="lists-roadmap"
        group="lists"
        title="Unified Pull &amp; Primogem Roadmap (Characters · C1/C2 · 5★ BiS)"
        subtitle="Combine your saved Wishes & Pity with Wishlist characters, early Constellations, and unowned 5★ BiS signatures side-by-side."
        icon={<Compass size={16} color="var(--gold)" />}
        badge={<span className="badge badge-gold num">{roadmap.totalWishes} Saved Wishes</span>}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: 14 }}>
          <div className="field">
            <label>Primogems</label>
            <EditableNumInput
              style={{ width: 115 }}
              min={0}
              fallback={0}
              emptyCommit={0}
              ariaLabel="Primogems"
              value={roadmap.budget.primos}
              onCommit={(v) => onUpdatePullBudget?.({ primogems: v })}
            />
          </div>
          <div className="field">
            <label>Intertwined Fates</label>
            <EditableNumInput
              style={{ width: 115 }}
              min={0}
              fallback={0}
              emptyCommit={0}
              ariaLabel="Intertwined Fates"
              value={roadmap.budget.fates}
              onCommit={(v) => onUpdatePullBudget?.({ fates: v })}
            />
          </div>
          <div className="field">
            <label>Char Banner Pity (0–89)</label>
            <EditableNumInput
              style={{ width: 120 }}
              min={0}
              max={89}
              fallback={0}
              emptyCommit={0}
              ariaLabel="Char Banner Pity (0–89)"
              value={roadmap.budget.charPity}
              onCommit={(v) => onUpdatePullBudget?.({ charPity: v })}
            />
          </div>
          <div className="field">
            <label>Weapon Pity (0–79)</label>
            <EditableNumInput
              style={{ width: 120 }}
              min={0}
              max={79}
              fallback={0}
              emptyCommit={0}
              ariaLabel="Weapon Pity (0–79)"
              value={roadmap.budget.weaponPity}
              onCommit={(v) => onUpdatePullBudget?.({ weaponPity: v })}
            />
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, paddingBottom: 8, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={roadmap.budget.guaranteed}
              onChange={(e) => onUpdatePullBudget?.({ guaranteed: e.target.checked })}
            />
            Next 5★ Guaranteed
          </label>
          <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
            <span className="badge badge-gold num">Soft Pity in {roadmap.charSoftNeeded} pulls</span>
            <span
              className="badge badge-ready num"
              title="Average uses ~62.5 pulls per 5★ (~94 for featured on 50/50); Guaranteed assumes losing 50/50 at 78 pity."
            >
              ~{roadmap.avgLimitedFiveStars ?? roadmap.expectedLimitedFiveStars} Avg Limited 5★ ({roadmap.guaranteedLimitedFiveStars ?? roadmap.expectedLimitedFiveStars} Guaranteed)
            </span>
          </div>
        </div>

        {roadmap.unified.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
            Add characters to your Whitelist or Wishlist to compare next pulls across Characters, C1/C2 Constellations, and 5★ BiS Weapons.
          </p>
        ) : (
          <div className="grid-small">
            {roadmap.unified.map((item) => (
              <div
                key={item.id}
                className="char-card rarity-5"
                style={{ cursor: item.character ? "pointer" : "default", padding: 11 }}
                onClick={() => item.character && onOpenChar(item.character, "mybuild")}
              >
                {item.character && <CharSplashBackdrop character={item.character} />}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span className={`badge ${item.badgeClass}`} style={{ fontSize: 10.5 }}>#{item.rank} {item.kind}</span>
                  <span className="badge badge-gold num" style={{ fontSize: 10.5 }}>Score {item.priorityScore}</span>
                </div>
                <div className="char-head">
                  {item.imageUrl && (
                    <img src={item.imageUrl} alt={item.title} className="avatar rarity-5" style={{ width: 42, height: 42, objectFit: "contain" }} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 13 }}>{item.title}</strong>
                    <div className="muted" style={{ fontSize: 11 }}>{item.sub}</div>
                  </div>
                </div>
                <div className="muted" style={{ fontSize: 11, lineHeight: 1.35 }}>{item.detail}</div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleCard>

      {/* 4. Wishlist Ranking */}
      {rankedWishlist.length > 0 && (
        <CollapsibleCard
          id="lists-wishlist-rank"
          group="lists"
          title="Wishlist Pull Priority Ranking (Meta-First)"
          subtitle="Ranked by Game8 Meta Tier (SS > S+ > S > A+ > A), Meta team versatility, and owned team completions."
          icon={<Trophy size={17} color="var(--gold)" />}
          badge={<span className="badge badge-wishlist num">{rankedWishlist.length} prioritized</span>}
        >
          <div className="grid-cards">
            {rankedWishlist.map((item) => {
              const elNorm = normalizeElement(item.character.element);
              return (
                <div key={item.character.id} className={`char-card rarity-${item.character.rarity || 5} ${elNorm ? `el-border-${elNorm}` : ""}`}>
                  <CharSplashBackdrop character={item.character} />
                  <div className="char-head">
                    <img
                      src={item.character.portraitUrl || item.character.game8IconUrl}
                      alt={item.character.name}
                      className={`avatar rarity-${item.character.rarity || 5}`}
                      style={{ cursor: "pointer" }}
                      onClick={() => onOpenChar(item.character, "guide")}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <strong style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <ElementIcon element={item.character.element} size={13} />
                          <span>#{item.rank} {item.character.name}</span>
                        </strong>
                        <span className="badge badge-gold num">Meta {item.metaTier}</span>
                      </div>
                      <div className="muted num" style={{ fontSize: 11.5, marginTop: 2 }}>
                        Priority Score {item.priorityScore} · {item.metaTeamCount} Meta comps · {item.readyUnlocks} owned teams ready
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-soft)" }}>{item.reason}</div>
                  {item.topPartners?.length > 0 && (
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      Best owned synergy: {item.topPartners.join(", ")}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CollapsibleCard>
      )}
        </>
      )}

      {listsTab === "upgrades" && (
        <>
      {/* 5. High-Value Early Constellations (Meta Priority + Curated Priority label) */}
      <CollapsibleCard
        id="lists-constellations"
        group="lists"
        title="High-Value Early Constellations (Whitelisted 5★ · Meta Priority)"
        subtitle="Ordered by Game8 Meta Tier, C1/C2 star rating, and Curated Constellation Priority for un-unlocked constellations."
        icon={<Sparkles size={16} color="var(--gold)" />}
        badge={
          <span className="badge badge-gold">
            {whitelistedEarlyConstellations.length} {whitelistedEarlyConstellations.length === 1 ? "suggestion" : "suggestions"}
          </span>
        }
      >
        {whitelistedEarlyConstellations.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            No un-unlocked high-value C1/C2 constellations found among your current Whitelisted 5★ characters.
          </p>
        ) : (
          <div className="grid-cards">
            {whitelistedEarlyConstellations.map(({ rank, character: ch, currentCons, isWishlisted, constellations, metaTier }) => {
              const elNorm = normalizeElement(ch.element);
              return (
                <div key={ch.id} className={`char-card rarity-5 ${elNorm ? `el-border-${elNorm}` : ""}`} style={{ borderColor: "var(--border-gold)" }}>
                  <CharSplashBackdrop character={ch} />
                  <div className="char-head">
                    <img
                      src={ch.portraitUrl || ch.game8IconUrl}
                      alt={ch.name}
                      className="avatar rarity-5"
                      style={{ cursor: "pointer" }}
                      onClick={() => onOpenChar(ch, "guide")}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <strong style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <ElementIcon element={ch.element} size={13} />
                          <span>#{rank} {ch.name}</span>
                        </strong>
                        <div style={{ display: "flex", gap: 4 }}>
                          <span className="badge badge-gold">Meta {metaTier}</span>
                          <span className="badge">{currentCons >= 0 ? `C${currentCons}` : "Unowned"}</span>
                        </div>
                      </div>
                      <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                        Priority Tier: {(ch.constellationPriority || "N/A").toUpperCase()}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {constellations.map((ec) => (
                      <div key={ec.level} style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", padding: 8, borderRadius: 8, fontSize: 12 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
                          <strong>C{ec.level} — {ec.name}</strong>
                          {ec.ratingText && <span style={{ color: "var(--gold)" }}>{ec.ratingText}</span>}
                        </div>
                        <div className="muted" style={{ fontSize: 11 }}>{ec.merits || ec.summary}</div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: "flex", gap: 6, marginTop: "auto" }}>
                    <button
                      className={`btn btn-sm ${isWishlisted ? "badge-wishlist" : "btn-primary"}`}
                      onClick={() => onToggleList("wishlist", ch.id)}
                    >
                      <Sparkles size={12} /> {isWishlisted ? "On Wishlist ✓" : "+ Add to Wishlist"}
                    </button>
                    <button className="btn btn-sm" onClick={() => onOpenChar(ch, "guide")}>
                      Build Guide
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleCard>

      {/* 6. 5-Star BiS Weapons Priority (5★ Whitelisted Only, Unowned Only, Lacking Good Alternate Prioritized) */}
      <CollapsibleCard
        id="lists-weapons5"
        group="lists"
        title="5★ BiS Weapon Recommendations (5★ Whitelist Only · Unowned Only)"
        subtitle="Shows only unowned #1 BiS 5★ signatures for 5★ Whitelisted characters, prioritizing units without a strong alternate weapon."
        icon={<Sword size={17} color="var(--gold)" />}
        badge={<span className="badge badge-gold num">{fiveStarWeaponPlan.rankedWeapons.length} unowned BiS 5★</span>}
      >
        {whitelist.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Add 5★ characters to your Whitelist to view unowned BiS weapon priorities.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {fiveStarWeaponPlan.rankedWeapons.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                You already own the 5★ BiS signatures (or 4★ #1 BiS options) for your current 5★ Whitelisted characters.
              </p>
            ) : (
              <div className="grid-cards">
                {fiveStarWeaponPlan.rankedWeapons.map((item) => (
                  <div key={item.weapon.id} className="char-card rarity-5">
                    <div className="char-head">
                      <img
                        src={item.weapon.imageUrl || item.weapon.game8ImageUrl}
                        alt={item.weapon.name}
                        className="avatar rarity-5"
                        style={{ objectFit: "contain", padding: 4 }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <strong style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            #{item.rank} {item.weapon.name}
                          </strong>
                          <span className="badge badge-gold num">Score {item.priorityScore}</span>
                        </div>
                        <div className="muted" style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, marginTop: 2, flexWrap: "wrap" }}>
                          <WeaponTypeIcon weaponType={item.weapon.type} size={13} />
                          <span>{(item.weapon.type || "").toUpperCase()}</span>
                          {item.weapon.substat && (
                            <>
                              <span>·</span>
                              <span>{item.weapon.substat}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <span className={`badge ${item.worthBadgeClass}`}>{item.worthLabel}</span>
                    </div>

                    <div className="muted" style={{ fontSize: 11.5 }}>{item.summary}</div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {item.users.map((u) => (
                        <div
                          key={`${item.weapon.id}-${u.character.id}`}
                          style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 9px", fontSize: 12 }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span
                              style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600, cursor: "pointer" }}
                              onClick={() => onOpenChar(u.character, u.isOwned ? "mybuild" : "guide")}
                            >
                              <ElementIcon element={u.character.element} size={12} />
                              <span>{u.character.name}</span>
                              <span className="muted" style={{ fontWeight: 400, fontSize: 11 }}>({u.metaTier})</span>
                            </span>
                            <span className={`badge ${u.lacksGoodAlt ? "badge-underbuilt" : "badge-usable"}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                              {u.lacksGoodAlt
                                ? `No Strong Alt (Current: ${u.equippedWeaponName})`
                                : `Has Alt: ${u.bestAlt?.weapon?.name} (#${u.bestAlt?.rankNum})`}
                            </span>
                          </div>
                          {u.note && (
                            <div className="muted" style={{ fontSize: 11, marginTop: 4, lineHeight: 1.4 }}>
                              {u.note}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {fiveStarWeaponPlan.excludedAlreadyOwned.length > 0 && (
                <div style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 10, padding: 10 }}>
                  <strong style={{ fontSize: 12.5, color: "var(--gold)" }}>
                    Excluded (Already Owned 5★ BiS Weapons: {fiveStarWeaponPlan.excludedAlreadyOwned.length})
                  </strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    {fiveStarWeaponPlan.excludedAlreadyOwned.map((ex) => (
                      <span key={`${ex.character.id}-${ex.weapon.id}`} className="badge badge-ready" style={{ fontSize: 11 }}>
                        {ex.character.name}: {ex.weapon.name} ✓
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {fiveStarWeaponPlan.noFiveStarNeeded.length > 0 && (
                <div style={{ background: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: 10, padding: 10 }}>
                  <strong style={{ fontSize: 12.5, color: "var(--green)" }}>
                    5★ Whitelisted Units Whose #1 BiS Is Already a 4★ / 3★ Weapon ({fiveStarWeaponPlan.noFiveStarNeeded.length})
                  </strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    {fiveStarWeaponPlan.noFiveStarNeeded.map((nw) => (
                      <button
                        key={nw.character.id}
                        className="char-chip-mini"
                        onClick={() => onOpenChar(nw.character, nw.isOwned ? "mybuild" : "guide")}
                      >
                        <img src={nw.character.portraitUrl || nw.character.game8IconUrl} alt={nw.character.name} />
                        <span>{nw.character.name}</span>
                        {nw.topFourStar && (
                          <span className="badge badge-ready" style={{ fontSize: 10, padding: "1px 5px" }}>
                            BiS: {nw.topFourStar}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </CollapsibleCard>

      {/* 7. Wishlist Teams */}
      {wishlist.length > 0 && (
        <CollapsibleCard
          id="lists-wishteams"
          group="lists"
          title="Curated Teams Featuring Your Wishlist Characters"
          icon={<Layers size={16} color="var(--purple)" />}
          badge={<span className="badge badge-wishlist num">{wishlistTeamsPreview.length} comps</span>}
          defaultOpen={false}
        >
          <div className="grid-cards">
            {wishlistTeamsPreview.map((t) => (
              <div key={t.id} className="card" style={{ background: "var(--bg-elev)", padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <strong style={{ fontSize: 13 }}>{t.name}</strong>
                  <span className="badge">{t.archetype}</span>
                </div>
                <div className="team-row">
                  {t.members.map((m) => {
                    const ch = gameData.characters?.[m.characterId];
                    const isWish = wishlist.includes(m.characterId);
                    const isOwned = Boolean(userProfile.ownedCharacters?.[m.characterId]?.owned);
                    return (
                      <div
                        key={m.characterId}
                        className={`team-slot ${isOwned ? "ready" : "missing"}`}
                        onClick={() => ch && onOpenChar(ch, "guide")}
                      >
                        {ch && <img src={ch.portraitUrl || ch.game8IconUrl} alt={ch.name} style={{ width: 38, height: 38, borderRadius: 8 }} />}
                        <span style={{ fontSize: 11, fontWeight: 600 }}>{ch?.name}</span>
                        <span style={{ fontSize: 10 }} className={isWish ? "badge badge-wishlist" : "muted"}>
                          {isWish ? "Wishlist" : isOwned ? "Owned" : "Missing"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </CollapsibleCard>
      )}
        </>
      )}
    </div>
  );
}
