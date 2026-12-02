import json
import os
import re
from concurrent.futures import ThreadPoolExecutor, as_completed

from common import clean_text, fetch_text, parse_html, slugify

KQM_HOME = "https://keqingmains.com/"
KQM_TCL_SITEMAP = "https://library.keqingmains.com/sitemap.xml"
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "raw", "keqingmains.json")

IGNORE_IMG_SUBSTRINGS = (
    "kqm-logo", "twitch-wh", "youtube-wh", "twitter-wh", "reddit-wh",
    "instagram-wh", "patreon-wh", "hoyolab-wh", "discord", "paimons-bargains",
    "topup", "lootbar", "ldshop", "sponsor",
)


def is_useful_img(url: str) -> bool:
    if not url:
        return False
    low = url.lower()
    return not any(bad in low for bad in IGNORE_IMG_SUBSTRINGS)


def parse_sections_from_entry(html_str: str):
    doc = parse_html(html_str)
    content = doc.find("div", class_="entry-content") or doc.find("main") or doc
    title_el = doc.find("h1")
    title = title_el.text() if title_el else ""

    imgs = []
    for img in content.find_all("img"):
        src = img.attr("data-src") or img.attr("src")
        if src and not src.startswith("data:") and is_useful_img(src):
            if src not in imgs:
                imgs.append(src)

    # Extract h2/h3 headings and content blocks using HTML split
    body_html = html_str
    m_main = re.search(r'<div[^>]*class=["\'][^"\']*entry-content[^"\']*["\'][^>]*>(.*?)<footer', html_str, re.S)
    if m_main:
        body_html = m_main.group(1)

    sections = {}
    heading_matches = list(re.finditer(r'<h([23])[^>]*>(.*?)</h\1>', body_html, re.S))
    for i, m in enumerate(heading_matches):
        h_text = clean_text(re.sub(r"<[^>]+>", " ", m.group(2)))
        if not h_text:
            continue
        start = m.end()
        end = heading_matches[i + 1].start() if i + 1 < len(heading_matches) else len(body_html)
        chunk = body_html[start:end]
        # Strip scripts/styles and Kadence tab-bar title navigation duplicates
        chunk = re.sub(r"<(?:script|style)[^>]*>.*?</(?:script|style)>", " ", chunk, flags=re.S)
        chunk = re.sub(r'<ul[^>]*class=["\'][^"\']*kt-tabs-title-list[^"\']*["\'][^>]*>.*?</ul>', " ", chunk, flags=re.S)
        # Convert list items & table rows into readable text lines
        chunk_text = re.sub(r"</(?:p|li|tr|div|h[1-6])>", "\n", chunk)
        chunk_text = re.sub(r"<t[dh][^>]*>", " | ", chunk_text)
        chunk_text = re.sub(r"<[^>]+>", " ", chunk_text)
        lines = [clean_text(ln.strip(" |")) for ln in chunk_text.splitlines()]
        lines = [ln for ln in lines if ln and len(ln) > 1]
        if lines:
            sections[h_text] = "\n".join(lines[:160])[:12000]

    full_text = content.text()
    patch_m = re.search(r"(?:Updated for|Version|Patch)\s*([0-9]+\.[0-9]+)", full_text, re.I)
    patch = patch_m.group(1) if patch_m else None

    return {
        "title": title,
        "patch": patch,
        "images": imgs[:12],
        "infographicUrl": next((u for u in imgs if any(k in u.lower() for k in ("infographic", "compendium", "202", "build"))), imgs[0] if imgs else None),
        "sections": sections,
    }


def parse_tcl_character(url: str):
    raw = fetch_text(url)
    doc = parse_html(raw)
    article = doc.find("article") or doc.find("main") or doc
    h1 = article.find("h1")
    name = h1.text() if h1 else url.rstrip("/").split("/")[-1]
    parts = url.rstrip("/").split("/")
    element = parts[-2] if len(parts) >= 2 else None

    base_stats = []
    for tbl in article.find_all("table"):
        headers = [th.text() for th in tbl.find_all("th")]
        if any("HP" in h for h in headers) and any("ATK" in h for h in headers):
            for tr in tbl.find_all("tr")[1:]:
                cells = [td.text() for td in tr.find_all(["td", "th"])]
                if cells:
                    base_stats.append(dict(zip(headers, cells)) if len(headers) == len(cells) else {"row": cells})
            if base_stats:
                break

    return {
        "name": name,
        "element": element,
        "url": url,
        "baseStats": base_stats,
    }


