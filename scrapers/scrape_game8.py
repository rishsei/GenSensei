import json
import os
import re
from concurrent.futures import ThreadPoolExecutor, as_completed

from common import best_img_src, clean_text, fetch_text, parse_html, slugify

G8_BASE = "https://game8.co"
G8_HUB = "https://game8.co/games/Genshin-Impact/"
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "raw", "game8.json")


def abs_g8(u):
    if not u:
        return None
    if u.startswith("http"):
        return u
    return f"{G8_BASE}{u}"


def parse_boss_links_from_hub(hub_html: str):
    doc = parse_html(hub_html)
    bosses = []
    seen = set()

    # Walk hub sections between Weekly Bosses -> Field Bosses -> Genshin Impact Domains
    for kind, start_marker, end_marker in [
        ("Weekly Boss", "Weekly Bosses", "Field Bosses"),
        ("Field Boss", "Field Bosses", "Genshin Impact Domains"),
    ]:
        s_idx = hub_html.find(start_marker)
        e_idx = hub_html.find(end_marker, s_idx if s_idx != -1 else 0)
        if s_idx == -1:
            continue
        chunk = hub_html[s_idx:(e_idx if e_idx != -1 else s_idx + 20000)]
        sub_doc = parse_html(chunk)
        for a in sub_doc.find_all("a"):
            href = abs_g8(a.attr("href"))
            if not href or "/archives/" not in href or href in seen:
                continue
            name = clean_text(a.text())
            if not name or any(skip in name.lower() for skip in ("all ", "domain", "material", "board", "tier")):
                continue
            img_node = a.find("img")
            img_url = best_img_src(img_node) if img_node else None
            seen.add(href)
            bosses.append({"name": name, "type": kind, "url": href, "imageUrl": img_url})
    return bosses


def parse_boss_page(boss_meta: dict):
    raw = fetch_text(boss_meta["url"])
    doc = parse_html(raw)
    h1 = doc.find("h1")
    title = h1.text() if h1 else boss_meta["name"]

    # Find main boss portrait near top of article only if hub lacked icon
    article = doc.find("div", class_="l-main") or doc
    hero_img = boss_meta.get("imageUrl")
    if not hero_img:
        for img in article.find_all("img"):
            src = best_img_src(img)
            if src and "img.game8.co" in src and "/show" in src:
                alt = (img.attr("alt") or "").lower()
                if boss_meta["name"].lower().split()[0] in alt:
                    hero_img = src
                    break

    location = None
    resin = None
    recommended_chars = []
    recommended_parties = []
    recommended_elements = []
    drops = []
    strategy_notes = []

    for tbl in article.find_all("table"):
        rows = tbl.find_all("tr")
        if not rows:
            continue
        r0_text = rows[0].text()
        full_t = tbl.text()
        # Boss info box (Location / Resin)
        if "Required Resin" in full_t or "Location" in full_t:
            for tr in rows:
                cells = [c.text() for c in tr.find_all(["th", "td"])]
                if len(cells) >= 2:
                    if "Resin" in cells[0]:
                        resin = cells[1]
                    elif "Location" in cells[0]:
                        location = cells[1]

        # Recommended Elements table
        if "Recommended Elements" in r0_text or "Best Elements" in r0_text:
            for a in tbl.find_all("a"):
                im = a.find("img")
                el_txt = clean_text(a.text() or (im.attr("alt") if im else ""))
                for el in ("Pyro", "Hydro", "Electro", "Cryo", "Anemo", "Geo", "Dendro"):
                    if el.lower() in el_txt.lower() and el.lower() not in recommended_elements:
                        recommended_elements.append(el.lower())

        # Best Characters by Role table (Main DPS / Sub DPS / Support)
        if ("Main DPS" in r0_text and "Sub" in r0_text) or ("Main DPS" in full_t and "Support" in full_t and len(rows) <= 5):
            for tr in rows[1:]:
                for a in tr.find_all("a"):
                    im = a.find("img")
                    cname = clean_text(a.text() or (im.attr("alt") if im else "").replace("Genshin - ", ""))
                    if cname and len(cname) < 35 and "/archives/" in (a.attr("href") or ""):
                        recommended_chars.append({
                            "name": cname,
                            "imageUrl": best_img_src(im) if im else None,
                            "note": f"Recommended for {boss_meta['name']}",
                        })

        # Any Recommended Party / Team table (Best Teams, Hyperbloom, Vape, Nightsoul, F2P, etc.)
        is_team_hdr = any(
            k in r0_text
            for k in ("Recommended Party", "Recommended Team", "Team", "Party", "Nightsoul", "Hyperbloom", "Bloom", "Vape", "Free to Play", "F2P")
        )
        if is_team_hdr and "Artifact" not in r0_text and "Board" not in r0_text:
            for tr in rows[1:]:
                members = []
                for a in tr.find_all("a"):
                    im = a.find("img")
                    nm = clean_text(a.text() or (im.attr("alt") if im else "").replace("Genshin - ", ""))
                    if nm and len(nm) < 35 and "/archives/" in (a.attr("href") or ""):
                        if nm not in members:
                            members.append(nm)
                if not members:
                    for td in tr.find_all("td"):
                        nm = clean_text(td.text())
                        if nm and len(nm) < 35:
                            members.append(nm)
                if len(members) >= 3:
                    recommended_parties.append(members[:4])

        # Recommended Characters table (has character links + bullet notes)
        elif any(k in full_t for k in ("・", "•")) and len(rows) >= 2 and "Achievement" not in r0_text and "Jump to" not in r0_text and "Drop" not in r0_text and "Lineup" not in r0_text:
            for tr in rows:
                tds = tr.find_all("td")
                if len(tds) >= 2:
                    cname = clean_text(tds[0].text())
                    note = clean_text(tds[1].text())
                    if cname and len(cname) < 35 and "Artifact" not in cname and boss_meta["name"].split()[0] not in cname:
                        cimg = tds[0].find("img")
                        recommended_chars.append({
                            "name": cname,
                            "imageUrl": best_img_src(cimg) if cimg else None,
                            "note": note,
                        })

        # Drops table
        if "Drop" in r0_text or "Artifact Set Drops" in r0_text:
            for tr in rows[1:]:
                for a in tr.find_all("a"):
                    dn = clean_text(a.text())
                    if dn and dn not in drops:
                        drops.append(dn)
                if not tr.find_all("a"):
                    cells = [c.text() for c in tr.find_all(["td", "th"])]
                    if cells and cells[0] not in drops:
                        drops.append(cells[0])

    # Extract "How to Beat" / Strategy headings & paragraphs safely without crossing <h2> boundaries
    h2_matches = list(re.finditer(r"<h2[^>]*>(.*?)</h2>", raw, re.S | re.I))
    for i, m in enumerate(h2_matches):
        h_txt = clean_text(re.sub(r"<[^>]+>", " ", m.group(1)))
        if any(k in h_txt.lower() for k in ("how to beat", "how to defeat", "strategy", "boss mechanics")):
            start = m.end()
            end = h2_matches[i + 1].start() if i + 1 < len(h2_matches) else len(raw)
            sec_doc = parse_html(raw[start:end])
            for el in sec_doc.find_all(["h3", "p", "li"]):
                t = clean_text(el.text())
                if t and len(t) > 12 and "Jump to" not in t and "Board" not in t and "List of All" not in t:
                    if t not in strategy_notes:
                        strategy_notes.append(t)
                if len(strategy_notes) >= 20:
                    break

    # Deduplicate recommended_chars
    seen_rc = set()
    uniq_rc = []
    for rc in recommended_chars:
        if rc["name"] not in seen_rc:
            seen_rc.add(rc["name"])
            uniq_rc.append(rc)

    return {
        "id": slugify(boss_meta["name"]),
        "name": boss_meta["name"],
        "title": title,
        "type": boss_meta["type"],
        "url": boss_meta["url"],
        "imageUrl": hero_img,
        "location": location,
        "resin": resin,
        "recommendedElements": recommended_elements,
        "recommendedCharacters": uniq_rc[:20],
        "recommendedParties": recommended_parties[:12],
        "strategyNotes": strategy_notes,
        "drops": drops[:20],
    }


