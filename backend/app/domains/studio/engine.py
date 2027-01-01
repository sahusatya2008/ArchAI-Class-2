"""Procedural architectural plan generator for ArchAI Studio.

Turns land data + design requirements into a complete, editable 2D/3D state:
rooms per floor, building footprint, site features, roof and material palette.
"""

from __future__ import annotations

import hashlib
import json
import math
from typing import Any, Dict, List, Optional, Tuple

from .data import FEATURES, ROOMS, SOILS, STYLES, TEMPLATES, QUALITY_COSTS

Point = Dict[str, float]
Rect = Dict[str, float]

SIDES = ("north", "south", "east", "west")


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def polygon_area(points: List[Point]) -> float:
    if len(points) < 3:
        return 0.0
    s = 0.0
    for i in range(len(points)):
        j = (i + 1) % len(points)
        s += points[i]["x"] * points[j]["y"] - points[j]["x"] * points[i]["y"]
    return abs(s) / 2.0


def polygon_perimeter(points: List[Point]) -> float:
    if len(points) < 2:
        return 0.0
    p = 0.0
    for i in range(len(points)):
        j = (i + 1) % len(points)
        p += math.hypot(points[j]["x"] - points[i]["x"], points[j]["y"] - points[i]["y"])
    return p


def bbox(points: List[Point]) -> Tuple[float, float, float, float]:
    xs = [p["x"] for p in points]
    ys = [p["y"] for p in points]
    return min(xs), min(ys), max(xs), max(ys)


def point_in_polygon(x: float, y: float, pts: List[Point]) -> bool:
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]["x"], pts[i]["y"]
        xj, yj = pts[j]["x"], pts[j]["y"]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def _rect_inside_polygon(x: float, y: float, w: float, h: float, pts: List[Point], margin: float = 0.0) -> bool:
    x0, y0, x1, y1 = x + margin, y + margin, x + w - margin, y + h - margin
    if x1 <= x0 or y1 <= y0:
        return False
    samples = [
        (x0, y0), (x1, y0), (x0, y1), (x1, y1),
        ((x0 + x1) / 2, y0), ((x0 + x1) / 2, y1),
        (x0, (y0 + y1) / 2), (x1, (y0 + y1) / 2),
        ((x0 + x1) / 2, (y0 + y1) / 2),
    ]
    return all(point_in_polygon(px, py, pts) for px, py in samples)


def _overlaps(a: Tuple[float, float, float, float], b: Tuple[float, float, float, float], pad: float = 0.0) -> bool:
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return not (
        ax + aw + pad <= bx or bx + bw + pad <= ax or ay + ah + pad <= by or by + bh + pad <= ay
    )


def rects_overlap(a: Rect, b: Rect, pad: float = 0.0) -> bool:
    return _overlaps((a["x"], a["y"], a["width"], a["height"]), (b["x"], b["y"], b["width"], b["height"]), pad)


# ---------------------------------------------------------------------------
# Land / config normalization
# ---------------------------------------------------------------------------

def default_land() -> Dict[str, Any]:
    return {
        "name": "My Site",
        "points": [{"x": 0.0, "y": 0.0}, {"x": 26.0, "y": 0.0}, {"x": 26.0, "y": 18.0}, {"x": 0.0, "y": 18.0}],
        "soil": "sand",
        "latitude": 28.6,
        "orientation": "south",
        "roadSide": "south",
        "slope": 2.0,
        "rainfallMm": 800.0,
        "budget": 250000.0,
        "currency": "USD",
        "setback": 3.0,
        "maxCoverage": 0.55,
        "maxFloors": 3,
        "maxHeight": 12.0,
        "far": 1.8,
        "location": "My Site",
    }


