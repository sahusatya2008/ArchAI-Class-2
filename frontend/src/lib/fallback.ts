// Offline resilience: a fully local draft state + approximate simulation so the
// studio still opens and renders even when the backend engine is unreachable.

import type { Design, Feature, Floor, Land, Room, Simulation, StudioData } from '../types';
import { FEATURE_CATALOG, ROOM_CATALOG, SOILS, STYLES } from '../data/catalog';
import { bbox, polygonArea, polygonPerimeter } from './format';
import { monthToDay, sunVector } from './solar';

export function defaultLand(): Land {
  const points = [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 20 },
    { x: 0, y: 20 },
  ];
  return {
    name: 'My Site',
    points,
    soil: 'sand',
    latitude: 28.6,
    orientation: 'south',
    roadSide: 'south',
    slope: 2,
    rainfallMm: 800,
    budget: 250000,
    currency: 'USD',
    setback: 3,
    maxCoverage: 0.55,
    maxFloors: 3,
    maxHeight: 12,
    far: 1.8,
    area: polygonArea(points),
    perimeter: polygonPerimeter(points),
    width: 30,
    height: 20,
    location: 'My Site',
  };
}

function sliceRooms(
  specs: { type: string; name: string; area: number }[],
  x: number,
  y: number,
  w: number,
  h: number,
  prefix: string,
): Room[] {
  if (specs.length === 0) return [];
  if (specs.length === 1) {
    const s = specs[0];
    return [{ id: `${prefix}-0`, type: s.type, name: s.name, x: round(x), y: round(y), width: round(w), height: round(h) }];
  }
  const total = specs.reduce((a, s) => a + s.area, 0);
  // split into two balanced halves
  let acc = 0;
  let cut = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < specs.length; i++) {
    acc += specs[i - 1].area;
    const diff = Math.abs(acc - total / 2);
    if (diff < bestDiff) {
      bestDiff = diff;
      cut = i;
    }
  }
  const a = specs.slice(0, cut);
  const b = specs.slice(cut);
  const aFrac = a.reduce((s, r) => s + r.area, 0) / total;
  const horizontal = w >= h;
  if (horizontal) {
    const wa = w * aFrac;
    return [
      ...sliceRooms(a, x, y, wa, h, prefix),
      ...sliceRooms(b, x + wa, y, w - wa, h, prefix),
    ];
  }
  const ha = h * aFrac;
  return [
    ...sliceRooms(a, x, y, w, ha, prefix),
    ...sliceRooms(b, x, y + ha, w, h - ha, prefix),
  ];
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