def parse_character_builds_index():
    raw = fetch_text("https://game8.co/games/Genshin-Impact/archives/530535")
    doc = parse_html(raw)
    tbls = doc.find_all("table")
    char_urls = {}
    builds_summary = {}

    # Tbl[2]: Best builds table
    if len(tbls) > 2:
        for tr in tbls[2].find_all("tr")[1:]:
            tds = tr.find_all("td")
            if len(tds) >= 2:
                a_char = tds[0].find("a")
                cname = clean_text(a_char.text() if a_char else tds[0].text())
                curl = abs_g8(a_char.attr("href")) if a_char else None
                cimg = tds[0].find("img")
                icon = best_img_src(cimg) if cimg else None
                if cname and curl and "/archives/" in curl:
                    cid = slugify(cname)
                    char_urls[cid] = {"name": cname, "url": curl, "iconUrl": icon}
                    builds_summary[cid] = {
                        "name": cname,
                        "summaryText": clean_text(tds[1].text()),
                    }

    # Tbl[5]: All Playable Characters directory (guarantees complete 129+ list)
    for tbl in tbls:
        if "All Playable Characters" in tbl.find("tr").text() if tbl.find("tr") else False:
            for a in tbl.find_all("a"):
                href = abs_g8(a.attr("href"))
                cname = clean_text(a.text())
                if href and "/archives/" in href and cname:
                    cid = slugify(cname)
                    cimg = a.find("img")
                    icon = best_img_src(cimg) if cimg else None
                    if cid not in char_urls:
                        char_urls[cid] = {"name": cname, "url": href, "iconUrl": icon}
                    elif icon and not char_urls[cid].get("iconUrl"):
                        char_urls[cid]["iconUrl"] = icon
    return char_urls, builds_summary


