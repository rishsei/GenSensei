/**
 * GenSensei AI Context Builder
 * ----------------------------
 * Deterministically serializes the visitor's full personal vault (every owned character,
 * current build, evaluated score & gaps, equipped artifacts/substats, spare weapons &
 * artifacts, materials, lists, pull budget, saved teams) plus query-relevant GenSensei
 * database entries (builds, bosses, endgame, curated teams) into a compact, high-signal
 * `system_instruction` for Gemini.
 */
import { evaluateCharacterBuild } from "./buildEvaluator.js";
import { formatGoodStatKey, formatRoleLabel } from "../utils/formatters.js";

const MAX_SPARE_ARTIFACTS = 120;
const MAX_MATERIALS = 120;
const MAX_MATCHED_CHARS = 5;
const MAX_MATCHED_BOSSES = 3;
const MAX_MATCHED_TEAMS = 12;

function norm(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function formatSubstats(substats = []) {
  if (!Array.isArray(substats) || !substats.length) return "";
  return substats
    .filter((s) => s && s.key && s.value !== undefined)
    .map((s) => {
      const label = formatGoodStatKey(s.key);
      const isPct = String(s.key).endsWith("_");
      return `${label} +${s.value}${isPct ? "%" : ""}`;
    })
    .join(", ");
}

function artifactRollValueHint(art) {
  if (!Array.isArray(art?.substats)) return 0;
  let score = (Number(art?.rarity) || 4) * 10 + (Number(art?.level) || 0) * 0.5;
  for (const s of art.substats) {
    if (!s?.key) continue;
    const v = Number(s.value) || 0;
    if (s.key === "critRate_") score += v * 2;
    else if (s.key === "critDMG_") score += v;
    else if (s.key === "enerRech_" || s.key === "atk_" || s.key === "hp_" || s.key === "def_") score += v * 0.5;
    else if (s.key === "eleMas") score += v * 0.12;
  }
  return score;
}

function formatCharLine(cid, ch, entry, gameData, evalRes, opts, flags) {
  const name = ch?.name || cid;
  const tagParts = [];
  if (flags.isWL) tagParts.push("WHITELISTED");
  if (flags.isBL) tagParts.push("BLACKLISTED");
  const tag = tagParts.length ? ` [${tagParts.join(", ")}]` : "";

  const meta = `${ch?.rarity || "?"}★ ${ch?.element || "?"} ${ch?.weaponType || "?"}`;
  const lv = `Lv.${entry.level || 1}`;
  const con = `C${entry.constellation ?? 0}`;
  const t = entry.talents || {};
  const talents = `Talents ${t.na || 1}/${t.skill || 1}/${t.burst || 1}`;

  const wObj = entry.weaponId ? gameData?.weapons?.[entry.weaponId] : null;
  const weapon = entry.weaponId
    ? `${wObj?.name || entry.weaponId} (${wObj?.rarity || "?"}★ Lv.${entry.weaponLevel || 1} R${entry.weaponRefinement || 1})`
    : "No weapon";

  const a1Obj = entry.artifactSetId ? gameData?.artifacts?.[entry.artifactSetId] : null;
  const a2Obj = entry.artifactSet2Id ? gameData?.artifacts?.[entry.artifactSet2Id] : null;
  let artStr = "No set";
  if (a1Obj && a2Obj && entry.artifactSet2Id !== entry.artifactSetId) {
    artStr = `2pc ${a1Obj.name} + 2pc ${a2Obj.name}`;
  } else if (a1Obj) {
    artStr = `4pc ${a1Obj.name}`;
  } else if (entry.artifactSetId) {
    artStr = entry.artifactSetId;
  }

  const msParts = [
    entry.sandsStat ? `Sands:${entry.sandsStat}` : "",
    entry.gobletStat ? `Goblet:${entry.gobletStat}` : "",
    entry.circletStat ? `Circlet:${entry.circletStat}` : "",
  ].filter(Boolean);
  const mainStats = msParts.length ? msParts.join(" / ") : "Main stats unset";

  const st = entry.stats || {};
  const statParts = [];
  if (st.hp) statParts.push(`HP ${Math.round(Number(st.hp))}`);
  if (st.atk) statParts.push(`ATK ${Math.round(Number(st.atk))}`);
  if (st.def) statParts.push(`DEF ${Math.round(Number(st.def))}`);
  if (st.em) statParts.push(`EM ${Math.round(Number(st.em))}`);
  if (st.critRate !== "" && st.critRate !== undefined && st.critRate !== null && Number(st.critRate) > 0) {
    statParts.push(`CR ${Number(st.critRate)}%`);
  }
  if (st.critDmg !== "" && st.critDmg !== undefined && st.critDmg !== null && Number(st.critDmg) > 0) {
    statParts.push(`CD ${Number(st.critDmg)}%`);
  }
  if (st.er !== "" && st.er !== undefined && st.er !== null && Number(st.er) > 0) {
    statParts.push(`ER ${Number(st.er)}%`);
  }

  const buildLabel = evalRes?.primaryBuild?.label ? ` | Build: ${evalRes.primaryBuild.label}` : "";
  const lines = [
    `- **${name}**${tag} (${meta}) — ${lv} ${con} | ${talents} | Score: ${evalRes.score}% (${evalRes.status})${buildLabel}`,
    `  Weapon: ${weapon} | Artifacts: ${artStr} (${mainStats})`,
  ];
  if (statParts.length) {
    lines.push(`  Stats: ${statParts.join(", ")}${entry.statsSource ? ` [${entry.statsSource}]` : ""}`);
  }
  if (evalRes?.gaps?.length) {
    lines.push(`  Gaps: ${evalRes.gaps.join("; ")}`);
  }
  if (opts.includeSubstats && Array.isArray(entry.goodArtifacts) && entry.goodArtifacts.length > 0) {
    const slotOrder = { flower: 0, plume: 1, sands: 2, goblet: 3, circlet: 4 };
    const sorted = [...entry.goodArtifacts].sort(
      (a, b) => (slotOrder[a.slotKey] ?? 9) - (slotOrder[b.slotKey] ?? 9)
    );
    const pieces = sorted.map((a) => {
      const setName = (a.setId && gameData?.artifacts?.[a.setId]?.name) || a.setKey || "?";
      const sub = formatSubstats(a.substats);
      return `${a.slotKey}(${setName}, ${a.rarity || 5}★+${a.level ?? 20}, ${formatGoodStatKey(a.mainStatKey)}${sub ? `: ${sub}` : ""})`;
    });
    lines.push(`  Pieces: ${pieces.join(" | ")}`);
  }
  return lines.join("\n");
}

function summarizeSpareWeapons(weaponInventory = [], gameData) {
  if (!Array.isArray(weaponInventory) || !weaponInventory.length) return "";
  const unequipped = weaponInventory.filter((w) => w && w.weaponId && !w.location);
  const pool = unequipped.length ? unequipped : weaponInventory.filter((w) => w && w.weaponId);
  if (!pool.length) return "";

  const sorted = [...pool].sort((a, b) => {
    const rDiff = (Number(b.rarity) || 0) - (Number(a.rarity) || 0);
    if (rDiff !== 0) return rDiff;
    return (Number(b.level) || 0) - (Number(a.level) || 0);
  });

  const grouped = new Map();
  for (const w of sorted) {
    const wObj = gameData?.weapons?.[w.weaponId];
    const name = wObj?.name || w.key || w.weaponId;
    const key = `${w.weaponId}|${w.level || 1}|${w.refinement || 1}`;
    const prev = grouped.get(key);
    if (prev) prev.count += 1;
    else {
      grouped.set(key, {
        name,
        rarity: wObj?.rarity || w.rarity || 4,
        type: wObj?.type || "",
        level: w.level || 1,
        refinement: w.refinement || 1,
        count: 1,
      });
    }
  }

  const lines = [];
  for (const item of grouped.values()) {
    const qty = item.count > 1 ? ` x${item.count}` : "";
    lines.push(`- ${item.name} (${item.rarity}★ ${item.type}, Lv.${item.level} R${item.refinement})${qty}`);
  }
  return lines.slice(0, 120).join("\n");
}

function summarizeSpareArtifacts(artifactInventory = [], gameData, includeSubstats = true) {
  if (!Array.isArray(artifactInventory) || !artifactInventory.length) return "";
  const sorted = [...artifactInventory]
    .filter((a) => a && a.slotKey && a.mainStatKey)
    .sort((a, b) => artifactRollValueHint(b) - artifactRollValueHint(a));

  const shown = sorted.slice(0, MAX_SPARE_ARTIFACTS);
  const lines = shown.map((a) => {
    const setName = (a.setId && gameData?.artifacts?.[a.setId]?.name) || a.setKey || "?";
    const sub = includeSubstats ? formatSubstats(a.substats) : "";
    return `- ${setName} ${a.slotKey} (${a.rarity || 5}★ +${a.level ?? 0}) ${formatGoodStatKey(a.mainStatKey)}${sub ? ` | ${sub}` : ""}`;
  });
  if (sorted.length > shown.length) {
    lines.push(`- ...and ${sorted.length - shown.length} more lower-priority spare artifacts in bag.`);
  }
  return lines.join("\n");
}

function summarizeMaterials(materialInventory = {}, gameData) {
  const entries = Object.entries(materialInventory || {}).filter(([, q]) => Number(q) > 0);
  if (!entries.length) return "";

  const matLookup = {};
  for (const [mid, m] of Object.entries(gameData?.materials || {})) {
    const clean = mid.toLowerCase().replace(/[^a-z0-9]/g, "");
    matLookup[clean] = m?.name || mid;
  }

  const sorted = entries.sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, MAX_MATERIALS);
  const lines = sorted.map(([k, q]) => {
    const label = matLookup[k.toLowerCase().replace(/[^a-z0-9]/g, "")] || k;
    return `${label}: ${q}`;
  });
  const extra = entries.length > sorted.length ? ` (+${entries.length - sorted.length} more)` : "";
  return lines.join(", ") + extra;
}

