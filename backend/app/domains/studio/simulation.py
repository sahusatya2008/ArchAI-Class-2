"""Physics-light, deterministic architectural simulations for ArchAI Studio.

Covers solar geometry, PV potential, daylight, ventilation, soil/foundation,
rainwater, zoning checks, cost/materials and actionable scenario planning.
All computations are local and require no external services.
"""

from __future__ import annotations

import copy
import math
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from .data import FEATURES, QUALITY_COSTS, SOILS, STYLES
from .engine import (
    _overlaps,
    _place_feature,
    bbox,
    normalize_land,
    point_in_polygon,
    polygon_area,
    room_exterior_edges,
)

RAD = math.pi / 180.0
MONTHS = [
    ("Jan", 15), ("Feb", 46), ("Mar", 74), ("Apr", 105), ("May", 135), ("Jun", 166),
    ("Jul", 196), ("Aug", 227), ("Sep", 258), ("Oct", 288), ("Nov", 319), ("Dec", 349),
]
SIDE_NORMALS = {
    "north": (0.0, 0.0, -1.0),
    "south": (0.0, 0.0, 1.0),
    "east": (1.0, 0.0, 0.0),
    "west": (-1.0, 0.0, 0.0),
}
FLOOR_LOAD = {"residential_single": 12.5, "residential_multi": 12.5, "commercial": 15.0, "industrial": 18.0, "mixed_use": 14.0}


# ---------------------------------------------------------------------------
# Solar geometry
# ---------------------------------------------------------------------------

def sun_geometry(latitude: float, day_of_year: int, hour: float) -> Dict[str, float]:
    """Return solar altitude/azimuth (deg) and scene unit vector (east, up, south)."""
    lat = max(-66.0, min(66.0, latitude)) * RAD
    g = 2 * math.pi / 365.0 * (day_of_year - 1 + (hour - 12.0) / 24.0)
    decl = (
        0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g)
        - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g)
        - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    )
    ha = 15.0 * (hour - 12.0) * RAD
    up = math.sin(lat) * math.sin(decl) + math.cos(lat) * math.cos(decl) * math.cos(ha)
    up = max(-1.0, min(1.0, up))
    altitude = math.asin(up)
    east = -math.cos(decl) * math.sin(ha)
    north = math.cos(lat) * math.sin(decl) - math.sin(lat) * math.cos(decl) * math.cos(ha)
    azimuth = (math.degrees(math.atan2(east, north)) + 360.0) % 360.0
    # Scene coordinates: +x east, +y up, +z south (= -north)
    vec = (east, up, -north)
    mag = math.sqrt(vec[0] ** 2 + vec[1] ** 2 + vec[2] ** 2) or 1.0
    return {
        "altitude": math.degrees(altitude),
        "azimuth": azimuth,
        "east": east / mag,
        "up": up / mag,
        "south": -north / mag,
    }


def _sunrise_sunset(latitude: float, day_of_year: int) -> Tuple[float, float]:
    lat = max(-66.0, min(66.0, latitude)) * RAD
    g = 2 * math.pi / 365.0 * (day_of_year - 1)
    decl = (
        0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g)
        - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g)
        - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    )
    cos_h = (math.sin(-0.833 * RAD) - math.sin(lat) * math.sin(decl)) / (math.cos(lat) * math.cos(decl) or 1e-9)
    if cos_h <= -1:
        return 0.0, 24.0
    if cos_h >= 1:
        return 6.0, 18.0
    h = math.degrees(math.acos(cos_h)) / 15.0
    return round(12 - h, 2), round(12 + h, 2)


def daily_insolation(latitude: float, day_of_year: int, tilt_deg: float = 0.0, azimuth_deg: float = 180.0) -> float:
    """Approximate daily global irradiation (kWh/m2/day) on a tilted plane."""
    total = 0.0
    tilt = tilt_deg * RAD
    surf_n = (math.sin(tilt) * math.sin(azimuth_deg * RAD), math.cos(tilt), -math.sin(tilt) * math.cos(azimuth_deg * RAD))
    for step in range(48):
        hour = step * 0.5 + 0.25
        g = sun_geometry(latitude, day_of_year, hour)
        if g["up"] <= 0.01:
            continue
        ghi = 950.0 * (g["up"] ** 1.08)
        # 20% diffuse, 80% beam (clear-sky approximation)
        beam = 0.8 * ghi * max(0.0, g["up"])
        diffuse = 0.2 * ghi * (0.5 + 0.5 * max(0.0, surf_n[1]))
        tilt_cos = max(0.0, g["east"] * surf_n[0] + g["up"] * surf_n[1] + g["south"] * surf_n[2])
        total += (beam * tilt_cos / max(g["up"], 0.05) + diffuse) * 0.5
    return total / 1000.0


