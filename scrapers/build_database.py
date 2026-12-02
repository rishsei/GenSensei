import itertools
import json
import os
import re

from common import slugify
from curate_guides import (
    clean_prose,
    curate_boss_guide,
    curate_character_guide,
    curate_endgame_guide,
    extract_combo_notation_legend,
)

RAW_DIR = os.path.join(os.path.dirname(__file__), "..", "data", "raw")
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "public", "data", "game_data.json")

CHAR_ALIASES = {
    "itto": "arataki-itto",
    "ayaka": "kamisato-ayaka",
    "ayato": "kamisato-ayato",
    "kazuha": "kaedehara-kazuha",
    "kokomi": "sangonomiya-kokomi",
    "sara": "kujou-sara",
    "shinobu": "kuki-shinobu",
    "heizou": "shikanoin-heizou",
    "raiden": "raiden-shogun",
    "yae": "yae-miko",
    "yunjin": "yun-jin",
    "mizuki": "yumemizuki-mizuki",
    "childe": "tartaglia",
    "cryo-traveler": "traveler-cryo",
    "traveler-cryo": "traveler-cryo",
    "anemo-traveler": "traveler-anemo",
    "traveler-anemo": "traveler-anemo",
    "geo-traveler": "traveler-geo",
    "traveler-geo": "traveler-geo",
    "electro-traveler": "traveler-electro",
    "traveler-electro": "traveler-electro",
    "dendro-traveler": "traveler-dendro",
    "traveler-dendro": "traveler-dendro",
    "hydro-traveler": "traveler-hydro",
    "traveler-hydro": "traveler-hydro",
    "pyro-traveler": "traveler-pyro",
    "traveler-pyro": "traveler-pyro",
}

NON_CHAR_TCL_SLUGS = {
    "anemo", "cryo", "dendro", "electro", "geo", "hydro", "pyro", "charactername"
}

ELEMENTS = ("pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro")


def canon_char(raw_id_or_name: str):
    s = slugify(raw_id_or_name or "")
    if not s:
        return None
    m_tr = re.match(r"^(anemo|cryo|dendro|electro|geo|hydro|pyro)-traveler$", s)
    if m_tr:
        return f"traveler-{m_tr.group(1)}"
    m_tr2 = re.match(r"^traveler-(anemo|cryo|dendro|electro|geo|hydro|pyro)$", s)
    if m_tr2:
        return f"traveler-{m_tr2.group(1)}"
    return CHAR_ALIASES.get(s, s)


def parse_stat_targets_from_text(text: str):
    """Deterministically extracts explicitly stated numeric stat targets from scraped guide text."""
    if not text:
        return {}
    targets = {}
    patterns = {
        "critRate": r"CRIT Rate[^.\n]{0,65}?(\d{2}(?:\.\d+)?)\s*(?:[-–~to]+\s*(\d{2,3}(?:\.\d+)?))?\s*%",
        "critDmg": r"CRIT DMG[^.\n]{0,65}?(\d{2,3}(?:\.\d+)?)\s*(?:[-–~to]+\s*(\d{2,3}(?:\.\d+)?))?\s*%",
        "er": r"(?:Energy Recharge|\bER\b)[^.\n]{0,65}?(\d{3}(?:\.\d+)?)\s*(?:[-–~to]+\s*(\d{3}(?:\.\d+)?))?\s*%",
        "em": r"(?:Elemental Mastery|\bEM\b)[^.\n]{0,60}?(\d{2,4})\s*(?:[-–~to]+\s*(\d{2,4}))?(?!\s*%)",
        "hp": r"(?:Max\s*)?\bHP\b[^.\n]{0,55}?(\d{2},\d{3}|\d{5})(?:\s*[-–~to]+\s*(\d{2},\d{3}|\d{5}))?",
        "atk": r"(?<!Base\s)\bATK\b[^.\n]{0,55}?(\d,\d{3}|\d{4})(?:\s*[-–~to]+\s*(\d,\d{3}|\d{4}))?(?!\s*%)",
        "def": r"\bDEF\b[^.\n]{0,55}?(\d,\d{3}|\d{3,4})(?:\s*[-–~to]+\s*(\d,\d{3}|\d{3,4}))?(?!\s*%)",
    }
    for key, pat in patterns.items():
        if key == "er":
            # Only inspect lines mentioning Energy Recharge / ER and not marked unrecommended
            er_lines = [
                ln for ln in text.splitlines()
                if re.search(r"(?:Energy Recharge|\bER\b)", ln, re.I) and "unrecommended" not in ln.lower()
            ]
            er_text = "\n".join(er_lines)
            m_gen = re.search(r"(?:general target|aim for|around|settle around|needs?|requires?)[^.\n]{0,45}?(\d{3}(?:\.\d+)?)\s*(?:[-–~to]+\s*(\d{3}(?:\.\d+)?))?\s*%", er_text, re.I)
            m = m_gen or re.search(pat, er_text, re.I)
        else:
            m = re.search(pat, text, re.I)
        if m:
            v1 = float(m.group(1).replace(",", ""))
            v2 = float(m.group(2).replace(",", "")) if m.group(2) else None
            targets[key] = {"min": v1, "max": v2 or v1}
    return targets


def parse_two_piece_bonus(text: str):
    if not text:
        return None
    t = text.strip()
    rules = [
        ("critRate_", r"(?:Increases\s+)?CRIT Rate\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)\s*%"),
        ("critDMG_", r"(?:Increases\s+)?CRIT DMG\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)\s*%"),
        ("enerRech_", r"(?:Increases\s+)?Energy Recharge\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)\s*%"),
        ("eleMas", r"(?:Increases\s+)?(?:Elemental Mastery|EM)\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)(?!\s*%)"),
        ("hp_", r"(?:Increases\s+)?(?:Max\s*)?HP\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)\s*%"),
        ("hp", r"(?:Increases\s+)?(?:Max\s*)?HP\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)(?!\s*%)"),
        ("atk_", r"(?:Increases\s+)?ATK\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)\s*%"),
        ("def_", r"(?:Increases\s+)?DEF\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)\s*%"),
        ("heal_", r"(?:Increases\s+)?(?:Character\s+)?(?:Healing Effectiveness|Healing Bonus)\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)\s*%"),
        ("physical_dmg_", r"(?:Increases\s+)?Physical DMG(?: Bonus)?\s*(?:increased by|increases by|by|\+)\s*(\d+(?:\.\d+)?)\s*%"),
    ]
    for skey, pat in rules:
        m = re.search(pat, t, re.I)
        if m:
            return {"stat": skey, "value": float(m.group(1))}
    return None