def parse_character_page(meta: dict):
    raw = fetch_text(meta["url"])
    doc = parse_html(raw)
    article = doc.find("div", class_="l-main") or doc
    cname = meta["name"]

    rarity = None
    element = None
    weapon_type = None
    tier_ratings = {}
    base_stats_lv20 = {}
    max_stats_lv90 = {}
    strengths = []
    weaknesses = []
    ascension_mats = []
    talent_priority = []
    constellation_ratings = []
    char_teams = []
    domain_schedule = {}
    material_totals = {}

    for tbl in article.find_all("table"):
        txt = tbl.text()
        rows = tbl.find_all("tr")
        if not rows:
            continue
        r0 = rows[0].text()

        # Daily Domain & Weekly Boss Drops table
        if "Daily Domain Drops" in r0 and len(rows) >= 2:
            row_txt = " ".join(c.text() for c in rows[1].find_all(["th", "td"]))
            days_m = re.search(r"(Mon/Thu(?:/Sun)?|Tue/Fri(?:/Sun)?|Wed/Sat(?:/Sun)?)", row_txt, re.I)
            days_list = []
            if days_m:
                days_list = [d.strip().title() for d in days_m.group(1).split("/")]
            cells = [clean_text(c.text()) for c in rows[1].find_all(["th", "td"])]
            weekly_boss = None
            weekly_drop = None
            if len(cells) >= 3:
                w_cell = cells[2]
                m_wb = re.search(r"^(.*?)\s+Challenge\s+Reward\s+(.*)$", w_cell, re.I)
                if m_wb:
                    weekly_boss = clean_text(m_wb.group(1))
                    weekly_drop = clean_text(m_wb.group(2))
                else:
                    weekly_boss = clean_text(w_cell)
            domain_schedule = {
                "days": days_list,
                "weeklyBoss": weekly_boss,
                "weeklyDrop": weekly_drop,
            }

        # Total Ascension & Talent Materials summary table
        if "All Ascension Materials Needed" in txt or "All Talent Materials Needed" in txt:
            asc_mora_m = re.search(r"All Ascension Materials Needed.*?Mora\s*[×x]\s*([\d,]+)", txt, re.I)
            tal_mora_m = re.search(r"All Talent Materials Needed.*?Mora\s*[×x]\s*([\d,]+)", txt, re.I)
            if asc_mora_m:
                material_totals["ascensionMora"] = int(asc_mora_m.group(1).replace(",", ""))
            if tal_mora_m:
                material_totals["talentMoraAll3"] = int(tal_mora_m.group(1).replace(",", ""))

        # Profile table
        if "Rarity" in txt and "Element" in txt and "Weapon" in txt:
            for tr in rows:
                cells = [c.text() for c in tr.find_all(["th", "td"])]
                if len(cells) >= 2:
                    k, v = cells[0].lower(), cells[1]
                    if "rarity" in k:
                        rarity = v.count("★") or (5 if "5" in v else 4 if "4" in v else None)
                    elif "element" in k:
                        element = v
                    elif "weapon" in k:
                        weapon_type = v
        # Tier rankings table (only accept valid tier badges like SS, S, A+, A, B, C, D)
        elif "Main DPS" in r0 and "Sub-DPS" in r0 and "Support" in r0 and len(rows) >= 2:
            headers = [c.text() for c in rows[0].find_all(["th", "td"])]
            vals = [c.text() for c in rows[1].find_all(["th", "td"])]
            if any(re.fullmatch(r"(?:SS|S\+|S|A\+|A|B|C|D)", v.strip()) for v in vals):
                for h, v in zip(headers, vals):
                    vs = v.strip()
                    if re.fullmatch(r"(?:SS|S\+|S|A\+|A|B|C|D)", vs):
                        tier_ratings[h] = vs
        # Stats table (Base Value vs Max Value)
        elif "Stat" in r0 and ("Base Value" in r0 or "Max Value" in r0):
            target = base_stats_lv20 if "Base Value" in r0 else max_stats_lv90
            for tr in rows[1:]:
                cells = [c.text() for c in tr.find_all(["th", "td"])]
                if len(cells) >= 2:
                    target[cells[0]] = cells[1]
        # Talent priority table
        elif "1st" in r0 and "2nd" in r0 and "3rd" in r0 and len(rows) >= 2:
            vals = [c.text() for c in rows[1].find_all(["th", "td"])]
            if vals and not talent_priority:
                talent_priority = vals
        # Constellation Rating table (Rating | Constellation Effect / Merits)
        elif "Rating" in r0 and "Constellation" in r0 and len(rows) >= 2:
            for tr in rows[1:]:
                cells = [c.text() for c in tr.find_all(["th", "td"])]
                if len(cells) >= 2:
                    m_c = re.search(r"C([1-6])", cells[0])
                    stars = (cells[1] if len(cells) >= 2 else "").count("★") or tr.text().count("★")
                    if m_c and stars > 0:
                        constellation_ratings.append({
                            "level": int(m_c.group(1)),
                            "stars": stars,
                            "ratingText": "★" * stars + "☆" * (3 - stars),
                            "merits": clean_text(cells[-1]),
                        })
        # Character Best Team / Party table (e.g. "Mitya's Best Stellar-Conduct Team")
        elif ("Team" in r0 or "Party" in r0) and "Alternative" not in r0 and "Tier List" not in r0 and len(rows) >= 2:
            # Extract 4 main slot anchors from row[1] (if 4+ slots in row[1] tds)
            tds = rows[1].find_all("td")
            if len(tds) == 4:
                primary = []
                for td in tds:
                    a = td.find("a")
                    im = td.find("img")
                    nm = clean_text((a.text() if a else "") or (im.attr("alt") if im else "").replace("Genshin - ", ""))
                    nm = re.sub(r"\s*\(C\d+\)", "", nm).strip()
                    if nm and len(nm) < 35:
                        primary.append(nm)
                if len(primary) == 4:
                    char_teams.append({
                        "name": clean_text(r0),
                        "members": primary,
                        "archetype": clean_text(r0),
                    })

    # Strengths & Weaknesses
    for hdr, bucket in [("Strengths", strengths), ("Weaknesses", weaknesses)]:
        m = re.search(rf'<th[^>]*>[^<]*{hdr}[^<]*</th>.*?</tr>(.*?)</table>', raw, re.S | re.I)
        if m:
            sub = parse_html("<table>" + m.group(1) + "</table>")
            for li in sub.find_all(["li", "p", "td"]):
                t = clean_text(li.text())
                if t and len(t) > 5 and t not in bucket:
                    bucket.append(t)

    # Fallback icon from page if missing
    icon_url = meta.get("iconUrl")
    if not icon_url:
        for img in article.find_all("img"):
            src = best_img_src(img)
            alt = (img.attr("alt") or "").lower()
            if src and "img.game8.co" in src and cname.lower().split()[0] in alt:
                icon_url = src
                break

    return {
        "id": slugify(cname),
        "name": cname,
        "url": meta["url"],
        "iconUrl": icon_url,
        "rarity": rarity,
        "element": element,
        "weaponType": weapon_type,
        "tierRatings": tier_ratings,
        "baseStatsLv20": base_stats_lv20,
        "maxStatsLv90": max_stats_lv90,
        "talentPriority": talent_priority,
        "constellationRatings": constellation_ratings,
        "bestTeams": char_teams,
        "domainSchedule": domain_schedule,
        "materialTotals": material_totals,
        "strengths": strengths[:6],
        "weaknesses": weaknesses[:6],
    }


