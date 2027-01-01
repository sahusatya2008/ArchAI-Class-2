"""ArchAI — a fully local, deterministic natural-language design engine.

No external AI APIs. Parses architectural briefs and follow-up commands with
a lexicon + pattern grammar, then plans through the procedural engine and
simulation modules.
"""

from __future__ import annotations

import copy
import re
from typing import Any, Dict, List, Optional, Tuple

from .data import FEATURES, ROOMS, SOILS, STYLES, TEMPLATES
from .engine import (
    _place_feature,
    default_land,
    generate_plan,
    normalize_land,
    polygon_area,
)
from .simulation import apply_scenario, simulate

WORD_NUMS = {
    "a": 1, "an": 1, "one": 1, "single": 1, "two": 2, "double": 2, "three": 3, "triple": 3,
    "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12,
}
SIDE_WORDS = ("north", "south", "east", "west")
STYLE_WORDS = {
    "modern": "modern", "contemporary": "modern",
    "minimal": "minimal", "minimalist": "minimal", "minimalistic": "minimal",
    "scandinavian": "scandinavian", "nordic": "scandinavian",
    "mediterranean": "mediterranean", "spanish": "mediterranean", "italian": "mediterranean",
    "industrial": "industrial", "factory": "industrial",
    "traditional": "traditional", "classic": "traditional",
    "futuristic": "futuristic", "cyber": "futuristic", "sci-fi": "futuristic",
}
FEATURE_WORDS = {
    "pool": ("swimming pool", "pool", "plunge pool"),
    "garden": ("garden", "landscaping", "landscape", "lawn", "yard", "greenery", "backyard"),
    "patio": ("patio", "deck", "terrace", "pergola"),
    "parking": ("parking", "car park", "carport", "parking lot"),
    "driveway": ("driveway", "drive way"),
    "solar": ("solar panels", "solar panel", "solar", "photovoltaic", "pv", "sun panels", "sun panel"),
    "trees": ("trees", "tree", "orchard", "woodland"),
    "water_tank": ("water tank", "rainwater tank", "rain water tank", "rain tank", "rainwater harvesting"),
}
TEMPLATE_WORDS = [
    (("modern villa", "villa"), "modern-villa"),
    (("compact cottage", "cottage"), "compact-cottage"),
    (("eco cabin", "cabin", "off grid", "off-grid"), "eco-cabin"),
    (("family duplex", "duplex", "family home"), "family-duplex"),
    (("luxury estate", "estate", "mansion", "luxury villa", "grand villa"), "luxury-estate"),
    (("urban townhouse", "townhouse", "row house"), "urban-townhouse"),
    (("studio loft", "loft", "creative studio"), "studio-loft"),
    (("office pavilion", "office", "workspace", "commercial"), "office-pavilion"),
]
SOIL_WORDS = {
    "sand": "sand", "sandy": "sand", "clay": "clay", "clayey": "clay", "gravel": "gravel",
    "gravelly": "gravel", "silt": "silt", "silty": "silt", "rock": "rocky", "rocky": "rocky",
    "loam": "loam", "loamy": "loam", "peat": "peat", "peaty": "peat", "mixed": "mixed",
}


def _num(token: str) -> Optional[float]:
    token = token.strip().lower()
    if token in WORD_NUMS:
        return float(WORD_NUMS[token])
    try:
        return float(token.replace(",", ""))
    except ValueError:
        return None


def _has_any(text: str, words: Tuple[str, ...]) -> bool:
    return any(re.search(r"\b" + re.escape(w) + r"\b", text) for w in words)


