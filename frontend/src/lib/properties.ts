// Local “My Homes & Properties” storage and the blank-house builder.
// Everything lives in localStorage — no accounts, no cloud, no network.

import type { Floor, Land, NewHomeSpec, PropertyRecord, StudioData } from '../types';
import { SOILS, STYLES } from '../data/catalog';
import { clamp, polygonArea, polygonPerimeter, uid } from './format';
import { isStudioData } from './storage';

const PROPERTIES_KEY = 'archai-properties-v1';
const ACTIVE_PROPERTY_KEY = 'archai-active-property';

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Returns null when storage has never been initialised (so boot can seed it). */
export function loadProperties(): PropertyRecord[] | null {
  try {
    const raw = window.localStorage.getItem(PROPERTIES_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is PropertyRecord => {
        if (!p || typeof p !== 'object') return false;
        const r = p as Partial<PropertyRecord>;
        return typeof r.id === 'string' && typeof r.name === 'string' && isStudioData(r.state);
      })
      .map((p) => ({
        ...p,
        createdAt: Number(p.createdAt) || Date.now(),
        updatedAt: Number(p.updatedAt) || Date.now(),
      }));
  } catch {
    return [];
  }
}

export function persistProperties(list: PropertyRecord[]): void {
  try {
    window.localStorage.setItem(PROPERTIES_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota / privacy failures
  }
}

export function loadActivePropertyId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_PROPERTY_KEY);
  } catch {
    return null;
  }
}

export function persistActivePropertyId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(ACTIVE_PROPERTY_KEY, id);
    else window.localStorage.removeItem(ACTIVE_PROPERTY_KEY);
  } catch {
    // ignore
  }
}

export function cloneStudioData(state: StudioData): StudioData {
  return JSON.parse(JSON.stringify(state)) as StudioData;
}

const FLOOR_NAMES = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'];

export function defaultNewHomeSpec(): NewHomeSpec {
  return {
    propertyName: 'My Property',
    homeName: 'My New Home',
    plotWidth: 30,
    plotDepth: 20,
    soil: 'loam',
    roadSide: 'south',
    budget: 300000,
    footprintWidth: 14,
    footprintDepth: 10,
    floors: 1,
    floorHeight: 3.1,
    style: 'modern',
    roof: 'flat',
    quality: 'standard',
    buildingType: 'residential_single',
  };
}

/**
 * Build a valid blank ArchAI state from scratch: a plot, an empty building
 * footprint with the requested storeys and a style palette, zero rooms and
 * zero features. The user then draws every room and places every asset.
 */
export function createBlankHomeState(spec: NewHomeSpec): StudioData {
  const plotWidth = round2(clamp(Number(spec.plotWidth) || 30, 10, 240));
  const plotDepth = round2(clamp(Number(spec.plotDepth) || 20, 10, 240));
  const styleKey = STYLES[spec.style] ? spec.style : 'modern';
  const style = STYLES[styleKey];

  const maxFpW = Math.max(4, plotWidth - 2);
  const maxFpD = Math.max(4, plotDepth - 2);
  const fpW = round2(clamp(Number(spec.footprintWidth) || 14, Math.min(4, maxFpW), maxFpW));
  const fpD = round2(clamp(Number(spec.footprintDepth) || 10, Math.min(4, maxFpD), maxFpD));
  const fx = round2(clamp((plotWidth - fpW) / 2, 0, Math.max(0, plotWidth - fpW)));
  const fy = round2(clamp((plotDepth - fpD) / 2, 0, Math.max(0, plotDepth - fpD)));

  const floorCount = Math.round(clamp(Number(spec.floors) || 1, 1, 4));
  const floorHeight = round2(clamp(Number(spec.floorHeight) || 3.1, 2.5, 5.5));
  const quality: StudioData['design']['quality'] =
    spec.quality === 'economy' || spec.quality === 'premium' ? spec.quality : 'standard';
  const roadSide = spec.roadSide;
  const soil = SOILS[spec.soil] ? spec.soil : 'loam';
  const budget = round2(clamp(Number(spec.budget) || 300000, 10000, 100000000));

  const points = [
    { x: 0, y: 0 },
    { x: plotWidth, y: 0 },
    { x: plotWidth, y: plotDepth },
    { x: 0, y: plotDepth },
  ];
  const plotArea = polygonArea(points);
  const fpArea = fpW * fpD;
  const roofRise = spec.roof === 'gable' ? (Math.tan((30 * Math.PI) / 180) * Math.min(fpW, fpD)) / 2 : 0.45;

  const land: Land = {
    name: (spec.propertyName || '').trim() || 'My Property',
    points,
    soil,
    latitude: 28.6,
    orientation: roadSide,
    roadSide,
    slope: 2,
    rainfallMm: 800,
    budget,
    currency: 'USD',
    setback: 3,
    maxCoverage: round2(clamp(fpArea / plotArea + 0.12, 0.6, 0.92)),
    maxFloors: Math.max(3, floorCount + 1),
    maxHeight: Math.ceil(floorCount * floorHeight + roofRise + 3),
    far: round2(Math.max(2.2, (fpArea * Math.max(1, floorCount)) / plotArea + 0.85)),
    area: round2(plotArea),
    perimeter: round2(polygonPerimeter(points)),
    width: plotWidth,
    height: plotDepth,
    location: (spec.propertyName || '').trim() || 'My Property',
  };

  const floors: Floor[] = Array.from({ length: floorCount }, (_, level) => ({
    level,
    name: FLOOR_NAMES[level] ?? `Floor ${level + 1}`,
    height: round2(Math.max(2.5, floorHeight - level * 0.05)),
    rooms: [],
  }));

  const roofType = spec.roof === 'gable' ? 'gable' : 'flat';

  return {
    version: 1,
    land,
    design: {
      id: uid('d'),
      name: (spec.homeName || '').trim() || 'My New Home',
      templateId: null,
      style: styleKey,
      quality,
      buildingType: spec.buildingType || 'residential_single',
      bedrooms: 0,
      bathrooms: 0,
      floorsRequested: floorCount,
      footprint: { x: fx, y: fy, width: fpW, height: fpD },
      floors,
      features: [],
      objects: [],
      roof: {
        type: roofType,
        solar: false,
        pitch: roofType === 'gable' ? 30 : 0,
        overhang: 0.45,
      },
      palette: { ...style.palette },
      seed: Math.floor(Math.random() * 800000) + 1000,
    },
  };
}

export function makePropertyRecord(name: string, state: StudioData, id?: string): PropertyRecord {
  const now = Date.now();
  return {
    id: id ?? uid('p'),
    name: name.trim() || state.design.name || 'My Home',
    createdAt: now,
    updatedAt: now,
    state: cloneStudioData(state),
  };
}

export function propertyTotals(state: StudioData): { rooms: number; floors: number; builtArea: number; objects: number; features: number } {
  const rooms = state.design.floors.reduce((n, f) => n + f.rooms.length, 0);
  const fp = state.design.footprint;
  return {
    rooms,
    floors: state.design.floors.length,
    builtArea: fp.width * fp.height * state.design.floors.length,
    objects: state.design.objects.length,
    features: state.design.features.length,
  };
}