def parse_tier_list():
    raw = fetch_text("https://game8.co/games/Genshin-Impact/archives/297465")
    doc = parse_html(raw)
    tbls = doc.find_all("table")
    tiers = {}
    # Tbl[2] is Main Tier List: rows correspond to SS, S, A, B, C, D tiers with cols Main DPS, Sub-DPS, Support
    main_tbl = None
    for t in tbls:
        rows = t.find_all("tr")
        if rows and "Main DPS" in rows[0].text() and "Sub-DPS" in rows[0].text() and len(rows) >= 6:
            main_tbl = t
            break
    if main_tbl:
        rows = main_tbl.find_all("tr")
        roles = [c.text() for c in rows[0].find_all(["th", "td"]) if c.text()]
        fallback_labels = ["SS", "S", "A+", "A", "B", "C", "D"]
        for r_idx, tr in enumerate(rows[1:]):
            cells = tr.find_all(["th", "td"])
            first_img = cells[0].find("img") if cells else None
            raw_lbl = (first_img.attr("alt") if first_img else "") or (cells[0].text() if cells else "")
            m_lbl = re.search(r"\b(SS|S\+|S|A\+|A|B|C|D)\b", raw_lbl)
            t_label = m_lbl.group(1) if m_lbl else (fallback_labels[r_idx] if r_idx < len(fallback_labels) else f"T{r_idx}")
            role_cells = cells[-3:] if len(cells) >= 3 else cells
            for col_i, td in enumerate(role_cells):
                role_name = roles[col_i] if col_i < len(roles) else f"Role{col_i}"
                for a in td.find_all("a"):
                    cname = clean_text(a.text())
                    if not cname:
                        im = a.find("img")
                        alt = (im.attr("alt") if im else "") or ""
                        cname = re.sub(r"^Genshin\s*-\s*", "", alt, flags=re.I)
                        cname = re.sub(r"\s+(?:Main\s+)?(?:Sub-)?(?:DPS|Support)\s+Rank$", "", cname, flags=re.I)
                        cname = clean_text(cname)
                    if cname:
                        cid = slugify(cname)
                        tiers.setdefault(cid, {})[role_name] = t_label
    return tiers