def parse_prompt(prompt: str) -> Dict[str, Any]:
    text = prompt.lower().replace("\u00d7", "x")
    text = re.sub(r"[’']", "'", text)
    parsed: Dict[str, Any] = {
        "raw": prompt,
        "buildingType": None,
        "style": None,
        "bedrooms": None,
        "bathrooms": None,
        "floors": None,
        "plot": None,
        "plotArea": None,
        "orientation": None,
        "roadSide": None,
        "soil": None,
        "addFeatures": [],
        "removeFeatures": [],
        "budget": None,
        "latitude": None,
        "quality": None,
        "templateId": None,
        "templateExplicit": False,
        "whatIf": False,
        "advise": False,
        "simulate": False,
        "designVerb": False,
        "signals": [],
    }

    # --- intent signals ---
    if re.search(r"\b(what happens|what would happen|what if|what will happen|if i add|if we add|if i build|if we build)\b", text):
        parsed["whatIf"] = True
    if re.search(r"\b(what can be done|what can i do|what else|ideas|suggest|recommend|improve|optimize|optimise|upgrade|options|better|how can i|how to improve)\b", text):
        parsed["advise"] = True
    if re.search(r"\b(simulate|simulation|analyse|analyze|report|evaluate|check|overview|sun path|shadows?|energy|zoning|compliance)\b", text):
        parsed["simulate"] = True
    verb_text = re.sub(r"\b(?:my|this|the|current|existing)\s+design\b", " ", text)
    if re.search(r"\b(design|build|create|plan|generate|draft|propose|give me|make me|i want|i need|new (house|home|building|villa|office))\b", verb_text):
        parsed["designVerb"] = True

    # --- template hints ---
    for words, tid in TEMPLATE_WORDS:
        if _has_any(text, words):
            parsed["templateId"] = tid
            parsed["templateExplicit"] = True
            break

    # --- building type ---
    if re.search(r"\b(commercial|office|shop|retail|studio loft|cafe|restaurant|showroom|workspace)\b", text):
        parsed["buildingType"] = "commercial"
        parsed["signals"].append("Commercial brief detected")
    elif re.search(r"\b(industrial|warehouse|factory)\b", text):
        parsed["buildingType"] = "industrial"
    elif re.search(r"\b(mixed[- ]use)\b", text):
        parsed["buildingType"] = "mixed_use"
    elif re.search(r"\b(apartment|multi[- ]family|residential multi|block of flats)\b", text):
        parsed["buildingType"] = "residential_multi"
    elif re.search(r"\b(house|home|villa|cottage|cabin|duplex|townhouse|estate|bungalow|residence|bedroom|bhk)\b", text):
        parsed["buildingType"] = "residential_single"

    # --- plot dimensions (L x W) ---
    dim_re = re.compile(
        r"(\d+(?:\.\d+)?)\s*(m|mtr|mtrs|meter|meters|metre|metres|ft|feet|')?\s*(?:x|by|×|\*)\s*(\d+(?:\.\d+)?)\s*(m|mtr|mtrs|meter|meters|metre|metres|ft|feet|')?"
    )
    m = dim_re.search(text)
    if m:
        a, ua, b, ub = float(m.group(1)), (m.group(2) or ""), float(m.group(3)), (m.group(4) or "")
        is_ft = any(u in ("ft", "feet", "'") for u in (ua, ub)) or (not ua and not ub and re.search(re.escape(m.group(0)) + r"\s*(?:ft|feet)", text) is not None)
        if is_ft:
            a *= 0.3048
            b *= 0.3048
        if 3 <= a <= 500 and 3 <= b <= 500:
            parsed["plot"] = (round(a, 2), round(b, 2))
            parsed["signals"].append(f"Plot {a:.1f} × {b:.1f} m")
    area_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:sqm|sq\.?\s*m|m2|m²|square\s*meters?|square\s*metres?)\b", text)
    if area_m and not parsed["plot"]:
        val = float(area_m.group(1))
        if 20 <= val <= 100000:
            w = (val * 1.35) ** 0.5
            parsed["plot"] = (round(w, 2), round(val / w, 2))
            parsed["signals"].append(f"Plot area {val:.0f} m²")
    if not parsed["plot"]:
        plot_word = re.search(r"(?:plot|land)\s*(?:of|is|size|area)?\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:m\s*)?(?:x|by)\s*(\d+(?:\.\d+)?)", text)
        if plot_word:
            a, b = float(plot_word.group(1)), float(plot_word.group(2))
            if 3 <= a <= 500 and 3 <= b <= 500:
                parsed["plot"] = (round(a, 2), round(b, 2))
    parsed["plotArea"] = area_m.group(1) if area_m else None

    # --- bedrooms / bathrooms ---
    bed_re = re.compile(r"\b(\d+|[a-z]+)\s*[- ]?\s*(?:bedrooms?|beds?|br)\b")
    bm = bed_re.search(text)
    if bm:
        n = _num(bm.group(1))
        if n is not None and 0 <= n <= 15:
            parsed["bedrooms"] = int(n)
    bhk = re.search(r"\b(\d+)\s*bhk\b", text)
    if bhk:
        parsed["bedrooms"] = int(bhk.group(1))
        if parsed["bathrooms"] is None:
            parsed["bathrooms"] = max(1, int(bhk.group(1)) - 1)
    bath_re = re.compile(r"\b(\d+(?:\.\d+)?|[a-z]+)\s*[- ]?\s*(?:bathrooms?|baths?|toilets?|washrooms?)\b")
    btm = bath_re.search(text)
    if btm:
        n = _num(btm.group(1))
        if n is not None and 0 <= n <= 12:
            parsed["bathrooms"] = max(1, int(round(n)))

    # --- floors ---
    floor_re = re.compile(r"\b(\d+|[a-z]+)\s*[- ]?\s*(?:floors?|storeys?|stories|story|levels?)\b")
    fm = floor_re.search(text)
    if fm:
        n = _num(fm.group(1))
        if n is not None and 1 <= n <= 8:
            parsed["floors"] = int(n)
    g_plus = re.search(r"\bg\s*\+\s*(\d)\b", text)
    if g_plus:
        parsed["floors"] = min(8, int(g_plus.group(1)) + 1)
    if re.search(r"\bsingle[- ](?:storey|story|floor|level)\b", text):
        parsed["floors"] = 1
    if re.search(r"\b(another|extra|one more|additional)\s+(?:floor|storey|story|level)\b|\+1\s*(?:floor|storey|level)\b", text):
        parsed["floorsDelta"] = 1
        parsed["addFloorSignal"] = True
    if re.search(r"\bground floor only\b", text):
        parsed["floors"] = 1

    # --- style ---
    for word, style in STYLE_WORDS.items():
        if re.search(r"\b" + re.escape(word) + r"\b", text):
            parsed["style"] = style
            break

    # --- quality ---
    if re.search(r"\b(luxury|premium|high[- ]end|upscale|top[- ]tier|deluxe)\b", text):
        parsed["quality"] = "premium"
    elif re.search(r"\b(affordable|economy|cheap|low[- ]cost|budget[- ]friendly|basic)\b", text):
        parsed["quality"] = "economy"

    # --- orientation / road ---
    face_m = re.search(r"\b(north|south|east|west)[- ]?facing\b|\bfacing\s+(north|south|east|west)\b", text)
    if face_m:
        side = face_m.group(1) or face_m.group(2)
        parsed["orientation"] = side
        parsed["roadSide"] = side
    road_m = re.search(r"\broad\s*(?:on|to|at|along|is)?\s*(?:the\s+)?(north|south|east|west)\b", text)
    if road_m:
        parsed["roadSide"] = road_m.group(1)
        parsed["orientation"] = road_m.group(1)

    # --- soil ---
    for word, soil in SOIL_WORDS.items():
        if re.search(r"\b" + re.escape(word) + r"\b", text):
            parsed["soil"] = soil
            break

    # --- features (additions & removals) ---
    negated_spans: List[Tuple[int, int]] = []
    for mneg in re.finditer(r"\b(no|without|remove|delete|drop|exclude|skip|not?)\s+(?:a\s+|an\s+|the\s+)?([a-z][a-z ]{2,25})", text):
        negated_spans.append(mneg.span(2))
    for ftype, words in FEATURE_WORDS.items():
        found_pos = False
        found_neg = False
        for w in words:
            for mm in re.finditer(r"\b" + re.escape(w) + r"\b", text):
                is_neg = any(mm.start() >= s and mm.end() <= e for s, e in negated_spans)
                if is_neg:
                    found_neg = True
                else:
                    found_pos = True
        if found_pos and ftype not in parsed["addFeatures"]:
            parsed["addFeatures"].append(ftype)
        if found_neg and ftype not in parsed["removeFeatures"]:
            parsed["removeFeatures"].append(ftype)
    # explicit add/remove verb targeting a feature (e.g. "add a pool", "install solar")
    for ftype, words in FEATURE_WORDS.items():
        for w in words:
            if re.search(r"\b(?:add|install|include|put|build|place|want|with|plus)\b(?:\s+\w+){0,3}\s+" + re.escape(w) + r"\b", text):
                if ftype not in parsed["addFeatures"]:
                    parsed["addFeatures"].append(ftype)
            if re.search(r"\b(?:remove|delete|drop|without|no)\b(?:\s+\w+){0,2}\s+" + re.escape(w) + r"\b", text):
                if ftype not in parsed["removeFeatures"]:
                    parsed["removeFeatures"].append(ftype)
                if ftype in parsed["addFeatures"]:
                    parsed["addFeatures"].remove(ftype)
    # remove pool means "pool" also matches water_tank words? guard exact phrases
    if "pool" in parsed["addFeatures"] and re.search(r"\b(?:remove|delete|drop)\s+(?:the\s+)?pool\b|\bno pool\b|\bwithout (?:a )?pool\b", text):
        if "pool" not in parsed["removeFeatures"]:
            parsed["removeFeatures"].append("pool")

    # --- budget ---
    budget_patterns = [
        r"\b(?:budget|under|within|max(?:imum)?|cost(?:ing)?|around|about|approx(?:imately)?|up to)\s*(?:of|is|:)?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|lakh|lac|lacs|crore|cr|m|million|mn)?\b",
        r"\$?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|lakh|lac|lacs|crore|cr|m|million|mn)?\s*(?:budget|dollars|usd)\b",
    ]
    mult = {"k": 1e3, "thousand": 1e3, "lakh": 1e5, "lac": 1e5, "lacs": 1e5, "crore": 1e7, "cr": 1e7, "m": 1e6, "million": 1e6, "mn": 1e6}
    for bp in budget_patterns:
        bmatch = re.search(bp, text)
        if bmatch:
            raw_val = float(bmatch.group(1).replace(",", ""))
            unit = bmatch.group(2)
            if unit:
                val = raw_val * mult.get(unit, 1.0)
            elif raw_val >= 1000:
                val = raw_val
            else:
                continue
            if 2000 <= val <= 1e9:
                parsed["budget"] = round(val, 0)
                break

    # --- latitude ---
    lat_m = re.search(r"\b(?:latitude|lat)\s*[:=]?\s*(-?\d+(?:\.\d+)?)\b", text)
    if lat_m:
        val = float(lat_m.group(1))
        if -66 <= val <= 66:
            parsed["latitude"] = val

    return parsed


