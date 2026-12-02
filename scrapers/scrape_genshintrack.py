import json
import os
import re
from concurrent.futures import ThreadPoolExecutor, as_completed

from common import fetch_json, fetch_text

CDN_BASE = "https://cdn.genshintrack.com"
BASE_URL = "https://genshintrack.com"
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "raw", "genshintrack.json")


def decode_devalue(data_arr):
    memo = {}

    def resolve(idx):
        if isinstance(idx, int):
            if idx < 0:
                return None
            if idx in memo:
                return memo[idx]
            val = data_arr[idx]
            if isinstance(val, dict):
                out = {}
                memo[idx] = out
                for k, v in val.items():
                    out[k] = resolve(v)
                return out
            if isinstance(val, list):
                if (
                    len(val) == 2
                    and val[0] in ("Date", "Set", "Map", "RegExp", "BigInt")
                    and not isinstance(val[1], int)
                ):
                    return val[1]
                out = []
                memo[idx] = out
                for item in val:
                    out.append(resolve(item))
                return out
            return val
        return idx

    return resolve(0)


def cdn_url(rel):
    if not rel:
        return None
    if rel.startswith("http"):
        return rel
    return f"{CDN_BASE}/{rel.lstrip('/')}"


def parse_guide_payload(slug: str):
    url = f"{BASE_URL}/dashboard/guides/{slug}/__data.json"
    raw = fetch_json(url)
    for node in raw.get("nodes") or []:
        if isinstance(node, dict) and isinstance(node.get("data"), list) and node["data"]:
            first = node["data"][0]
            if isinstance(first, dict) and "character" in first:
                return decode_devalue(node["data"])
    raise RuntimeError(f"Could not find character node in {url}")