def parse_weapons():
    pages = [
        (5, "https://game8.co/games/Genshin-Impact/archives/304647"),
        (4, "https://game8.co/games/Genshin-Impact/archives/304730"),
        (3, "https://game8.co/games/Genshin-Impact/archives/304748"),
        (2, "https://game8.co/games/Genshin-Impact/archives/304741"),
        (1, "https://game8.co/games/Genshin-Impact/archives/304746"),
    ]
    weapons = {}
    for rarity, url in pages:
        try:
            raw = fetch_text(url)
        except Exception as e:
            print(f"[WARN] Game8 weapons rarity {rarity}: {e}")
            continue
        doc = parse_html(raw)
        for tbl in doc.find_all("table"):
            rows = tbl.find_all("tr")
            if not rows:
                continue
            hdr = rows[0].text()
            if "Weapon" in hdr and ("Secondary Stat" in hdr or "Rarity" in hdr):
                for tr in rows[1:]:
                    tds = tr.find_all("td")
                    # Row may start with Check td + weapon td + rarity td + type td + stats td
                    if len(tds) < 4:
                        continue
                    # Find first td with an anchor that isn't a weapon type
                    w_td = tds[1] if len(tds) >= 5 else tds[0]
                    t_td = tds[3] if len(tds) >= 5 else tds[2]
                    s_td = tds[4] if len(tds) >= 5 else tds[3]
                    a_w = w_td.find("a")
                    wname = clean_text(a_w.text() if a_w else w_td.text())
                    if not wname:
                        continue
                    wurl = abs_g8(a_w.attr("href")) if a_w else None
                    wimg_node = w_td.find("img")
                    wimg = best_img_src(wimg_node) if wimg_node else None
                    wtype = clean_text(t_td.text())
                    stats_txt = clean_text(s_td.text())
                    wid = slugify(wname)
                    weapons[wid] = {
                        "id": wid,
                        "name": wname,
                        "rarity": rarity,
                        "type": wtype.lower() if wtype else None,
                        "imageUrl": wimg,
                        "url": wurl,
                        "statsAndPassive": stats_txt,
                        "baseAtkLv1": None,
                        "baseAtkLv90": None,
                        "substatLv90": None,
                    }
                    m_sub = re.search(r"2nd Stat \(Lv\. 90\)\s*([A-Za-z %\d.]+?)(?=\s{2,}|Increases|Decreases|When|After|Upon|For|While|All|Each|Equipping|Normal|Charged|Elemental|Gaining|Dealing|Using|If|Has|$)", stats_txt)
                    if m_sub:
                        weapons[wid]["substatLv90"] = clean_text(m_sub.group(1))

    # Also pull Craftable Weapons index for reliable unlock source tagging
    craftable_names = {}
    try:
        cr_doc = parse_html(fetch_text("https://game8.co/games/Genshin-Impact/archives/477241"))
        for tbl in cr_doc.find_all("table"):
            rows = tbl.find_all("tr")
            if rows and "Craftable Weapon" in rows[0].text():
                for tr in rows[1:]:
                    cells = [clean_text(c.text()) for c in tr.find_all(["th", "td"])]
                    if len(cells) >= 2 and cells[0]:
                        craftable_names[slugify(cells[0])] = cells[1]
    except Exception:
        pass

    def classify_source(raw_txt: str, wid: str, rarity_val: int):
        low = (raw_txt or "").lower()
        if wid in craftable_names or any(k in low for k in ("craft", "blacksmith", "forging")):
            return "Craftable"
        if "starglitter" in low or "paimon's bargains" in low:
            return "Paimon's Bargains (Starglitter Shop)"
        if "battle pass" in low or "gnostic" in low:
            return "Battle Pass"
        if "fishing" in low:
            return "Fishing Association"
        if "playstation" in low:
            return "PlayStation Network Promotion"
        if any(k in low for k in ("event", "windblume", "snowstorms", "lantern", "dodoco")):
            return "Event"
        if any(k in low for k in ("quest", "chest", "story", "statue", "sigil", "offering", "mail", "reward", "adventure rank", "talk to", "guyun")):
            return "Quest / Exploration"
        if "standard wish" in low or "wanderlust" in low:
            return "Standard Wish"
        if any(k in low for k in ("wish", "banner", "epitome", "gacha")):
            return "Wish"
        if rarity_val in (1, 2):
            return "Shop / Exploration Chests"
        if rarity_val == 3 and not low:
            return "Wish"
        return None

    # Fetch detail pages for weapons to get Base ATK, scaling, passive, unlock source & Recommended Characters
    detail_targets = [w for w in weapons.values() if w.get("url") and "/archives/" in w["url"]]
    print(f"[Game8] Fetching details & unlock sources for {len(detail_targets)} weapons...")

    def enrich_weapon(w):
        raw = fetch_text(w["url"])
        doc = parse_html(raw)
        article = doc.find("div", class_="l-main") or doc
        tbls = article.find_all("table")
        base_lv1 = None
        base_lv90 = None
        sub_lv90 = w.get("substatLv90")
        sub_name = None
        scaling = []
        passive = None
        unlock_detail = None
        rec_chars = []

        # Inspect "How to Get <Weapon>" section heading (usually <h3> right after <h2>)
        saw_how = False
        for h in article.find_all(["h2", "h3"]):
            ht = clean_text(h.text())
            if not saw_how and "how to get" in ht.lower():
                saw_how = True
                continue
            if saw_how and h.tag == "h3":
                unlock_detail = ht
                break
            if saw_how and h.tag == "h2":
                break

        for tbl in tbls:
            txt = tbl.text()
            rows = tbl.find_all("tr")
            if not rows:
                continue
            r0 = rows[0].text()
            if "Base ATK" in txt and "Bonus Effect" in txt:
                for tr in rows:
                    cells = [c.text() for c in tr.find_all(["th", "td"])]
                    if len(cells) >= 2 and "Base ATK" in cells[0]:
                        m = re.search(r"\d+", cells[1])
                        if m:
                            base_lv1 = int(m.group(0))
            if "Lvl." in r0 and "Base ATK" in r0:
                hdr_cells = [c.text() for c in rows[0].find_all(["th", "td"])]
                if len(hdr_cells) >= 3:
                    sub_name = clean_text(hdr_cells[2])
                for tr in rows[1:]:
                    cells = [c.text() for c in tr.find_all(["th", "td"])]
                    if not cells:
                        continue
                    lvl_txt = cells[0].strip()
                    batk_m = re.search(r"\d+", cells[1]) if len(cells) >= 2 else None
                    batk_val = int(batk_m.group(0)) if batk_m else None
                    sub_val_txt = cells[2].strip() if len(cells) >= 3 else None
                    if batk_val is not None and "/" in lvl_txt:
                        scaling.append({
                            "lvl": lvl_txt,
                            "baseAtk": batk_val,
                            "substat": sub_val_txt,
                        })
                    if "90/90" in lvl_txt or "90" == lvl_txt:
                        if batk_val is not None:
                            base_lv90 = batk_val
                        if sub_val_txt:
                            sub_lv90 = sub_val_txt
            if "Skill Effect" in r0 and "Summary" not in r0 and len(rows) >= 2:
                passive = clean_text(rows[1].text())
            if "Recommended Characters" in r0 or ("Characters" in r0 and "Best" in r0):
                for a in tbl.find_all("a"):
                    cn = clean_text(a.text())
                    if cn and len(cn) < 35 and cn not in rec_chars:
                        rec_chars.append(cn)

        if not unlock_detail and w["id"] in craftable_names:
            unlock_detail = craftable_names[w["id"]]
        src_cat = classify_source(unlock_detail or "", w["id"], w.get("rarity") or 4)
        return w["id"], base_lv1, base_lv90, sub_lv90, sub_name, scaling, passive, src_cat, unlock_detail, rec_chars[:16]

    with ThreadPoolExecutor(max_workers=14) as pool:
        futs = [pool.submit(enrich_weapon, w) for w in detail_targets]
        for fut in as_completed(futs):
            try:
                wid, b1, b90, s90, sname, scaling, pas, src_cat, unlock_detail, rec_chars = fut.result()
                if b1:
                    weapons[wid]["baseAtkLv1"] = b1
                if b90:
                    weapons[wid]["baseAtkLv90"] = b90
                if s90:
                    weapons[wid]["substatLv90"] = s90
                if sname:
                    weapons[wid]["substatName"] = sname
                if scaling:
                    weapons[wid]["scaling"] = scaling
                if pas:
                    weapons[wid]["passive"] = pas
                if src_cat:
                    weapons[wid]["source"] = src_cat
                if unlock_detail:
                    weapons[wid]["unlockDetail"] = unlock_detail
                if rec_chars:
                    weapons[wid]["recommendedCharacters"] = rec_chars
            except Exception:
                pass
    return weapons


def parse_artifacts():
    raw = fetch_text("https://game8.co/games/Genshin-Impact/archives/297493")
    doc = parse_html(raw)
    artifacts = {}
    rarity_map = {1: 5, 2: 4, 3: 3}
    tbls = doc.find_all("table")
    for idx, rarity in rarity_map.items():
        if idx >= len(tbls):
            continue
        for tr in tbls[idx].find_all("tr")[1:]:
            tds = tr.find_all("td")
            if len(tds) < 2:
                continue
            a_set = tds[0].find("a")
            sname = clean_text(a_set.text() if a_set else tds[0].text())
            if not sname:
                continue
            simg = tds[0].find("img")
            img_url = best_img_src(simg) if simg else None
            surl = abs_g8(a_set.attr("href")) if a_set else None
            bonus_txt = clean_text(tds[1].text())
            p2 = None
            p4 = None
            m2 = re.search(r"2-Piece:\s*(.*?)(?=4-Piece:|$)", bonus_txt, re.I)
            m4 = re.search(r"4-Piece:\s*(.*)$", bonus_txt, re.I)
            if m2:
                p2 = clean_text(m2.group(1))
            if m4:
                p4 = clean_text(m4.group(1))
            sid = slugify(sname)
            artifacts[sid] = {
                "id": sid,
                "name": sname,
                "maxRarity": rarity,
                "imageUrl": img_url,
                "url": surl,
                "twoPiece": p2 or bonus_txt,
                "fourPiece": p4,
            }
    return artifacts