# ---------------------------------------------------------------------------
# State config helpers
# ---------------------------------------------------------------------------

def _config_from_design(design: Dict[str, Any]) -> Dict[str, Any]:
    features = [f.get("type") for f in design.get("features") or [] if f.get("type") in FEATURES]
    if (design.get("roof") or {}).get("solar"):
        features.append("solar")
    return {
        "templateId": None,
        "buildingType": design.get("buildingType", "residential_single"),
        "bedrooms": design.get("bedrooms", 0),
        "bathrooms": design.get("bathrooms", 1),
        "floors": len(design.get("floors") or [1]),
        "style": design.get("style", "modern"),
        "quality": design.get("quality", "standard"),
        "features": features,
    }


def _base_state() -> Dict[str, Any]:
    return generate_plan(default_land(), None)["state"]


def _merge_land(base: Dict[str, Any], parsed: Dict[str, Any]) -> Dict[str, Any]:
    land = normalize_land(base)
    if parsed.get("plot"):
        w, h = parsed["plot"]
        land["points"] = [
            {"x": 0.0, "y": 0.0}, {"x": float(w), "y": 0.0},
            {"x": float(w), "y": float(h)}, {"x": 0.0, "y": float(h)},
        ]
    if parsed.get("orientation"):
        land["orientation"] = parsed["orientation"]
    if parsed.get("roadSide"):
        land["roadSide"] = parsed["roadSide"]
    if parsed.get("soil"):
        land["soil"] = parsed["soil"]
    if parsed.get("budget"):
        land["budget"] = float(parsed["budget"])
    if parsed.get("latitude") is not None:
        land["latitude"] = float(parsed["latitude"])
    return normalize_land(land)