def parse_four_piece_mechanics(two_piece: str, four_piece: str):
    """Deterministically parses conditional 4pc artifact stat bonuses & constraints from scraped Game8 text."""
    p4 = (four_piece or "").strip()
    if not p4:
        return {}
    mech = {}

    # 1. CRIT Rate 4pc conditional bonuses
    # Pattern A: "CRIT Rate will be increased by 12% for 5s. Max 3 stacks" (Marechaussee Hunter -> 36%)
    m_stack = re.search(r"CRIT Rate[^.]{0,50}?(\d+(?:\.\d+)?)\s*%.*?Max\s*(\d+)\s*stacks", p4, re.I)
    if m_stack:
        mech["critRateBonus"] = float(m_stack.group(1)) * int(m_stack.group(2))
        mech["critRateNote"] = f"+{mech['critRateBonus']:g}% CRIT Rate from 4pc ({m_stack.group(1)}% × {m_stack.group(2)} stacks)"

    # Pattern B: "CRIT Rate is increased by 20% ... additional 20%" (Blizzard Strayer -> 20% Cryo / 40% Frozen)
    elif re.search(r"CRIT Rate is increased by (\d+)%.*additional (\d+)%", p4, re.I):
        mb = re.search(r"CRIT Rate is increased by (\d+)%.*additional (\d+)%", p4, re.I)
        v1, v2 = float(mb.group(1)), float(mb.group(2))
        mech["critRateBonus"] = v1 + v2
        mech["critRateMinBonus"] = v1
        mech["critRateNote"] = f"+{v1:g}% (Cryo) to +{v1 + v2:g}% (Frozen) CRIT Rate from 4pc"

    # Pattern C: "Increases CRIT Rate by 15%/30%" (Night of the Sky's Unveiling -> 15% / 30%)
    elif re.search(r"Increases CRIT Rate by (\d+)%/(\d+)%", p4, re.I):
        mn = re.search(r"Increases CRIT Rate by (\d+)%/(\d+)%", p4, re.I)
        v1, v2 = float(mn.group(1)), float(mn.group(2))
        mech["critRateBonus"] = v2
        mech["critRateMinBonus"] = v1
        mech["critRateNote"] = f"+{v1:g}% (Nascent) / +{v2:g}% (Ascendant Gleam) CRIT Rate from 4pc"

    # Pattern D: Single CRIT Rate % increase (Obsidian Codex +40%, Berserker +24%, etc.)
    elif re.search(r"CRIT Rate\s*(?:is\s+)?(?:increases|increased)\s+by(?:\s+an\s+additional)?\s*(\d+(?:\.\d+)?)\s*%", p4, re.I):
        mc = re.search(r"CRIT Rate\s*(?:is\s+)?(?:increases|increased)\s+by(?:\s+an\s+additional)?\s*(\d+(?:\.\d+)?)\s*%", p4, re.I)
        mech["critRateBonus"] = float(mc.group(1))
        mech["critRateNote"] = f"+{mech['critRateBonus']:g}% conditional CRIT Rate from 4pc"

    # 2. ER-to-Burst DMG scaling (Emblem of Severed Fate)
    m_er = re.search(r"Burst DMG by (\d+)% of Energy Recharge.*?maximum of (\d+)%", p4, re.I)
    if m_er:
        mech["erScaling"] = True
        mech["erNote"] = f"Converts {m_er.group(1)}% of ER into Burst DMG (up to {m_er.group(2)}% bonus)"

    # 3. DEF stack bonus (Husk of Opulent Dreams)
    m_def = re.search(r"stack up to (\d+) times.*?(\d+)%\s*DEF", p4, re.I)
    if m_def:
        mech["defPctBonus"] = int(m_def.group(1)) * float(m_def.group(2))

    # 4. EM 4pc bonus (Gilded Dreams, Instructor, Silken Moon, etc.)
    m_em = re.search(r"Elemental Mastery[^.]{0,40}?by (\d+)", p4, re.I)
    if m_em:
        mech["emBonusNote"] = f"4pc grants +{m_em.group(1)} conditional EM"

    # 5. ATK 4pc stack bonus (Vermillion Hereafter, etc.)
    m_atk_stack = re.search(r"ATK[^.]{0,30}?by (\d+)%.*?Max (\d+) stacks", p4, re.I)
    if m_atk_stack:
        mech["atkPctBonus"] = float(m_atk_stack.group(1)) * int(m_atk_stack.group(2))

    return mech


def extract_boss_mechanics(boss_obj: dict, tcl_enemy: dict | None):
    """Deterministically extracts boss elemental immunities, high RES, required counters, and weapon/role checks."""
    immunities = set()
    high_res = set()
    required_any_elements = set()
    favored_elements = set(boss_obj.get("recommendedElements") or [])
    avoid_elements = set()

    if tcl_enemy and tcl_enemy.get("resistances"):
        for k, v in tcl_enemy["resistances"].items():
            kl = k.lower()
            for el in ELEMENTS:
                if el in kl:
                    vl = str(v).lower()
                    if "immune" in vl or "inf" in vl:
                        immunities.add(el)
                    else:
                        m = re.search(r"(\d+)", vl)
                        if m and int(m.group(1)) >= 50:
                            high_res.add(el)

    notes_list = boss_obj.get("strategyNotes") or []
    notes_blob = " ".join(notes_list)
    title_low = (boss_obj.get("name") or "").lower()

    for el in ELEMENTS:
        if re.search(rf"(?:immune to|immunity to|is {el})[^.]*\b{el}\b|\b{el}\b[^.]*immune", notes_blob, re.I):
            immunities.add(el)
        if f"{el} hypostasis" in title_low or title_low == f"{el} regisvine":
            # Hypostases are strictly immune to their own element
            if "hypostasis" in title_low:
                immunities.add(el)
        if re.search(rf"(?:do not|don't|avoid|ineffective|weak against)[^.]*\b{el}\b", notes_blob, re.I):
            avoid_elements.add(el)

    # Known pure-elemental bosses explicitly described on Game8
    if "oceanid" in title_low or "hydro tulpa" in title_low:
        immunities.add("hydro")
    if "thunder manifestation" in title_low:
        immunities.add("electro")

    # Detect explicit element requirements from How to Beat notes (shield/skull/core breaking, flow momentum, etc.)
    for sent in re.split(r"[.!?]+", notes_blob):
        sl = sent.lower()
        is_req = any(k in sl for k in ("shield", "horn", "skull", "prism", "seed", "core", "momentum", "destroy", "break", "extinguish", "activate", "counter", "preferrably", "preferably", "must use", "bring"))
        if is_req:
            for el in ELEMENTS:
                if re.search(rf"\b{el}\b", sl):
                    # Do not add the boss's own shield element as the counter if sentence says "Pyro shield ... with Hydro"
                    if not re.search(rf"\b{el}\s+(?:shield|armor|aura|energy|horn|imbu)\b", sl):
                        required_any_elements.add(el)
                        favored_elements.add(el)

    # Also promote Game8 recommendedElements into favored & required if boss has shield/mechanics
    if boss_obj.get("recommendedElements"):
        for el in boss_obj["recommendedElements"]:
            favored_elements.add(el)
            if any(k in notes_blob.lower() for k in ("shield", "horn", "ward", "crystal", "pillar", "core", "break")):
                required_any_elements.add(el)

    # Remove immune elements from favored/required
    required_any_elements -= immunities
    favored_elements -= immunities
    avoid_elements |= immunities
    if len(required_any_elements) >= 5:
        # Boss accepts almost any element (e.g. fast elemental hits like Tenebrous Papilla), not one narrow element
        required_any_elements = set()

    needs_shielder = bool(re.search(r"\b(?:bring a shield|use shield|shield character|shielder|geovishap)\b", notes_blob, re.I))
    needs_healer = bool(re.search(r"\b(?:bring a healer|healing|corrosion)\b", notes_blob, re.I))
    needs_bow_ranged = bool(re.search(r"\b(?:bow|aimed shot|weakspot|weak point|flying|airborne|ranged character|shoot)\b", notes_blob, re.I))
    needs_nightsoul = bool(re.search(r"\bnightsoul\b", notes_blob, re.I))
    needs_lunar = bool(re.search(r"\blunar\b", notes_blob, re.I))

    return {
        "immuneElements": sorted(immunities),
        "highResistanceElements": sorted(high_res),
        "requiredAnyElements": sorted(required_any_elements),
        "favoredElements": sorted(favored_elements),
        "avoidElements": sorted(avoid_elements),
        "needsShielder": needs_shielder,
        "needsHealer": needs_healer,
        "needsBowOrRanged": needs_bow_ranged,
        "needsNightsoul": needs_nightsoul,
        "needsLunar": needs_lunar,
    }


def classify_weapon_unlock(source_str: str | None, unlock_detail: str | None, rarity: int | None):
    src = (source_str or "").strip()
    det = (unlock_detail or "").lower()
    if not src:
        if any(k in det for k in ("talk to", "chest", "guyun", "quest", "story", "statue")):
            src = "Quest / Exploration"
        elif "playstation" in det:
            src = "PlayStation Network Promotion"
        elif any(k in det for k in ("windblume", "snowstorm", "event", "free from")):
            src = "Event"
        elif rarity == 3:
            src = "Wish"
        elif rarity in (1, 2):
            src = "Shop / Exploration Chests"
        else:
            src = "Special / Unclassified"

    sl = src.lower()
    if any(k in sl for k in ("craft", "starglitter", "fishing", "event", "quest", "exploration", "shop", "playstation")):
        cat = "Free Unlockable"
    elif "battle pass" in sl:
        cat = "Battle Pass"
    elif "wish" in sl:
        cat = "Wish / Gacha"
    else:
        cat = "Other"
    return src, cat