def parse_best_teams():
    raw = fetch_text("https://game8.co/games/Genshin-Impact/archives/301819")
    doc = parse_html(raw)
    teams = []
    seen = set()
    for tbl in doc.find_all("table"):
        rows = tbl.find_all("tr")
        if len(rows) < 2:
            continue
        r0 = rows[0].text()
        if "Jump" in r0 or "Tier List Guides" in r0:
            continue
        role_cols = [c.text().lower() for c in rows[0].find_all(["th", "td"])]
        for tr in rows[1:]:
            tds = tr.find_all("td")
            chars = []
            for td in tds:
                imgs = td.find_all("img")
                links = td.find_all("a")
                if len(imgs) >= 1 and len(links) >= 1 and len(clean_text(td.text())) < 35:
                    im = imgs[0]
                    nm = clean_text(links[0].text() or td.text() or (im.attr("alt") or "").replace("Genshin - ", ""))
                    if nm and nm not in chars:
                        chars.append(nm)
            if len(chars) == 4:
                key = "|".join(sorted(slugify(c) for c in chars))
                if key not in seen:
                    seen.add(key)
                    teams.append({
                        "name": f"{chars[0]} Team (Game8)",
                        "members": chars,
                        "roles": role_cols if len(role_cols) == 4 else None,
                        "source": "game8",
                        "context": clean_text(r0)[:80],
                    })
    return teams


def parse_endgame():
    endgame = []

    # 1. Spiral Abyss Floors 9-12
    for floor_num, url in [
        (12, "https://game8.co/games/Genshin-Impact/archives/326326"),
        (11, "https://game8.co/games/Genshin-Impact/archives/326290"),
        (10, "https://game8.co/games/Genshin-Impact/archives/324621"),
        (9, "https://game8.co/games/Genshin-Impact/archives/324575"),
    ]:
        try:
            raw = fetch_text(url)
            doc = parse_html(raw)
            ley_line = None
            blessing = None
            sample_teams = []
            chambers = []
            rec_chars = []
            enemy_imgs = []

            for tbl in doc.find_all("table"):
                txt = tbl.text()
                rows = tbl.find_all("tr")
                if not rows:
                    continue
                r0 = rows[0].text()
                if "Ley Line Disorder" in txt:
                    for tr in rows:
                        cells = [c.text() for c in tr.find_all(["th", "td"])]
                        if len(cells) >= 2 and "Ley Line" in cells[0]:
                            ley_line = cells[1]
                elif "Blessing Effect" in r0 and len(rows) >= 2:
                    blessing = clean_text(rows[1].text())
                elif "Sample Teams" in r0:
                    for tr in rows[1:]:
                        mems = [clean_text(a.text()) for a in tr.find_all("a") if clean_text(a.text())]
                        if len(mems) >= 3:
                            sample_teams.append(mems[:4])
                elif "First Half Enemies" in r0 or "Second Half Enemies" in r0:
                    half = "First Half" if "First Half" in r0 else "Second Half"
                    enemies = []
                    for tr in rows[1:]:
                        for td in tr.find_all("td"):
                            en = clean_text(td.text())
                            im = td.find("img")
                            eimg = best_img_src(im) if im else None
                            if en:
                                enemies.append({"name": en, "imageUrl": eimg})
                                if eimg:
                                    enemy_imgs.append({"name": en, "imageUrl": eimg})
                    if enemies:
                        chambers.append({"half": half, "enemies": enemies})

            # Also pull recommended characters section
            m_rec = re.search(r'Best Characters to Use.*?(?=<h2)', raw, re.S | re.I)
            if m_rec:
                sub = parse_html(m_rec.group(0))
                for a in sub.find_all("a"):
                    nm = clean_text(a.text())
                    if nm and len(nm) < 28 and nm not in rec_chars and "Floor" not in nm:
                        rec_chars.append(nm)

            endgame.append({
                "id": f"spiral-abyss-floor-{floor_num}",
                "mode": "Spiral Abyss",
                "name": f"Spiral Abyss - Floor {floor_num}",
                "url": url,
                "isEndgame": True,
                "leyLineDisorder": ley_line,
                "blessing": blessing,
                "chambers": chambers,
                "recommendedCharacters": rec_chars[:24],
                "sampleTeams": sample_teams[:10],
                "images": enemy_imgs[:10],
            })
        except Exception as e:
            print(f"[WARN] Spiral Abyss Floor {floor_num}: {e}")

    # 2. Imaginarium Theater
    try:
        raw = fetch_text("https://game8.co/games/Genshin-Impact/archives/401979")
        doc = parse_html(raw)
        req_elements = []
        opening_chars = []
        special_guests = []
        bosses = []
        for tbl in doc.find_all("table"):
            rows = tbl.find_all("tr")
            if not rows:
                continue
            r0 = rows[0].text()
            if "Elemental Requirement" in r0 and len(rows) >= 2:
                req_elements = [clean_text(td.text()) for td in rows[1].find_all("td") if clean_text(td.text())]
                if not req_elements:
                    req_elements = clean_text(rows[1].text()).split()
            elif "Opening Characters" in r0:
                for tr in rows[1:]:
                    txt = tr.text()
                    imgs = tr.find_all("a")
                    names = [clean_text(a.text()) for a in imgs if clean_text(a.text())]
                    if "Special" in txt:
                        special_guests.extend(names)
                    else:
                        opening_chars.extend(names)
            elif "Boss Enemies" in r0:
                for tr in rows[1:]:
                    for a in tr.find_all("a"):
                        bn = clean_text(a.text())
                        im = a.find("img")
                        if bn and bn not in [b["name"] for b in bosses]:
                            bosses.append({"name": bn, "imageUrl": best_img_src(im) if im else None})
        endgame.append({
            "id": "imaginarium-theater",
            "mode": "Imaginarium Theater",
            "name": "Imaginarium Theater (Current Season)",
            "url": "https://game8.co/games/Genshin-Impact/archives/401979",
            "isEndgame": True,
            "elementRequirements": req_elements,
            "openingCharacters": opening_chars[:12],
            "specialGuests": special_guests[:8],
            "bossEnemies": bosses,
            "images": bosses[:6],
        })
    except Exception as e:
        print(f"[WARN] Imaginarium Theater: {e}")

    # 3. Stygian Onslaught
    try:
        raw = fetch_text("https://game8.co/games/Genshin-Impact/archives/527266")
        doc = parse_html(raw)
        bosses = []
        stage_teams = []
        cycle = None
        for tbl in doc.find_all("table"):
            rows = tbl.find_all("tr")
            if not rows:
                continue
            r0 = rows[0].text()
            if "Cycle Duration" in r0 and len(rows) >= 2:
                cycle = clean_text(rows[1].text())
            elif "Stygian Onslaught Enemies" in r0:
                for tr in rows[1:]:
                    for a in tr.find_all("a"):
                        bn = clean_text(a.text())
                        im = a.find("img")
                        if bn:
                            bosses.append({"name": bn, "imageUrl": best_img_src(im) if im else None})
            elif "Stage 1" in r0 or "Stage 2" in r0 or "Stage 3" in r0:
                headers = [c.text() for c in rows[0].find_all(["th", "td"])]
                for tr in rows[1:]:
                    mems = [clean_text(a.text()) for a in tr.find_all("a") if clean_text(a.text())]
                    if len(mems) >= 3:
                        stage_teams.append({"stage": headers[0] if headers else "Stage", "members": mems[:4]})
        endgame.append({
            "id": "stygian-onslaught",
            "mode": "Stygian Onslaught",
            "name": "Stygian Onslaught (Current Cycle)",
            "url": "https://game8.co/games/Genshin-Impact/archives/527266",
            "isEndgame": True,
            "cycle": cycle,
            "bossEnemies": bosses,
            "sampleTeams": [st["members"] for st in stage_teams],
            "stageTeams": stage_teams,
            "images": bosses[:6],
        })
    except Exception as e:
        print(f"[WARN] Stygian Onslaught: {e}")

    return endgame


