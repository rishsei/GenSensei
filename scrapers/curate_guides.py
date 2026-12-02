"""Offline & post-scrape guide curation and structured formatting for CELESTIA.

Transforms raw scraped KQM / GenshinTrack / Game8 text blobs into clean,
deduplicated, typed structures (`curatedGuide`) for characters, bosses, and
endgame stages while keeping 100% fidelity to scraped source facts.
"""

import re

CANON_CHAR_STOPWORDS = {
    "pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro", "flex",
    "unit", "units", "dps", "support", "sub-dps", "healer", "shielder", "team",
    "teams", "other", "options", "trigger", "enabler", "driver", "battery",
}

KNOWN_SECTION_GROUPS = {
    "overview": {"overview", "playstyles", "pros", "cons"},
    "talents": {"level and talent priority", "talent priority", "talent overview", "talents"},
    "er": {"er requirements", "energy requirements"},
    "gear": {
        "artifact stats", "stat priority", "artifact sets", "reccomended sets",
        "recommended sets", "other sets", "weapons", "recommended swords",
        "other swords", "recommended bows", "other bows", "recommended polearms",
        "other polearms", "recommended claymores", "other claymores",
        "recommended catalysts", "other catalysts", "artifact sets — on-field",
        "artifact sets — off-field",
    },
    "combos": {"combos", "rotations", "combos & rotations", "on-field", "off-field"},
    "constellations": {"constellations", "c1 vs. r1", "c1 vs r1"},
}

MECHANIC_SECTION_HINTS = (
    "bond of life", "hp management", "self-aura", "nightsoul", "fighting spirit",
    "fanfare", "arkhe", "boL", "mechanics", "rotation timing", "icds", "gauge",
)

BOILERPLATE_LINE_RE = re.compile(
    r"^(?:"
    r"calcs?\s+for\s+.*?(?:can\s+be\s+found\s+here|comparisons).*|"
    r"use\s+the\s+energy\s+recharge\s+calculator.*|"
    r"click\s+here\s+for\s+constellation.*|"
    r"for\s+more\s+details\s+on\s+how\s+favonius.*|"
    r"back\s+to\s+top"
    r")$",
    re.I,
)

PATCH_NOTE_RE = re.compile(r"(?:updated\s+for|up\s+to\s+date\s+for)\s+Version\s+([A-Za-z0-9.\sIVX]+?)(?:\)|\.|$)", re.I)


def clean_prose(text: str) -> str:
    """Fix scraper HTML-join artifacts, typos, and stray punctuation spacing."""
    if not text:
        return ""
    t = text.replace("\r\n", "\n").replace("\r", "\n")
    t = re.sub(r"\s+(['’])\s*(s|t|ve|re|ll|d|m)\b", r"\1\2", t)
    t = re.sub(r"\s+([,.;:!?])", r"\1", t)
    t = re.sub(r"\.\.+", lambda m: "…" if len(m.group(0)) >= 3 else ".", t)
    t = t.replace("Reccomended", "Recommended").replace("reccomended", "recommended")
    t = re.sub(r"\bFa\s+ntastic\b", "Fantastic", t)
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in t.split("\n")]
    return "\n".join(ln for ln in lines if ln)


def fix_clipped_tail(text: str, raw_len: int = 0, raw_line_count: int = 0) -> str:
    """Cleanly terminate sections that were clipped at KQM scrape limits."""
    t = (text or "").strip()
    if not t:
        return ""
    was_clipped = raw_line_count >= 35 or raw_len >= 2950
    if not was_clipped:
        return t
    last_line = t.splitlines()[-1].strip()
    if re.search(r'[.!?%)"”\]]$', last_line):
        return t
    # If the trailing line ends mid-sentence, snap back to nearest sentence end if close
    m_all = list(re.finditer(r'[.!?]["”)]?(?:\s|$)', t))
    if m_all and len(t) - m_all[-1].end() <= 240:
        return t[: m_all[-1].end()].strip()
    return f"{t.rstrip(' ,;:-')}…"


def filter_boilerplate_lines(lines: list[str]) -> tuple[list[str], str | None]:
    """Strip dead web CTA lines while capturing Version tags if present."""
    kept = []
    detected_patch = None
    for raw in lines:
        ln = clean_prose(raw)
        if not ln:
            continue
        pm = PATCH_NOTE_RE.search(ln)
        if pm and not detected_patch:
            detected_patch = pm.group(1).strip().rstrip(".")
        if BOILERPLATE_LINE_RE.match(ln):
            continue
        kept.append(ln)
    return kept, detected_patch


