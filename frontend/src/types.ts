// ArchAI Studio — canonical data model shared with the local backend engine.

export interface Pt {
  x: number;
  y: number;
}

export type Side = 'north' | 'south' | 'east' | 'west';

export type SoilKey = 'sand' | 'clay' | 'gravel' | 'silt' | 'rocky' | 'loam' | 'peat' | 'mixed';

export interface Land {
  name: string;
  points: Pt[];
  soil: SoilKey;
  latitude: number;
  orientation: Side;
  roadSide: Side;
  slope: number;
  rainfallMm: number;
  budget: number;
  currency: string;
  setback: number;
  maxCoverage: number;
  maxFloors: number;
  maxHeight: number;
  far: number;
  area: number;
  perimeter: number;
  width: number;
  height: number;
  location: string;
}

export interface Room {
  id: string;
  type: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Floor {
  level: number;
  name: string;
  height: number;
  rooms: Room[];
}

export interface Feature {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Vertical height in metres (optional for backwards compatibility). */
  vertical?: number;
}

/** A freely placed 3D asset — outdoor (floor: null) or inside a building floor. */
export interface SceneObject {
  id: string;
  asset: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  /** Rotation in degrees around the vertical axis. */
  rotation: number;
  color?: string;
  /** null = outdoor / site object, 0.. = floor index inside the building. */
  floor: number | null;
}

export interface Roof {
  type: 'flat' | 'gable';
  solar: boolean;
  pitch: number;
  overhang: number;
}

export interface Palette {
  wall: string;
  wallAccent: string;
  roof: string;
  glass: string;
  frames: string;
  floor: string;
  door: string;
  trim: string;
  furniture: string;
}

export interface Design {
  id: string;
  name: string;
  templateId: string | null;
  style: string;
  quality: 'economy' | 'standard' | 'premium';
  buildingType: string;
  bedrooms: number;
  bathrooms: number;
  floorsRequested: number;
  footprint: { x: number; y: number; width: number; height: number };
  floors: Floor[];
  features: Feature[];
  objects: SceneObject[];
  roof: Roof;
  palette: Palette;
  seed: number;
}

export interface StudioData {
  version: number;
  land: Land;
  design: Design;
}

// ------------------------- Simulation ---------------------------------------

export interface Scores {
  overall: number;
  energy: number;
  comfort: number;
  structure: number;
  zoning: number;
  sustainability: number;
  daylight: number;
  ventilation: number;
}

export interface Scenario {
  id: string;
  title: string;
  tagline: string;
  icon: string;
  feasible: boolean;
  reason: string | null;
  impacts: { label: string; value: string }[];
  action: string;
}

export interface Simulation {
  scores: Scores;
  massing: {
    floors: number;
    heightM: number;
    footprintAreaM2: number;
    builtAreaM2: number;
    coveragePct: number;
    far: number;
    openSpacePct: number;
  };
  solar: {
    latitude: number;
    annualKwhPerM2: number;
    peakSunHours: number;
    roofAreaM2: number;
    usableRoofM2: number;
    capacityKw: number;
    annualGenerationKwh: number;
    potentialGenerationKwh: number;
    installed: boolean;
    offsetPct: number;
    systemCost: number;
    paybackYears: number | null;
    monthly: { month: string; kwh: number }[];
    sunniestFacade: string;
    facadeExposurePct: Record<Side, number>;
    sunrise: number;
    sunset: number;
    roofRiseM: number;
  };
  energy: {
    annualDemandKwh: number;
    annualGenerationKwh: number;
    netKwh: number;
    co2OffsetTons: number;
    savingsPerYear: number;
  };
  daylight: {
    score: number;
    rooms: { id: string; name: string; floor: number; score: number; exteriorSides: string[] }[];
  };
  ventilation: {
    score: number;
    crossVentilatedRooms: number;
    totalHabitableRooms: number;
    notes: string[];
  };
  soil: {
    soilType: string;
    label: string;
    bearingCapacityKpa: number;
    totalLoadKn: number;
    pressureKpa: number;
    utilizationPct: number;
    safetyFactor: number;
    settlementMm: number;
    drainage: string;
    frostRisk: string;
    foundation: {
      type: string;
      label: string;
      depthM: number;
      widthM: number;
      notes: string[];
    };
    ok: boolean;
    notes: string[];
  };
  water: {
    annualRainfallMm: number;
    roofCatchmentM2: number;
    harvestLitersYear: number;
    recommendedTankLiters: number;
    tankInstalled: boolean;
    annualSavings: number;
  };
  zoning: {
    checks: {
      id: string;
      label: string;
      actual: number;
      limit: number;
      unit: string;
      pass: boolean;
    }[];
    passed: number;
    total: number;
    allPass: boolean;
  };
  cost: {
    currency: string;
    total: number;
    constructionTotal: number;
    builtAreaM2: number;
    ratePerM2: number;
    perM2: number;
    featuresCost: number;
    solarCost: number;
    softCost: number;
    budget: number;
    withinBudget: boolean;
    deltaFromBudget: number;
    breakdown: { label: string; amount: number; pct: number }[];
    materials: { name: string; qty: number; unit: string; cost: number }[];
  };
  scenarios: Scenario[];
}

// ------------------------- AI copilot ---------------------------------------

export interface UnderstoodItem {
  label: string;
  value: string;
}

export interface PromptResponse {
  reply: string;
  intent: string;
  understood: UnderstoodItem[];
  state: StudioData | null;
  simulation: Simulation | null;
  scenarios: Scenario[] | null;
  suggestions: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  intent?: string;
  understood?: UnderstoodItem[];
  suggestions?: string[];
  applied?: boolean;
  time: string;
}

export interface Toast {
  id: string;
  text: string;
  kind: 'success' | 'info' | 'warn' | 'error';
}

export type Mode = 'homes' | 'land' | 'plan' | 'studio' | 'interior' | 'simulate' | 'ai';

export type PlanTool = 'select' | 'draw-room';

export type LandTool = 'edit' | 'draw' | 'rectangle';

export type AvatarKind = 'boy' | 'girl';

export type Interior3DMode = 'overview' | 'walk';

export type InteriorWalls = 'cut' | 'full';

/** Input for the from-scratch home builder (Homes hub wizard). */
export interface NewHomeSpec {
  propertyName: string;
  homeName: string;
  plotWidth: number;
  plotDepth: number;
  soil: SoilKey;
  roadSide: Side;
  budget: number;
  footprintWidth: number;
  footprintDepth: number;
  floors: number;
  floorHeight: number;
  style: string;
  roof: 'flat' | 'gable';
  quality: 'economy' | 'standard' | 'premium';
  buildingType: string;
}

/** A locally saved home / property in “My Homes & Properties”. */
export interface PropertyRecord {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  state: StudioData;
}

export type Selection =
  | { kind: 'room'; id: string; floor: number }
  | { kind: 'feature'; id: string }
  | { kind: 'object'; id: string }
  | { kind: 'building' }
  | { kind: 'vertex'; index: number }
  | null;

export interface UIState {
  time: number; // hour of day 0..24
  month: number; // 1..12
  cutaway: boolean;
  labels: boolean;
  shadows: boolean;
  autoRotate: boolean;
  cameraPreset: string;
  cameraNonce: number;
  rightTab: 'inspect' | 'archai';
  dayNight: boolean; // animate time
  xray: boolean;
  houseChooser: boolean;
  interiorView: 'map' | '3d';
  interiorRoomId: string | null;
  /** Bumped whenever a room teleport / camera refocus is requested. */
  interiorRoomNonce: number;
  interior3dMode: Interior3DMode;
  interiorWalls: InteriorWalls;
  avatar: AvatarKind;
  showPaths: boolean;
}

export interface RoomCatalogItem {
  label: string;
  w: number;
  h: number;
  area: number;
  color: string;
  kind: 'residential' | 'commercial' | 'shared';
  icon: string;
}

export interface FeatureCatalogItem {
  label: string;
  w: number;
  h: number;
  /** Default vertical height in metres. */
  vertical: number;
  color: string;
  icon: string;
  cost: number;
}

export type AssetCategory = 'living' | 'bedroom' | 'kitchen' | 'bath' | 'office' | 'decor' | 'outdoor';

export interface AssetCatalogItem {
  label: string;
  category: AssetCategory;
  indoor: boolean;
  w: number;
  d: number;
  h: number;
  color: string;
  icon: string;
}

export interface TemplateItem {
  id: string;
  name: string;
  tagline: string;
  buildingType: string;
  bedrooms: number;
  bathrooms: number;
  floors: number;
  style: string;
  quality: 'economy' | 'standard' | 'premium';
  features: string[];
  accent: string;
  budgetHint: number;
}

export interface PlanConfig {
  templateId?: string | null;
  buildingType?: string;
  bedrooms?: number;
  bathrooms?: number;
  floors?: number;
  style?: string;
  quality?: string;
  features?: string[];
  seed?: number;
  name?: string | null;
}

export interface PlanResponse {
  state: StudioData;
  message: string;
  simulation: Simulation;
}

export interface ScenarioResponse {
  state: StudioData;
  simulation: Simulation;
  message: string;
  applied: boolean;
}