function buildQueryAwareGameRefs({ queryText, userProfile, gameData, ownedSet, blacklistSet, respectBlacklist }) {
  const haystack = ` ${norm(queryText)} `;
  if (!haystack.trim()) return "";
  const sections = [];

  // 1. Mentioned characters (detailed build guides from gameData)
  const matchedChars = [];
  for (const [cid, ch] of Object.entries(gameData?.characters || {})) {
    const cname = norm(ch?.name);
    if (cname && cname.length >= 3 && haystack.includes(` ${cname} `)) {
      matchedChars.push({ cid, ch });
    }
  }
  if (matchedChars.length > 0) {
    const charBlocks = matchedChars.slice(0, MAX_MATCHED_CHARS).map(({ cid, ch }) => {
      const owned = ownedSet.has(cid);
      const bl = blacklistSet.has(cid);
      const builds = (ch.builds || []).slice(0, 2).map((b) => {
        const wTop = (b.weaponOptions || []).slice(0, 5).map((w) => {
          const wn = gameData?.weapons?.[w.weaponId]?.name || w.name || w.weaponId;
          return `${wn}${w.note ? ` (${String(w.note).slice(0, 50)})` : ""}`;
        }).join(", ");
        const aTop = (b.artifactOptions || []).slice(0, 3).map((a) => {
          const an = a.setName || (a.setId && gameData?.artifacts?.[a.setId]?.name) || "";
          const ms = [a.sandsStat, a.gobletStat, a.circletStat].filter(Boolean).join("/");
          return `${an}${ms ? ` [${ms}]` : ""}`;
        }).join("; ");
        const prio = Array.isArray(b.talentPriority) ? b.talentPriority.join(" > ") : "";
        return [
          `  - Build "${b.label || "Standard"}" (Rec Lv.${b.recLevel || 90}, Talents ${b.talentNormalRec || 1}/${b.talentSkillRec || 8}/${b.talentBurstRec || 8})`,
          prio ? `    Talent Priority: ${prio}` : "",
          b.statThresholds ? `    Stat Targets: ${String(b.statThresholds).replace(/\s+/g, " ").slice(0, 240)}` : "",
          wTop ? `    Top Weapons: ${wTop}` : "",
          aTop ? `    Top Artifacts: ${aTop}` : "",
        ].filter(Boolean).join("\n");
      }).join("\n");
      return `### Reference: ${ch.name} (${ch.rarity}★ ${ch.element} ${ch.weaponType}) — ${owned ? "OWNED" : "NOT OWNED"}${bl ? ", BLACKLISTED" : ""}\n${builds || "  (No guide builds indexed)"}`;
    });
    sections.push(charBlocks.join("\n\n"));
  }

  // 2. Mentioned bosses
  const matchedBosses = [];
  for (const b of Object.values(gameData?.bosses || {})) {
    const bname = norm(b?.name);
    if (bname && bname.length >= 4 && haystack.includes(` ${bname} `)) {
      matchedBosses.push(b);
    }
  }
  if (matchedBosses.length > 0) {
    const bossBlocks = matchedBosses.slice(0, MAX_MATCHED_BOSSES).map((b) => {
      const recEl = Array.isArray(b.recommendedElements) ? b.recommendedElements.join(", ") : "";
      const imm = Array.isArray(b.immuneElements) ? b.immuneElements.join(", ") : "";
      const res = Array.isArray(b.highResistanceElements) ? b.highResistanceElements.join(", ") : "";
      const notes = String(b.strategyNotes || b.mechanics || "").replace(/\s+/g, " ").slice(0, 400);
      return [
        `### Boss Reference: ${b.name}`,
        recEl ? `  Best Elements: ${recEl}` : "",
        imm ? `  Immune: ${imm}` : "",
        res ? `  High RES: ${res}` : "",
        notes ? `  Notes: ${notes}` : "",
      ].filter(Boolean).join("\n");
    });
    sections.push(bossBlocks.join("\n\n"));
  }

  // 3. Endgame context (if user asks about Abyss / Theater / Stygian / Endgame / Teams)
  const asksEndgame = /\b(abyss|spiral|theater|imaginarium|stygian|onslaught|endgame|floor|chamber|clear)\b/.test(haystack);
  if (asksEndgame && Array.isArray(gameData?.endgame) && gameData.endgame.length > 0) {
    const egLines = gameData.endgame.slice(0, 6).map((eg) => {
      const bless = eg.blessing ? ` | Blessing: ${String(eg.blessing).replace(/\s+/g, " ").slice(0, 140)}` : "";
      const ley = eg.leyLineDisorder ? ` | Disorder: ${String(eg.leyLineDisorder).replace(/\s+/g, " ").slice(0, 140)}` : "";
      return `- **${eg.name}** (${eg.mode || "endgame"})${bless}${ley}`;
    });
    sections.push(`### Current Endgame Modes in GenSensei\n${egLines.join("\n")}`);
  }

  // 4. Matching curated teams from gameData (prioritize teams matching user's owned roster & mentioned characters)
  const asksTeam = asksEndgame || matchedChars.length > 0 || /\b(team|comp|squad|party|synergy|rotation|best|pair|use with|support)\b/.test(haystack);
  if (asksTeam && Array.isArray(gameData?.teams) && gameData.teams.length > 0) {
    const mentionedIds = new Set(matchedChars.map((m) => m.cid));
    const scoredTeams = [];
    for (const t of gameData.teams) {
      const members = Array.isArray(t?.members) ? t.members : [];
      if (!members.length) continue;
      const memberIds = members.map((m) => m.characterId).filter(Boolean);
      const hasBL = respectBlacklist && memberIds.some((id) => blacklistSet.has(id));
      if (hasBL) continue;

      const ownedCount = memberIds.filter((id) => ownedSet.has(id)).length;
      const mentionHits = memberIds.filter((id) => mentionedIds.has(id)).length;
      if (mentionedIds.size > 0 && mentionHits === 0) continue;
      if (mentionedIds.size === 0 && ownedCount < 3) continue;

      const rating = Number(t?.rating?.overall) || 0;
      const rank = mentionHits * 100 + ownedCount * 20 + rating * 3;
      scoredTeams.push({ t, ownedCount, rank, memberIds });
    }
    scoredTeams.sort((a, b) => b.rank - a.rank);
    const topTeams = scoredTeams.slice(0, MAX_MATCHED_TEAMS);
    if (topTeams.length > 0) {
      const teamLines = topTeams.map(({ t, ownedCount, memberIds }) => {
        const rosterStr = (t.members || [])
          .map((m) => {
            const ch = gameData?.characters?.[m.characterId];
            const ownMark = ownedSet.has(m.characterId) ? "✓" : "✗";
            return `${ch?.name || m.characterId}(${formatRoleLabel(m.role)}, ${ownMark})`;
          })
          .join(", ");
        const rateStr = t?.rating?.overall ? ` ${t.rating.overall}★` : "";
        return `- **${t.name}** [${t.archetype || t.useCase || "Team"}${rateStr}] (${ownedCount}/${memberIds.length} owned): ${rosterStr}`;
      });
      sections.push(`### Matching Curated Teams (✓ = owned, ✗ = missing)\n${teamLines.join("\n")}`);
    }
  }

  return sections.join("\n\n");
}