def extract_combo_notation_legend(raw_kqm_guides: dict) -> list[dict]:
    """Collect shared KQM Combo Notation legend definitions once globally."""
    legend = {}
    order = []
    for qg in (raw_kqm_guides or {}).values():
        secs = qg.get("sections") or {}
        for sec_name, body in secs.items():
            if "combo" not in sec_name.lower() and "rotation" not in sec_name.lower():
                continue
            lines = (body or "").splitlines()
            in_legend = False
            for ln in lines:
                s = ln.strip()
                if s.lower() == "combo notation":
                    in_legend = True
                    continue
                if in_legend:
                    m = re.match(r"^([A-Za-z0-9()\[\]>/\s]{1,8})\s*=\s*(.+)$", s)
                    if m:
                        sym = m.group(1).strip()
                        meaning = clean_prose(m.group(2).strip())
                        if sym not in legend:
                            legend[sym] = meaning
                            order.append(sym)
                    else:
                        break
    return [{"symbol": k, "meaning": legend[k]} for k in order]


def is_combo_notation(left: str) -> bool:
    """Detect true Genshin notation strings (N3D, tEQ, (EQ) E > Team) vs English phrases."""
    s = (left or "").strip()
    if not s or len(s) > 65:
        return False
    # Reject obvious English headings like "Walk cancel", "Charged Attack cancellation"
    low = s.lower()
    if any(w in low for w in ("cancel", "cancellation", "before", "attack ", "setup", "note", "usage", "variant")):
        return False
    # Must contain mostly notation tokens, digits, > / brackets, E/Q/N/C/D/J/W/P/A
    stripped = re.sub(r"\b(?:team|combo|spam|or|and|with)\b", "", low)
    if re.search(r"[a-z]{5,}", stripped):
        return False
    return bool(re.search(r"(?:[NQCEPDJW]|h\d*E|tE|CA|NA|PA|>)", s))


def tokenize_combo_sequence(seq: str) -> list[str]:
    """Split a combo string into clean keycap tokens for visual rendering."""
    s = (seq or "").replace(">", " → ").strip()
    tokens = []
    for part in re.split(r"\s+", s):
        if not part:
            continue
        if part in ("→", "/", "|", "and", "or", "combo", "spam", "Team"):
            tokens.append(part)
            continue
        # Preserve parenthesized/bracketed short groups or unpack simple clusters like N3D / tEQ / h1EN1
        sub = re.findall(r"\[[^\]]+\]|\([^)]+\)|h\d*E|tE|[hl]?P|CA|NA|[NCAE]\d*|[QDJW]", part)
        if sub and "".join(sub).lower() == part.lower():
            tokens.extend(sub)
        else:
            tokens.append(part)
    return tokens


def parse_pipe_table_lines(lines: list[str]) -> tuple[dict | None, list[str]]:
    """Parse contiguous pipe-delimited rows into { headers, rows } and return leftover notes."""
    table_blocks = []
    current_block = []
    other_lines = []

    for ln in lines:
        if " | " in ln:
            cells = [clean_prose(c.strip()) for c in ln.split(" | ")]
            if len(cells) >= 2:
                current_block.append(cells)
                continue
        if current_block:
            if len(current_block) >= 2:
                table_blocks.append(current_block)
            else:
                other_lines.append(" | ".join(current_block[0]))
            current_block = []
        other_lines.append(ln)

    if current_block:
        if len(current_block) >= 2:
            table_blocks.append(current_block)
        else:
            other_lines.append(" | ".join(current_block[0]))

    if not table_blocks:
        return None, other_lines

    # Prefer the block looking most like an ER matrix / comparison table
    best_block = max(table_blocks, key=len)
    first_row = best_block[0]
    rest_rows = best_block[1:]

    # Handle KQM matrix pattern where row 0 omitted the row-label header:
    # e.g. Header: ["Off-Field", "On-Field"] (len 2), Row 1: ["Double Electro", "100-120%", "100-120%"] (len 3)
    if rest_rows and len(rest_rows[0]) == len(first_row) + 1:
        headers = ["Scenario"] + first_row
        rows = rest_rows
    elif len(first_row) == 2 and all("%" in r[1] for r in best_block):
        # All lines are 2-column Scenario | Range pairs without a header row
        headers = ["Scenario", "ER Requirement"]
        rows = best_block
    elif len(rest_rows) >= 1 and all(len(r) == len(first_row) for r in rest_rows):
        # Check if first_row actually contains values (like "Solo Electro | 200-220%")
        if len(first_row) == 2 and any(char.isdigit() for char in first_row[1]):
            headers = ["Condition", "ER Requirement"]
            rows = best_block
        else:
            headers = first_row
            rows = rest_rows
    else:
        max_cols = max(len(r) for r in best_block)
        headers = first_row if len(first_row) == max_cols else [f"Column {i + 1}" for i in range(max_cols)]
        rows = rest_rows if len(first_row) == max_cols else best_block
        rows = [r + [""] * (len(headers) - len(r)) for r in rows]

    return {"headers": headers, "rows": rows}, other_lines