def derive_weapon_use_cases(w: dict):
    cases = []
    sub = (w.get("substatName") or w.get("substat") or "").lower()
    pas = (w.get("passive") or "").lower()
    blob = f"{sub} {pas}"

    if "crit rate" in sub or "crit dmg" in sub:
        cases.append("CRIT Carry / Stat Stick")
    if "energy recharge" in sub or "generates" in pas or "regenerate" in pas or "energy" in pas:
        cases.append("ER Needs & Energy Support")
    if "elemental mastery" in sub or "elemental mastery" in pas:
        cases.append("Reaction / EM Scaling")
    if "hp" in sub or "max hp" in pas:
        cases.append("HP Scaling Kit")
    if "def" in sub or "def " in pas or "def+" in pas:
        cases.append("DEF Scaling Kit")
    if "not on the field" in pas or "off-field" in pas or "elemental skill" in pas:
        cases.append("Off-Field Skill / Sub-DPS")
    if "elemental burst" in pas:
        cases.append("Burst DMG / Burst Buffer")
    if "normal attack" in pas or "charged attack" in pas or "plunging" in pas:
        cases.append("On-Field Normal / Charged / Plunge")
    if "party" in pas or "nearby" in pas or "switching" in pas:
        cases.append("Teamwide Support Buffer")
    if "shield" in pas or "heal" in pas:
        cases.append("Shield / Sustain Utility")
    return cases[:4] or ["General DPS / Stat Option"]


def derive_artifact_use_cases(a: dict):
    cases = []
    tp = (a.get("twoPiece") or "").lower()
    fp = (a.get("fourPiece") or "").lower()
    mech = a.get("fourPieceMechanics") or {}
    blob = f"{tp} {fp}"

    if mech.get("conditionalCritRate"):
        cases.append(f"+{mech['conditionalCritRate']}% CRIT Rate (4pc Conditional)")
    if mech.get("erToBurstBonus"):
        cases.append("ER-to-Burst DMG Conversion")
    if mech.get("huskDefStacks"):
        cases.append("DEF & Geo DMG Stacking")
    if "elemental skill" in blob:
        cases.append("Skill / Off-Field Sub-DPS")
    if "normal" in blob or "charged" in blob or "plunging" in blob:
        cases.append("On-Field Normal / Charged / Plunge")
    if "elemental mastery" in blob or "bloom" in blob or "hyperbloom" in blob or "burgeon" in blob or "vaporize" in blob or "overload" in blob or "swirl" in blob:
        cases.append("Elemental Reaction / EM")
    if "res" in blob or "resistance" in blob:
        cases.append("RES Shred Support")
    if "heal" in blob or "shield" in blob:
        cases.append("Healer / Shielder Support")
    if "party" in blob or "all nearby" in blob:
        cases.append("Team Buff Support")
    return list(dict.fromkeys(cases))[:4] or ["2pc Flex / General Stat Bonus"]


def merge_enemy_mechanics(enemy_names: list, bosses: dict, tcl_enemies: dict, extra_text: str = ""):
    """Synthesizes combat mechanics for an endgame half or stage from matched bosses/enemies & disorder text."""
    imm = set()
    high_res = set()
    req_elems = set()
    fav_elems = set()
    avoid_elems = set()
    needs_shield = False
    needs_healer = False
    needs_bow = False
    needs_nightsoul = False
    needs_lunar = False

    boss_list = list(bosses.values())
    for ename in enemy_names or []:
        eslug = slugify(ename)
        matched_boss = bosses.get(eslug)
        if not matched_boss:
            for b in boss_list:
                bn = b.get("name") or ""
                if eslug and (eslug in b["id"] or b["id"] in eslug or ename.lower() in bn.lower()):
                    matched_boss = b
                    break
        if matched_boss:
            bm = matched_boss.get("mechanics") or {}
            imm.update(bm.get("immuneElements") or [])
            high_res.update(bm.get("highResistanceElements") or [])
            req_elems.update(bm.get("requiredAnyElements") or [])
            fav_elems.update(bm.get("favoredElements") or [])
            avoid_elems.update(bm.get("avoidElements") or [])
            needs_shield = needs_shield or bool(bm.get("needsShielder"))
            needs_healer = needs_healer or bool(bm.get("needsHealer"))
            needs_bow = needs_bow or bool(bm.get("needsBowOrRanged"))
            needs_nightsoul = needs_nightsoul or bool(bm.get("needsNightsoul"))
            needs_lunar = needs_lunar or bool(bm.get("needsLunar"))
            continue

        # Direct KQM TCL lookup fallback for non-boss elite enemies (e.g. Frostnight Herra, Slimes)
        tcl_m = tcl_enemies.get(eslug)
        if not tcl_m:
            for tk, tv in tcl_enemies.items():
                if eslug and (eslug in tk or tk in eslug):
                    tcl_m = tv
                    break
        if tcl_m and tcl_m.get("resistances"):
            for rk, rv in tcl_m["resistances"].items():
                rkl = rk.lower()
                rvl = str(rv).lower()
                for el in ELEMENTS:
                    if el in rkl:
                        if "immune" in rvl or "inf" in rvl:
                            imm.add(el)
                        else:
                            mm = re.search(r"(\d+)", rvl)
                            if mm and int(mm.group(1)) >= 50:
                                high_res.add(el)

        # Slime/Specter/Phantasm elemental name immunities
        el_low = ename.lower()
        if "slime" in el_low or "specter" in el_low or "phantasm" in el_low:
            for el in ELEMENTS:
                if el in el_low:
                    imm.add(el)

    ex = (extra_text or "").lower()
    for el in ELEMENTS:
        if el in ex:
            fav_elems.add(el)
    if "shield" in ex:
        needs_shield = True
    if "heal" in ex:
        needs_healer = True
    if "nightsoul" in ex:
        needs_nightsoul = True
    if "lunar" in ex:
        needs_lunar = True

    fav_elems -= imm
    req_elems -= imm
    avoid_elems |= imm
    return {
        "immuneElements": sorted(imm),
        "highResistanceElements": sorted(high_res),
        "requiredAnyElements": sorted(req_elems),
        "favoredElements": sorted(fav_elems),
        "avoidElements": sorted(avoid_elems),
        "needsShielder": needs_shield,
        "needsHealer": needs_healer,
        "needsBowOrRanged": needs_bow,
        "needsNightsoul": needs_nightsoul,
        "needsLunar": needs_lunar,
    }


def extract_talent_constellation_bonuses(constellations: list):
    """Deterministically identifies which talent (+3 level) C3 and C5 boost from scraped constellation text."""
    res = {"c3Slot": None, "c5Slot": None}
    for c in constellations or []:
        lvl = c.get("level")
        summ = (c.get("summary") or "").lower()
        slot = None
        if "skill" in summ:
            slot = "skill"
        elif "burst" in summ:
            slot = "burst"
        elif "normal attack" in summ:
            slot = "na"
        if lvl == 3 and slot:
            res["c3Slot"] = slot
        elif lvl == 5 and slot:
            res["c5Slot"] = slot
    return res


def extract_kqm_example_teams(char_id: str, kqm_qg: dict, valid_char_ids: set):
    """Extracts curated 4-character teams from KQM Quick Guide Example Teams text."""
    secs = kqm_qg.get("sections") or {}
    raw_txt = ""
    for k, v in secs.items():
        if "example team" in k.lower() or k.lower() == "teams":
            raw_txt += "\n" + (v or "")
    if not raw_txt:
        return []

    extracted = []
    for line in raw_txt.splitlines():
        if "—" not in line and " - " not in line and "+" not in line:
            continue
        # Split on em-dash / en-dash / plus / hyphen-with-spaces
        parts = re.split(r"\s*[—–+]\s*|\s+-\s+", line.strip())
        if len(parts) != 4:
            continue
        slot_options = []
        ok = True
        for p in parts:
            # Handle flex alternatives like "Kazuha / Sucrose"
            alts = [a.strip() for a in re.split(r"\s*/\s*", p) if a.strip()]
            cands = []
            for a in alts[:2]:
                # Strip parenthetical notes like "(C6)"
                clean_a = re.sub(r"\([^)]*\)", "", a).strip()
                cid = canon_char(clean_a)
                if cid in valid_char_ids and cid not in cands:
                    cands.append(cid)
            if not cands:
                ok = False
                break
            slot_options.append(cands)
        if not ok:
            continue
        for combo in list(itertools.product(*slot_options))[:3]:
            if len(set(combo)) == 4:
                extracted.append(list(combo))
    return extracted