def _feature_word_list(features: List[str]) -> str:
    labels = [FEATURES[f]["label"] if f in FEATURES else "Rooftop solar" for f in features]
    return ", ".join(labels)


def _describe_state(state: Dict[str, Any]) -> List[Dict[str, str]]:
    land = normalize_land(state["land"])
    d = state["design"]
    floors = d.get("floors") or []
    fp = d.get("footprint") or {}
    items: List[Dict[str, str]] = []
    btype = d.get("buildingType", "residential_single")
    if btype in ("commercial", "industrial", "mixed_use"):
        items.append({"label": "Programme", "value": f"Commercial workspace · {len(floors)} floor(s)"})
    else:
        items.append({"label": "Programme", "value": f"{d.get('bedrooms', 0)} bed · {d.get('bathrooms', 1)} bath · {len(floors)} floor(s)"})
    items.append({"label": "Style", "value": STYLES.get(d.get("style", "modern"), STYLES["modern"])["label"]})
    items.append({"label": "Footprint", "value": f"{fp.get('width', 0):.1f} × {fp.get('height', 0):.1f} m"})
    items.append({"label": "Plot", "value": f"{land['area']:.0f} m² · {SOILS[land['soil']]['label']} soil"})
    feat_list = [f.get("type") for f in d.get("features") or []]
    if (d.get("roof") or {}).get("solar"):
        feat_list.append("solar")
    if feat_list:
        items.append({"label": "Site & energy", "value": _feature_word_list(feat_list)})
    if parsed_has_budget(state):
        items.append({"label": "Budget", "value": f"{land.get('currency', 'USD')} {land.get('budget', 0):,.0f}"})
    return items


def parsed_has_budget(state: Dict[str, Any]) -> bool:
    land = state.get("land") or {}
    return bool(land.get("budget"))


