import React, { useEffect, useMemo, useState } from "react";
import { Upload, Download, History, Search, Heart, ShieldAlert, Sparkles, Edit3, RefreshCw, SlidersHorizontal, Share2 } from "lucide-react";
import { evaluateCharacterBuild } from "../engine/buildEvaluator.js";
import { importGoodJson } from "../engine/goodImporter.js";
import {
  listProfileBackups,
  createProfileSnapshot,
  restoreProfileSnapshot,
  syncUidShowcase,
  normalizeProfileShape,
  isCelestiaProfileJson,
  mergeUserProfiles,
} from "../engine/storageAdapter.js";
import { ElementIcon, WeaponTypeIcon, ScoreRing, ModalPortal, CharSplashBackdrop, normalizeElement } from "./CelestiaDecor.jsx";

const TIER_RANK_ORDER = {
  SS: 7,
  "S+": 6,
  S: 5,
  "A+": 4,
  A: 3,
  B: 2,
  C: 1,
  D: 0,
};

function getBestMetaTier(ch) {
  const entries = Object.entries(ch?.tierRatings || {});
  let bestLabel = null;
  let bestRole = ch?.roles?.[0] || "flex";
  let bestRank = -1;
  for (const [role, val] of entries) {
    const r = TIER_RANK_ORDER[val];
    if (r !== undefined && r > bestRank) {
      bestRank = r;
      bestLabel = val;
      bestRole = role;
    }
  }
  return { bestLabel, bestRole, bestRank };
}