def parse_progression_costs():
    """Scrape official character EXP/Ascension/Talent cost tables and Resin mechanics from Game8."""
    progression = {
        "expPhases": [],
        "ascensionPhases": [],
        "talentPerLevel": [],
        "domainRotation": {},
        "resinRules": {
            "minutesPerResin": 8,
            "dailyResin": 180,
            "resinCap": 200,
            "worldBossResin": 40,
            "domainResin": 20,
            "trounceDiscountResin": 30,
            "trounceFullResin": 60,
            "leyLineMoraMax": 60000,
        },
        "sources": [
            "https://game8.co/games/Genshin-Impact/archives/301576",
            "https://game8.co/games/Genshin-Impact/archives/311474",
            "https://game8.co/games/Genshin-Impact/archives/297554",
            "https://game8.co/games/Genshin-Impact/archives/297460",
            "https://game8.co/games/Genshin-Impact/archives/297458",
        ],
    }

    # 1. Character EXP & Ascension phases (301576)
    try:
        doc_asc = parse_html(fetch_text("https://game8.co/games/Genshin-Impact/archives/301576"))
        phase_ranges = [
            (1, 20, 0), (20, 40, 1), (40, 50, 2), (50, 60, 3), (60, 70, 4), (70, 80, 5), (80, 90, 6)
        ]
        exp_tables = []
        asc_tables = []
        for tbl in doc_asc.find_all("table"):
            tx = tbl.text()
            if "Hero's Wit" in tx and "Mora Needed" in tx:
                hw = re.search(r"Hero's Wit\s*[×x]\s*(\d+)", tx, re.I)
                ae = re.search(r"Adventurer's Experience\s*[×x]\s*(\d+)", tx, re.I)
                wa = re.search(r"Wanderer's Advice\s*[×x]\s*(\d+)", tx, re.I)
                hw_n = int(hw.group(1)) if hw else 0
                ae_n = int(ae.group(1)) if ae else 0
                wa_n = int(wa.group(1)) if wa else 0
                exp_tables.append({
                    "heroWit": hw_n,
                    "adventurerExp": ae_n,
                    "wandererAdvice": wa_n,
                    "mora": hw_n * 4000 + ae_n * 1000 + wa_n * 200,
                })
            elif "Mora Cost" in tx:
                m_rng = re.search(r"Mora Cost\s*\((\d+)\s*→\s*(\d+)\)\s*[×x]([\d,]+)", tx)
                qtys = [int(q) for q in re.findall(r"[×x](\d+)(?=\s|$)", tx.split("Quantity")[-1])]
                if m_rng:
                    from_lv, to_lv, mora_v = int(m_rng.group(1)), int(m_rng.group(2)), int(m_rng.group(3).replace(",", ""))
                    asc_tables.append({
                        "fromLevel": from_lv,
                        "toLevel": to_lv,
                        "mora": mora_v,
                        "quantities": qtys,
                    })
        for idx, row in enumerate(exp_tables):
            if idx < len(phase_ranges):
                fl, tl, ph = phase_ranges[idx]
                progression["expPhases"].append({"fromLevel": fl, "toLevel": tl, "phase": ph, **row})
        progression["ascensionPhases"] = asc_tables
    except Exception as e:
        print(f"[WARN] Progression 301576: {e}")

    # 2. Talent per-level costs & weekly domain schedule (311474)
    try:
        doc_tal = parse_html(fetch_text("https://game8.co/games/Genshin-Impact/archives/311474"))
        for tbl in doc_tal.find_all("table"):
            rows = tbl.find_all("tr")
            if not rows:
                continue
            r0 = rows[0].text()
            if "Domain Drop" in r0 and "Enemy Drop" in r0 and "Boss Drop" in r0:
                for tr in rows[1:]:
                    cells = [clean_text(c.text()) for c in tr.find_all(["th", "td"])]
                    if len(cells) >= 5 and re.fullmatch(r"\d+", cells[0]):
                        lv = int(cells[0])
                        dm_tier = re.search(r'"?(Teachings|Guide|Philosophies)"?', cells[1], re.I)
                        dm_cnt = re.search(r"[×x](\d+)", cells[1])
                        em_tier = re.search(r"(Common|Uncommon|Rare)", cells[2], re.I)
                        em_cnt = re.search(r"[×x](\d+)", cells[2])
                        wb_cnt = re.search(r"[×x](\d+)", cells[3])
                        cr_cnt = re.search(r"[×x](\d+)", cells[4])
                        progression["talentPerLevel"].append({
                            "level": lv,
                            "bookTier": dm_tier.group(1).title() if dm_tier else "Guide",
                            "bookCount": int(dm_cnt.group(1)) if dm_cnt else 0,
                            "enemyTier": em_tier.group(1).title() if em_tier else "Common",
                            "enemyCount": int(em_cnt.group(1)) if em_cnt else 0,
                            "weeklyBossCount": int(wb_cnt.group(1)) if wb_cnt else 0,
                            "crownCount": int(cr_cnt.group(1)) if cr_cnt else 0,
                        })
            elif "Mon/Thu" in r0 and "Tue/Fri" in r0 and "Wed/Sat" in r0:
                headers = [clean_text(c.text()) for c in rows[0].find_all(["th", "td"])]
                for tr in rows[1:]:
                    cells = [clean_text(c.text()) for c in tr.find_all(["th", "td"])]
                    if len(cells) >= 4:
                        reg = cells[0].replace(" Domain", "").strip()
                        progression["domainRotation"][reg] = {
                            "Mon/Thu/Sun": cells[1],
                            "Tue/Fri/Sun": cells[2],
                            "Wed/Sat/Sun": cells[3],
                        }
    except Exception as e:
        print(f"[WARN] Progression 311474: {e}")

    # 3. Original Resin recharge rate, cap & domain costs (297554, 297460)
    try:
        res_txt = clean_text(parse_html(fetch_text("https://game8.co/games/Genshin-Impact/archives/297554")).text())
        m_min = re.search(r"(?:every|very)\s+(\d+)\s+minutes", res_txt, re.I)
        m_cap = re.search(r"at most\s+(\d+)\s+Original Resin", res_txt, re.I)
        if m_min:
            mins = int(m_min.group(1))
            progression["resinRules"]["minutesPerResin"] = mins
            progression["resinRules"]["dailyResin"] = (24 * 60) // mins
        if m_cap:
            progression["resinRules"]["resinCap"] = int(m_cap.group(1))

        mora_txt = clean_text(parse_html(fetch_text("https://game8.co/games/Genshin-Impact/archives/297460")).text())
        m_mora = re.search(r"20,000\s*~\s*([\d,]+)", mora_txt)
        if m_mora:
            progression["resinRules"]["leyLineMoraMax"] = int(m_mora.group(1).replace(",", ""))
    except Exception as e:
        print(f"[WARN] Progression resin: {e}")

    return progression