def parse_combos_section(raw_body: str) -> dict:
    raw_lines = (raw_body or "").splitlines()
    # Strip repeated "Combo Notation\nX = Y" legend block
    cleaned_pre = []
    skip_legend = False
    for ln in raw_lines:
        s = ln.strip()
        if s.lower() == "combo notation":
            skip_legend = True
            continue
        if skip_legend:
            if re.match(r"^[A-Za-z0-9()\[\]>/\s]{1,8}\s*=\s*.+$", s):
                continue
            skip_legend = False
        cleaned_pre.append(s)

    lines, _ = filter_boilerplate_lines(cleaned_pre)
    text = fix_clipped_tail("\n".join(lines), len(raw_body or ""), len(raw_lines))
    items = []
    notes = []

    for ln in text.splitlines():
        if " | " in ln:
            left, right = ln.split(" | ", 1)
            left = clean_prose(left)
            right = clean_prose(right)
            if is_combo_notation(left):
                items.append({
                    "sequence": left,
                    "tokens": tokenize_combo_sequence(left),
                    "note": right,
                    "isNotation": True,
                })
            else:
                items.append({
                    "sequence": left,
                    "tokens": [],
                    "note": right,
                    "isNotation": False,
                })
        else:
            notes.append(ln)

    return {"items": items, "notes": notes}


def parse_er_section(raw_body: str) -> dict:
    raw_lines = (raw_body or "").splitlines()
    lines, patch = filter_boilerplate_lines(raw_lines)
    table, left_lines = parse_pipe_table_lines(lines)
    notes = []
    for ln in left_lines:
        clean_ln = fix_clipped_tail(ln, len(raw_body or ""), len(raw_lines))
        if clean_ln.lower() in ("assumptions:", "notes:"):
            continue
        notes.append(clean_ln)
    return {
        "table": table,
        "notes": notes,
        "patch": patch,
    }


def parse_artifact_stats_section(raw_body: str, fallback_art: dict | None = None) -> dict:
    raw_lines = (raw_body or "").splitlines()
    lines, _ = filter_boilerplate_lines(raw_lines)
    table, left_lines = parse_pipe_table_lines(lines)
    sands = fallback_art.get("sandsStat") if fallback_art else ""
    goblet = fallback_art.get("gobletStat") if fallback_art else ""
    circlet = fallback_art.get("circletStat") if fallback_art else ""
    priority = None
    notes = []

    if table and len(table.get("rows") or []) >= 1:
        hdrs = [h.lower() for h in table["headers"]]
        row0 = table["rows"][0]
        for idx, h in enumerate(hdrs):
            if idx >= len(row0):
                continue
            if "sand" in h:
                sands = row0[idx]
            elif "goblet" in h:
                goblet = row0[idx]
            elif "circlet" in h:
                circlet = row0[idx]

    for ln in left_lines:
        m_p = re.match(r"^(?:Stat\s+Priority|Substats)\s*:?\s*(.+)$", ln, re.I)
        if m_p and not priority:
            priority = m_p.group(1).strip()
        else:
            notes.append(ln)

    if not priority and fallback_art and fallback_art.get("subStats"):
        priority = " > ".join(fallback_art["subStats"])

    full_notes = fix_clipped_tail("\n".join(notes), len(raw_body or ""), len(raw_lines))
    return {
        "sands": sands or None,
        "goblet": goblet or None,
        "circlet": circlet or None,
        "substatPriority": priority,
        "notes": full_notes.splitlines() if full_notes else [],
    }


def parse_entry_pairs_section(raw_body: str) -> dict:
    """Parse sections built from 'Heading/Set | Commentary' rows plus notes."""
    raw_lines = (raw_body or "").splitlines()
    lines, patch = filter_boilerplate_lines(raw_lines)
    text = fix_clipped_tail("\n".join(lines), len(raw_body or ""), len(raw_lines))
    entries = []
    notes = []
    for ln in text.splitlines():
        if " | " in ln:
            left, right = ln.split(" | ", 1)
            entries.append({"title": left.strip(), "note": right.strip()})
        else:
            notes.append(ln)
    return {"entries": entries, "notes": notes, "patch": patch}