def normalize_land(raw: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    land = default_land()
    if isinstance(raw, dict):
        for k, v in raw.items():
            if v is not None:
                land[k] = v
    pts: List[Point] = []
    for p in land.get("points") or []:
        try:
            pts.append({"x": round(float(p["x"]), 3), "y": round(float(p["y"]), 3)})
        except (KeyError, TypeError, ValueError):
            continue
    # remove duplicate closing vertex
    if len(pts) > 3 and abs(pts[0]["x"] - pts[-1]["x"]) < 1e-6 and abs(pts[0]["y"] - pts[-1]["y"]) < 1e-6:
        pts = pts[:-1]
    if len(pts) < 3 or polygon_area(pts) < 1.0:
        pts = default_land()["points"]
    land["points"] = pts
    soil = str(land.get("soil", "loam")).lower()
    land["soil"] = soil if soil in SOILS else "loam"
    for side_key in ("orientation", "roadSide"):
        val = str(land.get(side_key, "south")).lower()
        land[side_key] = val if val in SIDES else "south"
    def num(key: str, default: float, lo: float, hi: float) -> float:
        try:
            v = float(land.get(key, default))
        except (TypeError, ValueError):
            v = default
        return max(lo, min(hi, v))
    land["latitude"] = num("latitude", 28.6, -66.0, 66.0)
    land["slope"] = num("slope", 2.0, 0.0, 45.0)
    land["rainfallMm"] = num("rainfallMm", 800.0, 50.0, 5000.0)
    land["budget"] = num("budget", 250000.0, 1000.0, 1e10)
    land["setback"] = num("setback", 3.0, 0.0, 15.0)
    land["maxCoverage"] = num("maxCoverage", 0.55, 0.1, 0.95)
    land["maxFloors"] = int(num("maxFloors", 3, 1, 12))
    land["maxHeight"] = num("maxHeight", 12.0, 3.0, 80.0)
    land["far"] = num("far", 1.8, 0.2, 10.0)
    land["area"] = round(polygon_area(pts), 2)
    land["perimeter"] = round(polygon_perimeter(pts), 2)
    x0, y0, x1, y1 = bbox(pts)
    land["width"] = round(x1 - x0, 2)
    land["height"] = round(y1 - y0, 2)
    land["currency"] = str(land.get("currency") or "USD")
    return land


def resolve_config(config: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    cfg: Dict[str, Any] = dict(config or {})
    tmpl = TEMPLATES.get(str(cfg.get("templateId") or ""))
    merged: Dict[str, Any] = {
        "templateId": None,
        "buildingType": "residential_single",
        "bedrooms": 3,
        "bathrooms": 2,
        "floors": 1,
        "style": "modern",
        "quality": "standard",
        "features": ["garden", "parking", "driveway", "trees"],
        "name": None,
        "seed": None,
    }
    if tmpl:
        merged["templateId"] = tmpl["id"]
        merged["name"] = tmpl["name"]
        for key in ("buildingType", "bedrooms", "bathrooms", "floors", "style", "quality", "features"):
            merged[key] = tmpl[key]
    for key, value in cfg.items():
        if value is not None and key in merged:
            merged[key] = value
    # sanitize
    if merged["buildingType"] not in ("residential_single", "residential_multi", "commercial", "mixed_use", "industrial"):
        merged["buildingType"] = "residential_single"
    if merged["style"] not in STYLES:
        merged["style"] = "modern"
    if merged["quality"] not in QUALITY_COSTS:
        merged["quality"] = "standard"
    merged["bedrooms"] = max(0, min(12, int(merged["bedrooms"])))
    merged["bathrooms"] = max(1, min(10, int(merged["bathrooms"])))
    merged["floors"] = max(1, min(8, int(merged["floors"])))
    feats = merged.get("features") or []
    merged["features"] = [str(f).lower() for f in feats if str(f).lower() in FEATURES or str(f).lower() == "solar"]
    if merged["buildingType"] in ("commercial", "industrial", "mixed_use"):
        merged["bedrooms"] = 0
    if not merged["name"]:
        merged["name"] = f"{STYLES[merged['style']]['label']} {('Villa' if merged['buildingType'].startswith('residential') else 'Workspace')}"
    if merged["seed"] is None:
        basis = json.dumps({k: v for k, v in merged.items() if k != "seed"}, sort_keys=True)
        merged["seed"] = int(hashlib.md5(basis.encode()).hexdigest()[:6], 16)
    return merged


# ---------------------------------------------------------------------------
# Room program builder
# ---------------------------------------------------------------------------

def _distribute(total: int, buckets: int) -> List[int]:
    if buckets <= 0:
        return []
    res = [total // buckets] * buckets
    for i in range(total % buckets):
        res[i] += 1
    return res


def _program_residential(cfg: Dict[str, Any]) -> List[List[Dict[str, Any]]]:
    floors = int(cfg["floors"])
    style = cfg["style"]
    quality = cfg["quality"]
    scale = 1.1 if quality == "premium" else 0.94 if quality == "economy" else 1.0
    n_bed = int(cfg["bedrooms"]) if int(cfg["bedrooms"]) > 0 else 0
    n_bath = int(cfg["bathrooms"])
    progs: List[List[Dict[str, Any]]] = [[] for _ in range(floors)]
    bath_idx = [0]
    bed_idx = [0]

    def add(fl: int, rtype: str, area: Optional[float] = None, name: Optional[str] = None) -> None:
        if fl < 0 or fl >= floors:
            return
        progs[fl].append({
            "type": rtype,
            "name": name or ROOMS[rtype]["label"],
            "area": (area if area is not None else ROOMS[rtype]["area"]) * scale,
        })

    # Ground floor public core
    add(0, "living")
    add(0, "dining")
    add(0, "kitchen")
    add(0, "hall", name="Entry Hall")
    if floors > 1:
        add(0, "stairs")
    add(0, "storage")
    if quality != "economy" or floors == 1:
        add(0, "laundry")
    if n_bed <= 2 or quality == "premium" or style in ("modern", "futuristic", "scandinavian"):
        add(0, "study")

    # Bedroom and bathroom distribution
    if n_bed > 0:
        if floors == 1:
            ground_beds = n_bed
        else:
            ground_beds = 1 if n_bed >= 3 else 0
        upper_beds = _distribute(n_bed - ground_beds, floors - 1) if floors > 1 else []
        counts = [ground_beds] + upper_beds
        for fl, count in enumerate(counts):
            for _ in range(count):
                bed_idx[0] += 1
                add(fl, "bedroom", name=f"Bedroom {bed_idx[0]}")

    remaining_bath = n_bath - 1  # one on ground floor
    bath_per_floor: List[int] = [0] * floors
    bath_per_floor[0] = 1
    if remaining_bath > 0:
        if floors == 1:
            bath_per_floor[0] += remaining_bath
        else:
            extra = _distribute(remaining_bath, floors - 1)
            for i, c in enumerate(extra):
                bath_per_floor[i + 1] += c
    for fl, count in enumerate(bath_per_floor):
        for _ in range(count):
            bath_idx[0] += 1
            add(fl, "bathroom", name=f"Bathroom {bath_idx[0]}")

    # Upper floor support rooms
    for fl in range(1, floors):
        add(fl, "hall", area=5.0, name="Landing")
        add(fl, "stairs")
        if fl == floors - 1 or quality == "premium":
            add(fl, "balcony", area=8.0, name="Balcony")
    return progs


def _program_commercial(cfg: Dict[str, Any]) -> List[List[Dict[str, Any]]]:
    floors = int(cfg["floors"])
    quality = cfg["quality"]
    scale = 1.1 if quality == "premium" else 0.95 if quality == "economy" else 1.0
    progs: List[List[Dict[str, Any]]] = [[] for _ in range(floors)]
    bath_idx = [0]

    def add(fl: int, rtype: str, area: Optional[float] = None, name: Optional[str] = None) -> None:
        if 0 <= fl < floors:
            progs[fl].append({
                "type": rtype,
                "name": name or ROOMS[rtype]["label"],
                "area": (area if area is not None else ROOMS[rtype]["area"]) * scale,
            })

    add(0, "reception")
    add(0, "office", area=34.0, name="Open Office")
    add(0, "conference")
    add(0, "kitchen", area=7.5, name="Pantry")
    add(0, "hall", area=8.0, name="Lobby")
    add(0, "storage")
    if floors > 1:
        add(0, "stairs")
    for fl in range(1, floors):
        add(fl, "office", area=34.0, name="Open Office")
        add(fl, "office", area=20.0, name="Studio")
        add(fl, "conference", area=17.0, name="Meeting Room")
        add(fl, "kitchen", area=6.0, name="Pantry")
        add(fl, "hall", area=6.0, name="Landing")
        add(fl, "stairs")
        if fl == floors - 1:
            add(fl, "balcony", area=9.0, name="Terrace")

    n_bath = max(1, int(cfg["bathrooms"]))
    per = _distribute(n_bath, floors)
    for fl, count in enumerate(per):
        for _ in range(count):
            bath_idx[0] += 1
            add(fl, "bathroom", area=5.0, name=f"Restroom {bath_idx[0]}")
    return progs


# ---------------------------------------------------------------------------
# Squarified treemap layout
# ---------------------------------------------------------------------------

def _worst_ratio(sizes: List[float], x: float, y: float, dx: float, dy: float) -> float:
    if not sizes:
        return float("inf")
    if dx >= dy:
        covered = sum(sizes)
        width = covered / dy if dy > 1e-9 else 1e9
        worst = 0.0
        for s in sizes:
            h = s / width if width > 1e-9 else 1e9
            if h <= 1e-9 or width <= 1e-9:
                return 1e9
            worst = max(worst, width / h, h / width)
        return worst
    covered = sum(sizes)
    height = covered / dx if dx > 1e-9 else 1e9
    worst = 0.0
    for s in sizes:
        w = s / height if height > 1e-9 else 1e9
        if w <= 1e-9 or height <= 1e-9:
            return 1e9
        worst = max(worst, w / height, height / w)
    return worst


def _layout_row(sizes: List[float], x: float, y: float, dx: float, dy: float) -> Tuple[List[Rect], Tuple[float, float, float, float]]:
    covered = sum(sizes)
    width = covered / dy if dy > 1e-9 else 0.0
    rects: List[Rect] = []
    cy = y
    for s in sizes:
        h = s / width if width > 1e-9 else 0.0
        rects.append({"x": x, "y": cy, "width": width, "height": h})
        cy += h
    return rects, (x + width, y, dx - width, dy)


def _layout_col(sizes: List[float], x: float, y: float, dx: float, dy: float) -> Tuple[List[Rect], Tuple[float, float, float, float]]:
    covered = sum(sizes)
    height = covered / dx if dx > 1e-9 else 0.0
    rects: List[Rect] = []
    cx = x
    for s in sizes:
        w = s / height if height > 1e-9 else 0.0
        rects.append({"x": cx, "y": y, "width": w, "height": height})
        cx += w
    return rects, (x, y + height, dx, dy - height)


def _layout(sizes: List[float], x: float, y: float, dx: float, dy: float) -> Tuple[List[Rect], Tuple[float, float, float, float]]:
    if dx >= dy:
        return _layout_row(sizes, x, y, dx, dy)
    return _layout_col(sizes, x, y, dx, dy)


def squarify(sizes: List[float], x: float, y: float, dx: float, dy: float) -> List[Rect]:  # noqa: C901
    sizes = [s for s in sizes if s > 0]
    if not sizes:
        return []
    if len(sizes) == 1:
        rects, _ = _layout(sizes, x, y, dx, dy)
        return rects
    i = 1
    while i < len(sizes) and _worst_ratio(sizes[:i], x, y, dx, dy) >= _worst_ratio(sizes[:i + 1], x, y, dx, dy):
        i += 1
    current, remaining = sizes[:i], sizes[i:]
    rects, leftover = _layout(current, x, y, dx, dy)
    return rects + squarify(remaining, *leftover)


def optimised_treemap(areas: List[float], x: float, y: float, dx: float, dy: float, seed: int = 0) -> List[Rect]:
    """Try several orderings and keep the one with the best-proportioned rooms.

    Returns rectangles aligned with the original `areas` order.
    """
    import random as _random

    n = len(areas)
    if n == 0:
        return []
    if n == 1:
        return [{"x": x, "y": y, "width": dx, "height": dy}]
    total = sum(areas) or 1.0
    scaled = [a * dx * dy / total for a in areas]

    def evaluate(order: List[int]) -> float:
        sizes = [scaled[i] for i in order]
        rects = squarify(sizes, x, y, dx, dy)
        worst = 0.0
        cost = 0.0
        for r in rects:
            w = max(r["width"], 1e-6)
            h = max(r["height"], 1e-6)
            ratio = max(w / h, h / w)
            worst = max(worst, ratio)
            cost += ratio
        return worst * 2.0 + cost / len(order)

    candidates: List[List[int]] = [list(range(n))]
    candidates.append(sorted(range(n), key=lambda i: -areas[i]))
    candidates.append(sorted(range(n), key=lambda i: areas[i]))
    rng = _random.Random(seed * 7919 + 17)
    for _ in range(48):
        order = list(range(n))
        rng.shuffle(order)
        candidates.append(order)

    best_order = candidates[0]
    best_cost = float("inf")
    for order in candidates:
        c = evaluate(order)
        if c < best_cost:
            best_cost = c
            best_order = order
    sizes = [scaled[i] for i in best_order]
    rects = squarify(sizes, x, y, dx, dy)
    aligned: List[Rect] = [{"x": 0.0, "y": 0.0, "width": 0.0, "height": 0.0}] * n
    for pos, original_index in enumerate(best_order):
        aligned[original_index] = rects[pos]
    return aligned


# ---------------------------------------------------------------------------
# Building footprint placement
# ---------------------------------------------------------------------------

def _place_footprint(land: Dict[str, Any], cfg: Dict[str, Any], progs: List[List[Dict[str, Any]]]) -> Rect:
    pts = land["points"]
    x0, y0, x1, y1 = bbox(pts)
    area = polygon_area(pts)
    bw, bh = x1 - x0, y1 - y0
    setback = min(land["setback"], bw * 0.16, bh * 0.16)
    env_min_x, env_min_y = x0 + setback, y0 + setback
    env_max_x, env_max_y = x1 - setback, y1 - setback
    env_w, env_h = max(1.0, env_max_x - env_min_x), max(1.0, env_max_y - env_min_y)

    floor_sums = [sum(r["area"] for r in prog) for prog in progs]
    target = max(floor_sums) * 1.09 if floor_sums else 60.0
    if cfg["quality"] == "premium":
        target *= 1.05
    cap = min(area * land["maxCoverage"], env_w * env_h * 0.9)
    target = max(min(target, cap), min(28.0, cap))

    aspect_target = 1.32 if cfg["buildingType"].startswith("residential") else 1.2
    env_aspect = env_w / env_h if env_h > 0 else aspect_target
    aspect = max(0.55, min(2.4, (aspect_target * 0.6 + env_aspect * 0.4)))

    w = math.sqrt(max(target, 1.0) * aspect)
    h = target / w if w > 0 else 1.0
    if w > env_w:
        w = env_w
        h = target / w
    if h > env_h:
        h = env_h
        w = target / h
    w = max(min(w, env_w), min(4.0, env_w))
    h = max(min(h, env_h), min(4.0, env_h))

    road = land.get("roadSide", "south")
    def compute_xy(cw: float, ch: float) -> Tuple[float, float]:
        free_x = max(0.0, env_w - cw)
        free_y = max(0.0, env_h - ch)
        fx = 0.68 if road == "east" else 0.32 if road == "west" else 0.5
        fy = 0.68 if road == "south" else 0.32 if road == "north" else 0.5
        return env_min_x + free_x * fx, env_min_y + free_y * fy

    # shrink until footprint sits inside polygon (accounts for irregular plots)
    for _ in range(16):
        bx, by = compute_xy(w, h)
        if _rect_inside_polygon(bx, by, w, h, pts, margin=0.05):
            break
        w *= 0.91
        h *= 0.91
    bx, by = compute_xy(w, h)
    return {"x": round(bx, 2), "y": round(by, 2), "width": round(w, 2), "height": round(h, 2)}


# ---------------------------------------------------------------------------
# Feature placement
# ---------------------------------------------------------------------------

def _edge_rect_check(x: float, y: float, w: float, h: float, pts: List[Point], margin: float = 0.15) -> bool:
    return _rect_inside_polygon(x, y, w, h, pts, margin)


def _place_feature(
    ftype: str,
    land: Dict[str, Any],
    footprint: Rect,
    placed: List[Rect],
    scale: float = 1.0,
) -> Optional[Rect]:
    pts = land["points"]
    x0, y0, x1, y1 = bbox(pts)
    road = land.get("roadSide", "south")
    spec = FEATURES[ftype]
    base_w, base_h = spec["w"] * scale, spec["h"] * scale

    # Road-side orientation for parking / driveway
    if ftype in ("parking", "driveway"):
        if road in ("east", "west"):
            base_w, base_h = base_h, base_w
        if scale < 0.75:
            return None

    fp = (footprint["x"], footprint["y"], footprint["width"], footprint["height"])
    fp_pad = 0.9 if ftype in ("patio", "garden", "water_tank") else 1.1
    placed_boxes = [(p["x"], p["y"], p["width"], p["height"]) for p in placed]

    # road edge coordinate and direction
    if road == "south":
        road_coord, road_axis = y1, "y"
    elif road == "north":
        road_coord, road_axis = y0, "y"
    elif road == "east":
        road_coord, road_axis = x1, "x"
    else:
        road_coord, road_axis = x0, "x"

    step = 0.7
    gx = x0 + 0.3
    best: Optional[Tuple[float, Rect]] = None
    while gx <= x1 - 0.3 - base_w + 1e-6:
        gy = y0 + 0.3
        while gy <= y1 - 0.3 - base_h + 1e-6:
            ok = _edge_rect_check(gx, gy, base_w, base_h, pts, 0.2)
            if ok and not _overlaps((gx, gy, base_w, base_h), fp, fp_pad):
                if not any(_overlaps((gx, gy, base_w, base_h), b, 0.5) for b in placed_boxes):
                    cx, cy = gx + base_w / 2, gy + base_h / 2
                    fcx, fcy = fp[0] + fp[2] / 2, fp[1] + fp[3] / 2
                    dist_fp = math.hypot(cx - fcx, cy - fcy)
                    if road_axis == "y":
                        dist_road = abs(road_coord - cy)
                    else:
                        dist_road = abs(road_coord - cx)
                    if ftype in ("parking", "driveway"):
                        score = -dist_road * 1.0 + dist_fp * 0.25
                        if ftype == "driveway":
                            rect_far = (gy + base_h) if road == "south" else gy if road == "north" else (gx + base_w) if road == "east" else gx
                            touching = abs(rect_far - road_coord) <= 0.8
                            score -= 60.0 if touching else 0.0
                    elif ftype == "pool":
                        score = -dist_fp * 0.9 + dist_road * 0.35
                    elif ftype == "patio":
                        score = -abs(dist_fp - 4.0) * 0.6 - dist_road * 0.15
                    elif ftype == "garden":
                        score = -dist_fp * 0.35 + dist_road * 0.3
                    elif ftype == "trees":
                        score = dist_fp * 0.15 + dist_road * 0.2
                    elif ftype == "water_tank":
                        score = -abs(dist_fp - 3.2) * 0.8 - dist_road * 0.3
                    else:
                        score = -dist_fp
                    if best is None or score < best[0]:
                        best = (score, {"x": round(gx, 2), "y": round(gy, 2), "width": round(base_w, 2), "height": round(base_h, 2)})
            gy += step
        gx += step
    return best[1] if best else None


def _place_features(land: Dict[str, Any], footprint: Rect, wanted: List[str], seed: int) -> List[Dict[str, Any]]:
    order = ["driveway", "parking", "pool", "patio", "garden", "water_tank", "trees"]
    land_area = polygon_area(land["points"])
    fp_area = footprint["width"] * footprint["height"]
    open_ratio = max(0.0, (land_area - fp_area) / max(land_area, 1.0))
    scale = 0.95 if open_ratio < 0.35 else 1.0
    placed: List[Dict[str, Any]] = []
    for i, ftype in enumerate(order):
        if ftype not in wanted:
            continue
        rect = None
        for attempt_scale in (scale, scale * 0.85, scale * 0.72):
            rect = _place_feature(ftype, land, footprint, placed, attempt_scale)
            if rect:
                break
        if rect:
            rect["id"] = f"f{seed:x}-{len(placed):02d}"
            rect["type"] = ftype
            placed.append(rect)
    return placed


# ---------------------------------------------------------------------------
# Main generator
# ---------------------------------------------------------------------------

def generate_plan(land_raw: Optional[Dict[str, Any]], config: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    land = normalize_land(land_raw)
    cfg = resolve_config(config)
    seed = int(cfg["seed"])
    floors_req = min(int(cfg["floors"]), int(land["maxFloors"]))
    cfg["floors"] = floors_req

    progs = _program_commercial(cfg) if cfg["buildingType"] in ("commercial", "industrial", "mixed_use") else _program_residential(cfg)
    footprint = _place_footprint(land, cfg, progs)

    floors: List[Dict[str, Any]] = []
    for level, prog in enumerate(progs):
        areas = [r["area"] for r in prog]
        fp_area = footprint["width"] * footprint["height"]
        rects = optimised_treemap(areas, footprint["x"], footprint["y"], footprint["width"], footprint["height"], seed + level * 131)
        rooms: List[Dict[str, Any]] = []
        for idx, (spec, rect) in enumerate(zip(prog, rects)):
            rooms.append({
                "id": f"r{seed:x}-{level}-{idx:02d}",
                "type": spec["type"],
                "name": spec["name"],
                "x": round(rect["x"], 2),
                "y": round(rect["y"], 2),
                "width": round(rect["width"], 2),
                "height": round(rect["height"], 2),
            })
        floors.append({
            "level": level,
            "name": "Ground Floor" if level == 0 else ("First Floor" if level == 1 else ("Second Floor" if level == 2 else f"Floor {level + 1}")),
            "height": 3.1 if level == 0 else 3.0,
            "rooms": rooms,
        })

    wanted = list(cfg["features"])
    solar = "solar" in wanted
    ground_wanted = [f for f in wanted if f in FEATURES]
    features = _place_features(land, footprint, ground_wanted, seed)

    style = STYLES[cfg["style"]]
    roof_type = style["roof"]
    design = {
        "id": f"d{seed:x}",
        "name": cfg["name"],
        "templateId": cfg["templateId"],
        "style": cfg["style"],
        "quality": cfg["quality"],
        "buildingType": cfg["buildingType"],
        "bedrooms": cfg["bedrooms"],
        "bathrooms": cfg["bathrooms"],
        "floorsRequested": cfg["floors"],
        "footprint": footprint,
        "floors": floors,
        "features": features,
        "roof": {"type": roof_type, "solar": solar, "pitch": 30.0 if roof_type == "gable" else 0.0, "overhang": 0.45},
        "palette": dict(style["palette"]),
        "seed": seed,
    }

    total_floor_area = round(footprint["width"] * footprint["height"] * len(floors), 1)
    state = {"version": 1, "land": land, "design": design}
    feature_names = [FEATURES[f]["label"] for f in ground_wanted]
    if solar:
        feature_names.append("rooftop solar")
    feat_txt = (", with " + ", ".join(feature_names)) if feature_names else ""
    msg = (
        f"Generated {design['name']}: {len(floors)} floor{'s' if len(floors) > 1 else ''}, "
        f"{total_floor_area:.0f} m² built area on a {footprint['width']:.1f} × {footprint['height']:.1f} m footprint{feat_txt}."
    )
    return {"state": state, "message": msg, "config": cfg}


def room_exterior_edges(room: Dict[str, Any], footprint: Rect, eps: float = 0.08) -> Dict[str, float]:
    """Return which footprint boundary edges each room touches, with overlap length."""
    res: Dict[str, float] = {}
    rx0, ry0 = room["x"], room["y"]
    rx1, ry1 = rx0 + room["width"], ry0 + room["height"]
    fx0, fy0 = footprint["x"], footprint["y"]
    fx1, fy1 = fx0 + footprint["width"], fy0 + footprint["height"]
    if abs(ry0 - fy0) <= eps:
        res["north"] = rx1 - rx0
    if abs(ry1 - fy1) <= eps:
        res["south"] = rx1 - rx0
    if abs(rx0 - fx0) <= eps:
        res["west"] = ry1 - ry0
    if abs(rx1 - fx1) <= eps:
        res["east"] = ry1 - ry0
    return res