def annual_insolation(latitude: float) -> float:
    days = (80, 172, 266, 355)
    avg = sum(daily_insolation(latitude, d) for d in days) / len(days)
    return avg * 365.0


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _all_rooms(design: Dict[str, Any]) -> List[Tuple[int, Dict[str, Any]]]:
    out: List[Tuple[int, Dict[str, Any]]] = []
    for fi, floor in enumerate(design.get("floors") or []):
        for room in floor.get("rooms") or []:
            out.append((fi, room))
    return out


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _round(v: float, n: int = 1) -> float:
    return round(float(v), n)


def _roof_geometry(design: Dict[str, Any]) -> Tuple[float, float, float]:
    """Return (roofArea, riseM, totalHeightM)."""
    fp = design.get("footprint") or {"width": 10.0, "height": 8.0}
    w, h = float(fp.get("width", 10.0)), float(fp.get("height", 8.0))
    floors = design.get("floors") or []
    base_h = sum(float(f.get("height", 3.0)) for f in floors)
    roof = design.get("roof") or {}
    overhang = float(roof.get("overhang", 0.4))
    rw, rh = w + 2 * overhang, h + 2 * overhang
    if roof.get("type") == "gable":
        pitch = _clamp(float(roof.get("pitch", 30.0)), 10.0, 55.0) * RAD
        rise = math.tan(pitch) * min(w, h) / 2.0
        roof_area = rw * rh / max(math.cos(pitch), 0.3)
    else:
        rise = 0.45
        roof_area = rw * rh
    return roof_area, rise, base_h + rise


def _feature_area(f: Dict[str, Any]) -> float:
    return max(0.0, float(f.get("width", 0)) * float(f.get("height", 0)))


# ---------------------------------------------------------------------------
# Core simulation
# ---------------------------------------------------------------------------