export function buildFallbackState(): StudioData {
  const land = defaultLand();
  const fp = { x: 8.5, y: 5.5, width: 13, height: 9 };
  const groundSpecs = [
    { type: 'living', name: 'Living Room', area: 24 },
    { type: 'dining', name: 'Dining', area: 11 },
    { type: 'kitchen', name: 'Kitchen', area: 11.5 },
    { type: 'hall', name: 'Entry Hall', area: 6 },
    { type: 'stairs', name: 'Staircase', area: 7 },
    { type: 'study', name: 'Study / Office', area: 10 },
    { type: 'bedroom', name: 'Bedroom 1', area: 14 },
    { type: 'bathroom', name: 'Bathroom 1', area: 5.5 },
  ];
  const upperSpecs = [
    { type: 'bedroom', name: 'Bedroom 2', area: 15 },
    { type: 'bedroom', name: 'Bedroom 3', area: 15 },
    { type: 'bedroom', name: 'Bedroom 4', area: 15 },
    { type: 'bathroom', name: 'Bathroom 2', area: 5.5 },
    { type: 'bathroom', name: 'Bathroom 3', area: 5.5 },
    { type: 'hall', name: 'Landing', area: 5 },
    { type: 'stairs', name: 'Staircase', area: 7 },
    { type: 'balcony', name: 'Balcony', area: 8 },
  ];
  const floors: Floor[] = [
    {
      level: 0,
      name: 'Ground Floor',
      height: 3.1,
      rooms: sliceRooms(groundSpecs, fp.x, fp.y, fp.width, fp.height, 'fb-0'),
    },
    {
      level: 1,
      name: 'First Floor',
      height: 3,
      rooms: sliceRooms(upperSpecs, fp.x, fp.y, fp.width, fp.height, 'fb-1'),
    },
  ];
  const features: Feature[] = [
    { id: 'fb-f1', type: 'pool', x: 22.5, y: 9.0, width: 5.4, height: 3.0 },
    { id: 'fb-f2', type: 'patio', x: 13.7, y: 15.0, width: 4.0, height: 3.0 },
    { id: 'fb-f3', type: 'garden', x: 2.0, y: 2.0, width: 4.2, height: 3.2 },
    { id: 'fb-f4', type: 'parking', x: 4.5, y: 13.4, width: 2.9, height: 5.2 },
    { id: 'fb-f5', type: 'driveway', x: 4.5, y: 15.6, width: 3.0, height: 3.6 },
    { id: 'fb-f6', type: 'trees', x: 23.5, y: 2.2, width: 3.0, height: 3.0 },
  ];
  const style = STYLES.modern;
  const design: Design = {
    id: 'd-fallback',
    name: 'Modern Villa',
    templateId: 'modern-villa',
    style: 'modern',
    quality: 'premium',
    buildingType: 'residential_single',
    bedrooms: 4,
    bathrooms: 3,
    floorsRequested: 2,
    footprint: fp,
    floors,
    features,
    objects: [],
    roof: { type: 'flat', solar: true, pitch: 0, overhang: 0.45 },
    palette: { ...style.palette },
    seed: 987654,
  };
  return { version: 1, land, design };
}

export function buildDefaultConfig(): Record<string, unknown> {
  return { templateId: 'modern-villa' };
}

// ---------------------------------------------------------------------------
// Approximate offline simulation
// ---------------------------------------------------------------------------

function roomTouchesExterior(room: Room, fp: { x: number; y: number; width: number; height: number }): number {
  const eps = 0.1;
  let sides = 0;
  if (Math.abs(room.y - fp.y) <= eps) sides++;
  if (Math.abs(room.y + room.height - (fp.y + fp.height)) <= eps) sides++;
  if (Math.abs(room.x - fp.x) <= eps) sides++;
  if (Math.abs(room.x + room.width - (fp.x + fp.width)) <= eps) sides++;
  return sides;
}

