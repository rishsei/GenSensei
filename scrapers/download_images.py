import hashlib
import json
import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

DATA_PATH = os.path.join(os.path.dirname(__file__), "..", "public", "data", "game_data.json")
IMG_ROOT = os.path.join(os.path.dirname(__file__), "..", "public", "images")

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
}


def guess_ext(url: str, content_type: str = "") -> str:
    low = url.split("?")[0].lower()
    for ext in (".webp", ".png", ".jpg", ".jpeg", ".svg"):
        if low.endswith(ext):
            return ext
    ct = (content_type or "").lower()
    if "webp" in ct:
        return ".webp"
    if "png" in ct:
        return ".png"
    if "jpeg" in ct or "jpg" in ct:
        return ".jpg"
    if "svg" in ct:
        return ".svg"
    return ".png"


def download_one(url: str, dest_base_rel: str, offline: bool = False):
    if not url or not url.startswith("http"):
        return None
    # Check if already downloaded with any common ext
    for ext in (".webp", ".png", ".jpg", ".jpeg", ".svg"):
        cand = os.path.join(IMG_ROOT, dest_base_rel + ext)
        if os.path.exists(cand) and os.path.getsize(cand) > 100:
            return f"/images/{dest_base_rel}{ext}".replace("\\", "/")

    if offline:
        return None

    req = urllib.request.Request(url.replace(" ", "%20"), headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = resp.read()
        ext = guess_ext(url, resp.headers.get("Content-Type", ""))
    if len(data) < 50:
        return None
    full_path = os.path.join(IMG_ROOT, dest_base_rel + ext)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    with open(full_path, "wb") as f:
        f.write(data)
    return f"/images/{dest_base_rel}{ext}".replace("\\", "/")


def process_images(db: dict, offline: bool = False):
    tasks = []  # (url, rel_base, setter_fn)
    seen_urls = {}

    def queue(url, rel_base, setter):
        if not url or not isinstance(url, str) or not url.startswith("http"):
            return
        tasks.append((url, rel_base, setter))

    # Characters (portraits, splashes, KQM infographics)
    for cid, ch in db["characters"].items():
        queue(ch.get("portraitUrl"), f"characters/{cid}_portrait", lambda p, c=ch: c.__setitem__("portraitUrl", p))
        queue(ch.get("splashUrl"), f"characters/{cid}_splash", lambda p, c=ch: c.__setitem__("splashUrl", p))
        queue(ch.get("game8IconUrl"), f"characters/{cid}_g8", lambda p, c=ch: c.__setitem__("game8IconUrl", p))
        if ch.get("kqm") and ch["kqm"].get("infographicUrl"):
            queue(ch["kqm"]["infographicUrl"], f"infographics/{cid}_kqm", lambda p, k=ch["kqm"]: k.__setitem__("infographicUrl", p))

    # Weapons
    for wid, w in db["weapons"].items():
        queue(w.get("imageUrl"), f"weapons/{wid}", lambda p, obj=w: obj.__setitem__("imageUrl", p))
        if w.get("game8ImageUrl"):
            queue(w.get("game8ImageUrl"), f"weapons/{wid}_g8", lambda p, obj=w: obj.__setitem__("game8ImageUrl", p))

    # Artifacts
    for aid, a in db["artifacts"].items():
        queue(a.get("imageUrl"), f"artifacts/{aid}", lambda p, obj=a: obj.__setitem__("imageUrl", p))
        if a.get("game8ImageUrl"):
            queue(a.get("game8ImageUrl"), f"artifacts/{aid}_g8", lambda p, obj=a: obj.__setitem__("game8ImageUrl", p))

    # Bosses
    for bid, b in db["bosses"].items():
        queue(b.get("imageUrl"), f"bosses/{bid}", lambda p, obj=b: obj.__setitem__("imageUrl", p))

    # Endgame enemy images
    for eg in db.get("endgame") or []:
        for idx, im in enumerate(eg.get("images") or []):
            if im.get("imageUrl"):
                h = hashlib.md5(im["imageUrl"].encode()).hexdigest()[:10]
                queue(im["imageUrl"], f"endgame/{eg['id']}_{idx}_{h}", lambda p, obj=im: obj.__setitem__("imageUrl", p))

    # Materials
    for mname, mat in (db.get("materials") or {}).items():
        h = hashlib.md5(mname.encode()).hexdigest()[:12]
        queue(mat.get("imageUrl"), f"materials/{h}", lambda p, obj=mat: obj.__setitem__("imageUrl", p))

    # Element & weapon icons from GenshinTrack CDN
    for el in ("Pyro", "Hydro", "Electro", "Cryo", "Anemo", "Geo", "Dendro"):
        queue(f"https://cdn.genshintrack.com/icons/elements/{el}.svg", f"elements/{el.lower()}", lambda p: None)
    for wt in ("Sword", "Claymore", "Polearm", "Bow", "Catalyst"):
        queue(f"https://cdn.genshintrack.com/icons/weapons/{wt}.webp", f"weapon_types/{wt.lower()}", lambda p: None)

    mode_lbl = "Remapping locally cached" if offline else "Downloading"
    print(f"[Images] {mode_lbl} {len(tasks)} image assets...")
    ok = 0
    fail = 0
    with ThreadPoolExecutor(max_workers=16) as pool:
        futs = {pool.submit(download_one, u, rel, offline): (u, rel, setter) for u, rel, setter in tasks}
        for fut in as_completed(futs):
            u, rel, setter = futs[fut]
            try:
                local_path = fut.result()
                if local_path:
                    setter(local_path)
                    seen_urls[u] = local_path
                    ok += 1
                else:
                    fail += 1
            except Exception:
                fail += 1

    for w in db["weapons"].values():
        if not str(w.get("imageUrl") or "").startswith("/images/") and str(w.get("game8ImageUrl") or "").startswith("/images/"):
            w["imageUrl"] = w["game8ImageUrl"]
    for a in db["artifacts"].values():
        if not str(a.get("imageUrl") or "").startswith("/images/") and str(a.get("game8ImageUrl") or "").startswith("/images/"):
            a["imageUrl"] = a["game8ImageUrl"]

    # Also rewrite any nested weapon/artifact/material/boss/character imageUrls inside builds & teams to local paths!
    def remap_nested(obj):
        if isinstance(obj, dict):
            for k, v in list(obj.items()):
                if k in ("imageUrl", "imageUrl2", "portraitUrl") and isinstance(v, str) and v in seen_urls:
                    obj[k] = seen_urls[v]
                else:
                    remap_nested(v)
        elif isinstance(obj, list):
            for item in obj:
                remap_nested(item)

    remap_nested(db["characters"])
    remap_nested(db["weapons"])
    remap_nested(db["artifacts"])
    remap_nested(db["bosses"])
    remap_nested(db["endgame"])
    remap_nested(db["teams"])

    for col in (db["weapons"], db["artifacts"]):
        for item in col.values():
            for bc in item.get("bestCharacters") or []:
                ch_ref = db["characters"].get(bc.get("characterId"))
                if ch_ref and (ch_ref.get("portraitUrl") or ch_ref.get("game8IconUrl")):
                    bc["portraitUrl"] = ch_ref.get("portraitUrl") or ch_ref.get("game8IconUrl")

    print(f"[Images] Cached {ok} images locally ({fail} skipped).")
    return db


def main():
    import sys
    offline = "--offline" in sys.argv
    with open(DATA_PATH, encoding="utf-8") as f:
        db = json.load(f)
    process_images(db, offline=offline)
    with open(DATA_PATH, "w", encoding="utf-8") as f:
        json.dump(db, f, indent=2, ensure_ascii=False)


if __name__ == "__main__":
    main()