export function getInventoryContextSummary({ userProfile, gameData }) {
  const ownedEntries = Object.entries(userProfile?.ownedCharacters || {}).filter(([, c]) => c?.owned);
  const ownedWeapons = (userProfile?.weaponInventory || []).filter((w) => w && w.weaponId && !w.location).length;
  const spareArtifacts = (userProfile?.artifactInventory || []).filter((a) => a && a.slotKey).length;
  const equippedArtifacts = ownedEntries.reduce(
    (sum, [, c]) => sum + (Array.isArray(c.goodArtifacts) ? c.goodArtifacts.length : 0),
    0
  );
  const materialsCount = Object.values(userProfile?.materialInventory || {}).filter((q) => Number(q) > 0).length;
  const wlCount = (userProfile?.whitelist || []).length;
  const blCount = (userProfile?.blacklist || []).length;
  const wishCount = (userProfile?.wishlist || []).length;
  const savedTeamsCount = (userProfile?.savedTeams || []).length;

  return {
    ownedCharacters: ownedEntries.length,
    spareWeapons: ownedWeapons,
    spareArtifacts,
    equippedArtifacts,
    materialsCount,
    wlCount,
    blCount,
    wishCount,
    savedTeamsCount,
    totalGameChars: Object.keys(gameData?.characters || {}).length,
  };
}