def _summarize_simulation(state: Dict[str, Any], sim: Dict[str, Any]) -> str:
    s = sim["scores"]
    c = sim["cost"]
    so = sim["solar"]
    water = sim["water"]
    soil = sim["soil"]
    z = sim["zoning"]
    lines = [
        f"Overall performance score: {s['overall']:.0f}/100 (energy {s['energy']:.0f}, comfort {s['comfort']:.0f}, structure {s['structure']:.0f}, zoning {s['zoning']:.0f}, sustainability {s['sustainability']:.0f}).",
        f"Built area {sim['massing']['builtAreaM2']:.0f} m² · estimated cost ${c['total']:,.0f} (${c['perM2']:,.0f}/m²) · {'within' if c['withinBudget'] else 'over'} budget by ${abs(c['deltaFromBudget']):,.0f}.",
        f"Solar: {so['peakSunHours']:.1f} peak sun hours/day, sunniest facade {so['sunniestFacade']}. " + (f"Rooftop PV generates {so['annualGenerationKwh']:,.0f} kWh/yr ({so['offsetPct']:.0f}% of demand)." if so['installed'] else f"Roof can host {so['capacityKw']:.1f} kW PV producing {so['potentialGenerationKwh']:,.0f} kWh/yr."),
        f"Structure: {soil['label']} soil at {soil['bearingCapacityKpa']:.0f} kPa bearing capacity, foundation pressure {soil['pressureKpa']:.1f} kPa, safety factor {soil['safetyFactor']:.1f}, settlement {soil['settlementMm']:.1f} mm. Recommended: {soil['foundation']['label']}.",
        f"Water: {water['harvestLitersYear']:,.0f} L/yr rainwater harvest potential from the roof; recommended tank {water['recommendedTankLiters']:,} L.",
        f"Zoning: {z['passed']}/{z['total']} checks passing" + ("." if z['allPass'] else " — " + "; ".join(f"{c['label']} {c['actual']}{c['unit']} vs limit {c['limit']}{c['unit']}" for c in z['checks'] if not c['pass']) + "."),
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Modification helpers
# ---------------------------------------------------------------------------

def _remove_feature(state: Dict[str, Any], ftype: str) -> Tuple[Dict[str, Any], bool, str]:
    design = copy.deepcopy(state.get("design") or {})
    if ftype == "solar":
        roof = design.setdefault("roof", {})
        if roof.get("solar"):
            roof["solar"] = False
            return {"version": 1, "land": normalize_land(state.get("land")), "design": design}, True, "Removed the rooftop solar array."
        return state, False, "There is no solar array to remove."
    feats = design.get("features") or []
    new_feats = [f for f in feats if f.get("type") != ftype]
    if len(new_feats) == len(feats):
        return state, False, f"No {ftype.replace('_', ' ')} found in the design."
    design["features"] = new_feats
    return {"version": 1, "land": normalize_land(state.get("land")), "design": design}, True, f"Removed the {ftype.replace('_', ' ')} from the site plan."


def _delta_text(before: Dict[str, Any], after: Dict[str, Any]) -> str:
    b, a = before, after
    lines = [
        f"• Cost: ${b['cost']['total']:,.0f} → ${a['cost']['total']:,.0f} ({'+' if a['cost']['total'] >= b['cost']['total'] else '−'}${abs(a['cost']['total'] - b['cost']['total']):,.0f})",
        f"• Built area: {b['massing']['builtAreaM2']:.0f} → {a['massing']['builtAreaM2']:.0f} m²",
        f"• Overall score: {b['scores']['overall']:.0f} → {a['scores']['overall']:.0f}",
        f"• Energy generation: {b['energy']['annualGenerationKwh']:,.0f} → {a['energy']['annualGenerationKwh']:,.0f} kWh/yr",
        f"• FAR: {b['massing']['far']:.2f} → {a['massing']['far']:.2f}",
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Main handler
# ---------------------------------------------------------------------------

def _looks_like_question(text: str) -> bool:
    """True for question-style prompts that should never mutate or regenerate a design."""
    t = text.strip().lower()
    if re.match(r"^(?:can|could|would|will)\s+you\b", t):
        return False  # polite command ("can you add a pool?")
    if re.match(r"^(?:please\s+)?(?:tell me about|explain|describe|what(?:'s| is| are|s)?|which|where|when|why|who|how|is|are|was|were|do|does|did|should|may|might|has|have|had)\b", t):
        return True
    if re.match(r"^(?:would|will|can|could)\b", t) and not re.search(r"\b(?:you|u)\b", t):
        return True
    return t.endswith("?") and not re.match(r"^(?:add|build|create|design|generate|plan|draft|make|set|change|switch|resize|remove|delete|turn|show|open|save|walk|furnish|place|put|move|rotate|recolor|recolour)\b", t)


def handle_prompt(prompt: str, state: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    prompt = (prompt or "").strip()
    if not prompt:
        return {
            "reply": "Tell me what you want to build — for example: “Design a 3-bedroom modern house on a 30x20 m plot with a pool and solar.”",
            "intent": "help",
            "understood": [],
            "state": None,
            "simulation": None,
            "scenarios": None,
            "suggestions": _suggestions(state),
        }

    parsed = parse_prompt(prompt)
    current = state if (isinstance(state, dict) and state.get("design") and state.get("land")) else None
    base_state = current or _base_state()
    suggestions = _suggestions(current)

    # 1) Advice / what can be done --------------------------------------------
    if parsed["advise"] and not parsed["designVerb"]:
        sim = simulate(base_state)
        sc_lines = []
        for sc in sim.get("scenarios", [])[:4]:
            if sc["feasible"]:
                sc_lines.append(f"• {sc['title']} — {sc['tagline']} ({', '.join(i['value'] for i in sc['impacts'][:2])})")
            else:
                sc_lines.append(f"• {sc['title']} — not feasible: {sc['reason']}")
        reply = (
            f"Here is how to take this design further (overall score {sim['scores']['overall']:.0f}/100):\n"
            + ("\n".join(sc_lines) if sc_lines else "• This design already includes the main available upgrades — try editing the plan or changing the brief.")
            + "\nAsk me to “add solar”, “add a floor” or “what happens if I add a pool?” to explore any option."
        )
        return {
            "reply": reply,
            "intent": "advise",
            "understood": _describe_state(base_state),
            "state": base_state if current is None else None,
            "simulation": sim,
            "scenarios": sim.get("scenarios"),
            "suggestions": suggestions,
        }

    # 2) What-if questions (hypothetical, do not change user's design) -------
    if parsed["whatIf"]:
        action: Optional[str] = None
        if parsed.get("addFloorSignal"):
            action = "add_floor"
        else:
            for ftype in ("pool", "garden", "patio", "parking", "solar"):
                # pick the first added feature mentioned in the prompt
                if ftype in parsed["addFeatures"]:
                    action = f"add_{ftype}"
                    break
        if not action:
            if re.search(r"\b(add|another|extra|one more)\s+(?:a\s+)?floor\b|\badd another storey\b", parsed["raw"].lower()):
                action = "add_floor"
        before_sim = simulate(base_state)
        if action:
            outcome = apply_scenario(base_state, action)
            after_sim = outcome["simulation"]
            reply = (
                f"What happens if you {action.replace('add_', 'add a ').replace('_', ' ')}?\n"
                f"{outcome['message']}\n\nProjected impact:\n{_delta_text(before_sim, after_sim)}"
                + ("" if outcome["applied"] else "\n\nThis option is not feasible under the current design and limits.")
                + "\n\nSay “do it” style commands like “add solar” or “add a floor” if you want me to apply it."
            )
            return {
                "reply": reply,
                "intent": "what_if",
                "understood": [{"label": "Scenario", "value": action.replace("_", " ")}],
                "state": None,
                "simulation": before_sim if current is None else None,
                "scenarios": None,
                "suggestions": ["What can be done to improve this?", "Add solar" if action != "add_solar" else "What happens if I add a floor?", "Simulate sun & shadows"],
            }
        # what if changing floors / style / bedrooms
        if parsed.get("style") or parsed.get("floors") or parsed.get("bedrooms") or parsed.get("buildingType"):
            cfg = _config_from_design(base_state["design"])
            if parsed.get("style"):
                cfg["style"] = parsed["style"]
            if parsed.get("floors"):
                cfg["floors"] = parsed["floors"]
            if parsed.get("bedrooms") is not None:
                cfg["bedrooms"] = parsed["bedrooms"]
            if parsed.get("bathrooms"):
                cfg["bathrooms"] = parsed["bathrooms"]
            if parsed.get("buildingType"):
                cfg["buildingType"] = parsed["buildingType"]
            result = generate_plan(base_state["land"], cfg)
            after_sim = simulate(result["state"])
            reply = (
                f"Projected outcome:\n{_delta_text(before_sim, after_sim)}\n\n{result['message']}"
            )
            return {
                "reply": reply,
                "intent": "what_if",
                "understood": [],
                "state": None,
                "simulation": before_sim if current is None else None,
                "scenarios": None,
                "suggestions": suggestions,
            }
        reply = (
            "Tell me which change to test — for example: “What happens if I add a floor?”, "
            "“What happens if I add solar?” or “What happens if I add a pool?”"
        )
        return {
            "reply": reply, "intent": "what_if", "understood": [],
            "state": None, "simulation": before_sim, "scenarios": None, "suggestions": suggestions,
        }

    # 3) Pure simulation/analysis request ------------------------------------
    if parsed["simulate"] and not parsed["designVerb"] and not parsed["addFeatures"] and not parsed.get("floors") and not parsed.get("style"):
        sim = simulate(base_state)
        return {
            "reply": "Here is the live simulation of your design:\n" + _summarize_simulation(base_state, sim),
            "intent": "simulate",
            "understood": [{"label": "Engine", "value": "Local physics + code simulation"}],
            "state": base_state if current is None else None,
            "simulation": sim,
            "scenarios": sim.get("scenarios"),
            "suggestions": suggestions,
        }

    # 3.5) Questions must never mutate or regenerate the design -------------
    if _looks_like_question(prompt):
        return {
            "reply": (
                "I can answer that from your live design — try asking about zoning, cost, energy, solar, water, soil, "
                "rooms or furniture, or rephrase it as a command such as “add a pool” or “switch the style to Mediterranean”."
            ),
            "intent": "help",
            "understood": [],
            "state": None,
            "simulation": simulate(current) if current is not None else None,
            "scenarios": None,
            "suggestions": suggestions,
        }

    # 4) Feature-only modifications on an existing design -------------------
    structural_change = any([
        parsed.get("bedrooms") is not None, parsed.get("bathrooms") is not None,
        parsed.get("floors") is not None, parsed.get("style"), parsed.get("buildingType"),
        parsed.get("plot"), parsed.get("plotArea"), parsed.get("quality"),
        parsed.get("templateExplicit") and (parsed["designVerb"] or parsed.get("buildingType")),
    ])
    feature_only = current is not None and not parsed["designVerb"] and not structural_change and (
        parsed["addFeatures"] or parsed["removeFeatures"] or parsed.get("floors") == 1 and "ground floor only" in parsed["raw"].lower()
    )
    if feature_only:
        st = current
        messages: List[str] = []
        changed = False
        for f in parsed["addFeatures"]:
            action = "add_solar" if f == "solar" else f"add_{f}"
            outcome = apply_scenario(st, action)
            st = outcome["state"] if outcome["applied"] else st
            changed = changed or outcome["applied"]
            messages.append(outcome["message"])
        for f in parsed["removeFeatures"]:
            if f in parsed["addFeatures"]:
                continue
            ns, ok, msg = _remove_feature(st, f)
            st = ns if ok else st
            changed = changed or ok
            messages.append(msg)
        st = {"version": 1, "land": normalize_land(st.get("land")), "design": st.get("design")}
        sim = simulate(st)
        reply = "Done — " + " ".join(messages) if messages else "I could not find that change to apply."
        reply += f"\n\nUpdated overview: overall score {sim['scores']['overall']:.0f}/100, cost ${sim['cost']['total']:,.0f}."
        return {
            "reply": reply,
            "intent": "modify",
            "understood": [{"label": "Change", "value": m} for m in messages],
            "state": st if changed else None,
            "simulation": sim,
            "scenarios": sim.get("scenarios"),
            "suggestions": _suggestions(st),
        }

    # Direct single-action modify commands even with "make/make it" verbs ---
    if current is not None and parsed.get("addFloorSignal") and not parsed["designVerb"]:
        outcome = apply_scenario(current, "add_floor")
        return {
            "reply": outcome["message"],
            "intent": "modify",
            "understood": [{"label": "Change", "value": "Add floor"}],
            "state": outcome["state"] if outcome["applied"] else None,
            "simulation": outcome["simulation"],
            "scenarios": outcome["simulation"].get("scenarios"),
            "suggestions": _suggestions(outcome["state"]),
        }
    if current is not None and not parsed["designVerb"] and parsed.get("floors") == len(current["design"].get("floors") or []) and parsed.get("floors") == 1 and "ground floor only" in parsed["raw"].lower():
        pass

    # 5) Full design / regeneration ------------------------------------------
    has_signal = any([
        parsed["designVerb"], parsed.get("plot"), parsed.get("plotArea"), parsed.get("bedrooms") is not None,
        parsed.get("bathrooms") is not None, parsed.get("floors") is not None, parsed.get("style"),
        parsed.get("buildingType"), parsed.get("soil"), parsed.get("orientation"), parsed.get("roadSide"),
        parsed.get("budget"), parsed.get("templateExplicit"), parsed.get("latitude") is not None,
        parsed.get("quality"), parsed.get("addFeatures"), parsed.get("removeFeatures"),
    ])
    if not has_signal:
        # greeting / help
        reply = (
            "I'm ArchAI — your local architectural copilot. Nothing leaves this machine.\n"
            "Try: “Design a 3-bedroom modern house on a 30×20 m plot facing south with a pool, garden and solar panels.”\n"
            "Or refine an existing design: “add a floor”, “add solar”, “make it 2 floors”, “what happens if I add a pool?”"
        )
        return {
            "reply": reply, "intent": "help", "understood": [],
            "state": base_state if current is None else None,
            "simulation": simulate(base_state) if current is None else None,
            "scenarios": None, "suggestions": _suggestions(current),
        }

    # land
    source_land = current["land"] if current else default_land()
    land = _merge_land(source_land, parsed)

    # template vs current config
    use_template = bool(parsed.get("templateExplicit") and (current is None or parsed["designVerb"]))
    tmpl_id = parsed.get("templateId") if use_template else None

    if current is not None and not use_template:
        cfg = _config_from_design(current["design"])
    elif tmpl_id and tmpl_id in TEMPLATES:
        cfg = {"templateId": tmpl_id}
    else:
        cfg = {
            "templateId": None,
            "buildingType": "residential_single",
            "bedrooms": 3,
            "bathrooms": 2,
            "floors": 2 if parsed.get("plot") is None or parsed["plot"][0] * parsed["plot"][1] >= 90 else 1,
            "style": "modern",
            "quality": "standard",
            "features": ["garden", "parking", "driveway", "trees"],
        }
        # smaller briefs default to cottage-like setup
        if parsed.get("bedrooms") is not None and parsed["bedrooms"] <= 2:
            cfg["floors"] = 1
            cfg["bathrooms"] = 1

    if parsed.get("style"):
        cfg["style"] = parsed["style"]
    if parsed.get("quality"):
        cfg["quality"] = parsed["quality"]
    if parsed.get("buildingType"):
        cfg["buildingType"] = parsed["buildingType"]
        if parsed["buildingType"] in ("commercial", "industrial", "mixed_use"):
            cfg["bedrooms"] = 0
    if parsed.get("bedrooms") is not None:
        cfg["bedrooms"] = parsed["bedrooms"]
        if parsed.get("bathrooms") is None and "bathrooms" not in cfg:
            cfg["bathrooms"] = max(1, parsed["bedrooms"] - 1)
    if parsed.get("bathrooms") is not None:
        cfg["bathrooms"] = parsed["bathrooms"]
    if parsed.get("floors") is not None:
        cfg["floors"] = parsed["floors"]
    if parsed.get("addFloorSignal"):
        cfg["floors"] = min(8, int(cfg.get("floors", 1)) + 1)

    # features merge (inherit template defaults when starting from a template)
    if "features" in cfg:
        feats: List[str] = list(cfg.get("features") or [])
    elif cfg.get("templateId") in TEMPLATES:
        feats = list(TEMPLATES[cfg["templateId"]]["features"])
    else:
        feats = []
    for f in parsed["addFeatures"]:
        if f not in feats:
            feats.append(f)
    for f in parsed["removeFeatures"]:
        if f in feats:
            feats.remove(f)
    cfg["features"] = feats

    if parsed.get("budget"):
        land["budget"] = float(parsed["budget"])

    result = generate_plan(land, cfg)
    new_state = result["state"]
    sim = simulate(new_state)
    understood = _describe_state(new_state)
    if parsed.get("budget"):
        understood.append({"label": "Updated budget", "value": f"${parsed['budget']:,.0f}"})

    # explanation
    d = new_state["design"]
    style_label = STYLES[d["style"]]["label"]
    soil = SOILS[new_state["land"]["soil"]]
    notes: List[str] = []
    notes.append(f"• {style_label} language: {STYLES[d['style']]['description']}")
    notes.append(f"• Sited on a {new_state['land']['area']:.0f} m² {soil['label'].lower()} plot; layout respects setbacks, coverage and FAR targets.")
    notes.append(f"• {SOILS[new_state['land']['soil']]['notes']}")
    if "solar" in feats:
        notes.append(f"• Rooftop solar faces the sunniest {sim['solar']['sunniestFacade']} sky at {new_state['land']['latitude']:.1f}° latitude ({sim['solar']['peakSunHours']:.1f} peak sun hours/day).")
    if d["style"] in ("modern", "futuristic", "minimal"):
        notes.append("• Flat roof with parapet keeps the silhouette crisp; generous glazing is placed on exterior-touching rooms.")
    incentive = f"Overall score {sim['scores']['overall']:.0f}/100 · estimated cost ${sim['cost']['total']:,.0f}."
    reply = f"{result['message']}\n\n" + "\n".join(notes) + f"\n\n{incentive}"

    return {
        "reply": reply,
        "intent": "design" if (current is None or (use_template and parsed["designVerb"])) else "modify",
        "understood": understood,
        "state": new_state,
        "simulation": sim,
        "scenarios": sim.get("scenarios"),
        "suggestions": _suggestions(new_state),
    }


def _suggestions(state: Optional[Dict[str, Any]]) -> List[str]:
    base = [
        "What can be done to improve this?",
        "What happens if I add a floor?",
        "What happens if I add a pool?",
        "Simulate sun & shadows",
    ]
    if state:
        design = state.get("design") or {}
        d = design
        if not (d.get("roof") or {}).get("solar"):
            base.insert(0, "Add solar panels")
        feature_types = {f.get("type") for f in d.get("features") or []}
        if "pool" not in feature_types:
            base.insert(1, "Add a pool")
        base.append("Make it 2 floors")
        base.append("Change the style to scandinavian")
    else:
        base = [
            "Design a 3-bedroom modern house on a 30×20 m plot with pool and solar",
            "Design a cosy 2-bedroom cottage on a 20×16 m plot",
            "Design a commercial office pavilion on a 28×22 m plot",
            "Design a 4-bedroom luxury estate facing south on a 36×26 m plot",
        ]
    return base[:6]