def simulate(state: Dict[str, Any]) -> Dict[str, Any]:
    land = normalize_land(state.get("land"))
    design = state.get("design") or {}
    floors = design.get("floors") or []
    fp = design.get("footprint") or {"x": 0.0, "y": 0.0, "width": 10.0, "height": 8.0}
    fp_w, fp_h = float(fp.get("width", 10.0)), float(fp.get("height", 8.0))
    fp_area = max(0.0, fp_w * fp_h)
    plot_area = max(1.0, polygon_area(land["points"]))
    n_floors = max(1, len(floors))
    built_area = fp_area * n_floors
    btype = design.get("buildingType", "residential_single")
    quality = design.get("quality", "standard")
    style_key = design.get("style", "modern")
    style = STYLES.get(style_key, STYLES["modern"])
    palette = design.get("palette") or style["palette"]
    roof = design.get("roof") or {}
    features = design.get("features") or []
    feature_types = [f.get("type") for f in features]
    solar_installed = bool(roof.get("solar"))

    brazil = bbox(land["points"])
    open_space_ratio = _clamp((plot_area - fp_area) / plot_area, 0.0, 1.0)
    comfort_open = open_space_ratio

    # ---------------- Solar ----------------
    lat = float(land["latitude"])
    doy = datetime.now().timetuple().tm_yday
    annual_kwh_m2 = annual_insolation(lat)
    roof_area, roof_rise, total_height = _roof_geometry(design)
    usable_area = roof_area * 0.62
    panel_area = min(usable_area, 999.0)
    capacity_kw = panel_area * 0.21
    roof_tilt = 30.0 if roof.get("type") == "gable" else 10.0
    roof_az = 180.0  # panels face south (towards road-south default)
    daily_tilt = daily_insolation(lat, 172, roof_tilt, roof_az) * 0.7 + daily_insolation(lat, 80, roof_tilt, roof_az) * 0.3
    annual_tilt = daily_tilt * 365.0
    generation_kwh = panel_area * annual_tilt * 0.21 * 0.8 if solar_installed else 0.0
    potential_kwh = panel_area * annual_tilt * 0.21 * 0.8

    # Monthly generation
    monthly = []
    for name, md in MONTHS:
        day_kwh = daily_insolation(lat, md, roof_tilt, roof_az)
        monthly.append({"month": name, "kwh": _round((panel_area * day_kwh * 0.21 * 0.8 * 30.4 if solar_installed else 0.0), 0)})

    # Facade exposure (annual mean daily irradiance per facade)
    exposure = {"north": 0.0, "east": 0.0, "south": 0.0, "west": 0.0}
    for day in (80, 172, 266, 355):
        for step in range(48):
            hour = step * 0.5 + 0.25
            g = sun_geometry(lat, day, hour)
            if g["up"] <= 0.02:
                continue
            ghi = 950.0 * (g["up"] ** 1.08)
            for side, n in SIDE_NORMALS.items():
                exposure[side] += max(0.0, g["east"] * n[0] + g["up"] * n[1] + g["south"] * n[2]) * 0.5 * (ghi / 950.0)
    exp_total = sum(exposure.values()) or 1.0
    exposure_pct = {k: _round(v / exp_total * 100, 1) for k, v in exposure.items()}
    sunniest = max(exposure, key=lambda k: exposure[k])
    sunrise, sunset = _sunrise_sunset(lat, doy)

    annual_demand = built_area * (135.0 if btype in ("commercial", "industrial") else 92.0)
    savings_rate = 0.16
    solar_savings = min(generation_kwh, annual_demand) * savings_rate if solar_installed else 0.0
    export_kwh = max(0.0, generation_kwh - annual_demand) * 0.07 if solar_installed else 0.0
    energy_savings = solar_savings + export_kwh
    solar_cost = capacity_kw * 1050.0
    payback = _round(solar_cost / energy_savings, 1) if energy_savings > 0 and not solar_installed else (
        _round(solar_cost / energy_savings, 1) if energy_savings > 0 else None
    )
    co2_offset = _round(generation_kwh * 0.42 / 1000.0, 2)
    offset_pct = _round(min(100.0, (generation_kwh / annual_demand * 100.0) if annual_demand > 0 else 0.0), 1)

    # ---------------- Daylight ----------------
    room_scores: List[Dict[str, Any]] = []
    weighted_daylight = 0.0
    total_room_area = 0.0
    for fi, room in _all_rooms(design):
        edges = room_exterior_edges(room, fp)
        area = max(0.1, float(room.get("width", 0)) * float(room.get("height", 0)))
        glazed_sides = [s for s, length in edges.items() if length >= 1.2 and room.get("type") != "balcony"]
        window_area = 0.0
        for side, length in edges.items():
            if side in glazed_sides:
                window_area += min(length * 0.55, 4.5) * 1.4
        if room.get("type") == "balcony":
            score = 100.0
        elif not glazed_sides:
            score = 22.0
        else:
            ratio = window_area / area
            score = _clamp(52.0 + min(34.0, ratio * 190.0) + (9.0 if len(glazed_sides) >= 2 else 0.0), 0.0, 100.0)
        room_scores.append({
            "id": room.get("id"),
            "name": room.get("name"),
            "floor": fi,
            "score": _round(score, 0),
            "exteriorSides": glazed_sides,
        })
        weighted_daylight += score * area
        total_room_area += area
    daylight_score = _round(weighted_daylight / total_room_area, 1) if total_room_area else 0.0

    # ---------------- Ventilation ----------------
    cross_vent = 0
    total_habitable = 0
    for fi, room in _all_rooms(design):
        if room.get("type") in ("balcony", "storage", "garage", "stairs"):
            continue
        total_habitable += 1
        edges = room_exterior_edges(room, fp)
        sides = set(edges.keys())
        if ("north" in sides and "south" in sides) or ("east" in sides and "west" in sides):
            cross_vent += 1
    cross_frac = cross_vent / max(1, total_habitable)
    # buildings get some cross ventilation through openings even if room geometry doesn't span sides
    vent_score = _clamp(42.0 + cross_frac * 38.0 + open_space_ratio * 28.0 + (5.0 if n_floors == 1 else 0.0), 0.0, 100.0)
    cross_frac = cross_vent / max(1, total_habitable)
    vent_notes = [
        f"Prevailing breeze assumed from the {('south-west' if lat >= 0 else 'north-west')}.",
        f"{cross_vent} of {total_habitable} habitable rooms span opposite facades for cross-ventilation.",
        f"Open space around the building is {open_space_ratio * 100:.0f}% of the plot.",
    ]

    # ---------------- Soil & structure ----------------
    soil_key = land.get("soil", "loam")
    soil = SOILS.get(soil_key, SOILS["loam"])
    floor_load = FLOOR_LOAD.get(btype, 12.5)
    total_load = built_area * floor_load * 1.08  # include self weight factor
    pressure = total_load / max(fp_area, 1.0)
    bearing = float(soil["bearing"])
    utilization = _clamp(pressure / bearing * 100.0, 0.0, 999.0)
    safety_factor = _round(bearing * 3.0 / max(pressure, 1e-6), 2)
    settlement = _round(float(soil["settlement_factor"]) * (pressure / bearing) * 18.0 * (0.8 + 0.22 * n_floors), 1)
    if bearing <= 90 or (soil_key == "peat" and n_floors >= 2) or (n_floors >= 5 and bearing < 130):
        ftype, flabel, fdepth, fwidth = "deep_pile", "Piled Foundation", 12.0, 0.6
    elif bearing <= 130 or n_floors >= 4 or settlement > 15:
        ftype, flabel, fdepth, fwidth = "shallow_raft", "Raft Foundation", 1.8, fp_w
    elif btype in ("commercial", "industrial") or n_floors >= 2:
        ftype, flabel, fdepth, fwidth = "shallow_strip", "Strip Footing", 1.4, 0.8
    else:
        ftype, flabel, fdepth, fwidth = "shallow_isolated", "Isolated Footing", 1.2, 1.4
    structural_ok = safety_factor >= 2.0 and settlement <= 25.0
    soil_notes = [soil["notes"]]
    if utilization > 100:
        soil_notes.append("Applied bearing pressure exceeds allowable capacity — enlarge or deepen the foundation.")
    if settlement > 25:
        soil_notes.append("Estimated settlement exceeds 25 mm — ground improvement may be required.")

    # ---------------- Water ----------------
    rainfall = float(land.get("rainfallMm", 800.0))
    catchment = roof_area * 1.02
    harvest_liters = catchment * rainfall * 0.85
    tank_recommended = int(max(1500, min(30000, round(harvest_liters * 0.07 / 500.0) * 500)))
    tank_installed = "water_tank" in feature_types
    water_savings = harvest_liters / 1000.0 * 1.6

    # ---------------- Zoning ----------------
    coverage = fp_area / plot_area
    far = built_area / plot_area
    max_cov = float(land["maxCoverage"])
    max_far = float(land["far"])
    max_floors = int(land["maxFloors"])
    max_height = float(land["maxHeight"])
    zoning_checks = [
        {
            "id": "coverage", "label": "Plot coverage",
            "actual": _round(coverage * 100, 1), "limit": _round(max_cov * 100, 1),
            "unit": "%", "pass": coverage <= max_cov + 1e-6,
        },
        {
            "id": "far", "label": "Floor area ratio",
            "actual": _round(far, 2), "limit": _round(max_far, 2),
            "unit": "", "pass": far <= max_far + 1e-6,
        },
        {
            "id": "floors", "label": "Storeys",
            "actual": n_floors, "limit": max_floors,
            "unit": "", "pass": n_floors <= max_floors,
        },
        {
            "id": "height", "label": "Building height",
            "actual": _round(total_height, 1), "limit": _round(max_height, 1),
            "unit": "m", "pass": total_height <= max_height + 1e-6,
        },
    ]
    zoning_passed = sum(1 for c in zoning_checks if c["pass"])
    zoning_score = _round(zoning_passed / len(zoning_checks) * 100.0, 0)

    # ---------------- Cost & materials ----------------
    base_rate = QUALITY_COSTS.get(quality, 720.0) * float(style.get("cost_factor", 1.0))
    construction = built_area * base_rate
    construction *= 1.0 + min(0.12, float(land.get("slope", 0.0)) / 100.0 * 0.6)
    features_cost = 0.0
    for f in features:
        spec = FEATURES.get(f.get("type"), {"w": 1, "h": 1, "cost": 0})
        unit_area = max(1.0, float(spec["w"]) * float(spec["h"]))
        features_cost += float(spec.get("cost", 0)) * _clamp(_feature_area(f) / unit_area, 0.5, 1.6)
    solar_total_cost = solar_cost if solar_installed else 0.0
    soft_cost = construction * 0.13  # design + permits + contingency
    total_cost = construction + features_cost + solar_total_cost + soft_cost
    breakdown = [
        ("Structure", construction * 0.36),
        ("Envelope & roofing", construction * 0.16),
        ("Interiors & finishes", construction * 0.20),
        ("MEP systems", construction * 0.18),
        ("Site works", construction * 0.10),
    ]
    if features_cost > 0:
        breakdown.append(("Landscape & amenities", features_cost))
    if solar_total_cost > 0:
        breakdown.append(("Rooftop solar", solar_total_cost))
    breakdown.append(("Design, permits & contingency", soft_cost))
    breakdown_out = [
        {"label": label, "amount": _round(amount, 0), "pct": _round(amount / max(total_cost, 1.0) * 100.0, 1)}
        for label, amount in breakdown
    ]
    quality_factor = 1.12 if quality == "premium" else 0.93 if quality == "economy" else 1.0
    materials = [
        {"name": "Concrete", "qty": _round(built_area * 0.3 * quality_factor, 1), "unit": "m³", "cost": _round(built_area * 0.3 * quality_factor * 125, 0)},
        {"name": "Reinforcement steel", "qty": _round(built_area * 24 * quality_factor / 1000.0, 2), "unit": "t", "cost": _round(built_area * 24 * quality_factor * 1.1, 0)},
        {"name": "Masonry blocks", "qty": int(round(built_area * 45 * quality_factor)), "unit": "pcs", "cost": _round(built_area * 45 * quality_factor * 0.9, 0)},
        {"name": "Roofing", "qty": _round(roof_area * 1.05, 1), "unit": "m²", "cost": _round(roof_area * 1.05 * 32, 0)},
        {"name": "Glazing", "qty": _round(built_area * 0.16, 1), "unit": "m²", "cost": _round(built_area * 0.16 * 190, 0)},
        {"name": "Flooring & finishes", "qty": _round(built_area, 1), "unit": "m²", "cost": _round(built_area * 44, 0)},
        {"name": "Paint & wall finishes", "qty": _round(built_area * 2.6, 1), "unit": "m²", "cost": _round(built_area * 2.6 * 6, 0)},
    ]
    if solar_installed:
        materials.append({"name": "Solar panels", "qty": int(max(1, round(capacity_kw / 0.4))), "unit": "pcs", "cost": _round(solar_cost, 0)})
    if tank_installed:
        materials.append({"name": "Rainwater Tank", "qty": _round(tank_recommended / 1000.0, 1), "unit": "kL", "cost": 1800})
    budget = float(land.get("budget", 250000.0))
    within_budget = total_cost <= budget
    delta_budget = _round(budget - total_cost, 0)

    # ---------------- Scores ----------------
    solar_fraction = min(1.0, generation_kwh / max(annual_demand, 1.0))
    energy_score = _clamp(46.0 + solar_fraction * 42.0 + (4.0 if solar_installed else 0.0) + (4.0 if sunniest in ("south", "east", "west") else 0.0), 0.0, 100.0)
    comfort_score = _round(0.52 * daylight_score + 0.48 * vent_score, 1)
    structure_score = _clamp(64.0 + min(24.0, (safety_factor - 1.5) * 4.0) - max(0.0, (settlement - 15.0) * 1.6), 35.0, 100.0)
    sustain_bonus = (
        (18.0 if solar_installed else 0.0)
        + (10.0 if tank_installed else 0.0)
        + (8.0 if "garden" in feature_types else 0.0)
        + (6.0 if "trees" in feature_types else 0.0)
        + (8.0 if "pool" not in feature_types else 0.0)
    )
    sustainability_score = _clamp(36.0 + sustain_bonus + open_space_ratio * 24.0 + min(12.0, harvest_liters / 40000.0), 0.0, 100.0)
    overall = _round(
        0.20 * energy_score + 0.20 * comfort_score + 0.20 * structure_score
        + 0.15 * zoning_score + 0.25 * sustainability_score,
        1,
    )

    sim: Dict[str, Any] = {
        "scores": {
            "overall": overall,
            "energy": _round(energy_score, 1),
            "comfort": comfort_score,
            "structure": _round(structure_score, 1),
            "zoning": zoning_score,
            "sustainability": _round(sustainability_score, 1),
            "daylight": daylight_score,
            "ventilation": _round(vent_score, 1),
        },
        "massing": {
            "floors": n_floors,
            "heightM": _round(total_height, 2),
            "footprintAreaM2": _round(fp_area, 1),
            "builtAreaM2": _round(built_area, 1),
            "coveragePct": _round(coverage * 100, 1),
            "far": _round(far, 2),
            "openSpacePct": _round(open_space_ratio * 100, 1),
        },
        "solar": {
            "latitude": lat,
            "annualKwhPerM2": _round(annual_kwh_m2, 0),
            "peakSunHours": _round(annual_kwh_m2 / 365.0, 2),
            "roofAreaM2": _round(roof_area, 1),
            "usableRoofM2": _round(usable_area, 1),
            "capacityKw": _round(capacity_kw, 2),
            "annualGenerationKwh": _round(generation_kwh, 0),
            "potentialGenerationKwh": _round(potential_kwh, 0),
            "installed": solar_installed,
            "offsetPct": offset_pct,
            "systemCost": _round(solar_cost, 0),
            "paybackYears": payback,
            "monthly": monthly,
            "sunniestFacade": sunniest,
            "facadeExposurePct": exposure_pct,
            "sunrise": sunrise,
            "sunset": sunset,
            "roofRiseM": _round(roof_rise, 2),
        },
        "energy": {
            "annualDemandKwh": _round(annual_demand, 0),
            "annualGenerationKwh": _round(generation_kwh, 0),
            "netKwh": _round(generation_kwh - annual_demand, 0),
            "co2OffsetTons": co2_offset,
            "savingsPerYear": _round(energy_savings, 0),
        },
        "daylight": {
            "score": daylight_score,
            "rooms": room_scores,
        },
        "ventilation": {
            "score": _round(vent_score, 1),
            "crossVentilatedRooms": cross_vent,
            "totalHabitableRooms": total_habitable,
            "notes": vent_notes,
        },
        "soil": {
            "soilType": soil_key,
            "label": soil["label"],
            "bearingCapacityKpa": bearing,
            "totalLoadKn": _round(total_load, 0),
            "pressureKpa": _round(pressure, 1),
            "utilizationPct": _round(utilization, 1),
            "safetyFactor": safety_factor,
            "settlementMm": settlement,
            "drainage": soil["drainage"],
            "frostRisk": soil["frost_risk"],
            "foundation": {
                "type": ftype,
                "label": flabel,
                "depthM": _round(fdepth, 2),
                "widthM": _round(fwidth, 2),
                "notes": soil_notes,
            },
            "ok": structural_ok,
            "notes": soil_notes,
        },
        "water": {
            "annualRainfallMm": _round(rainfall, 0),
            "roofCatchmentM2": _round(catchment, 1),
            "harvestLitersYear": _round(harvest_liters, 0),
            "recommendedTankLiters": tank_recommended,
            "tankInstalled": tank_installed,
            "annualSavings": _round(water_savings, 0),
        },
        "zoning": {
            "checks": zoning_checks,
            "passed": zoning_passed,
            "total": len(zoning_checks),
            "allPass": zoning_passed == len(zoning_checks),
        },
        "cost": {
            "currency": land.get("currency", "USD"),
            "total": _round(total_cost, 0),
            "constructionTotal": _round(construction, 0),
            "builtAreaM2": _round(built_area, 1),
            "ratePerM2": _round(base_rate, 0),
            "perM2": _round(total_cost / max(built_area, 1.0), 0),
            "featuresCost": _round(features_cost, 0),
            "solarCost": _round(solar_total_cost, 0),
            "softCost": _round(soft_cost, 0),
            "budget": _round(budget, 0),
            "withinBudget": within_budget,
            "deltaFromBudget": delta_budget,
            "breakdown": breakdown_out,
            "materials": materials,
        },
    }
    sim["scenarios"] = build_scenarios(state, sim)
    return sim