export default function RosterManager({
  gameData,
  userProfile,
  storageMode = "server",
  onSaveEntry,
  onBulkImport,
  onImportFullProfile,
  onRestoreProfile,
  onResetData,
  onToggleList,
  onOpenChar,
  onJumpToLists,
  onOpenShare,
}) {
  const [search, setSearch] = useState("");
  const [elementFilter, setElementFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all"); // all | main-dps | sub-dps | support | healer | shielder | buffer | nightsoul | lunar
  const [tierFilter, setTierFilter] = useState("all"); // all | S+ | SS | S | A | B | C | D | unrated
  const [weaponFilter, setWeaponFilter] = useState("all");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("default");
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(30);
  const [importNotice, setImportNotice] = useState("");
  const [showBackupsModal, setShowBackupsModal] = useState(false);
  const [backups, setBackups] = useState([]);
  const [backupStatus, setBackupStatus] = useState("");
  const [showUidModal, setShowUidModal] = useState(false);
  const [uidInput, setUidInput] = useState(() => userProfile.preferences?.lastUid || "");
  const [uidSyncing, setUidSyncing] = useState(false);
  const [uidStatus, setUidStatus] = useState("");
  const [uidDiffs, setUidDiffs] = useState([]);

  useEffect(() => {
    const saved = userProfile.preferences?.lastUid || "";
    if (saved && !uidInput) setUidInput(saved);
  }, [userProfile.preferences?.lastUid]);

  const ownedRosterCount = useMemo(
    () => Object.values(userProfile.ownedCharacters || {}).filter((c) => c?.owned).length,
    [userProfile.ownedCharacters]
  );

  const minReadyScore = userProfile.preferences?.minReadyScore || 70;
  const whitelist = new Set(userProfile.whitelist || []);
  const blacklist = new Set(userProfile.blacklist || []);
  const wishlist = new Set(userProfile.wishlist || []);

  const evaluatedList = useMemo(() => {
    return Object.values(gameData.characters || {})
      .filter((ch) => !blacklist.has(ch.id)) // Hide blacklisted characters from My Roster
      .map((ch) => {
        const entry = userProfile.ownedCharacters?.[ch.id];
        const ev = evaluateCharacterBuild(ch, entry, minReadyScore, gameData);
        const tierInfo = getBestMetaTier(ch);
        return { ch, entry, ev, tierInfo };
      });
  }, [gameData, userProfile, minReadyScore]);

  const preStatusFiltered = useMemo(() => {
    const q = search.toLowerCase();
    return evaluatedList.filter(({ ch, entry, tierInfo }) => {
      if (q) {
        const wName = (entry?.weaponId ? gameData.weapons?.[entry.weaponId]?.name : "") || "";
        const aName = (entry?.artifactSetId ? gameData.artifacts?.[entry.artifactSetId]?.name : "") || "";
        const hit =
          ch.name.toLowerCase().includes(q) ||
          wName.toLowerCase().includes(q) ||
          aName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (elementFilter !== "all" && ch.element !== elementFilter) return false;
      if (weaponFilter !== "all" && ch.weaponType !== weaponFilter) return false;
      if (rarityFilter !== "all" && String(ch.rarity) !== rarityFilter) return false;
      if (roleFilter !== "all") {
        const hasRole = (ch.roles || []).includes(roleFilter);
        const hasTrait = (ch.traits || []).includes(roleFilter);
        if (!hasRole && !hasTrait) return false;
      }
      if (tierFilter !== "all") {
        const allTiers = Object.values(ch.tierRatings || {});
        if (tierFilter === "top-meta") {
          if (tierInfo.bestRank < 5) return false; // S or SS
        } else if (tierFilter === "unrated") {
          if (allTiers.length > 0) return false;
        } else if (!allTiers.includes(tierFilter)) {
          return false;
        }
      }
      return true;
    });
  }, [evaluatedList, search, elementFilter, weaponFilter, rarityFilter, roleFilter, tierFilter, gameData]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: preStatusFiltered.length,
      owned: 0,
      Ready: 0,
      Usable: 0,
      Underbuilt: 0,
      unowned: 0,
      whitelist: 0,
      wishlist: 0,
    };
    for (const { ch, entry, ev } of preStatusFiltered) {
      if (entry?.owned) counts.owned += 1;
      else counts.unowned += 1;
      if (ev.status in counts) counts[ev.status] += 1;
      if (whitelist.has(ch.id)) counts.whitelist += 1;
      if (wishlist.has(ch.id)) counts.wishlist += 1;
    }
    return counts;
  }, [preStatusFiltered, whitelist, wishlist]);

  const optionCounts = useMemo(() => {
    const element = {};
    const role = {};
    const tier = { "top-meta": 0, SS: 0, S: 0, A: 0, B: 0, C: 0, D: 0, unrated: 0 };
    const weapon = {};
    const rarity = {};
    for (const { ch, tierInfo } of evaluatedList) {
      if (ch.element) element[ch.element] = (element[ch.element] || 0) + 1;
      if (ch.weaponType) weapon[ch.weaponType] = (weapon[ch.weaponType] || 0) + 1;
      if (ch.rarity !== undefined && ch.rarity !== null) {
        const rk = String(ch.rarity);
        rarity[rk] = (rarity[rk] || 0) + 1;
      }
      for (const r of new Set([...(ch.roles || []), ...(ch.traits || [])])) {
        role[r] = (role[r] || 0) + 1;
      }
      const allTiers = Object.values(ch.tierRatings || {});
      if (allTiers.length === 0) tier.unrated += 1;
      if (tierInfo.bestRank >= 5) tier["top-meta"] += 1;
      for (const tv of new Set(allTiers)) {
        if (tv in tier) tier[tv] += 1;
      }
    }
    return { element, role, tier, weapon, rarity };
  }, [evaluatedList]);

  const filtered = useMemo(() => {
    const list = preStatusFiltered.filter(({ ch, entry, ev }) => {
      if (statusFilter === "owned" && !entry?.owned) return false;
      if (statusFilter === "unowned" && entry?.owned) return false;
      if (statusFilter === "whitelist" && !whitelist.has(ch.id)) return false;
      if (statusFilter === "wishlist" && !wishlist.has(ch.id)) return false;
      if (["Ready", "Usable", "Underbuilt", "Unbuilt"].includes(statusFilter) && ev.status !== statusFilter) return false;
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      const aOwned = a.entry?.owned ? 1 : 0;
      const bOwned = b.entry?.owned ? 1 : 0;
      if (sortBy === "default") {
        if (aOwned !== bOwned) return bOwned - aOwned;
        if (a.ev.score !== b.ev.score) return b.ev.score - a.ev.score;
        return a.ch.name.localeCompare(b.ch.name);
      }
      if (sortBy === "score-desc") {
        return b.ev.score - a.ev.score || bOwned - aOwned || a.ch.name.localeCompare(b.ch.name);
      }
      if (sortBy === "score-asc") {
        if (aOwned !== bOwned) return bOwned - aOwned; // put owned needing build first
        return a.ev.score - b.ev.score || a.ch.name.localeCompare(b.ch.name);
      }
      if (sortBy === "tier-desc") {
        return b.tierInfo.bestRank - a.tierInfo.bestRank || b.ev.score - a.ev.score || a.ch.name.localeCompare(b.ch.name);
      }
      if (sortBy === "level-desc") {
        const aLv = aOwned ? Number(a.entry?.level) || 1 : 0;
        const bLv = bOwned ? Number(b.entry?.level) || 1 : 0;
        return bLv - aLv || b.ev.score - a.ev.score || a.ch.name.localeCompare(b.ch.name);
      }
      if (sortBy === "cons-desc") {
        const aC = aOwned ? Number(a.entry?.constellation) || 0 : -1;
        const bC = bOwned ? Number(b.entry?.constellation) || 0 : -1;
        return bC - aC || b.ev.score - a.ev.score || a.ch.name.localeCompare(b.ch.name);
      }
      if (sortBy === "rarity-desc") {
        return (b.ch.rarity || 0) - (a.ch.rarity || 0) || b.ev.score - a.ev.score || a.ch.name.localeCompare(b.ch.name);
      }
      if (sortBy === "name-asc") {
        return a.ch.name.localeCompare(b.ch.name);
      }
      return 0;
    });
    return sorted;
  }, [preStatusFiltered, statusFilter, sortBy, whitelist, wishlist]);

  const handleGoodFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);

      // Auto-detect exported GenSensei / CELESTIA profile vs standard GOOD scanner file
      // Always merge incrementally: preserve previous characters, add new, update existing.
      if (isCelestiaProfileJson(parsed)) {
        const { merged, addedChars, updatedChars, totalOwned } = mergeUserProfiles(userProfile, parsed);
        if (onImportFullProfile) {
          await onImportFullProfile(merged);
        } else {
          onRestoreProfile?.(merged);
        }
        setImportNotice(
          `Merged profile JSON: added ${addedChars} new, updated ${updatedChars} existing (${totalOwned} total owned preserved, ${merged.whitelist.length} Whitelisted, ${merged.wishlist.length} Wishlisted).`
        );
      } else {
        const {
          nextOwned,
          artifactInventory,
          weaponInventory,
          materialInventory,
          hasWeaponsArray,
          hasArtifactsArray,
          hasMaterialsObj,
          addedChars,
          updatedChars,
          totalOwned,
          importedWeapons,
          importedMaterials,
          calculatedCount,
          directStatsCount,
        } = importGoodJson(parsed, gameData, userProfile.ownedCharacters);
        onBulkImport(nextOwned, artifactInventory, weaponInventory, materialInventory, {
          hasWeaponsArray,
          hasArtifactsArray,
          hasMaterialsObj,
        });
        setImportNotice(
          `Imported GOOD data: added ${addedChars} new, updated ${updatedChars} existing (${totalOwned} total owned; ${directStatsCount} direct stats, ${calculatedCount} calculated from gear), ${hasArtifactsArray ? artifactInventory.length : (userProfile.artifactInventory || []).length} bag artifacts, ${hasWeaponsArray ? importedWeapons : (userProfile.weaponInventory || []).length} weapons, and ${importedMaterials} material types.`
        );
      }
    } catch (err) {
      setImportNotice(`Failed to parse JSON file: ${err.message}`);
    }
    e.target.value = "";
  };

  const handleExportProfile = () => {
    const blob = new Blob([JSON.stringify(userProfile, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gensensei_profile_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openBackups = async () => {
    setShowBackupsModal(true);
    setBackupStatus("");
    try {
      const list = await listProfileBackups();
      setBackups(list || []);
    } catch (err) {
      setBackupStatus(`Failed to load backups: ${err.message}`);
    }
  };

  const createSnapshot = async () => {
    try {
      const data = await createProfileSnapshot("manual", userProfile);
      setBackups(data.backups || []);
      setBackupStatus(data.created ? `Created snapshot ${data.created}` : "Snapshot up to date.");
    } catch (err) {
      setBackupStatus(`Snapshot failed: ${err.message}`);
    }
  };

  const restoreSnapshot = async (name) => {
    try {
      const data = await restoreProfileSnapshot(name);
      onRestoreProfile?.(data.userProfile);
      setBackups(data.backups || []);
      setBackupStatus(`Restored ${name} (previous state saved before restore).`);
    } catch (err) {
      setBackupStatus(`Restore failed: ${err.message}`);
    }
  };

  const handleSyncUid = async (e) => {
    e?.preventDefault();
    setUidSyncing(true);
    setUidStatus("");
    setUidDiffs([]);
    try {
      const res = await syncUidShowcase(uidInput, gameData, userProfile);
      onRestoreProfile?.(res.userProfile);
      const who = res.nickname ? `${res.nickname} (AR ${res.ar || "?"})` : `UID ${res.syncedUid}`;
      setUidDiffs(res.diffs || []);
      setUidStatus(
        res.updatedCount > 0
          ? `Synced ${res.updatedCount} showcase character(s) from ${who} (added ${res.addedCount ?? 0} new, updated ${res.updatedExistingCount ?? res.updatedCount} existing; ${res.totalOwned ?? "?"} total kept): ${res.updatedNames.join(", ")}.`
          : `Connected to ${who}, but no matching showcase characters were parsed.`
      );
    } catch (err) {
      setUidStatus(`Sync failed: ${err.message}`);
    } finally {
      setUidSyncing(false);
    }
  };

  const quickToggleOwned = (ch) => {
    const prev = userProfile.ownedCharacters?.[ch.id] || {};
    onSaveEntry(ch.id, {
      ...prev,
      owned: !prev.owned,
      level: prev.level || 90,
      constellation: prev.constellation ?? 0,
      talents: prev.talents || { na: 6, skill: 8, burst: 8 },
      stats: prev.stats || {},
    });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>My Roster &amp; Build Quality</h2>
          <p>
            Manage owned characters, GOOD JSON gear/stats, multi-build quality scores, and artifact constraints.
          </p>
        </div>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          <button
            className="btn btn-sm"
            onClick={() => { setShowUidModal(true); setUidStatus(""); }}
            title="Import your live in-game Character Showcase via Enka.Network using your 9/10-digit UID"
          >
            <RefreshCw size={13} /> Sync UID
          </button>
          <button className="btn btn-sm" onClick={openBackups}>
            <History size={13} /> Backups
          </button>
          {onOpenShare && (
            <button className="btn btn-sm" onClick={onOpenShare} title="Generate a shareable link for your roster or invite friends">
              <Share2 size={13} /> Share
            </button>
          )}
          <button className="btn btn-sm" onClick={handleExportProfile}>
            <Download size={13} /> Export
          </button>
          <label className="btn btn-sm btn-primary" style={{ cursor: "pointer" }} title="Import either a GOOD scanner JSON or an exported GenSensei profile JSON">
            <Upload size={14} /> Import GOOD / Profile
            <input type="file" accept=".json,.good" style={{ display: "none" }} onChange={handleGoodFile} />
          </label>
        </div>
      </div>

      {ownedRosterCount === 0 && (
        <div className="card" style={{ marginBottom: 16, borderColor: "var(--border-gold)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <strong style={{ color: "var(--gold)", fontSize: 15 }}>Welcome to GenSensei — Quick 3-Step Setup</strong>
              <p className="muted" style={{ margin: "3px 0 0", fontSize: 12.5 }}>
                Import your Genshin account via Enka UID, drop a GOOD scanner / GenSensei backup JSON, or mark Owned characters below to unlock team &amp; farming tools. Everything saves privately in your own browser.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn btn-sm" onClick={() => { setShowUidModal(true); setUidStatus(""); }}>
                <RefreshCw size={12} /> 1. Sync UID
              </button>
              <label className="btn btn-sm btn-primary" style={{ cursor: "pointer" }}>
                <Upload size={12} /> 2. Import GOOD / Profile
                <input type="file" accept=".json,.good" style={{ display: "none" }} onChange={handleGoodFile} />
              </label>
              {onJumpToLists && (
                <button className="btn btn-sm" onClick={onJumpToLists}>
                  <Heart size={12} /> 3. Pick Whitelist
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {importNotice && (
        <div className="card" style={{ marginBottom: 16, borderColor: "var(--border-gold)", fontSize: 13 }}>
          {importNotice}
        </div>
      )}

      {/* Compact Always-Available Filter Bar + Expandable Secondary Drawer */}
      {(() => {
        const extraFilterCount = [roleFilter, tierFilter, weaponFilter, rarityFilter].filter((v) => v !== "all").length;
        const hasAnyFilter = search || elementFilter !== "all" || extraFilterCount > 0 || statusFilter !== "all";
        return (
          <>
            <div className="toolbar" style={{ marginBottom: 10 }}>
              <div style={{ position: "relative", flex: "1 1 210px", maxWidth: 280 }}>
                <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--text-muted)" }} />
                <input
                  className="input"
                  style={{ paddingLeft: 32, width: "100%" }}
                  placeholder="Search char, weapon, or set..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <select className="select" value={elementFilter} onChange={(e) => setElementFilter(e.target.value)}>
                <option value="all">All Elements ({evaluatedList.length})</option>
                {["pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro"].map((el) => (
                  <option key={el} value={el}>{el.toUpperCase()} ({optionCounts.element[el] || 0})</option>
                ))}
              </select>

              <select className="select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="default">Sort: Owned → Score</option>
                <option value="score-desc">Sort: Build Score (High → Low)</option>
                <option value="score-asc">Sort: Needs Work (Low → High)</option>
                <option value="tier-desc">Sort: Meta Tier (Highest)</option>
                <option value="level-desc">Sort: Level (High → Low)</option>
                <option value="cons-desc">Sort: Constellation (High → Low)</option>
                <option value="rarity-desc">Sort: Rarity (5★ → 4★)</option>
                <option value="name-asc">Sort: Name (A → Z)</option>
              </select>

              <button
                className={`btn btn-sm ${showFilters || extraFilterCount > 0 ? "btn-primary" : ""}`}
                onClick={() => setShowFilters((s) => !s)}
              >
                <SlidersHorizontal size={13} /> Filters{extraFilterCount > 0 ? ` (${extraFilterCount})` : ""}
              </button>

              {hasAnyFilter && (
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    setSearch("");
                    setElementFilter("all");
                    setRoleFilter("all");
                    setTierFilter("all");
                    setWeaponFilter("all");
                    setRarityFilter("all");
                    setStatusFilter("all");
                  }}
                >
                  Reset
                </button>
              )}
            </div>

            {showFilters && (
              <div className="filter-popover-panel">
                <div className="field">
                  <label>Use Category</label>
                  <select className="select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                    <option value="all">All Use Categories ({evaluatedList.length})</option>
                    <optgroup label="Combat Roles">
                      <option value="main-dps">Main DPS ({optionCounts.role["main-dps"] || 0})</option>
                      <option value="sub-dps">Sub-DPS / Off-Field ({optionCounts.role["sub-dps"] || 0})</option>
                      <option value="support">Support ({optionCounts.role.support || 0})</option>
                    </optgroup>
                    <optgroup label="Utility &amp; Mechanics">
                      <option value="healer">Healer ({optionCounts.role.healer || 0})</option>
                      <option value="shielder">Shielder ({optionCounts.role.shielder || 0})</option>
                      <option value="buffer">Buffer ({optionCounts.role.buffer || 0})</option>
                      <option value="nightsoul">Nightsoul ({optionCounts.role.nightsoul || 0})</option>
                      <option value="lunar">Lunar Reaction ({optionCounts.role.lunar || 0})</option>
                      <option value="stellar">Stellar Reaction ({optionCounts.role.stellar || 0})</option>
                    </optgroup>
                  </select>
                </div>

                <div className="field">
                  <label>Meta Tier</label>
                  <select className="select" value={tierFilter} onChange={(e) => setTierFilter(e.target.value)}>
                    <option value="all">All Meta Tiers ({evaluatedList.length})</option>
                    <option value="top-meta">Meta Top (SS &amp; S) ({optionCounts.tier["top-meta"]})</option>
                    <option value="SS">Tier SS ({optionCounts.tier.SS})</option>
                    <option value="S">Tier S ({optionCounts.tier.S})</option>
                    <option value="A">Tier A ({optionCounts.tier.A})</option>
                    <option value="B">Tier B ({optionCounts.tier.B})</option>
                    <option value="C">Tier C ({optionCounts.tier.C})</option>
                    <option value="D">Tier D ({optionCounts.tier.D})</option>
                    <option value="unrated">Unrated / New ({optionCounts.tier.unrated})</option>
                  </select>
                </div>

                <div className="field">
                  <label>Weapon Type</label>
                  <select className="select" value={weaponFilter} onChange={(e) => setWeaponFilter(e.target.value)}>
                    <option value="all">All Weapons ({evaluatedList.length})</option>
                    {["sword", "claymore", "polearm", "bow", "catalyst"].map((wt) => (
                      <option key={wt} value={wt}>{wt.toUpperCase()} ({optionCounts.weapon[wt] || 0})</option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label>Rarity</label>
                  <select className="select" value={rarityFilter} onChange={(e) => setRarityFilter(e.target.value)}>
                    <option value="all">All Rarities ({evaluatedList.length})</option>
                    <option value="5">5★ ({optionCounts.rarity["5"] || 0})</option>
                    <option value="4">4★ ({optionCounts.rarity["4"] || 0})</option>
                  </select>
                </div>
              </div>
            )}
          </>
        );
      })()}

      <div className="chip-strip">
        {[
          ["all", "All"],
          ["owned", "Owned"],
          ["Ready", "Ready"],
          ["Usable", "Usable"],
          ["Underbuilt", "Underbuilt"],
          ["unowned", "Unowned"],
          ["whitelist", "Whitelisted"],
          ["wishlist", "Wishlisted"],
        ].map(([st, label]) => (
          <button
            key={st}
            className={`btn-chip ${statusFilter === st ? "active" : ""}`}
            onClick={() => setStatusFilter(st)}
          >
            {label} ({statusCounts[st] ?? 0})
          </button>
        ))}
        <span className="muted num" style={{ fontSize: 12.5 }}>Showing {filtered.length}</span>
        {blacklist.size > 0 && (
          <span className="badge badge-blacklist num" style={{ marginLeft: "auto" }}>
            {blacklist.size} blacklisted hidden
          </span>
        )}
      </div>

      <div className="grid-cards">
        {filtered.slice(0, visibleCount).map(({ ch, entry, ev, tierInfo }, idx) => {
          const isOwned = Boolean(entry?.owned);
          const weaponName = entry?.weaponId ? gameData.weapons?.[entry.weaponId]?.name : null;
          const artName = entry?.artifactSetId ? gameData.artifacts?.[entry.artifactSetId]?.name : null;
          const barColor =
            ev.status === "Ready" ? "var(--green)"
              : ev.status === "Usable" ? "var(--blue)"
              : ev.status === "Underbuilt" ? "var(--amber)"
              : "var(--border)";

          const elNorm = normalizeElement(ch.element);
          return (
            <div key={ch.id} className={`char-card rarity-${ch.rarity || 5} ${elNorm ? `el-border-${elNorm}` : ""} ${isOwned ? "owned" : ""}`}>
              <CharSplashBackdrop character={ch} />
              <div className="char-head" style={{ cursor: "pointer" }} onClick={() => onOpenChar(ch, "mybuild")}>
                <img
                  src={ch.portraitUrl || ch.game8IconUrl}
                  alt={ch.name}
                  loading={idx < 18 ? "eager" : "lazy"}
                  decoding="async"
                  fetchPriority={idx < 12 ? "high" : "auto"}
                  className={`avatar rarity-${ch.rarity || 5}`}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {ch.name}
                    </strong>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                      <span className={`badge badge-${ev.status.toLowerCase()}`}>
                        {isOwned ? ev.status : "Unowned"}
                      </span>
                      {isOwned && <ScoreRing value={ev.score} size={36} stroke={3.5} />}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12.5, marginTop: 2, flexWrap: "wrap" }} className="muted num">
                    <ElementIcon element={ch.element} size={13} />
                    <span className={`el-${ch.element}`}>{ch.element?.toUpperCase()}</span>
                    <span>·</span>
                    <WeaponTypeIcon weaponType={ch.weaponType} size={13} />
                    <span style={{ textTransform: "capitalize" }}>{ch.weaponType}</span>
                    <span>· {ch.rarity}★</span>
                    {isOwned && <span>· Lv.{entry.level || 1} C{entry.constellation ?? 0}</span>}
                  </div>
                  {(tierInfo?.bestLabel || ch.roles?.length > 0) && (
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                      {tierInfo?.bestLabel ? (
                        <span className="badge badge-gold" style={{ fontSize: 11, padding: "1px 7px" }}>
                          {tierInfo.bestRole}: {tierInfo.bestLabel}
                        </span>
                      ) : (
                        ch.roles?.[0] && (
                          <span className="badge" style={{ fontSize: 11, padding: "1px 7px" }}>
                            {ch.roles[0]}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>
              </div>

              {isOwned && (
                <>
                  <div className="score-bar-track">
                    <div className="score-bar-fill" style={{ width: `${ev.score}%`, background: barColor }} />
                  </div>
                  <div style={{ fontSize: 12 }} className="muted">
                    {weaponName ? `${weaponName} (Lv.${entry.weaponLevel || 1})` : "No weapon"}
                    {" · "}
                    {artName || "No artifact set"}
                  </div>
                  {entry?.stats && (entry.stats.atk || entry.stats.hp || entry.stats.critRate) && (
                    <div className="stat-strip">
                      <div className="stat-cell"><span>HP</span><strong>{entry.stats.hp || "—"}</strong></div>
                      <div className="stat-cell"><span>ATK</span><strong>{entry.stats.atk || "—"}</strong></div>
                      <div className="stat-cell"><span>EM</span><strong>{entry.stats.em || 0}</strong></div>
                      <div
                        className="stat-cell"
                        title={ev.effectiveStats?.setCritBonus ? `Effective CRIT Rate with 4pc bonus: ${ev.effectiveStats.critRate}%` : ""}
                      >
                        <span>CRIT Rate</span>
                        <strong>
                          {entry.stats.critRate || 0}%{ev.effectiveStats?.setCritBonus ? ` (+${ev.effectiveStats.setCritBonus}%)` : ""}
                        </strong>
                      </div>
                      <div className="stat-cell"><span>CRIT DMG</span><strong>{entry.stats.critDmg || 0}%</strong></div>
                      <div className="stat-cell"><span>ER</span><strong>{entry.stats.er || 100}%</strong></div>
                    </div>
                  )}
                  {ev.buildEvaluations?.length > 1 && (
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {ev.buildEvaluations.map((be) => (
                        <span
                          key={be.buildId}
                          className={`badge badge-${be.status.toLowerCase()}`}
                          style={{ fontSize: 10, padding: "1px 6px" }}
                        >
                          {be.buildLabel}: {be.score}%
                        </span>
                      ))}
                    </div>
                  )}
                  {ev.constraints?.length > 0 && (
                    <div style={{ fontSize: 11, color: ev.constraints[0].includes("overcap") ? "var(--red)" : "var(--blue)" }}>
                      {ev.constraints[0]}
                    </div>
                  )}
                  {ev.gaps.length > 0 && (
                    <ul className="gap-list">
                      {ev.gaps.slice(0, 3).map((g, i) => <li key={i}>{g}</li>)}
                    </ul>
                  )}
                </>
              )}

              <div className="card-footer-actions">
                <button
                  className={`btn btn-sm ${isOwned ? "btn-primary" : ""}`}
                  style={{ whiteSpace: "nowrap" }}
                  onClick={() => quickToggleOwned(ch)}
                >
                  {isOwned ? "Owned ✓" : "+ Own"}
                </button>
                <button
                  className="btn btn-sm"
                  style={{ whiteSpace: "nowrap" }}
                  onClick={() => onOpenChar(ch, "mybuild")}
                >
                  <Edit3 size={12} /> {isOwned ? "Edit & Swaps" : "Setup"}
                </button>
                <div className="card-footer-list-icons">
                  <button
                    className={`btn btn-sm ${whitelist.has(ch.id) ? "badge-whitelist" : ""}`}
                    title="Whitelist (+bonus in non-endgame)"
                    onClick={() => onToggleList("whitelist", ch.id)}
                  >
                    <Heart size={12} />
                  </button>
                  <button
                    className={`btn btn-sm ${blacklist.has(ch.id) ? "badge-blacklist" : ""}`}
                    title="Blacklist (hides from Roster & suggestions)"
                    onClick={() => onToggleList("blacklist", ch.id)}
                  >
                    <ShieldAlert size={12} />
                  </button>
                  <button
                    className={`btn btn-sm ${wishlist.has(ch.id) ? "badge-wishlist" : ""}`}
                    title="Wishlist (future pulls)"
                    onClick={() => onToggleList("wishlist", ch.id)}
                  >
                    <Sparkles size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length > visibleCount && (
        <div style={{ marginTop: 18, display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => setVisibleCount((v) => v + 30)}>
            Showing {visibleCount} of {filtered.length} — Load 30 More
          </button>
          <button className="btn" onClick={() => setVisibleCount(filtered.length)}>
            Show All ({filtered.length})
          </button>
        </div>
      )}

      {showBackupsModal && (
        <ModalPortal>
        <div className="modal-backdrop" onClick={() => setShowBackupsModal(false)}>
          <div className="modal-box" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Profile Snapshots &amp; Recovery</h3>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-sm btn-primary" onClick={createSnapshot}>+ Create Snapshot</button>
                <button className="btn btn-sm" onClick={() => setShowBackupsModal(false)}>Close</button>
              </div>
            </div>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
              Rolling backups are saved automatically to <code>data/backups/</code> before GOOD imports, swaps, and periodic edits (up to 10 snapshots).
            </p>
            {backupStatus && (
              <div style={{ marginBottom: 10, fontSize: 12.5, color: "var(--green)" }}>{backupStatus}</div>
            )}
            {backups.length === 0 ? (
              <p className="muted" style={{ fontSize: 13 }}>No snapshots saved yet. Click "+ Create Snapshot" or import a GOOD file.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {backups.map((b) => (
                  <div
                    key={b.name}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      padding: "9px 12px",
                      background: "var(--bg-card)",
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>{b.name}</div>
                      <div className="muted num" style={{ fontSize: 11 }}>
                        {new Date(b.createdAt).toLocaleString()} · {b.ownedCount} owned chars · {Math.round(b.sizeBytes / 1024)} KB
                      </div>
                    </div>
                    <button className="btn btn-sm" onClick={() => restoreSnapshot(b.name)}>Restore</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        </ModalPortal>
      )}

      {showUidModal && (
        <ModalPortal>
        <div className="modal-backdrop" onClick={() => setShowUidModal(false)}>
          <div className="modal-box" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <RefreshCw size={17} color="var(--gold)" /> Live UID Showcase Sync (Enka.Network)
              </h3>
              <button className="btn btn-sm" onClick={() => setShowUidModal(false)}>Close</button>
            </div>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 0 }}>
              Enter your 9- or 10-digit Genshin Impact UID to pull your public Character Showcase (level, constellation, talents, weapon, and all 5 artifacts with substats). Automatic pre-sync backup is saved first.
            </p>
            {storageMode === "browser" && (
              <div className="badge badge-underbuilt" style={{ display: "block", marginBottom: 10, padding: "8px 10px", fontSize: 12 }}>
                Static host mode: /api/enka proxy is unavailable here, so live Enka UID fetch cannot bypass browser CORS. Use Import GOOD .json, or deploy on Vercel, Netlify, Cloudflare Pages, or Node server.
              </div>
            )}
            <form onSubmit={handleSyncUid} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              <input
                className="input"
                style={{ flex: "1 1 180px", minWidth: 0 }}
                placeholder="e.g. 600000001"
                value={uidInput}
                onChange={(e) => setUidInput(e.target.value)}
                disabled={uidSyncing}
              />
              <button type="submit" className="btn btn-primary" disabled={uidSyncing || !uidInput.trim()}>
                {uidSyncing ? "Syncing..." : "Sync Now"}
              </button>
            </form>
            {uidStatus && (
              <div
                style={{
                  fontSize: 12.5,
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "var(--bg-elev)",
                  border: "1px solid var(--border)",
                  color: uidStatus.startsWith("Sync failed") ? "var(--red)" : "var(--green)",
                }}
              >
                {uidStatus}
                {uidDiffs.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 6, borderTop: "1px solid var(--border)", color: "var(--text)", fontSize: 11.5 }}>
                    <strong style={{ color: "var(--gold)" }}>What Changed Since Last Sync:</strong>
                    {uidDiffs.map((d, di) => (
                      <div key={di} className="muted" style={{ marginTop: 2 }}>
                        • <strong>{d.name}:</strong> {(d.changes || []).join(" · ")}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