export function fallbackSimulation(state: StudioData, note = 'Offline estimate'): Simulation {
  const { land, design } = state;
  const fp = design.footprint;
  const fpArea = fp.width * fp.height;
  const nFloors = Math.max(1, design.floors.length);
  const builtArea = fpArea * nFloors;
  const plotArea = Math.max(1, polygonArea(land.points));
  const soilInfo = SOILS[land.soil] ?? SOILS.loam;
  const solarInstalled = design.roof.solar;
  const roofArea = (fp.width + 0.9) * (fp.height + 0.9);
  const usable = roofArea * 0.62;
  const capacityKw = usable * 0.21;

  // simple annual insolation estimate from local sun vectors
  let daily = 0;
  for (let m = 0; m < 12; m++) {
    const doy = monthToDay(m + 1);
    let daySum = 0;
    for (let h = 6; h <= 18; h += 0.5) {
      const s = sunVector(land.latitude, doy, h);
      if (s.up > 0.02) daySum += 950 * Math.pow(s.up, 1.08) * 0.5;
    }
    daily += (daySum / 1000) * 0.62;
  }
  const annualKwhM2 = Math.round((daily / 12) * 365);
  const potential = Math.round(usable * annualKwhM2 * 0.21 * 0.8);
  const generation = solarInstalled ? potential : 0;
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const doy = monthToDay(i + 1);
    let daySum = 0;
    for (let h = 6; h <= 18; h += 0.5) {
      const s = sunVector(land.latitude, doy, h);
      if (s.up > 0.02) daySum += 950 * Math.pow(s.up, 1.08) * 0.5;
    }
    const kwh = solarInstalled ? usable * (daySum / 1000) * 0.62 * 0.21 * 0.8 * 30.4 : 0;
    return { month: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i], kwh: Math.round(kwh) };
  });
  const demand = Math.round(builtArea * (design.buildingType === 'commercial' ? 135 : 92));
  const savings = solarInstalled ? Math.round(Math.min(generation, demand) * 0.16) : 0;
  const systemCost = solarInstalled ? Math.round(capacityKw * 1050) : 0;

  // daylight
  const rooms = design.floors.flatMap((f, fi) => f.rooms.map((r) => ({ r, fi })));
  let dSum = 0;
  let dWeight = 0;
  const daylightRooms = rooms.map(({ r, fi }) => {
    const area = Math.max(0.1, r.width * r.height);
    const sides = r.type === 'balcony' ? 4 : roomTouchesExterior(r, fp);
    const score = r.type === 'balcony' ? 100 : Math.min(100, 46 + sides * 18);
    dSum += score * area;
    dWeight += area;
    return { id: r.id, name: r.name, floor: fi, score: Math.round(score), exteriorSides: sides > 0 ? ['exterior'] : [] };
  });
  const daylight = dWeight > 0 ? Math.round((dSum / dWeight) * 10) / 10 : 60;

  // zoning
  const coverage = (fpArea / plotArea) * 100;
  const far = builtArea / plotArea;
  const totalHeight = design.floors.reduce((a, f) => a + f.height, 0) + (design.roof.type === 'gable' ? 2.4 : 0.45);
  const checks = [
    { id: 'coverage', label: 'Plot coverage', actual: Math.round(coverage * 10) / 10, limit: Math.round(land.maxCoverage * 1000) / 10, unit: '%', pass: coverage <= land.maxCoverage * 100 + 0.01 },
    { id: 'far', label: 'Floor area ratio', actual: Math.round(far * 100) / 100, limit: land.far, unit: '', pass: far <= land.far + 0.001 },
    { id: 'floors', label: 'Storeys', actual: nFloors, limit: land.maxFloors, unit: '', pass: nFloors <= land.maxFloors },
    { id: 'height', label: 'Building height', actual: Math.round(totalHeight * 10) / 10, limit: land.maxHeight, unit: 'm', pass: totalHeight <= land.maxHeight + 0.01 },
  ];
  const zoningScore = Math.round((checks.filter((c) => c.pass).length / checks.length) * 100);

  // structure / cost
  const load = builtArea * 12.5 * 1.08;
  const pressure = load / Math.max(1, fpArea);
  const sf = Math.round(((soilInfo.bearing * 3) / Math.max(pressure, 0.001)) * 100) / 100;
  const foundationLabel = soilInfo.bearing <= 100 ? 'Piled Foundation' : soilInfo.bearing <= 130 || nFloors >= 4 ? 'Raft Foundation' : nFloors >= 2 ? 'Strip Footing' : 'Isolated Footing';
  const rate = design.quality === 'premium' ? 980 : design.quality === 'economy' ? 520 : 720;
  const construction = builtArea * rate;
  const featuresCost = design.features.reduce((a, f) => a + (FEATURE_CATALOG[f.type]?.cost ?? 0), 0);
  const soft = construction * 0.13;
  const total = construction + featuresCost + systemCost + soft;
  const breakdown = [
    { label: 'Structure', amount: Math.round(construction * 0.36) },
    { label: 'Envelope & roofing', amount: Math.round(construction * 0.16) },
    { label: 'Interiors & finishes', amount: Math.round(construction * 0.2) },
    { label: 'MEP systems', amount: Math.round(construction * 0.18) },
    { label: 'Site works', amount: Math.round(construction * 0.1) },
    { label: 'Landscape & amenities', amount: featuresCost },
    { label: 'Rooftop solar', amount: systemCost },
    { label: 'Design, permits & contingency', amount: Math.round(soft) },
  ].filter((b) => b.amount > 0);
  const breakdownOut = breakdown.map((b) => ({ ...b, pct: Math.round((b.amount / Math.max(total, 1)) * 1000) / 10 }));

  const open = Math.max(0, Math.min(1, (plotArea - fpArea) / plotArea));
  const scoreEnergy = Math.max(0, Math.min(100, 46 + (Math.min(1, generation / Math.max(demand, 1)) * 42) + (solarInstalled ? 4 : 0) + 4));
  const vent = Math.round((48 + open * 30) * 10) / 10;
  const comfort = Math.round((0.52 * daylight + 0.48 * vent) * 10) / 10;
  const structure = Math.max(35, Math.min(100, 64 + Math.min(24, Math.max(0, (sf - 1.5) * 4))));
  const sustain = Math.max(0, Math.min(100, 44 + (solarInstalled ? 18 : 0) + (design.features.some((f) => f.type === 'garden') ? 8 : 0) + open * 24));
  const overall = Math.round((0.2 * scoreEnergy + 0.2 * comfort + 0.2 * structure + 0.15 * zoningScore + 0.25 * sustain) * 10) / 10;

  const featureTypes = design.features.map((f) => f.type);
  const scenarios: Simulation['scenarios'] = [];
  if (!solarInstalled) {
    scenarios.push({ id: 'add_solar', title: 'Add rooftop solar array', tagline: `${capacityKw.toFixed(1)} kW system on ${usable.toFixed(0)} m² of roof`, icon: 'sun', feasible: true, reason: null, impacts: [{ label: 'Generation', value: `${potential.toLocaleString()} kWh/yr` }, { label: 'Installed cost', value: `$${systemCost.toLocaleString()}` }], action: 'add_solar' });
  }
  if (nFloors < land.maxFloors) {
    scenarios.push({ id: 'add_floor', title: `Add floor ${nFloors + 1}`, tagline: `Stack another ${fpArea.toFixed(0)} m² level on the footprint`, icon: 'layers', feasible: true, reason: null, impacts: [{ label: 'New floor area', value: `+${fpArea.toFixed(0)} m²` }, { label: 'Storeys', value: `${nFloors} → ${nFloors + 1}` }], action: 'add_floor' });
  }
  if (!featureTypes.includes('pool')) scenarios.push({ id: 'add_pool', title: 'Add a swimming pool', tagline: 'Resort-style plunge pool with paved deck', icon: 'waves', feasible: true, reason: null, impacts: [{ label: 'Estimated cost', value: '$24,000' }], action: 'add_pool' });
  if (!featureTypes.includes('garden')) scenarios.push({ id: 'add_garden', title: 'Plant a garden', tagline: 'Soft landscaping for a cooler microclimate', icon: 'sprout', feasible: true, reason: null, impacts: [{ label: 'Estimated cost', value: '$3,800' }], action: 'add_garden' });

  const annualKwhPerM2 = annualKwhM2;
  return {
    scores: {
      overall,
      energy: Math.round(scoreEnergy * 10) / 10,
      comfort,
      structure,
      zoning: zoningScore,
      sustainability: Math.round(sustain * 10) / 10,
      daylight,
      ventilation: vent,
    },
    massing: {
      floors: nFloors,
      heightM: Math.round(totalHeight * 100) / 100,
      footprintAreaM2: Math.round(fpArea * 10) / 10,
      builtAreaM2: Math.round(builtArea * 10) / 10,
      coveragePct: Math.round(coverage * 10) / 10,
      far: Math.round(far * 100) / 100,
      openSpacePct: Math.round(open * 1000) / 10,
    },
    solar: {
      latitude: land.latitude,
      annualKwhPerM2,
      peakSunHours: Math.round((annualKwhPerM2 / 365) * 100) / 100,
      roofAreaM2: Math.round(roofArea * 10) / 10,
      usableRoofM2: Math.round(usable * 10) / 10,
      capacityKw: Math.round(capacityKw * 100) / 100,
      annualGenerationKwh: generation,
      potentialGenerationKwh: potential,
      installed: solarInstalled,
      offsetPct: Math.round(Math.min(100, (generation / Math.max(demand, 1)) * 100) * 10) / 10,
      systemCost,
      paybackYears: solarInstalled ? Math.round((systemCost / Math.max(savings, 1)) * 10) / 10 : Math.round((systemCost / Math.max(potential * 0.16, 1)) * 10) / 10,
      monthly,
      sunniestFacade: land.latitude >= 0 ? 'south' : 'north',
      facadeExposurePct: { north: 12, south: 48, east: 22, west: 18 },
      sunrise: 6,
      sunset: 18,
      roofRiseM: design.roof.type === 'gable' ? 2.4 : 0.45,
    },
    energy: {
      annualDemandKwh: demand,
      annualGenerationKwh: generation,
      netKwh: generation - demand,
      co2OffsetTons: Math.round((generation * 0.42) / 1000 * 100) / 100,
      savingsPerYear: savings,
    },
    daylight: { score: daylight, rooms: daylightRooms },
    ventilation: {
      score: vent,
      crossVentilatedRooms: Math.round(rooms.length * 0.25),
      totalHabitableRooms: rooms.length,
      notes: [`Offline estimate (${note}).`, `Open space around the building is ${(open * 100).toFixed(0)}% of the plot.`],
    },
    soil: {
      soilType: land.soil,
      label: soilInfo.label,
      bearingCapacityKpa: soilInfo.bearing,
      totalLoadKn: Math.round(load),
      pressureKpa: Math.round(pressure * 10) / 10,
      utilizationPct: Math.round((pressure / soilInfo.bearing) * 1000) / 10,
      safetyFactor: sf,
      settlementMm: Math.round((pressure / soilInfo.bearing) * 18 * 10) / 10,
      drainage: soilInfo.drainage,
      frostRisk: 'Low',
      foundation: { type: 'shallow', label: foundationLabel, depthM: 1.2, widthM: 1.4, notes: [soilInfo.note] },
      ok: sf >= 2,
      notes: [soilInfo.note],
    },
    water: {
      annualRainfallMm: land.rainfallMm,
      roofCatchmentM2: Math.round(roofArea * 10) / 10,
      harvestLitersYear: Math.round(roofArea * land.rainfallMm * 0.85),
      recommendedTankLiters: 5000,
      tankInstalled: featureTypes.includes('water_tank'),
      annualSavings: Math.round((roofArea * land.rainfallMm * 0.85) / 1000 * 1.6),
    },
    zoning: {
      checks,
      passed: checks.filter((c) => c.pass).length,
      total: checks.length,
      allPass: checks.every((c) => c.pass),
    },
    cost: {
      currency: land.currency,
      total: Math.round(total),
      constructionTotal: Math.round(construction),
      builtAreaM2: Math.round(builtArea * 10) / 10,
      ratePerM2: rate,
      perM2: Math.round(total / Math.max(builtArea, 1)),
      featuresCost,
      solarCost: systemCost,
      softCost: Math.round(soft),
      budget: land.budget,
      withinBudget: total <= land.budget,
      deltaFromBudget: Math.round(land.budget - total),
      breakdown: breakdownOut,
      materials: [
        { name: 'Concrete', qty: Math.round(builtArea * 0.3 * 10) / 10, unit: 'm³', cost: Math.round(builtArea * 0.3 * 125) },
        { name: 'Masonry blocks', qty: Math.round(builtArea * 45), unit: 'pcs', cost: Math.round(builtArea * 45 * 0.9) },
        { name: 'Glazing', qty: Math.round(builtArea * 0.16 * 10) / 10, unit: 'm²', cost: Math.round(builtArea * 0.16 * 190) },
        { name: 'Flooring & finishes', qty: Math.round(builtArea * 10) / 10, unit: 'm²', cost: Math.round(builtArea * 44) },
      ],
    },
    scenarios,
  };
}

export const ROOM_LABEL = (type: string) => ROOM_CATALOG[type]?.label ?? type;
export const LAND_BOUNDS = (land: Land) => bbox(land.points);