# ---------------------------------------------------------------------------
# Scenarios ("what can be done")
# ---------------------------------------------------------------------------

def _scenario_feature_slot(design: Dict[str, Any], land: Dict[str, Any], ftype: str) -> Optional[Dict[str, float]]:
    fp = design.get("footprint") or {"x": 0, "y": 0, "width": 10, "height": 8}
    placed = design.get("features") or []
    normal_area = _feature_area({"width": FEATURES[ftype]["w"], "height": FEATURES[ftype]["h"]})
    for scale in (1.0, 0.85, 0.72):
        rect = _place_feature(ftype, land, fp, placed, scale)
        if rect:
            return rect
    return None


def build_scenarios(state: Dict[str, Any], sim: Dict[str, Any]) -> List[Dict[str, Any]]:
    land = normalize_land(state.get("land"))
    design = state.get("design") or {}
    floors = design.get("floors") or []
    n_floors = len(floors)
    fp = design.get("footprint") or {"width": 10, "height": 8}
    fp_area = float(fp.get("width", 10)) * float(fp.get("height", 8))
    plot_area = polygon_area(land["points"])
    far = fp_area * n_floors / plot_area
    feature_types = [f.get("type") for f in design.get("features") or []]
    solar_installed = bool((design.get("roof") or {}).get("solar"))
    solar = sim["solar"]
    scenarios: List[Dict[str, Any]] = []

    if not solar_installed:
        gen = solar["potentialGenerationKwh"]
        offset = _round(min(100.0, gen / max(sim["energy"]["annualDemandKwh"], 1.0) * 100.0), 0)
        payback = _round(solar["systemCost"] / max(gen * 0.14, 1.0), 1)
        scenarios.append({
            "id": "add_solar",
            "title": "Add rooftop solar array",
            "tagline": f"{solar['capacityKw']:.1f} kW system on {solar['usableRoofM2']:.0f} m² of roof",
            "icon": "sun",
            "feasible": True,
            "reason": None,
            "impacts": [
                {"label": "Generation", "value": f"{gen:,.0f} kWh/yr"},
                {"label": "Energy offset", "value": f"{offset:.0f}%"},
                {"label": "Installed cost", "value": f"${solar['systemCost']:,.0f}"},
                {"label": "Payback", "value": f"{payback:.1f} yrs"},
            ],
            "action": "add_solar",
        })

    next_far = fp_area * (n_floors + 1) / plot_area
    next_height = (sim["massing"]["heightM"] - solar["roofRiseM"]) + 3.0 + solar["roofRiseM"]
    floor_feasible = n_floors < land["maxFloors"] and next_far <= land["far"] + 1e-6 and next_height <= land["maxHeight"] + 0.5
    if n_floors < land["maxFloors"] + 1:
        reasons = []
        if n_floors >= land["maxFloors"]:
            reasons.append(f"storey limit {land['maxFloors']} reached")
        if next_far > land["far"] + 1e-6:
            reasons.append(f"FAR would be {next_far:.2f} > {land['far']:.2f}")
        if next_height > land["maxHeight"] + 0.5:
            reasons.append(f"height would be {next_height:.1f} m > {land['maxHeight']:.1f} m")
        added_cost = fp_area * sim["cost"]["ratePerM2"] * 1.15
        scenarios.append({
            "id": "add_floor",
            "title": f"Add floor {(n_floors + 1)}",
            "tagline": f"Stack another {fp_area:.0f} m² level on the existing footprint",
            "icon": "layers",
            "feasible": floor_feasible,
            "reason": "; ".join(reasons) if reasons else None,
            "impacts": [
                {"label": "New floor area", "value": f"+{fp_area:.0f} m²"},
                {"label": "FAR", "value": f"{far:.2f} → {next_far:.2f}"},
                {"label": "Estimated cost", "value": f"${added_cost:,.0f}"},
                {"label": "Storeys", "value": f"{n_floors} → {n_floors + 1}"},
            ],
            "action": "add_floor",
        })

    feature_meta = {
        "add_pool": ("pool", "Add a swimming pool", "waves", "Resort-style plunge pool with paved deck",
                     lambda r: [{"label": "Size", "value": f"{r['width']:.1f} × {r['height']:.1f} m"}, {"label": "Estimated cost", "value": "$24,000"}, {"label": "Property appeal", "value": "+7–10%"}]),
        "add_garden": ("garden", "Plant a garden", "sprout", "Soft landscaping and planting beds for a cooler microclimate",
                       lambda r: [{"label": "Green area", "value": f"{r['width'] * r['height']:.0f} m²"}, {"label": "Estimated cost", "value": "$3,800"}, {"label": "Cooling benefit", "value": "−2 to 3 °C"}, {"label": "Runoff", "value": "Reduced"}]),
        "add_patio": ("patio", "Build an outdoor patio", "sun", "Paved outdoor living area next to the house",
                      lambda r: [{"label": "Deck area", "value": f"{r['width'] * r['height']:.0f} m²"}, {"label": "Estimated cost", "value": "$4,200"}, {"label": "Living space", "value": f"+{r['width'] * r['height']:.0f} m² outdoors"}]),
        "add_parking": ("parking", "Add covered parking", "car", "Parking bay connected to the street",
                        lambda r: [{"label": "Bay size", "value": f"{r['width']:.1f} × {r['height']:.1f} m"}, {"label": "Estimated cost", "value": "$3,200"}, {"label": "Cars", "value": "1"}]),
    }
    for action, (ftype, title, icon, tagline, impact_fn) in feature_meta.items():
        if ftype in feature_types:
            continue
        slot = _scenario_feature_slot(design, land, ftype)
        if slot:
            scenarios.append({
                "id": action,
                "title": title,
                "tagline": tagline,
                "icon": icon,
                "feasible": True,
                "reason": None,
                "impacts": impact_fn(slot),
                "action": action,
            })
    return scenarios