def parse_playstyles_section(raw_body: str, pros_raw: str | None, cons_raw: str | None) -> tuple[list[dict], list[str], list[str]]:
    raw_lines = (raw_body or "").splitlines()
    lines, _ = filter_boilerplate_lines(raw_lines)
    text = fix_clipped_tail("\n".join(lines), len(raw_body or ""), len(raw_lines))

    playstyles = []
    top_pros = []
    top_cons = []

    current_ps = None
    mode = "summary"  # summary | pros | cons

    for ln in text.splitlines():
        low = ln.lower()
        if low == "pros":
            mode = "pros"
            continue
        if low == "cons":
            mode = "cons"
            continue
        # Detect short heading starting a new playstyle block (e.g., "On-Field DPS", "Off-Field DPS / Enabler")
        if len(ln) <= 44 and not re.search(r"[.!?]$", ln) and (mode != "summary" or not current_ps or len(current_ps["summary"]) > 0):
            # Avoid misclassifying bullet pros/cons as new playstyle headers when in pros/cons mode
            if mode == "summary" or re.search(r"\b(dps|driver|support|buffer|trigger|enable|focus|hybrid|carry|burst|quickswap)\b", low):
                current_ps = {"name": ln, "summary": [], "pros": [], "cons": []}
                playstyles.append(current_ps)
                mode = "summary"
                continue

        if not current_ps:
            current_ps = {"name": "Primary Playstyle", "summary": [], "pros": [], "cons": []}
            playstyles.append(current_ps)

        if mode == "pros":
            current_ps["pros"].append(ln)
            top_pros.append(ln)
        elif mode == "cons":
            current_ps["cons"].append(ln)
            top_cons.append(ln)
        else:
            current_ps["summary"].append(ln)

    for raw_list, target in ((pros_raw, top_pros), (cons_raw, top_cons)):
        if raw_list:
            pl, _ = filter_boilerplate_lines(raw_list.splitlines())
            for item in pl:
                if item not in target:
                    target.append(item)

    # Collapse summary arrays to clean strings
    for ps in playstyles:
        ps["summary"] = " ".join(ps["summary"]).strip()

    return playstyles, top_pros, top_cons


def parse_kqm_constellations(raw_body: str) -> dict[int, dict]:
    """Strip Kadence Constellation tab bar spam and extract per-constellation verdict."""
    if not raw_body:
        return {}
    raw_lines = raw_body.splitlines()
    # Skip leading "Constellation 1\nConstellation 2...\nConstellation 6" tab bar headers
    lines = []
    started = False
    intro_lines = []
    for ln in raw_lines:
        s = clean_prose(ln)
        if not s:
            continue
        if not started and re.match(r"^Constellation\s+[1-6]$", s, re.I):
            continue
        if not started and re.match(r"^Constellation\s+[1-6]\s*\|", s, re.I):
            started = True
            lines.append(s)
            continue
        if not started:
            intro_lines.append(s)
        else:
            lines.append(s)

    # Filter duplicate standalone "Constellation N" labels and "Constellation Description" labels
    cleaned, _ = filter_boilerplate_lines(lines)
    by_lv: dict[int, dict] = {}
    cur_lv = None
    in_desc = False

    for ln in cleaned:
        m_dup = re.match(r"^Constellation\s+([1-6])$", ln, re.I)
        if m_dup:
            continue
        m_hdr = re.match(r"^Constellation\s+([1-6])\s*\|\s*(.+)$", ln, re.I)
        if m_hdr:
            cur_lv = int(m_hdr.group(1))
            title = m_hdr.group(2).strip("“”\"' ")
            by_lv[cur_lv] = {"title": title, "description": [], "commentary": []}
            in_desc = False
            continue
        if cur_lv is None:
            continue
        if ln.lower() == "constellation description":
            in_desc = True
            continue
        if ln.lower() == "recommended" or ln.lower().startswith("note:"):
            in_desc = False
        # First line after "Constellation Description" is the in-game text; subsequent lines are KQM verdicts
        if in_desc and len(by_lv[cur_lv]["description"]) == 0:
            by_lv[cur_lv]["description"].append(ln)
            in_desc = False
        else:
            in_desc = False
            by_lv[cur_lv]["commentary"].append(ln)

    for lv, obj in by_lv.items():
        obj["description"] = " ".join(obj["description"]).strip()
        obj["commentary"] = fix_clipped_tail("\n".join(obj["commentary"]).strip(), len(raw_body), len(raw_lines))
    return by_lv