def parse_tcl_enemy(url: str):
    raw = fetch_text(url)
    doc = parse_html(raw)
    article = doc.find("article") or doc.find("main") or doc
    h1 = article.find("h1")
    name = h1.text() if h1 else url.rstrip("/").split("/")[-1]
    parts = url.rstrip("/").split("/")
    category = parts[-2] if len(parts) >= 2 else None

    resistances = {}
    hp_stats = []
    for tbl in article.find_all("table"):
        headers = [th.text() for th in tbl.find_all("th")]
        h_joined = " ".join(headers).lower()
        if any(el in h_joined for el in ("pyro", "hydro", "electro", "physical", "res")):
            rows = tbl.find_all("tr")[1:]
            if "damage type" in h_joined and len(headers) >= 2:
                for tr in rows:
                    cells = [td.text() for td in tr.find_all(["td", "th"])]
                    if len(cells) >= 2 and cells[0]:
                        resistances[cells[0]] = cells[1]
            else:
                for tr in rows:
                    cells = [td.text() for td in tr.find_all(["td", "th"])]
                    if len(cells) == len(headers):
                        resistances = dict(zip(headers, cells))
                        break
        elif any("hp" in h.lower() for h in headers) and any("lv" in h.lower() or "level" in h.lower() for h in headers):
            for tr in tbl.find_all("tr")[1:]:
                cells = [td.text() for td in tr.find_all(["td", "th"])]
                if len(cells) == len(headers):
                    hp_stats.append(dict(zip(headers, cells)))

    notes = []
    for p in article.find_all(["p", "li"]):
        t = p.text()
        if t and len(t) > 15 and not t.startswith("Edit this page"):
            notes.append(t)
        if len(notes) >= 12:
            break

    return {
        "name": name,
        "category": category,
        "url": url,
        "resistances": resistances,
        "hpStats": hp_stats[:10],
        "notes": notes,
    }


def scrape_artifact_main_stat_scaling():
    raw = fetch_text("https://keqingmains.com/misc/artifacts/")
    doc = parse_html(raw)
    max_levels = {}
    main_stats = {}  # stat_key -> { "3": [min, max], "4": [min, max], "5": [min, max] }

    def parse_range(txt):
        m = re.search(r"([0-9,]+(?:\.\d+)?)\s*[–\-~]\s*([0-9,]+(?:\.\d+)?)", txt or "")
        if not m:
            return None
        return [float(m.group(1).replace(",", "")), float(m.group(2).replace(",", ""))]

    for tbl in doc.find_all("table"):
        rows = tbl.find_all("tr")
        if not rows:
            continue
        txt = tbl.text()
        # Max level table (Rarity / Max Level)
        if "Max Level" in txt and "5-star" in txt:
            headers = [c.text() for c in rows[0].find_all(["th", "td"])]
            vals = [c.text() for c in rows[1].find_all(["th", "td"])] if len(rows) > 1 else []
            for h, v in zip(headers, vals):
                m_r = re.search(r"(\d)-star", h, re.I)
                m_l = re.search(r"(\d+)", v)
                if m_r and m_l:
                    max_levels[m_r.group(1)] = int(m_l.group(1))

        # Main stat tables (Flat HP, Flat ATK, Sands/Goblet/Circlet)
        headers = [c.text() for c in rows[0].find_all(["th", "td"])]
        if any("3-star" in h for h in headers) and any("5-star" in h for h in headers):
            star_cols = {}
            for idx, h in enumerate(headers):
                m_r = re.search(r"([345])-star", h, re.I)
                if m_r:
                    star_cols[m_r.group(1)] = idx
            for tr in rows[1:]:
                cells = [c.text() for c in tr.find_all(["th", "td"])]
                if len(cells) < 2:
                    continue
                label = cells[0].strip()
                # Normalize to GOOD mainStatKey names
                key_map = {
                    "Flat HP": "hp",
                    "Flat ATK": "atk",
                    "HP%": "hp_",
                    "ATK%": "atk_",
                    "DEF%": "def_",
                    "Elemental Mastery": "eleMas",
                    "Energy Recharge (%)": "enerRech_",
                    "Elemental DMG Bonus (%)": "elem_dmg_",
                    "Physical DMG Bonus (%)": "physical_dmg_",
                    "CRIT Rate (%)": "critRate_",
                    "CRIT DMG (%)": "critDMG_",
                    "Healing Bonus (%)": "heal_",
                }
                gkey = key_map.get(label)
                if not gkey:
                    continue
                entry = main_stats.setdefault(gkey, {})
                for star, cidx in star_cols.items():
                    if cidx < len(cells):
                        rng = parse_range(cells[cidx])
                        if rng:
                            entry[star] = rng

    return {"maxLevels": max_levels, "mainStats": main_stats}