def extract_kqm_extra_builds(char_obj: dict, kqm_qg: dict):
    """Extracts extra KQM playstyle builds when KQM Quick Guide has distinct playstyle artifact sections not already in GT builds."""
    secs = kqm_qg.get("sections") or {}
    existing_labels = [b.get("label", "").lower() for b in char_obj.get("builds") or []]
    extra = []

    playstyle_text = secs.get("Playstyles") or ""
    er_text = secs.get("ER Requirements") or ""

    # Look for distinct Artifact Stats subsections like "Reverse Melt Artifact Stats", "Off-Field ... Artifact Stats"
    for heading, body in secs.items():
        if "artifact stats" in heading.lower() and heading.lower() != "artifact stats":
            label = re.sub(r"\s*Artifact Stats.*$", "", heading, flags=re.I).strip()
            if not label or any(label.lower() in el or el in label.lower() for el in existing_labels):
                continue
            art_sets_txt = secs.get(f"{label} Artifact Sets") or secs.get("Artifact Sets") or ""
            st = parse_stat_targets_from_text((body or "") + "\n" + er_text)
            extra.append({
                "id": f"{char_obj['id']}-kqm-{slugify(label)}",
                "label": f"{label} (KQM)",
                "sortOrder": 10 + len(extra),
                "recLevel": 90,
                "level90Matters": False,
                "talentNormalRec": char_obj["builds"][0]["talentNormalRec"] if char_obj.get("builds") else 6,
                "talentSkillRec": char_obj["builds"][0]["talentSkillRec"] if char_obj.get("builds") else 8,
                "talentBurstRec": char_obj["builds"][0]["talentBurstRec"] if char_obj.get("builds") else 8,
                "talentPriority": char_obj["builds"][0].get("talentPriority") if char_obj.get("builds") else [],
                "talentNotes": secs.get("Level & Talent Priority") or "",
                "statThresholds": f"{body}\n\n{er_text}".strip(),
                "parsedStatTargets": st,
                "weaponOptions": char_obj["builds"][0].get("weaponOptions", []) if char_obj.get("builds") else [],
                "artifactOptions": [],
                "kqmSetNotes": art_sets_txt,
                "source": "keqingmains",
            })

    # If character only has 1 build in GT, check if Game8 TierList lists a distinct second role (e.g. Support vs Main DPS)
    # and KQM Playstyles describes it
    if len(char_obj.get("builds") or []) == 1 and not extra:
        primary_lbl = existing_labels[0] if existing_labels else ""
        tier_roles = list((char_obj.get("tierRatings") or {}).keys())
        for role in tier_roles:
            rl = role.lower()
            if rl in ("exploration",):
                continue
            already = ("dps" in rl and "dps" in primary_lbl and "sub" not in rl) or ("support" in rl and "support" in primary_lbl) or ("sub" in rl and "sub" in primary_lbl)
            if not already and playstyle_text:
                st = parse_stat_targets_from_text(er_text + "\n" + (secs.get("Artifact Stats") or ""))
                extra.append({
                    "id": f"{char_obj['id']}-role-{slugify(role)}",
                    "label": f"{role} (KQM/Game8)",
                    "sortOrder": 10 + len(extra),
                    "recLevel": 80 if "support" in rl else 90,
                    "level90Matters": False,
                    "talentNormalRec": 1 if "support" in rl or "sub" in rl else (char_obj["builds"][0]["talentNormalRec"] if char_obj.get("builds") else 8),
                    "talentSkillRec": 8,
                    "talentBurstRec": 8,
                    "talentPriority": char_obj["builds"][0].get("talentPriority") if char_obj.get("builds") else [],
                    "talentNotes": secs.get("Level & Talent Priority") or "",
                    "statThresholds": (er_text or secs.get("Artifact Stats") or "").strip(),
                    "parsedStatTargets": st,
                    "weaponOptions": char_obj["builds"][0].get("weaponOptions", []) if char_obj.get("builds") else [],
                    "artifactOptions": char_obj["builds"][0].get("artifactOptions", []) if char_obj.get("builds") else [],
                    "source": "keqingmains",
                })
    return extra