def parse_kqm_talent_tips(raw_body: str) -> list[dict]:
    """Strip Kadence NA/Skill/Burst tab nav bar spam and extract per-talent tips."""
    if not raw_body:
        return []
    tab_headers = {
        "normal attack", "charged attack", "plunging attack", "elemental skill",
        "elemental burst", "ascension 1 passive", "ascension 4 passive",
        "night realm’s gift passive", "night realm's gift passive",
        "utility passive", "alternate sprint", "passive",
    }
    raw_lines = raw_body.splitlines()
    lines = []
    seen_bar = False
    for ln in raw_lines:
        s = clean_prose(ln)
        if not s:
            continue
        if not seen_bar and s.lower() in tab_headers:
            continue
        if re.match(r"^.+?\s*\|\s*.+$", s) and any(
            k in s.lower().split("|")[0] for k in ("normal attack", "elemental skill", "elemental burst", "ascension", "passive")
        ):
            seen_bar = True
            lines.append(s)
        elif seen_bar:
            lines.append(s)

    cleaned, _ = filter_boilerplate_lines(lines)
    tips = []
    cur = None
    for ln in cleaned:
        if " | " in ln and any(
            k in ln.lower().split(" | ")[0]
            for k in ("normal attack", "elemental skill", "elemental burst", "ascension", "passive", "sprint")
        ):
            slot, name = [p.strip() for p in ln.split(" | ", 1)]
            cur = {"slot": slot, "name": name, "notes": []}
            tips.append(cur)
        elif ln.lower() in ("talent description",) or ln.lower() in tab_headers:
            continue
        elif cur is not None:
            # Skip verbatim repeated game description prefixes if needed, keep everything clean
            cur["notes"].append(ln)

    for t in tips:
        t["notes"] = fix_clipped_tail("\n".join(t["notes"]), len(raw_body), len(raw_lines))
    return tips


def parse_notable_teammates(raw_body: str, name_to_cid: dict[str, str]) -> list[dict]:
    """Parse KQM Notable Teammates into grouped teammate cards + clickable unit chips."""
    if not raw_body:
        return []
    raw_lines = raw_body.splitlines()
    lines, _ = filter_boilerplate_lines(raw_lines)
    text = fix_clipped_tail("\n".join(lines), len(raw_body), len(raw_lines))

    groups = []
    current = {"groupTitle": "Recommended Teammates", "intro": [], "units": [], "chips": []}
    seen_nav = False

    def resolve_cids(label: str) -> tuple[list[str], bool]:
        starred = "★" in label or "☆" in label
        stripped = re.sub(r"[★☆]", "", label)
        stripped = re.sub(r"\([^)]*\)", "", stripped).strip()
        cids = []
        for token in re.split(r"\s*[,/]\s*|\s+\band\b\s+", stripped):
            t = re.sub(r"^C\d+\+?\s+", "", token.strip(), flags=re.I)
            t = re.sub(r"\s+", " ", t).strip().lower()
            if not t:
                continue
            cid = name_to_cid.get(t) or name_to_cid.get(t.replace(" ", "-"))
            if cid and cid not in cids:
                cids.append(cid)
        return cids, starred

    for ln in text.splitlines():
        if " | " in ln:
            parts = [p.strip() for p in ln.split(" | ")]
            # Detect chip row like "Arlecchino | Yoimiya | Mavuika" vs single "Escoffier | Commentary..."
            if len(parts) >= 3 or (len(parts) == 2 and len(parts[1]) < 36 and resolve_cids(parts[1])[0]):
                for p in parts:
                    cids, starred = resolve_cids(p)
                    current["chips"].append({"label": p, "characterId": cids[0] if cids else None, "characterIds": cids, "starred": starred})
            else:
                cids, starred = resolve_cids(parts[0])
                current["units"].append({
                    "label": parts[0],
                    "characterId": cids[0] if cids else None,
                    "characterIds": cids,
                    "starred": starred,
                    "note": " | ".join(parts[1:]),
                })
        elif len(ln) <= 36 and not re.search(r"[.!?]$", ln):
            # If we already have content in current, start a new group; otherwise treat leading tab labels cleanly
            if current["units"] or current["chips"] or current["intro"]:
                groups.append(current)
            current = {"groupTitle": ln, "intro": [], "units": [], "chips": []}
        else:
            seen_nav = True
            current["intro"].append(ln)

    if current["units"] or current["chips"] or current["intro"]:
        groups.append(current)

    for g in groups:
        g["intro"] = " ".join(g["intro"]).strip()
    return [g for g in groups if g["units"] or g["chips"] or len(g["intro"]) > 20]