def main():
    print("[KQM] Fetching homepage...")
    home_html = fetch_text(KQM_HOME)
    quick_urls = sorted(set(re.findall(r'https://keqingmains\.com/q/[a-z0-9-]+/?', home_html)))
    info_urls = sorted(set(re.findall(r'https://keqingmains\.com/i/[a-z0-9-]+/?', home_html)))
    misc_urls = sorted(set(re.findall(r'https://keqingmains\.com/misc/[a-z0-9-]+/?', home_html)))

    # Extended guides linked from cards
    all_top_links = sorted(set(re.findall(r'https://keqingmains\.com/([a-z0-9-]+(?:-1)?)/?', home_html)))
    skip_top = {
        "wp-json", "wp-content", "wp-includes", "feed", "comments", "network", "patreon",
        "contact-us", "eventrules", "other-guides", "kqm-bot", "zh-hans", "pt-br",
        "ru", "es", "fr", "cookie-policy", "changelog", "q", "i", "misc",
    }
    extended_urls = [f"https://keqingmains.com/{s}/" for s in all_top_links if s not in skip_top]

    print(f"[KQM] Found quick={len(quick_urls)}, extended={len(extended_urls)}, infographics={len(info_urls)}, misc={len(misc_urls)}")

    quick_guides = {}
    with ThreadPoolExecutor(max_workers=10) as pool:
        futs = {pool.submit(fetch_text, u): u for u in quick_urls}
        for fut in as_completed(futs):
            u = futs[fut]
            slug = u.rstrip("/").split("/")[-1].replace("-quickguide", "")
            try:
                parsed = parse_sections_from_entry(fut.result())
                parsed["url"] = u
                parsed["slug"] = slug
                quick_guides[slug] = parsed
            except Exception as e:
                print(f"[WARN] KQM quick guide {u}: {e}")

    extended_guides = {}
    with ThreadPoolExecutor(max_workers=10) as pool:
        futs = {pool.submit(fetch_text, u): u for u in extended_urls}
        for fut in as_completed(futs):
            u = futs[fut]
            slug = u.rstrip("/").split("/")[-1].removesuffix("-1")
            try:
                raw = fut.result()
                doc = parse_html(raw)
                h1 = doc.find("h1")
                title = h1.text() if h1 else slug
                extended_guides[slug] = {"slug": slug, "title": title, "url": u}
            except Exception as e:
                print(f"[WARN] KQM extended {u}: {e}")

    print("[KQM] Fetching TCL sitemap...")
    tcl_xml = fetch_text(KQM_TCL_SITEMAP)
    locs = re.findall(r"<loc>(.*?)</loc>", tcl_xml)
    char_tcl_urls = [
        u for u in locs
        if "/characters/" in u and "/evidence/" not in u and u.rstrip("/").count("/") >= 5
    ]
    enemy_tcl_urls = [
        u for u in locs
        if "/enemy-data/" in u and "/evidence/" not in u and u.rstrip("/").count("/") >= 5
    ]
    print(f"[KQM TCL] characters={len(char_tcl_urls)}, enemies={len(enemy_tcl_urls)}")

    tcl_characters = {}
    with ThreadPoolExecutor(max_workers=12) as pool:
        futs = {pool.submit(parse_tcl_character, u): u for u in char_tcl_urls}
        for fut in as_completed(futs):
            u = futs[fut]
            try:
                res = fut.result()
                key = slugify(res["name"])
                tcl_characters[key] = res
            except Exception as e:
                print(f"[WARN] KQM TCL char {u}: {e}")

    tcl_enemies = {}
    with ThreadPoolExecutor(max_workers=12) as pool:
        futs = {pool.submit(parse_tcl_enemy, u): u for u in enemy_tcl_urls}
        for fut in as_completed(futs):
            u = futs[fut]
            try:
                res = fut.result()
                key = slugify(res["name"])
                tcl_enemies[key] = res
            except Exception as e:
                print(f"[WARN] KQM TCL enemy {u}: {e}")

    print("[KQM] Scraping artifact main stat scaling tables...")
    artifact_scaling = scrape_artifact_main_stat_scaling()

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    payload = {
        "source": "keqingmains",
        "sourceUrl": KQM_HOME,
        "quickGuides": dict(sorted(quick_guides.items())),
        "extendedGuides": dict(sorted(extended_guides.items())),
        "infographicPages": info_urls,
        "miscGuides": misc_urls,
        "tclCharacters": dict(sorted(tcl_characters.items())),
        "tclEnemies": dict(sorted(tcl_enemies.items())),
        "artifactMainStatScaling": artifact_scaling,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)

    print(
        f"[KQM] Done: {len(quick_guides)} quick guides, {len(extended_guides)} extended guides, "
        f"{len(tcl_characters)} TCL characters, {len(tcl_enemies)} TCL enemies"
    )


if __name__ == "__main__":
    main()