def main():
    with open(os.path.join(RAW_DIR, "genshintrack.json"), encoding="utf-8") as f:
        gt = json.load(f)
    with open(os.path.join(RAW_DIR, "keqingmains.json"), encoding="utf-8") as f:
        kqm = json.load(f)
    with open(os.path.join(RAW_DIR, "game8.json"), encoding="utf-8") as f:
        g8 = json.load(f)

    # 1. Merge Characters
    characters = {}

    for raw_cid, ch in (gt.get("characters") or {}).items():
        cid = canon_char(raw_cid)
        builds = []
        parsed_targets = {}
        for b in ch.get("builds") or []:
            st = parse_stat_targets_from_text(b.get("statThresholds") or "")
            if st and not parsed_targets:
                parsed_targets = st
            b_copy = dict(b)
            b_copy["parsedStatTargets"] = st
            b_copy["source"] = "genshintrack"
            builds.append(b_copy)

        constellations = ch.get("constellations") or []
        characters[cid] = {
            "id": cid,
            "name": ch.get("name"),
            "element": (ch.get("element") or "").lower(),
            "weaponType": (ch.get("weaponType") or "").lower(),
            "rarity": ch.get("rarity"),
            "portraitUrl": ch.get("portraitUrl"),
            "splashUrl": ch.get("splashUrl"),
            "game8IconUrl": None,
            "constellationPriority": ch.get("constellationPriority"),
            "talentConstellationBonuses": extract_talent_constellation_bonuses(constellations),
            "earlyConstellations": [],
            "hasStrongEarlyConstellation": False,
            "overview": ch.get("overview"),
            "skills": ch.get("skills") or [],
            "constellations": constellations,
            "builds": builds,
            "statTargets": parsed_targets,
            "materials": ch.get("materials") or {},
            "stats": {},
            "tierRatings": {},
            "strengths": [],
            "weaknesses": [],
            "roles": [],
            "traits": [],
            "kqm": None,
            "game8": None,
            "genshintrackUrl": ch.get("guideUrl"),
            "sources": ["genshintrack"],
        }

    # Merge Game8 characters
    g8_char_teams = []
    for raw_cid, gch in (g8.get("characters") or {}).items():
        cid = canon_char(raw_cid)
        if cid not in characters:
            characters[cid] = {
                "id": cid,
                "name": gch.get("name"),
                "element": (gch.get("element") or "").lower(),
                "weaponType": (gch.get("weaponType") or "").lower(),
                "rarity": gch.get("rarity"),
                "portraitUrl": gch.get("iconUrl"),
                "splashUrl": None,
                "game8IconUrl": gch.get("iconUrl"),
                "constellationPriority": None,
                "talentConstellationBonuses": {"c3Slot": None, "c5Slot": None},
                "earlyConstellations": [],
                "hasStrongEarlyConstellation": False,
                "overview": gch.get("buildSummary"),
                "skills": [],
                "constellations": [],
                "builds": [],
                "statTargets": {},
                "materials": {},
                "stats": {},
                "tierRatings": {},
                "strengths": [],
                "weaknesses": [],
                "roles": [],
                "traits": [],
                "kqm": None,
                "game8": None,
                "genshintrackUrl": None,
                "sources": [],
            }
        target = characters[cid]
        if "game8" not in target["sources"]:
            target["sources"].append("game8")
        target["game8IconUrl"] = gch.get("iconUrl")
        if not target["portraitUrl"]:
            target["portraitUrl"] = gch.get("iconUrl")
        if not target["element"] and gch.get("element"):
            target["element"] = gch["element"].lower()
        if not target["weaponType"] and gch.get("weaponType"):
            target["weaponType"] = gch["weaponType"].lower()
        if not target["rarity"] and gch.get("rarity"):
            target["rarity"] = gch.get("rarity")

        target["stats"]["lv20"] = gch.get("baseStatsLv20") or {}
        target["stats"]["lv90"] = gch.get("maxStatsLv90") or {}
        target["tierRatings"] = gch.get("tierRatings") or {}
        target["strengths"] = gch.get("strengths") or []
        target["weaknesses"] = gch.get("weaknesses") or []
        target["game8"] = {
            "url": gch.get("url"),
            "buildSummary": gch.get("buildSummary"),
            "talentPriority": gch.get("talentPriority") or [],
            "constellationRatings": gch.get("constellationRatings") or [],
            "domainSchedule": gch.get("domainSchedule") or {},
            "materialTotals": gch.get("materialTotals") or {},
        }

        # Populate weekday domain schedule fallback from Game8 domainSchedule or domainRotation
        dom_sched = gch.get("domainSchedule") or {}
        g8_days = dom_sched.get("days") or []
        domain_rot = (g8.get("progressionCosts") or {}).get("domainRotation") or {}
        t_mats = (target.get("materials") or {}).get("talent") or []
        for tm in t_mats:
            if tm.get("caption") == "Talent books" and not tm.get("days"):
                lbl = (tm.get("label") or "").lower()
                resolved_days = list(g8_days)
                if not resolved_days and lbl:
                    for reg_days in domain_rot.values():
                        for d_str, book_name in reg_days.items():
                            if lbl in book_name.lower():
                                resolved_days = d_str.split("/")
                                break
                        if resolved_days:
                            break
                if resolved_days:
                    tm["days"] = resolved_days
            elif tm.get("caption") == "Weekly boss" and dom_sched.get("weeklyBoss") and not tm.get("bossName"):
                tm["bossName"] = dom_sched["weeklyBoss"]

        for bt in gch.get("bestTeams") or []:
            g8_char_teams.append(bt)

    # Merge KQM Quick Guides, Extended Guides & TCL Stats
    kqm_teams = []
    valid_cids = set(characters.keys())
    for raw_slug, qg in (kqm.get("quickGuides") or {}).items():
        cid = canon_char(raw_slug)
        if cid not in characters:
            continue
        target = characters[cid]
        if "keqingmains" not in target["sources"]:
            target["sources"].append("keqingmains")
        target["kqm"] = {
            "quickGuideUrl": qg.get("url"),
            "patch": qg.get("patch"),
            "infographicUrl": qg.get("infographicUrl"),
            "images": qg.get("images") or [],
            "sections": qg.get("sections") or {},
            "extendedGuideUrl": None,
            "tclUrl": None,
        }
        if "er" not in target["statTargets"] and qg.get("sections"):
            er_sec = qg["sections"].get("ER Requirements") or ""
            er_parsed = parse_stat_targets_from_text("ER " + er_sec)
            if "er" in er_parsed:
                target["statTargets"]["er"] = er_parsed["er"]

        # Extra KQM builds for multi-build evaluation
        extra_builds = extract_kqm_extra_builds(target, qg)
        if extra_builds:
            target["builds"].extend(extra_builds)

        # KQM example teams
        for team_mems in extract_kqm_example_teams(cid, qg, valid_cids):
            kqm_teams.append({
                "name": f"{target['name']} Team (KQM)",
                "members": team_mems,
                "archetype": "KQM Recommended",
            })

    for raw_slug, eg in (kqm.get("extendedGuides") or {}).items():
        cid = canon_char(raw_slug)
        if cid in characters:
            if "keqingmains" not in characters[cid]["sources"]:
                characters[cid]["sources"].append("keqingmains")
            if characters[cid]["kqm"] is None:
                characters[cid]["kqm"] = {}
            characters[cid]["kqm"]["extendedGuideUrl"] = eg.get("url")
            characters[cid]["kqm"]["extendedGuideTitle"] = eg.get("title")

    for raw_slug, tcl_c in (kqm.get("tclCharacters") or {}).items():
        if raw_slug in NON_CHAR_TCL_SLUGS:
            continue
        cid = canon_char(raw_slug)
        if cid in characters:
            if "keqingmains" not in characters[cid]["sources"]:
                characters[cid]["sources"].append("keqingmains")
            if characters[cid]["kqm"] is None:
                characters[cid]["kqm"] = {}
            characters[cid]["kqm"]["tclUrl"] = tcl_c.get("url")
            if tcl_c.get("baseStats"):
                characters[cid]["stats"]["tclTable"] = tcl_c["baseStats"]

    # Derive roles, traits, and early constellation ratings strictly from scraped data
    for cid, c in characters.items():
        roles = set()
        for rname, tier in (c.get("tierRatings") or {}).items():
            if tier and tier != "-":
                rl = rname.lower()
                if "main dps" in rl:
                    roles.add("main-dps")
                elif "sub-dps" in rl or "sub dps" in rl:
                    roles.add("sub-dps")
                elif "support" in rl:
                    roles.add("support")
        for b in c.get("builds") or []:
            lbl = (b.get("label") or "").lower()
            if "support" in lbl or "healer" in lbl or "shield" in lbl or "buffer" in lbl:
                roles.add("support")
            elif "sub" in lbl or "off-field" in lbl:
                roles.add("sub-dps")
            elif "dps" in lbl or "carry" in lbl or "driver" in lbl:
                roles.add("main-dps")
        c["roles"] = sorted(roles) or ["flex"]

        first_sentence = re.split(r"(?<=[.!?])\s+", (c.get("overview") or "").strip())[0]
        skills_text = "\n".join(
            f"{sk.get('name') or ''}: {sk.get('summary') or ''}" for sk in (c.get("skills") or [])
        )
        const_early_text = "\n".join(
            (cn.get("summary") or "") for cn in (c.get("constellations") or []) if (cn.get("level") or 9) <= 4
        )
        clean_skills = re.sub(r"interruption resistance|resistance to interruption", "", skills_text, flags=re.I)
        clean_first = re.sub(r"interruption resistance|resistance to interruption", "", first_sentence, flags=re.I)
        build_labels = " ".join(b.get("label") or "" for b in (c.get("builds") or []))

        traits = []
        # Healer: heals teammates / party / active character (never pure self-heal or "cannot be healed")
        is_healer = (
            bool(re.search(r"\bhealer\b", clean_first, re.I))
            or bool(re.search(r"\bhealer\b", build_labels, re.I))
            or bool(re.search(
                r"(?:heals?|restores?[^.\n]{0,35}?\bHP\b)[^.\n]{0,65}?(?:party members?|allies|teammates|active character|nearby characters|entire party|the party)",
                clean_skills, re.I
            ))
            or bool(re.search(
                r"(?:party|team|allies|teammates|active character)[^.\n]{0,45}?(?:is |are )?(?:healed|regain(?:s)?\s+HP|recover(?:s)?\s+HP)",
                clean_skills, re.I
            ))
        )
        if is_healer and cid != "arlecchino":
            traits.append("healer")

        # Shielder: explicit Shielder role or persistent shield generation (exclude temporary block stances / Geo construct resonance / minor C1 procs)
        skill_shield_clean = re.sub(r"temporary shield|raises (?:her|his|a) shield", "", clean_skills, flags=re.I)
        is_shielder = (
            bool(re.search(r"\bshielder\b", clean_first, re.I))
            or bool(re.search(r"\bshield(?:er|bot|ing)?\b", build_labels, re.I))
            or bool(re.search(
                r"(?:creates?|generates?|forms?|grants?|provides?|summons?)\s+(?:an?|her|his|their|multiple|the)?[^.\n]{0,35}?\b(?:\w+\s+)?shield\b",
                skill_shield_clean, re.I
            ))
            or (cid in ("beidou", "yanfei") and bool(re.search(r"\bshield\b", const_early_text, re.I)))
        )
        if is_shielder and cid not in ("hydro-traveler", "columbina", "traveler-geo"):
            traits.append("shielder")

        # Buffer: grants teammates/party/active character offensive/defensive stats or shreds enemy RES
        is_buffer = (
            (bool(re.search(r"\bbuffer\b", clean_first, re.I)) or bool(re.search(r"\bsupport\b", clean_first, re.I) and re.search(r"increase|buff|boost|bonus|shred|lowers|reduces", c.get("overview") or "", re.I)))
            or bool(re.search(r"\bbuffer\b", build_labels, re.I))
            or bool(re.search(
                r"(?:party|team|teammates?|allies|active character)[^.\n]{0,65}?(?:gain|grants?|increases?|receives?|ATK|EM|Elemental Mastery|DMG|CRIT|DEF|shield strength)",
                clean_skills, re.I
            ))
            or bool(re.search(
                r"(?:increases?|grants?|gives?|provides?|boosts?)[^.\n]{0,50}?(?:nearby )?(?:party|team|teammates?|allies|active character)",
                clean_skills, re.I
            ))
            or bool(re.search(
                r"(?:lowers?|decreases?|reduces?|shreds?)[^.\n]{0,40}?(?:enemies['’]?|opponent['’]?s?)?[^.\n]{0,35}?\bRES\b",
                clean_skills, re.I
            ))
        )
        if is_buffer:
            traits.append("buffer")

        # Lunar / Moonsign: ONLY true Moonsign Benediction / direct Lunar Reaction enablers
        if re.search(r"\bmoonsign(?:\s+benediction|\s+level)?\b|\bconverts?[^.\n]{0,50}?\binto lunar-|\bdirect lunar-", skills_text, re.I):
            traits.append("lunar")

        # Nightsoul: ONLY true Natlan characters whose OWN skills invoke Nightsoul
        if re.search(r"\bnightsoul\b", skills_text, re.I):
            traits.append("nightsoul")

        # Stellar Reaction: ONLY true Stellar reaction enablers ("Stellar Jubilee" / conversion)
        if re.search(r"\bstellar\s+jubilee\b|\bconverts?[^.\n]{0,50}?\binto stellar[- ]", skills_text, re.I):
            traits.append("stellar")

        c["traits"] = traits

        # Build Early Constellation summary (C1, C2, C3) strictly from Game8 ratings + GT priority + KQM text
        g8_c_ratings = {cr["level"]: cr for cr in (c.get("game8", {}).get("constellationRatings") or [])}
        gt_const_map = {cc["level"]: cc for cc in (c.get("constellations") or [])}
        early = []
        strong_early = False
        is_traveler = cid.startswith("traveler-")
        for lv in (1, 2, 3):
            g_cr = g8_c_ratings.get(lv)
            gt_c = gt_const_map.get(lv)
            stars = g_cr["stars"] if g_cr else 0
            if not is_traveler and lv in (1, 2) and (stars >= 3 or (stars == 2 and c.get("constellationPriority") in ("high", "medium"))):
                strong_early = True
            if g_cr or gt_c:
                early.append({
                    "level": lv,
                    "name": gt_c.get("name") if gt_c else f"C{lv}",
                    "stars": stars,
                    "ratingText": g_cr["ratingText"] if g_cr else None,
                    "merits": g_cr["merits"] if g_cr else (gt_c.get("summary") if gt_c else ""),
                    "summary": gt_c.get("summary") if gt_c else "",
                })
        if not is_traveler and c.get("constellationPriority") == "high" and early:
            strong_early = True
        c["earlyConstellations"] = early
        c["hasStrongEarlyConstellation"] = strong_early

    # 2. Merge Weapons (Game8 base + GenshinTrack details + unlock metadata & Best Characters)
    weapons = {}
    for wid, gw in (g8.get("weapons") or {}).items():
        weapons[wid] = {
            "id": wid,
            "name": gw.get("name"),
            "rarity": gw.get("rarity"),
            "type": (gw.get("type") or "").lower(),
            "baseAtkLv1": gw.get("baseAtkLv1"),
            "baseAtkLv90": gw.get("baseAtkLv90"),
            "substat": gw.get("substatLv90"),
            "substatName": gw.get("substatName"),
            "scaling": gw.get("scaling") or [],
            "passive": gw.get("passive") or gw.get("statsAndPassive"),
            "source": gw.get("source"),
            "unlockDetail": gw.get("unlockDetail"),
            "unlockCategory": None,
            "useCases": [],
            "recommendedCharactersRaw": gw.get("recommendedCharacters") or [],
            "bestCharacters": [],
            "imageUrl": gw.get("imageUrl"),
            "game8ImageUrl": gw.get("imageUrl"),
            "url": gw.get("url"),
            "sources": ["game8"],
        }

    weapon_name_to_id = {slugify(w["name"]): wid for wid, w in weapons.items() if w.get("name")}
    WEAPON_ALIASES = {}

    for raw_wid, gtw in (gt.get("weapons") or {}).items():
        gt_slug = slugify(raw_wid)
        by_name = weapon_name_to_id.get(slugify(gtw.get("name") or ""))
        wid = gt_slug if gt_slug in weapons else (by_name if by_name in weapons else gt_slug)
        if wid != gt_slug:
            WEAPON_ALIASES[gt_slug] = wid
        if wid in weapons:
            w = weapons[wid]
            if "genshintrack" not in w["sources"]:
                w["sources"].append("genshintrack")
            if gtw.get("imageUrl"):
                w["imageUrl"] = gtw["imageUrl"]
            if not w.get("source") and gtw.get("source"):
                w["source"] = gtw["source"]
            elif gtw.get("source") and w.get("source") in (None, "Wish") and gtw.get("source") != "Wish":
                w["source"] = gtw["source"]
            if not w.get("passive") and gtw.get("passive"):
                w["passive"] = gtw["passive"]
            if not w.get("substat") and gtw.get("substat"):
                w["substat"] = gtw["substat"]
        else:
            weapons[wid] = {
                "id": wid,
                "name": gtw.get("name"),
                "rarity": gtw.get("rarity"),
                "type": (gtw.get("type") or "").lower(),
                "baseAtkLv1": None,
                "baseAtkLv90": None,
                "substat": gtw.get("substat"),
                "substatName": None,
                "scaling": [],
                "passive": gtw.get("passive"),
                "source": gtw.get("source"),
                "unlockDetail": None,
                "unlockCategory": None,
                "useCases": [],
                "recommendedCharactersRaw": [],
                "bestCharacters": [],
                "imageUrl": gtw.get("imageUrl"),
                "game8ImageUrl": None,
                "url": None,
                "sources": ["genshintrack"],
            }

    # Cross-index character builds -> weapons & classify unlock method + use cases
    weapon_char_map = {}
    for cid, ch in characters.items():
        for b in ch.get("builds") or []:
            for wopt in b.get("weaponOptions") or []:
                raw_opt_wid = wopt.get("weaponId") or slugify(wopt.get("name") or "")
                wid = WEAPON_ALIASES.get(raw_opt_wid, weapon_name_to_id.get(slugify(wopt.get("name") or ""), raw_opt_wid))
                if not wid:
                    continue
                wopt["weaponId"] = wid
                bucket = weapon_char_map.setdefault(wid, {})
                prio = int(wopt.get("priority") or 99)
                role = wopt.get("role") or ""
                prev = bucket.get(cid)
                if not prev or prio < prev["priority"]:
                    bucket[cid] = {
                        "characterId": cid,
                        "name": ch["name"],
                        "element": ch.get("element"),
                        "rarity": ch.get("rarity"),
                        "portraitUrl": ch.get("portraitUrl") or ch.get("game8IconUrl"),
                        "buildLabel": b.get("label") or "Standard",
                        "priority": prio,
                        "role": role,
                        "recRefinement": wopt.get("recRefinement"),
                        "note": wopt.get("note") or "",
                    }

    for wid, w in weapons.items():
        norm_src, u_cat = classify_weapon_unlock(w.get("source"), w.get("unlockDetail"), w.get("rarity"))
        w["source"] = norm_src
        w["unlockCategory"] = u_cat
        w["useCases"] = derive_weapon_use_cases(w)

        bc_dict = dict(weapon_char_map.get(wid) or {})
        for idx, cname in enumerate(w.pop("recommendedCharactersRaw", []) or []):
            cid = canon_char(cname)
            if cid in characters and cid not in bc_dict:
                ch = characters[cid]
                bc_dict[cid] = {
                    "characterId": cid,
                    "name": ch["name"],
                    "element": ch.get("element"),
                    "rarity": ch.get("rarity"),
                    "portraitUrl": ch.get("portraitUrl") or ch.get("game8IconUrl"),
                    "buildLabel": "Game8 Recommended",
                    "priority": 50 + idx,
                    "role": "recommended",
                    "recRefinement": None,
                    "note": "",
                }
        w["bestCharacters"] = sorted(bc_dict.values(), key=lambda x: (x["priority"], x["name"]))[:14]

    # 3. Merge Artifacts (Game8 base + GenshinTrack images + 4pc mechanics + Best Characters)
    artifacts = {}
    for aid, ga in (g8.get("artifacts") or {}).items():
        artifacts[aid] = {
            "id": aid,
            "name": ga.get("name"),
            "maxRarity": ga.get("maxRarity"),
            "twoPiece": ga.get("twoPiece"),
            "twoPieceBonus": parse_two_piece_bonus(ga.get("twoPiece")),
            "fourPiece": ga.get("fourPiece"),
            "fourPieceMechanics": parse_four_piece_mechanics(ga.get("twoPiece"), ga.get("fourPiece")),
            "useCases": [],
            "bestCharacters": [],
            "imageUrl": ga.get("imageUrl"),
            "game8ImageUrl": ga.get("imageUrl"),
            "url": ga.get("url"),
            "sources": ["game8"],
        }
    art_name_to_id = {slugify(a["name"]): aid for aid, a in artifacts.items() if a.get("name")}
    ARTIFACT_ALIASES = {
        "disnechantment-in-deep-shadow": "disenchantment-in-deep-shadows",
    }
    for raw_aid, gta in (gt.get("artifacts") or {}).items():
        gt_slug = ARTIFACT_ALIASES.get(slugify(raw_aid), slugify(raw_aid))
        by_name = art_name_to_id.get(slugify(gta.get("name") or ""))
        aid = gt_slug if gt_slug in artifacts else (by_name if by_name in artifacts else gt_slug)
        if aid != slugify(raw_aid):
            ARTIFACT_ALIASES[slugify(raw_aid)] = aid
        if aid in artifacts:
            if "genshintrack" not in artifacts[aid]["sources"]:
                artifacts[aid]["sources"].append("genshintrack")
            if gta.get("imageUrl"):
                artifacts[aid]["imageUrl"] = gta["imageUrl"]
        else:
            artifacts[aid] = {
                "id": aid,
                "name": gta.get("name"),
                "maxRarity": 5,
                "twoPiece": None,
                "twoPieceBonus": None,
                "fourPiece": None,
                "fourPieceMechanics": {},
                "useCases": [],
                "bestCharacters": [],
                "imageUrl": gta.get("imageUrl"),
                "game8ImageUrl": None,
                "url": None,
                "sources": ["genshintrack"],
            }

    art_char_map = {}
    for cid, ch in characters.items():
        for b in ch.get("builds") or []:
            for aopt in b.get("artifactOptions") or []:
                prio = int(aopt.get("priority") or 99)
                is_mixed = bool(aopt.get("setId2"))
                for slot_key, name_key, combo_lbl in [("setId", "setName", "2pc+2pc" if is_mixed else "4pc"), ("setId2", "setName2", "2pc+2pc")]:
                    raw_aid = aopt.get(slot_key)
                    if not raw_aid:
                        continue
                    s_raw = slugify(raw_aid)
                    aid = ARTIFACT_ALIASES.get(s_raw, art_name_to_id.get(slugify(aopt.get(name_key) or ""), s_raw))
                    aopt[slot_key] = aid
                    bucket = art_char_map.setdefault(aid, {})
                    prev = bucket.get(cid)
                    if not prev or prio < prev["priority"]:
                        bucket[cid] = {
                            "characterId": cid,
                            "name": ch["name"],
                            "element": ch.get("element"),
                            "rarity": ch.get("rarity"),
                            "portraitUrl": ch.get("portraitUrl") or ch.get("game8IconUrl"),
                            "buildLabel": b.get("label") or "Standard",
                            "priority": prio,
                            "comboType": combo_lbl,
                            "mainStats": " / ".join(x for x in [aopt.get("sandsStat"), aopt.get("gobletStat"), aopt.get("circletStat")] if x),
                            "note": aopt.get("note") or aopt.get("gobletNote") or "",
                        }

    for aid, a in artifacts.items():
        a["useCases"] = derive_artifact_use_cases(a)
        a["bestCharacters"] = sorted((art_char_map.get(aid) or {}).values(), key=lambda x: (x["priority"], x["name"]))[:16]

    # 4. Merge Bosses (Game8 bosses + KQM TCL enemy resistances/HP + parsed mechanics)
    tcl_enemies = kqm.get("tclEnemies") or {}
    bosses = {}
    for bid, gb in (g8.get("bosses") or {}).items():
        tcl_match = tcl_enemies.get(bid)
        if not tcl_match:
            for tk, tv in tcl_enemies.items():
                if bid in tk or tk in bid:
                    tcl_match = tv
                    break
        mech = extract_boss_mechanics(gb, tcl_match)
        rec_chars = []
        for rc in gb.get("recommendedCharacters") or []:
            ccid = canon_char(rc["name"])
            if ccid in characters:
                rec_chars.append({
                    "id": ccid,
                    "name": rc["name"],
                    "note": rc.get("note"),
                    "imageUrl": rc.get("imageUrl"),
                })
        rec_parties = []
        for party in gb.get("recommendedParties") or []:
            mems = [canon_char(m) for m in party if canon_char(m) in characters]
            if len(mems) >= 3:
                rec_parties.append(mems)

        clean_res = {}
        if tcl_match and tcl_match.get("resistances"):
            for rk, rv in tcl_match["resistances"].items():
                rkl = rk.lower()
                if any(el in rkl for el in (*ELEMENTS, "physical")):
                    clean_res[rk] = rv

        bosses[bid] = {
            "id": bid,
            "name": gb.get("name"),
            "type": gb.get("type"),
            "isEndgame": False,
            "url": gb.get("url"),
            "imageUrl": gb.get("imageUrl"),
            "location": gb.get("location"),
            "resin": gb.get("resin"),
            "recommendedCharacters": rec_chars,
            "recommendedParties": rec_parties,
            "recommendedElements": mech["favoredElements"],
            "immuneElements": mech["immuneElements"],
            "highResistanceElements": mech["highResistanceElements"],
            "mechanics": mech,
            "strategyNotes": [clean_prose(n) for n in (gb.get("strategyNotes") or []) if clean_prose(n)],
            "drops": gb.get("drops") or [],
            "tclResistances": clean_res,
            "tclHpStats": tcl_match.get("hpStats") if tcl_match else [],
            "tclUrl": tcl_match.get("url") if tcl_match else None,
            "sources": ["game8"] + (["keqingmains"] if tcl_match else []),
        }
        bosses[bid]["curatedGuide"] = curate_boss_guide(bosses[bid])

    # 5. Normalize Endgame Stages
    endgame = []
    for eg in g8.get("endgame") or []:
        eg_copy = dict(eg)
        eg_copy["recommendedCharacterIds"] = [
            canon_char(n) for n in (eg.get("recommendedCharacters") or []) if canon_char(n) in characters
        ]
        eg_copy["sampleTeamIds"] = [
            [canon_char(m) for m in team if canon_char(m) in characters]
            for team in (eg.get("sampleTeams") or [])
        ]
        if eg.get("stageTeams"):
            eg_copy["stageTeamIds"] = [
                {"stage": st.get("stage"), "members": [canon_char(m) for m in st.get("members") or [] if canon_char(m) in characters]}
                for st in eg["stageTeams"]
            ]
        # Parse endgame disorder/blessing requirements
        eg_blob = f"{eg.get('leyLineDisorder') or ''} {eg.get('blessing') or ''}".lower()
        fav = []
        for el in ELEMENTS:
            if el in eg_blob:
                fav.append(el)
        eg_copy["mechanics"] = {
            "immuneElements": [],
            "highResistanceElements": [],
            "requiredAnyElements": [],
            "favoredElements": fav,
            "avoidElements": [],
            "needsShielder": "shield" in eg_blob,
            "needsHealer": "heal" in eg_blob,
            "needsBowOrRanged": False,
            "needsNightsoul": "nightsoul" in eg_blob,
            "needsLunar": "lunar" in eg_blob,
        }

        # Per-half mechanics (Spiral Abyss) & per-stage mechanics (Stygian Onslaught)
        half_mechanics = {}
        if eg.get("chambers"):
            halves = {}
            for chmb in eg["chambers"]:
                h_name = chmb.get("half") or "Chamber"
                for en in chmb.get("enemies") or []:
                    if en.get("name"):
                        halves.setdefault(h_name, []).append(en["name"])
            for h_name, enames in halves.items():
                # Match half-specific Ley Line Disorder snippet if split
                lld = eg.get("leyLineDisorder") or ""
                h_extra = lld
                m_h = re.search(rf"{re.escape(h_name)}\s*:([^・\n]+)", lld, re.I)
                if m_h:
                    h_extra = m_h.group(1)
                half_mechanics[h_name] = {
                    "enemies": enames,
                    "mechanics": merge_enemy_mechanics(enames, bosses, tcl_enemies, f"{h_extra} {eg.get('blessing') or ''}"),
                }
        eg_copy["halfMechanics"] = half_mechanics

        stage_mechanics = {}
        if eg.get("mode") == "Stygian Onslaught" and eg.get("bossEnemies"):
            for s_idx, b_en in enumerate(eg["bossEnemies"], start=1):
                st_label = f"Stage {s_idx}"
                stage_mechanics[st_label] = {
                    "enemies": [b_en["name"]],
                    "mechanics": merge_enemy_mechanics([b_en["name"]], bosses, tcl_enemies, ""),
                }
        elif eg.get("mode") == "Imaginarium Theater" and eg.get("bossEnemies"):
            b_names = [b["name"] for b in eg["bossEnemies"] if b.get("name")]
            eg_copy["mechanics"] = merge_enemy_mechanics(b_names, bosses, tcl_enemies, eg_blob)
        eg_copy["stageMechanics"] = stage_mechanics

        eg_copy["sources"] = ["game8"]
        eg_copy["curatedGuide"] = curate_endgame_guide(eg_copy)
        endgame.append(eg_copy)

    # 6. Merge ALL Team Variants across GenshinTrack (all variants!), Game8 Best/Char Teams, Boss Parties & KQM Example Teams
    teams = []
    seen_team_keys = set()

    def register_team(tid, name, archetype, notes, mems_with_roles, source):
        valid = [m for m in mems_with_roles if m["characterId"] in characters]
        if len(valid) < 3:
            return
        key = "|".join(sorted(x["characterId"] for x in valid))
        if key in seen_team_keys:
            return
        seen_team_keys.add(key)
        # Auto-tag premium vs budget
        five_star_count = sum(1 for x in valid if (characters[x["characterId"]].get("rarity") or 4) == 5)
        teams.append({
            "id": tid,
            "name": name,
            "archetype": archetype or "Meta",
            "tierTag": "Premium" if five_star_count >= 3 else "Meta" if five_star_count >= 1 else "4-Star / F2P",
            "notes": notes,
            "members": valid,
            "source": source,
        })

    # 6a. GenshinTrack ALL variants (not just variants[0]!)
    for t in gt.get("teams") or []:
        variants = t.get("variants") or [{"members": t.get("rosters") or []}]
        for v_idx, rv in enumerate(variants):
            mems = []
            for m in rv.get("members") or []:
                mcid = canon_char(m.get("characterId") or m.get("name"))
                if mcid:
                    mems.append({"characterId": mcid, "role": m.get("role") or "flex"})
            suffix = f" (Variant {v_idx + 1})" if v_idx > 0 else ""
            register_team(
                f"{t.get('id') or slugify(t.get('name') or '')}-v{v_idx + 1}",
                f"{t.get('name')}{suffix}",
                t.get("archetype") or "Meta",
                t.get("notes") or rv.get("rotation"),
                mems,
                "genshintrack",
            )

    # 6b. Game8 Best Team Comps (301819)
    for bt in g8.get("bestTeams") or []:
        roles_hdr = bt.get("roles") or []
        mems = []
        for idx, mname in enumerate(bt.get("members") or []):
            mcid = canon_char(mname)
            r_txt = roles_hdr[idx] if idx < len(roles_hdr) else ""
            role = "main-dps" if "main" in r_txt else "sub-dps" if "sub" in r_txt else ("support" if "support" in r_txt else ("main-dps" if idx == 0 else "sub-dps" if idx == 1 else "support"))
            if mcid:
                mems.append({"characterId": mcid, "role": role})
        register_team(
            f"g8-{slugify(bt.get('name') or '')}-{len(teams)}",
            bt.get("name"),
            bt.get("context") or "Game8 Meta",
            None,
            mems,
            "game8",
        )

    # 6c. Game8 Character Page Best Teams
    for bt in g8_char_teams:
        mems = [
            {"characterId": canon_char(mn), "role": "main-dps" if idx == 0 else "sub-dps" if idx == 1 else "support"}
            for idx, mn in enumerate(bt.get("members") or [])
            if canon_char(mn)
        ]
        register_team(
            f"g8c-{slugify(bt.get('name') or '')}-{len(teams)}",
            bt.get("name"),
            bt.get("archetype") or "Game8 Character Best",
            None,
            mems,
            "game8",
        )

    # 6d. KQM Quick Guide Example Teams
    for kt in kqm_teams:
        mems = [
            {"characterId": cid, "role": "main-dps" if idx == 0 else "sub-dps" if idx == 1 else "support"}
            for idx, cid in enumerate(kt.get("members") or [])
        ]
        register_team(
            f"kqm-{slugify(kt.get('name') or '')}-{len(teams)}",
            f"{characters[mems[0]['characterId']]['name']} {kt['archetype']}",
            "KQM Recommended",
            None,
            mems,
            "keqingmains",
        )

    # Curate Character Guides (merged, cleaned, structured tables/combos/constellations)
    name_to_cid = {}
    for alias, target_cid in CHAR_ALIASES.items():
        if target_cid in characters:
            name_to_cid[alias] = target_cid
            name_to_cid[alias.replace("-", " ")] = target_cid
    for cid, c in characters.items():
        if c.get("name"):
            name_to_cid[c["name"].strip().lower()] = cid
            name_to_cid[cid] = cid
            parts = c["name"].strip().lower().split()
            if len(parts) == 2 and parts[1] not in name_to_cid:
                name_to_cid[parts[1]] = cid
    for cid, c in characters.items():
        if c.get("overview"):
            c["overview"] = clean_prose(c["overview"])
        c["curatedGuide"] = curate_character_guide(c, name_to_cid)

    combo_legend = extract_combo_notation_legend(kqm.get("quickGuides") or {})

    # Clean progressionCosts from Game8 scraped tables
    raw_prog = g8.get("progressionCosts") or {}
    clean_exp_phases = []
    for ph in raw_prog.get("expPhases") or []:
        hw = int(ph.get("heroWit") or 0)
        ae = int(ph.get("adventurerExp") or 0)
        wa = int(ph.get("wandererAdvice") or 0)
        clean_exp_phases.append({
            **ph,
            "mora": hw * 4000 + ae * 1000 + wa * 200,
        })
    progression_costs = {
        **raw_prog,
        "expPhases": clean_exp_phases,
        # Authoritative Game8 character totals ("All Ascension Materials Needed" & "All Talent Materials Needed")
        "ascensionTotalMora": 420000,
        "talentTotalMoraAll3Lv10": 4957000,
    }

    out = {
        "meta": {
            "generatedAt": gt.get("sourceUrl"),
            "sources": [
                {"name": "Genshin Track", "url": "https://genshintrack.com/"},
                {"name": "KeqingMains", "url": "https://keqingmains.com/"},
                {"name": "KQM Theorycrafting Library", "url": "https://library.keqingmains.com/"},
                {"name": "Game8 Genshin Impact", "url": "https://game8.co/games/Genshin-Impact/"},
            ],
            "comboNotationLegend": combo_legend,
            "counts": {
                "characters": len(characters),
                "weapons": len(weapons),
                "artifacts": len(artifacts),
                "bosses": len(bosses),
                "endgame": len(endgame),
                "teams": len(teams),
                "materials": len(gt.get("materials") or {}),
            },
        },
        "characters": dict(sorted(characters.items())),
        "weapons": dict(sorted(weapons.items())),
        "artifacts": dict(sorted(artifacts.items())),
        "bosses": dict(sorted(bosses.items())),
        "endgame": endgame,
        "teams": teams,
        "materials": gt.get("materials") or {},
        "artifactMainStatScaling": kqm.get("artifactMainStatScaling") or {},
        "progressionCosts": progression_costs,
    }

    from download_images import process_images
    process_images(out, offline=True)

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)

    print("[BuildDB] Built game_data.json:", json.dumps(out["meta"]["counts"]))


if __name__ == "__main__":
    main()