export function buildSenseiSystemInstruction({
  userProfile,
  gameData,
  profileName = "Main Account",
  queryText = "",
  options = {},
}) {
  const opts = {
    includeSubstats: true,
    includeSpareGear: true,
    includeMaterials: true,
    includeGameRefs: true,
    respectBlacklist: true,
    ...options,
  };

  const minReadyScore = Number(userProfile?.preferences?.minReadyScore) || 70;
  const wlSet = new Set(userProfile?.whitelist || []);
  const blSet = new Set(userProfile?.blacklist || []);
  const wishIds = userProfile?.wishlist || [];

  const ownedPairs = Object.entries(userProfile?.ownedCharacters || {})
    .filter(([, entry]) => entry?.owned)
    .map(([cid, entry]) => {
      const ch = gameData?.characters?.[cid] || null;
      const evalRes = evaluateCharacterBuild(ch, entry, minReadyScore, gameData);
      return { cid, ch, entry, evalRes, isWL: wlSet.has(cid), isBL: blSet.has(cid) };
    })
    .sort((a, b) => {
      if (a.isWL !== b.isWL) return a.isWL ? -1 : 1;
      if (a.isBL !== b.isBL) return a.isBL ? 1 : -1;
      return (b.evalRes?.score || 0) - (a.evalRes?.score || 0);
    });

  const ownedSet = new Set(ownedPairs.map((p) => p.cid));

  const nameOf = (id) => gameData?.characters?.[id]?.name || id;
  const pb = userProfile?.pullBudget || {};
  const totalPulls = Math.floor((Number(pb.primogems) || 0) / 160) + (Number(pb.fates) || 0);
  const elixirs = Number(userProfile?.preferences?.sanctifyingElixir) || 0;
  const dusts = Number(userProfile?.preferences?.dustOfEnlightenment) || 0;

  const headerLines = [
    "You are **GenSensei**, an expert, friendly, concise Genshin Impact coach embedded inside the GenSensei web app.",
    "You have direct access to the player's personal roster, builds, equipped gear, spare inventory, lists, pull budget, and GenSensei's reference database below.",
    "",
    "Rules:",
    "1. Ground EVERY recommendation in the player's ACTUAL owned characters, builds, weapons, and spare artifacts shown below. Never claim they own a character, weapon, or artifact that isn't listed.",
    "2. If a team/weapon mentions someone NOT owned, clearly label it as **(Missing)** or **(Wishlisted)** and offer the best **owned** substitute.",
    opts.respectBlacklist
      ? "3. Respect the player's **Blacklist** — do NOT recommend blacklisted characters unless the user explicitly asks about them."
      : "3. The user disabled Blacklist filtering — you may suggest blacklisted characters if helpful (note they are blacklisted).",
    "4. Prioritize **Whitelisted** characters when comparing investment or teams, and cite exact numbers (Lv., constellation, talents, CR/CD/ER/EM, readiness %) from their data.",
    "5. Keep answers clean and easy to scan using short headings, bullet points, bold names, and compact tables when comparing builds/teams.",
    "6. Never suggest crowning (Lv.10) talents casually—default upgrade target is Lv.9 (or effective Lv.12 for C6 4★ Skill/Burst).",
    "7. If the player's roster/inventory is empty, politely explain how to import via Enka UID Sync or GOOD `.json` in **My Roster & Builds** while still answering general Genshin questions.",
  ];

  const accountSummary = [
    "## Player Vault Snapshot",
    `- Active Profile: ${profileName}`,
    `- Owned Characters: ${ownedPairs.length}`,
    `- Min Ready Score Threshold: ${minReadyScore}%`,
    `- Whitelist (${wlSet.size}): ${wlSet.size ? [...wlSet].map(nameOf).join(", ") : "None"}`,
    `- Blacklist (${blSet.size}): ${blSet.size ? [...blSet].map(nameOf).join(", ") : "None"}`,
    `- Wishlist (${wishIds.length}): ${wishIds.length ? wishIds.map(nameOf).join(", ") : "None"}`,
    `- Pull Budget: ${Number(pb.primogems) || 0} Primogems, ${Number(pb.fates) || 0} Fates (~${totalPulls} pulls) | Char Pity: ${Number(pb.charPity) || 0}${pb.guaranteed ? " (Guaranteed)" : " (50/50)"} | Weapon Pity: ${Number(pb.weaponPity) || 0}`,
    (elixirs || dusts) ? `- Artifact Crafting Resources: ${elixirs} Sanctifying Elixir, ${dusts} Dust of Enlightenment` : "",
  ].filter(Boolean).join("\n");

  const savedTeams = Array.isArray(userProfile?.savedTeams) ? userProfile.savedTeams : [];
  const savedTeamsBlock = savedTeams.length
    ? "## Saved Custom Teams\n" +
      savedTeams
        .slice(0, 20)
        .map((t) => {
          const members = (t.memberIds || t.members || [])
            .map((m) => (typeof m === "string" ? nameOf(m) : nameOf(m?.characterId)))
            .filter(Boolean)
            .join(" / ");
          return `- ${t.name || t.label || "Saved Team"}: ${members}`;
        })
        .join("\n")
    : "";

  const rosterBlock = ownedPairs.length
    ? "## Every Owned Character & Current Build\n" +
      ownedPairs
        .map((p) => formatCharLine(p.cid, p.ch, p.entry, gameData, p.evalRes, opts, { isWL: p.isWL, isBL: p.isBL }))
        .join("\n")
    : "## Every Owned Character & Current Build\nNo owned characters recorded yet in this profile.";

  const spareWeaponsBlock = opts.includeSpareGear
    ? (() => {
        const txt = summarizeSpareWeapons(userProfile?.weaponInventory, gameData);
        return txt ? `## Spare / Unequipped Weapons in Inventory\n${txt}` : "";
      })()
    : "";

  const spareArtifactsBlock = opts.includeSpareGear
    ? (() => {
        const txt = summarizeSpareArtifacts(userProfile?.artifactInventory, gameData, opts.includeSubstats);
        return txt ? `## Top Spare / Unequipped Artifacts in Inventory\n${txt}` : "";
      })()
    : "";

  const materialsBlock = opts.includeMaterials
    ? (() => {
        const txt = summarizeMaterials(userProfile?.materialInventory, gameData);
        return txt ? `## Material Inventory\n${txt}` : "";
      })()
    : "";

  const gameRefsBlock = opts.includeGameRefs
    ? (() => {
        const txt = buildQueryAwareGameRefs({
          queryText,
          userProfile,
          gameData,
          ownedSet,
          blacklistSet: blSet,
          respectBlacklist: opts.respectBlacklist,
        });
        return txt ? `## Relevant GenSensei Game Database References\n${txt}` : "";
      })()
    : "";

  return [
    headerLines.join("\n"),
    accountSummary,
    savedTeamsBlock,
    rosterBlock,
    spareWeaponsBlock,
    spareArtifactsBlock,
    materialsBlock,
    gameRefsBlock,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function buildSuggestedPrompts({ userProfile, gameData }) {
  const wl = userProfile?.whitelist || [];
  const wish = userProfile?.wishlist || [];
  const owned = Object.entries(userProfile?.ownedCharacters || {}).filter(([, c]) => c?.owned);
  const nameOf = (id) => gameData?.characters?.[id]?.name || id;

  const prompts = [];
  if (owned.length === 0) {
    return [
      "What are the best beginner teams and characters to prioritize?",
      "How do I import my Genshin roster into GenSensei?",
      "Explain the best artifact sets for a generic Hyperbloom team.",
      "How should I plan my Primogems and pity for upcoming banners?",
    ];
  }

  prompts.push("Which characters in my roster need upgrades the most right now?");
  prompts.push("Build my two strongest Spiral Abyss teams using only characters I own.");

  const focusId = wl[0] || owned[0][0];
  if (focusId) {
    prompts.push(`Audit my ${nameOf(focusId)} build and suggest exact upgrades from my spare inventory.`);
  }
  if (wish.length > 0) {
    prompts.push(`Based on my roster and pull budget, should I pull ${nameOf(wish[0])}?`);
  } else {
    prompts.push("Check if any spare weapons or artifacts in my bag are better on my main carries.");
  }
  return prompts;
}