def main():
    print("[GenshinTrack] Fetching guides index...")
    index_html = fetch_text(f"{BASE_URL}/dashboard/guides")
    slugs = sorted(set(re.findall(r'href=["\']/dashboard/guides/([a-z0-9-]+)["\']', index_html)))
    print(f"[GenshinTrack] Found {len(slugs)} character slugs")

    characters = {}
    weapons_by_id = {}
    artifacts_by_id = {}
    materials_by_name = {}
    teams_by_id = {}
    errors = []

    with ThreadPoolExecutor(max_workers=10) as pool:
        futs = {pool.submit(parse_guide_payload, s): s for s in slugs}
        for fut in as_completed(futs):
            slug = futs[fut]
            try:
                decoded = fut.result()
            except Exception as e:
                errors.append((slug, str(e)))
                continue

            ch = decoded.get("character") or {}
            cid = ch.get("id") or slug
            portrait = cdn_url(ch.get("portraitUrl"))
            splash = cdn_url(ch.get("splashUrl"))

            builds = []
            for b in decoded.get("builds") or []:
                w_opts = []
                for wo in b.get("weaponOptions") or []:
                    w = wo.get("weapon") or {}
                    wid = w.get("id") or wo.get("weaponId")
                    w_img = cdn_url(w.get("imageUrl"))
                    if wid and w:
                        weapons_by_id[wid] = {
                            "id": wid,
                            "name": w.get("name") or wo.get("name"),
                            "type": w.get("type"),
                            "rarity": w.get("rarity"),
                            "substat": w.get("substat"),
                            "source": w.get("source"),
                            "passive": w.get("passive"),
                            "imageUrl": w_img,
                        }
                    w_opts.append({
                        "priority": wo.get("priority"),
                        "role": wo.get("role"),
                        "weaponId": wid,
                        "name": wo.get("name") or w.get("name"),
                        "type": w.get("type"),
                        "rarity": w.get("rarity"),
                        "substat": w.get("substat"),
                        "source": w.get("source"),
                        "passive": w.get("passive"),
                        "recRefinement": wo.get("recRefinement"),
                        "refinementNote": wo.get("refinementNote"),
                        "note": wo.get("note"),
                        "imageUrl": w_img,
                    })

                a_opts = []
                for ao in b.get("artifactOptions") or []:
                    sid1 = ao.get("setId")
                    sid2 = ao.get("setId2")
                    img1 = cdn_url(f"artifacts/{sid1}.png") if sid1 else None
                    img2 = cdn_url(f"artifacts/{sid2}.png") if sid2 else None
                    if sid1 and ao.get("setName"):
                        artifacts_by_id.setdefault(sid1, {
                            "id": sid1,
                            "name": ao.get("setName"),
                            "imageUrl": img1,
                        })
                    if sid2 and ao.get("setName2"):
                        artifacts_by_id.setdefault(sid2, {
                            "id": sid2,
                            "name": ao.get("setName2"),
                            "imageUrl": img2,
                        })
                    a_opts.append({
                        "priority": ao.get("priority"),
                        "setId": sid1,
                        "setName": ao.get("setName"),
                        "imageUrl": img1,
                        "setId2": sid2,
                        "setName2": ao.get("setName2"),
                        "imageUrl2": img2,
                        "sandsStat": ao.get("sandsStat"),
                        "gobletStat": ao.get("gobletStat"),
                        "circletStat": ao.get("circletStat"),
                        "subStats": ao.get("subStats") or [],
                        "sandsNote": ao.get("sandsNote"),
                        "gobletNote": ao.get("gobletNote"),
                        "circletNote": ao.get("circletNote"),
                        "note": ao.get("note"),
                    })

                builds.append({
                    "id": b.get("id"),
                    "label": b.get("label"),
                    "sortOrder": b.get("sortOrder", 0),
                    "recLevel": b.get("recLevel"),
                    "level90Matters": b.get("level90Matters"),
                    "talentNormalRec": b.get("talentNormalRec"),
                    "talentSkillRec": b.get("talentSkillRec"),
                    "talentBurstRec": b.get("talentBurstRec"),
                    "talentPriority": b.get("talentPriority"),
                    "talentNotes": b.get("talentNotes"),
                    "statThresholds": b.get("statThresholds"),
                    "weaponOptions": w_opts,
                    "artifactOptions": a_opts,
                })

            char_teams = []
            for t in decoded.get("teams") or []:
                tid = t.get("teamId") or t.get("id") or t.get("name")
                variants = []
                for rv in t.get("rosters") or []:
                    members = []
                    for mem in rv.get("members") or []:
                        members.append({
                            "characterId": mem.get("characterId"),
                            "name": mem.get("name"),
                            "element": mem.get("element"),
                            "role": mem.get("role"),
                            "slotOrder": mem.get("slotOrder", 0),
                            "portraitUrl": cdn_url(mem.get("portraitUrl")),
                        })
                    members.sort(key=lambda x: x["slotOrder"])
                    variants.append({
                        "rosterId": rv.get("rosterId"),
                        "rotation": rv.get("rotation"),
                        "members": members,
                    })
                team_obj = {
                    "id": tid,
                    "name": t.get("name"),
                    "archetype": t.get("archetype"),
                    "notes": t.get("notes"),
                    "variants": variants,
                    "rosters": variants[0]["members"] if variants else [],
                }
                char_teams.append(team_obj)
                if tid:
                    teams_by_id[tid] = team_obj

            mats_clean = {}
            for kind, mlist in (decoded.get("materials") or {}).items():
                mats_clean[kind] = []
                for m in mlist or []:
                    tiers = []
                    for tr in m.get("tiers") or []:
                        t_img = cdn_url(tr.get("imageUrl"))
                        tiers.append({
                            "name": tr.get("name"),
                            "rarity": tr.get("rarity"),
                            "imageUrl": t_img,
                        })
                        if tr.get("name"):
                            materials_by_name[tr["name"]] = {
                                "name": tr["name"],
                                "rarity": tr.get("rarity"),
                                "category": m.get("caption") or kind,
                                "series": m.get("label"),
                                "imageUrl": t_img,
                            }
                    mats_clean[kind].append({
                        "label": m.get("label"),
                        "caption": m.get("caption"),
                        "days": m.get("days") or [],
                        "tiers": tiers,
                    })

            characters[cid] = {
                "id": cid,
                "name": ch.get("name"),
                "element": ch.get("element"),
                "weaponType": ch.get("weaponType"),
                "rarity": ch.get("rarity"),
                "portraitUrl": portrait,
                "splashUrl": splash,
                "constellationPriority": ch.get("constellationPriority"),
                "overview": ch.get("overview"),
                "guideUrl": f"{BASE_URL}/dashboard/guides/{slug}",
                "skills": [
                    {
                        "slot": sk.get("slot"),
                        "name": sk.get("name"),
                        "summary": sk.get("summary"),
                    }
                    for sk in (decoded.get("skills") or [])
                ],
                "constellations": [
                    {
                        "level": c.get("level"),
                        "name": c.get("name"),
                        "summary": c.get("summary"),
                    }
                    for c in (decoded.get("constellations") or [])
                ],
                "builds": builds,
                "teams": char_teams,
                "materials": mats_clean,
            }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    payload = {
        "source": "genshintrack",
        "sourceUrl": f"{BASE_URL}/dashboard/guides",
        "characters": dict(sorted(characters.items())),
        "weapons": dict(sorted(weapons_by_id.items())),
        "artifacts": dict(sorted(artifacts_by_id.items())),
        "materials": dict(sorted(materials_by_name.items())),
        "teams": list(teams_by_id.values()),
        "errors": errors,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)

    print(
        f"[GenshinTrack] Done: {len(characters)} characters, {len(weapons_by_id)} weapons, "
        f"{len(artifacts_by_id)} artifacts, {len(teams_by_id)} teams, {len(materials_by_name)} materials, "
        f"{len(errors)} errors"
    )
    if errors:
        print("Errors:", errors[:10])


if __name__ == "__main__":
    main()