def curate_character_guide(char: dict, name_to_cid: dict[str, str]) -> dict:
    """Create structured, deduplicated `curatedGuide` for a single character."""
    kqm = char.get("kqm") or {}
    secs = kqm.get("sections") or {}
    builds = char.get("builds") or []
    primary_build = builds[0] if builds else None
    g8 = char.get("game8") or {}

    sec_lower = {k.lower(): (k, v) for k, v in secs.items() if v}

    def get_sec(*names):
        for n in names:
            hit = sec_lower.get(n.lower())
            if hit:
                return hit[1]
        return None

    # Detect KQM patch tag across sections
    kqm_patch = kqm.get("patch")

    # 1. Overview & Playstyles + Pros/Cons
    play_raw = get_sec("Playstyles", "Overview")
    pros_raw = get_sec("Pros")
    cons_raw = get_sec("Cons")
    playstyles, kqm_pros, kqm_cons = parse_playstyles_section(play_raw or "", pros_raw, cons_raw)

    all_pros = list(kqm_pros)
    for s in char.get("strengths") or []:
        cs = clean_prose(s)
        if cs and cs not in all_pros:
            all_pros.append(cs)

    all_cons = list(kqm_cons)
    for w in char.get("weaknesses") or []:
        cw = clean_prose(w)
        if cw and cw not in all_cons:
            all_cons.append(cw)

    # Extract special mechanic deep-dives (e.g., Bond of Life, HP Management)
    mechanics_notes = []
    consumed_lower = {"overview", "playstyles", "pros", "cons"}
    for lk, (orig_k, body) in sec_lower.items():
        if any(h in lk for h in MECHANIC_SECTION_HINTS):
            consumed_lower.add(lk)
            lines, p = filter_boilerplate_lines(body.splitlines())
            if p and not kqm_patch:
                kqm_patch = p
            mechanics_notes.append({
                "title": orig_k,
                "body": fix_clipped_tail("\n".join(lines), len(body), len(body.splitlines())),
            })

    # 2. Talents
    t_prio_raw = get_sec("Level and Talent Priority", "Talent Priority", "Talents")
    t_over_raw = get_sec("Talent Overview")
    talent_priority_order = (
        (primary_build.get("talentPriority") if primary_build else None)
        or g8.get("talentPriority")
        or []
    )
    t_notes_lines = []
    if primary_build and primary_build.get("talentNotes"):
        t_notes_lines.extend(clean_prose(primary_build["talentNotes"]).splitlines())
    if t_prio_raw:
        pl, p = filter_boilerplate_lines(t_prio_raw.splitlines())
        if p and not kqm_patch:
            kqm_patch = p
        for ln in pl:
            if ln not in t_notes_lines:
                t_notes_lines.append(ln)
    consumed_lower.update({"level and talent priority", "talent priority", "talents", "talent overview"})

    kqm_skill_tips = parse_kqm_talent_tips(t_over_raw or "")

    # 3. ER Requirements
    er_raw = get_sec("ER Requirements", "Energy Requirements")
    er_parsed = parse_er_section(er_raw or "") if er_raw else {"table": None, "notes": [], "patch": None}
    if er_parsed.get("patch") and not kqm_patch:
        kqm_patch = er_parsed["patch"]
    consumed_lower.update({"er requirements", "energy requirements"})

    # 4. Combos & Rotations
    combos_raw = get_sec("Combos", "Rotations", "Combos & Rotations")
    combos_parsed = parse_combos_section(combos_raw or "") if combos_raw else {"items": [], "notes": []}
    # Merge any On-Field / Off-Field combo subsections cleanly if Combos was short
    for lk in ("combos", "rotations", "combos & rotations", "on-field", "off-field"):
        consumed_lower.add(lk)

    # 5. Artifacts & Weapons
    art_stats_raw = get_sec("Artifact Stats", "Stat Priority")
    fallback_ao = primary_build["artifactOptions"][0] if (primary_build and primary_build.get("artifactOptions")) else None
    main_stats = parse_artifact_stats_section(art_stats_raw or "", fallback_ao)
    consumed_lower.update({"artifact stats", "stat priority"})

    art_sets_raw = get_sec("Artifact Sets", "Reccomended Sets", "Recommended Sets", "Artifact Sets — On-Field")
    other_sets_raw = get_sec("Other Sets", "Artifact Sets — Off-Field")
    art_parsed = parse_entry_pairs_section(art_sets_raw or "")
    if art_parsed.get("patch") and not kqm_patch:
        kqm_patch = art_parsed["patch"]
    art_entries = list(art_parsed["entries"])
    art_notes = list(art_parsed["notes"])
    if other_sets_raw:
        op = parse_entry_pairs_section(other_sets_raw)
        art_entries.extend(op["entries"])
        art_notes.extend(op["notes"])
    consumed_lower.update({"artifact sets", "reccomended sets", "recommended sets", "other sets", "artifact sets — on-field", "artifact sets — off-field"})

    weapons_raw = get_sec(
        "Weapons", "Recommended Swords", "Recommended Bows", "Recommended Claymores",
        "Recommended Polearms", "Recommended Catalysts",
    )
    other_wpn_raw = get_sec("Other Swords", "Other Bows", "Other Claymores", "Other Polearms", "Other Catalysts")
    wpn_parsed = parse_entry_pairs_section(weapons_raw or "") if weapons_raw else {"entries": [], "notes": [], "patch": None}
    if other_wpn_raw:
        owp = parse_entry_pairs_section(other_wpn_raw)
        wpn_parsed["entries"].extend(owp["entries"])
        wpn_parsed["notes"].extend(owp["notes"])
    for lk in (
        "weapons", "recommended swords", "other swords", "recommended bows", "other bows",
        "recommended claymores", "other claymores", "recommended polearms", "other polearms",
        "recommended catalysts", "other catalysts",
    ):
        consumed_lower.add(lk)

    # 6. Constellations & C1 vs R1
    const_raw = get_sec("Constellations")
    kqm_const_map = parse_kqm_constellations(const_raw or "")
    c1_r1_raw = get_sec("C1 vs. R1", "C1 vs R1")
    c1_r1_lines, _ = filter_boilerplate_lines((c1_r1_raw or "").splitlines())
    c1_vs_r1 = fix_clipped_tail("\n".join(c1_r1_lines), len(c1_r1_raw or ""), len((c1_r1_raw or "").splitlines()))
    if not c1_vs_r1 and primary_build and primary_build.get("weaponOptions"):
        sig_note = clean_prose(primary_build["weaponOptions"][0].get("note") or "")
        if "c1" in sig_note.lower() or "r1" in sig_note.lower():
            c1_vs_r1 = sig_note
    consumed_lower.update({"constellations", "c1 vs. r1", "c1 vs r1"})

    g8_ratings = {cr["level"]: cr for cr in (g8.get("constellationRatings") or [])}
    merged_consts = []
    for gc in char.get("constellations") or []:
        lv = gc.get("level")
        kc = kqm_const_map.get(lv) or {}
        gr = g8_ratings.get(lv) or {}
        merged_consts.append({
            "level": lv,
            "name": gc.get("name") or kc.get("title") or f"C{lv}",
            "stars": gr.get("stars") or 0,
            "ratingText": gr.get("ratingText"),
            "merits": clean_prose(gr.get("merits") or ""),
            "description": clean_prose(gc.get("summary") or kc.get("description") or ""),
            "kqmVerdict": kc.get("commentary") or "",
        })

    # 7. Teambuilding, Notable Teammates & Archetype Discussions
    notable_raw = get_sec("Notable Teammates")
    teammate_groups = parse_notable_teammates(notable_raw or "", name_to_cid)
    teambuilding_raw = get_sec("Teambuilding")
    tb_lines, _ = filter_boilerplate_lines((teambuilding_raw or "").splitlines())
    consumed_lower.update({"notable teammates", "teambuilding", "example teams", "teams"})

    archetype_notes = []
    for lk, (orig_k, body) in sec_lower.items():
        if lk in consumed_lower:
            continue
        lines, p = filter_boilerplate_lines(body.splitlines())
        if p and not kqm_patch:
            kqm_patch = p
        tbl, rem = parse_pipe_table_lines(lines)
        rem_text = fix_clipped_tail("\n".join(rem), len(body), len(body.splitlines()))
        if rem_text or tbl:
            archetype_notes.append({
                "title": orig_k,
                "table": tbl,
                "body": rem_text,
            })

    return {
        "patch": kqm_patch,
        "overview": clean_prose(char.get("overview") or ""),
        "playstyles": playstyles,
        "pros": all_pros,
        "cons": all_cons,
        "mechanics": mechanics_notes,
        "talents": {
            "priority": talent_priority_order,
            "recLevels": {
                "na": primary_build.get("talentNormalRec") if primary_build else None,
                "skill": primary_build.get("talentSkillRec") if primary_build else None,
                "burst": primary_build.get("talentBurstRec") if primary_build else None,
            },
            "notes": t_notes_lines,
            "skillInsights": kqm_skill_tips,
        },
        "gear": {
            "mainStats": main_stats,
            "statThresholds": clean_prose(primary_build.get("statThresholds") or "") if primary_build else "",
            "artifactSets": art_entries,
            "artifactNotes": art_notes,
            "weaponNotes": wpn_parsed["entries"],
            "weaponExtraNotes": wpn_parsed["notes"],
        },
        "er": er_parsed,
        "combos": combos_parsed,
        "constellations": merged_consts,
        "c1VsR1": c1_vs_r1,
        "teambuilding": {
            "summary": fix_clipped_tail("\n".join(tb_lines), len(teambuilding_raw or ""), len((teambuilding_raw or "").splitlines())),
            "teammateGroups": teammate_groups,
            "archetypes": archetype_notes,
        },
    }