def main():
    print("[Game8] Fetching hub...")
    hub_html = fetch_text(G8_HUB)

    boss_metas = parse_boss_links_from_hub(hub_html)
    print(f"[Game8] Found {len(boss_metas)} bosses on hub; scraping boss pages...")
    bosses = {}
    with ThreadPoolExecutor(max_workers=12) as pool:
        futs = {pool.submit(parse_boss_page, bm): bm for bm in boss_metas}
        for fut in as_completed(futs):
            bm = futs[fut]
            try:
                res = fut.result()
                bosses[res["id"]] = res
            except Exception as e:
                print(f"[WARN] Boss {bm['name']}: {e}")

    print("[Game8] Fetching characters index...")
    char_urls, builds_summary = parse_character_builds_index()
    print(f"[Game8] Found {len(char_urls)} characters; scraping character pages...")
    characters = {}
    with ThreadPoolExecutor(max_workers=12) as pool:
        futs = {pool.submit(parse_character_page, meta): cid for cid, meta in char_urls.items()}
        for fut in as_completed(futs):
            cid = futs[fut]
            try:
                res = fut.result()
                if cid in builds_summary:
                    res["buildSummary"] = builds_summary[cid]["summaryText"]
                characters[cid] = res
            except Exception as e:
                print(f"[WARN] Character {cid}: {e}")

    print("[Game8] Fetching tier list...")
    tier_map = parse_tier_list()
    for cid, roles in tier_map.items():
        if cid in characters:
            for r, t in roles.items():
                characters[cid]["tierRatings"].setdefault(r, t)

    print("[Game8] Fetching weapons...")
    weapons = parse_weapons()

    print("[Game8] Fetching artifacts...")
    artifacts = parse_artifacts()

    print("[Game8] Fetching best teams...")
    best_teams = parse_best_teams()

    print("[Game8] Fetching endgame modes...")
    endgame = parse_endgame()

    print("[Game8] Fetching progression costs & Resin tables...")
    progression = parse_progression_costs()

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    payload = {
        "source": "game8",
        "sourceUrl": G8_HUB,
        "characters": dict(sorted(characters.items())),
        "weapons": dict(sorted(weapons.items())),
        "artifacts": dict(sorted(artifacts.items())),
        "bosses": dict(sorted(bosses.items())),
        "endgame": endgame,
        "bestTeams": best_teams,
        "progressionCosts": progression,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)

    print(
        f"[Game8] Done: {len(characters)} characters, {len(weapons)} weapons, "
        f"{len(artifacts)} artifacts, {len(bosses)} bosses, {len(endgame)} endgame stages, "
        f"{len(best_teams)} best teams"
    )


if __name__ == "__main__":
    main()