def apply_scenario(state: Dict[str, Any], action: str) -> Dict[str, Any]:
    land = normalize_land(state.get("land"))
    design = copy.deepcopy(state.get("design") or {})
    floors = design.get("floors") or []
    fp = design.get("footprint") or {"x": 0, "y": 0, "width": 10, "height": 8}
    feature_types = [f.get("type") for f in design.get("features") or []]
    applied = False
    message = "Scenario not recognised."

    if action == "add_solar":
        roof = design.setdefault("roof", {})
        if roof.get("solar"):
            message = "Your roof already has a solar array installed."
        else:
            roof["solar"] = True
            applied = True
            message = "Rooftop solar array installed. The array will offset a share of annual demand and is reflected in the 3D model and energy report."
    elif action == "add_floor":
        n = len(floors)
        fp_area = float(fp["width"]) * float(fp["height"])
        plot_area = polygon_area(land["points"])
        next_far = fp_area * (n + 1) / plot_area
        base_h = sum(float(f.get("height", 3.0)) for f in floors)
        roof = design.get("roof") or {}
        rise = (math.tan(float(roof.get("pitch", 30.0)) * RAD) * min(float(fp["width"]), float(fp["height"])) / 2.0
                if roof.get("type") == "gable" else 0.45)
        if n >= int(land["maxFloors"]):
            message = f"Cannot add a floor: the zoning limit of {land['maxFloors']} storeys is already reached."
        elif next_far > float(land["far"]) + 1e-6:
            message = f"Cannot add a floor: FAR would rise to {next_far:.2f}, above the allowed {land['far']:.2f}."
        elif base_h + 3.0 + rise > float(land["maxHeight"]) + 0.5:
            message = f"Cannot add a floor: height would exceed the {land['maxHeight']:.1f} m limit."
        else:
            seed = design.get("seed", 0)
            level = n
            template_floor = floors[-1] if floors else {"rooms": []}
            new_rooms = []
            for idx, room in enumerate(template_floor.get("rooms") or []):
                nr = copy.deepcopy(room)
                nr["id"] = f"r{seed:x}-{level}-{idx:02d}"
                new_rooms.append(nr)
            floors.append({
                "level": level,
                "name": "First Floor" if level == 1 else "Second Floor" if level == 2 else f"Floor {level + 1}",
                "height": 3.0,
                "rooms": new_rooms,
            })
            design["floors"] = floors
            design["floorsRequested"] = len(floors)
            applied = True
            message = f"Added floor {level + 1}: +{fp_area:.0f} m². New FAR is {next_far:.2f} (limit {land['far']:.2f})."
    elif action in ("add_pool", "add_garden", "add_patio", "add_parking"):
        ftype = action.replace("add_", "")
        if ftype in feature_types:
            message = f"A {ftype.replace('_', ' ')} is already part of the design."
        else:
            slot = _scenario_feature_slot(design, land, ftype)
            if not slot:
                message = f"No open space large enough for a {ftype.replace('_', ' ')} without moving existing features."
            else:
                feats = design.setdefault("features", [])
                slot["id"] = f"f{design.get('seed', 0):x}-{len(feats):02d}-{ftype[:2]}"
                slot["type"] = ftype
                feats.append(slot)
                applied = True
                message = f"Added {ftype.replace('_', ' ')} ({slot['width']:.1f} × {slot['height']:.1f} m) to the site plan."
    elif action == "add_water_tank":
        if "water_tank" in feature_types:
            message = "A rainwater tank is already installed."
        else:
            slot = _scenario_feature_slot(design, land, "water_tank")
            if not slot:
                message = "No space available for a rainwater tank."
            else:
                feats = design.setdefault("features", [])
                slot["id"] = f"f{design.get('seed', 0):x}-{len(feats):02d}-wt"
                slot["type"] = "water_tank"
                feats.append(slot)
                applied = True
                message = "Rainwater tank added. Harvested roof water will be stored on site."

    new_state = {"version": 1, "land": land, "design": design}
    return {
        "state": new_state,
        "simulation": simulate(new_state),
        "message": message,
        "applied": applied,
    }