def curate_boss_guide(boss: dict) -> dict:
    """Group flat Game8 strategyNotes + mechanics + TCL RES into a crisp Boss Dossier."""
    raw_notes = boss.get("strategyNotes") or []
    cleaned_notes = [clean_prose(n) for n in raw_notes if clean_prose(n)]

    # Pair short heading lines with following explanatory paragraph(s)
    tactics = []
    cur = None
    for n in cleaned_notes:
        is_heading = (
            len(n) <= 78
            and not re.search(r"[.!?]$", n)
            and n[0].isupper()
        )
        if is_heading:
            cur = {"title": n, "points": []}
            tactics.append(cur)
        else:
            if cur is None:
                cur = {"title": "Encounter Mechanics", "points": []}
                tactics.append(cur)
            cur["points"].append(n)

    # Collapse headings that had 0 following body paragraphs into plain checklist bullets
    polished_tactics = []
    orphan_bullets = []
    for t in tactics:
        if t["points"]:
            polished_tactics.append(t)
        else:
            orphan_bullets.append(t["title"])
    if orphan_bullets:
        polished_tactics.append({"title": "Additional Tips", "points": orphan_bullets})

    mech = boss.get("mechanics") or {}
    bring = []
    avoid = []
    for el in mech.get("immuneElements") or []:
        avoid.append(f"Immune to {el.upper()}")
    for el in mech.get("highResistanceElements") or []:
        avoid.append(f"High {el.upper()} RES")
    if mech.get("requiredAnyElements"):
        bring.append("Element Counter: " + " / ".join(e.upper() for e in mech["requiredAnyElements"]))
    if mech.get("favoredElements"):
        bring.append("Favored Elements: " + ", ".join(e.upper() for e in mech["favoredElements"]))
    if mech.get("needsBowOrRanged"):
        bring.append("Bring Bow / Ranged unit (weakpoints / airborne phase)")
    if mech.get("needsShielder"):
        bring.append("Shielder recommended (punish counter / heavy hits)")
    if mech.get("needsHealer"):
        bring.append("Dedicated Healer recommended (corrosion / HP pressure)")
    if mech.get("needsNightsoul"):
        bring.append("Natlan Nightsoul mechanics break gauge/ward faster")
    if mech.get("needsLunar"):
        bring.append("Lunar / Moonsign reactions favored")

    # Normalize elemental resistances for bar visualization
    res_profile = []
    for k, v in (boss.get("tclResistances") or {}).items():
        val_str = clean_prose(str(v))
        m_num = re.search(r"(-?\d+(?:\.\d+)?)\s*%", val_str)
        num = float(m_num.group(1)) if m_num else None
        tone = "normal"
        if "immune" in val_str.lower() or (num is not None and num >= 90):
            tone = "immune"
        elif num is not None and num >= 50:
            tone = "high"
        elif num is not None and num < 10:
            tone = "weak"
        res_profile.append({
            "element": k.strip(),
            "display": val_str,
            "numeric": num,
            "tone": tone,
        })

    return {
        "bring": bring,
        "avoid": avoid,
        "tactics": polished_tactics,
        "resProfile": res_profile,
        "cleanedNotes": cleaned_notes,
    }


def curate_endgame_guide(eg: dict) -> dict:
    """Split Abyss Half disorders cleanly and normalize blessing text."""
    lld = clean_prose(eg.get("leyLineDisorder") or "")
    blessing = clean_prose(eg.get("blessing") or "")
    first_half = None
    second_half = None
    general = lld

    m1 = re.search(r"First\s+Half\s*:\s*(.+?)(?=・?\s*Second\s+Half\s*:|$)", lld, re.I)
    m2 = re.search(r"Second\s+Half\s*:\s*(.+)$", lld, re.I)
    if m1 or m2:
        first_half = m1.group(1).strip(" ・") if m1 else None
        second_half = m2.group(1).strip(" ・") if m2 else None
        general = ""

    return {
        "disorder": {
            "firstHalf": first_half,
            "secondHalf": second_half,
            "general": general,
        },
        "blessing": blessing,
    }
