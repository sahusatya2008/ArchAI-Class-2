// Central studio store: canonical design state, editing actions, history,
// simulation sync and the local ArchAI conversation.

import { create } from 'zustand';
import type {
  AvatarKind,
  ChatMessage,
  Design,
  Feature,
  Floor,
  Land,
  LandTool,
  Mode,
  NewHomeSpec,
  PlanConfig,
  PlanTool,
  PropertyRecord,
  Roof,
  Room,
  SceneObject,
  Selection,
  Simulation,
  StudioData,
  Toast,
  UIState,
} from '../types';
import { api } from '../lib/api';
import { clearCopilotPending, noteBackendResponse, runCopilot } from '../lib/copilot';
import { FURNISH_SETS } from '../lib/knowledge';
import {
  FEATURE_CATALOG,
  ROOM_CATALOG,
  STYLES,
  TEMPLATES,
} from '../data/catalog';
import { ASSET_CATALOG } from '../data/assets';
import {
  bbox,
  clamp,
  nowTime,
  pointInPolygon,
  polygonArea,
  polygonPerimeter,
  rectsOverlap,
  uid,
} from '../lib/format';
import {
  buildDefaultConfig,
  buildFallbackState,
  defaultLand,
  fallbackSimulation,
} from '../lib/fallback';
import { loadLocal, saveLocal } from '../lib/storage';
import {
  cloneStudioData,
  createBlankHomeState,
  loadActivePropertyId,
  loadProperties,
  makePropertyRecord,
  persistActivePropertyId,
  persistProperties,
} from '../lib/properties';

// Assets that sit against a wall (backed against the wall, rotated to match the wall side).
const WALL_BACKED_ASSETS = new Set([
  'sofa', 'sectional_sofa', 'tv_unit', 'bookshelf', 'sideboard', 'console_table', 'fireplace', 'display_cabinet',
  'bed', 'kids_bed', 'bunk_bed', 'nightstand', 'wardrobe', 'dresser', 'vanity',
  'fridge', 'stove', 'kitchen_cabinet', 'washer', 'bathtub', 'shower', 'toilet', 'basin',
  'desk', 'filing_cabinet', 'dining_bench', 'painting', 'mirror', 'towel_rail',
]);
// Flat / wall-mounted items that don't block floor furniture.
const FLAT_ASSETS = new Set(['rug', 'painting', 'mirror', 'towel_rail']);
// Items that look best near the middle of the room.
const CENTER_ASSETS = new Set(['rug', 'coffee_table', 'dining_table', 'kitchen_island', 'ottoman', 'pouf', 'bean_bag']);
// Companion items placed near their anchor piece.
const ANCHOR_ASSETS: Record<string, string[]> = {
  dining_chair: ['dining_table'],
  office_chair: ['desk'],
  bar_stool: ['kitchen_island'],
  desk_lamp: ['desk'],
  microwave: ['kitchen_cabinet', 'kitchen_island'],
  coffee_machine: ['kitchen_cabinet', 'kitchen_island'],
  nightstand: ['bed', 'kids_bed'],
  floor_lamp: ['sofa', 'armchair', 'recliner', 'sectional_sofa'],
};

/** Choose a free, sensible spot for an asset inside a room (wall-backed, centred, companion or free). */
function autoPlaceInRoom(
  room: Room,
  asset: string,
  rawW: number,
  rawD: number,
  existing: SceneObject[],
): { x: number; y: number; width: number; depth: number; rotation: number } {
  const margin = 0.08;
  const maxW = Math.max(0.15, room.width - margin * 2);
  const maxD = Math.max(0.15, room.height - margin * 2);
  const k = Math.min(1, maxW / rawW, maxD / rawD);
  const bw = Math.max(0.15, round2(rawW * k));
  const bd = Math.max(0.15, round2(rawD * k));
  const isRug = asset === 'rug';
  const isFlat = FLAT_ASSETS.has(asset);
  const isWall = WALL_BACKED_ASSETS.has(asset);
  const isCenter = CENTER_ASSETS.has(asset);
  const anchors = (ANCHOR_ASSETS[asset] ?? [])
    .map((a) => existing.find((o) => o.asset === a))
    .filter((o): o is SceneObject => Boolean(o));
  const obstacles = existing.filter((o) => {
    if (isRug) return o.asset === 'rug';
    if (isFlat) return FLAT_ASSETS.has(o.asset);
    return !FLAT_ASSETS.has(o.asset);
  });

  const orients: { w: number; d: number; rotation: number }[] = [{ w: bw, d: bd, rotation: 0 }];
  if (isWall && Math.abs(bw - bd) > 0.05) orients.push({ w: bd, d: bw, rotation: 90 });

  const roomCx = room.x + room.width / 2;
  const roomCy = room.y + room.height / 2;
  const step = 0.14;
  let best: { x: number; y: number; width: number; depth: number; rotation: number; score: number } | null = null;

  for (const o of orients) {
    const loX = room.x + margin;
    const hiX = Math.max(loX, room.x + room.width - o.w - margin);
    const loY = room.y + margin;
    const hiY = Math.max(loY, room.y + room.height - o.d - margin);
    const nx = Math.max(1, Math.ceil((hiX - loX) / step));
    const ny = Math.max(1, Math.ceil((hiY - loY) / step));
    for (let ix = 0; ix <= nx; ix++) {
      const cx = loX + (ix / nx) * (hiX - loX);
      for (let iy = 0; iy <= ny; iy++) {
        const cy = loY + (iy / ny) * (hiY - loY);
        let score = 0;
        for (const ob of obstacles) {
          const pad = isFlat ? 0 : 0.07;
          const ox = Math.min(cx + o.w + pad, ob.x + ob.width) - Math.max(cx - pad, ob.x);
          const oy = Math.min(cy + o.d + pad, ob.y + ob.depth) - Math.max(cy - pad, ob.y);
          if (ox > 0 && oy > 0) score += 60 + ox * oy * 400;
        }
        // Keep a little clear floor near the room centre (spawn point / circulation).
        if (!isRug) {
          const zone = 0.45;
          const zx = Math.min(cx + o.w, roomCx + zone) - Math.max(cx, roomCx - zone);
          const zy = Math.min(cy + o.d, roomCy + zone) - Math.max(cy, roomCy - zone);
          if (zx > 0 && zy > 0) score += zx * zy * 18;
        }
        const distL = cx - room.x;
        const distR = room.x + room.width - (cx + o.w);
        const distT = cy - room.y;
        const distB = room.y + room.height - (cy + o.d);
        const minWall = Math.min(distL, distR, distT, distB);
        if (isRug || isCenter) {
          score += Math.hypot(cx + o.w / 2 - roomCx, cy + o.d / 2 - roomCy) * 1.6;
        } else if (isWall) {
          score += minWall * 3.2;
          // prefer the orientation that runs along the nearest wall
          const horizontal = distT <= minWall + 0.05 && distB <= minWall + 0.05;
          const vertical = distL <= minWall + 0.05 && distR <= minWall + 0.05;
          if (o.rotation === 90 && horizontal) score += 0.8;
          if (o.rotation === 0 && vertical) score += 0.8;
        } else if (anchors.length) {
          const anchor = anchors[0];
          const ax = anchor.x + anchor.width / 2;
          const ay = anchor.y + anchor.depth / 2;
          score += Math.hypot(cx + o.w / 2 - ax, cy + o.d / 2 - ay) * 0.9 + minWall * 0.5;
        } else {
          score += minWall * 1.1;
        }
        if (!best || score < best.score) best = { x: cx, y: cy, width: o.w, depth: o.d, rotation: o.rotation, score };
      }
    }
  }
  const pick = best ?? { x: room.x + margin, y: room.y + margin, width: bw, depth: bd, rotation: 0 };
  const x = room.x + margin <= room.x + room.width - pick.width - margin
    ? clamp(pick.x, room.x + margin, room.x + room.width - pick.width - margin)
    : room.x + (room.width - pick.width) / 2;
  const y = room.y + margin <= room.y + room.height - pick.depth - margin
    ? clamp(pick.y, room.y + margin, room.y + room.height - pick.depth - margin)
    : room.y + (room.height - pick.depth) / 2;
  return { x: round2(x), y: round2(y), width: pick.width, depth: pick.depth, rotation: pick.rotation };
}

/** Furnish every room with its curated furniture set (used for curated showcase and template homes). */
function seedFurniture(get: () => StudioStore, cap = 120): number {
  let count = 0;
  const { state } = get();
  for (let fi = 0; fi < state.design.floors.length; fi++) {
    const floor = state.design.floors[fi];
    for (const room of floor.rooms) {
      const set = FURNISH_SETS[room.type];
      if (!set) continue;
      for (const key of set) {
        if (count >= cap) return count;
        if (!ASSET_CATALOG[key]) continue;
        const o = get().addObject(key, undefined, undefined, { floor: fi, roomId: room.id, quiet: true });
        if (o) count++;
      }
    }
  }
  return count;
}

const MAX_HISTORY = 60;
const AVATAR_KEY = 'archai-avatar';

export interface ApplyOptions {
  history?: boolean;
  simulate?: boolean;
  toast?: string;
  toastKind?: Toast['kind'];
  select?: Selection;
}

export interface StudioStore {
  // data
  state: StudioData;
  simulation: Simulation | null;
  ready: boolean;
  engineOnline: boolean;
  planBusy: boolean;
  simLoading: boolean;
  scenarioBusy: string | null;
  lastMessage: string | null;

  // history
  past: StudioData[];
  future: StudioData[];
  gestureBase: StudioData | null;

  // editor
  mode: Mode;
  landTool: LandTool;
  planTool: PlanTool;
  activeFloor: number;
  selection: Selection;
  ui: UIState;

  // saved homes / properties (local)
  properties: PropertyRecord[];
  activePropertyId: string | null;

  // ai
  messages: ChatMessage[];
  aiBusy: boolean;

  // toasts
  toasts: Toast[];

  // lifecycle
  boot: () => Promise<void>;
  setMode: (mode: Mode) => void;
  setLandTool: (tool: LandTool) => void;
  setPlanTool: (tool: PlanTool) => void;
  setActiveFloor: (floor: number) => void;
  select: (sel: Selection) => void;
  setUI: (patch: Partial<UIState>) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  dismissToast: (id: string) => void;

  // state mutation
  applyState: (next: StudioData, opts?: ApplyOptions) => void;
  beginGesture: () => void;
  endGesture: () => void;
  undo: () => void;
  redo: () => void;

  // land
  updateLand: (patch: Partial<Land>, opts?: { history?: boolean; simulate?: boolean }) => void;
  updateLandPoints: (points: { x: number; y: number }[], opts?: { history?: boolean; simulate?: boolean }) => void;
  resetLand: () => void;

  // generation
  regenerate: (overrides?: PlanConfig, opts?: { toast?: string }) => Promise<void>;
  applyTemplate: (templateId: string) => Promise<void>;
  shuffleLayout: () => Promise<void>;
  resetShowcase: () => Promise<void>;

  // rooms
  addRoom: (type: string, x?: number, y?: number, width?: number, height?: number) => Room | null;
  updateRoom: (floor: number, id: string, patch: Partial<Room>, opts?: { history?: boolean }) => void;
  removeRoom: (floor: number, id: string) => void;
  duplicateRoom: (floor: number, id: string) => void;

  // features
  addFeature: (type: string, x?: number, y?: number) => Feature | null;
  updateFeature: (id: string, patch: Partial<Feature>, opts?: { history?: boolean }) => void;
  removeFeature: (id: string) => void;

  // placed assets (3D objects)
  addObject: (asset: string, x?: number, y?: number, opts?: { floor?: number | null; roomId?: string; quiet?: boolean }) => SceneObject | null;
  updateObject: (id: string, patch: Partial<SceneObject>, opts?: { history?: boolean }) => void;
  removeObject: (id: string) => void;
  duplicateObject: (id: string) => void;

  // building editing
  updateFootprint: (patch: Partial<{ x: number; y: number; width: number; height: number }>, opts?: { history?: boolean }) => void;
  setFloorHeight: (floorIdx: number, height: number, opts?: { history?: boolean }) => void;
  updateRoof: (patch: Partial<Roof>, opts?: { history?: boolean }) => void;
  updateStyle: (style: string) => void;

  // interior workspaces
  openInterior: (view: 'map' | '3d', roomId?: string) => void;
  enterRoom: (roomId: string, floor?: number) => void;
  setInteriorView: (view: 'map' | '3d') => void;

  // homes & properties
  saveProperty: (name?: string) => void;
  openProperty: (id: string) => void;
  deleteProperty: (id: string) => void;
  duplicateProperty: (id: string) => PropertyRecord | null;
  createHomeFromScratch: (spec: NewHomeSpec) => PropertyRecord | null;
  createHomeFromTemplate: (templateId: string) => Promise<void>;

  // simulation & scenarios
  runSimulation: () => Promise<void>;
  applyScenario: (action: string) => Promise<void>;
  toggleSolar: () => Promise<void>;

  // ai
  sendPrompt: (prompt: string) => Promise<void>;
  resetChat: () => void;

  // import
  importState: (data: StudioData) => void;
}

let simTimer: number | null = null;
let simRequestSeq = 0;

function scheduleSim(get: () => StudioStore, delay = 320): void {
  if (simTimer !== null) window.clearTimeout(simTimer);
  simTimer = window.setTimeout(() => {
    simTimer = null;
    void get().runSimulation();
  }, delay);
}

export function designToConfig(design: Design): PlanConfig {
  const features = design.features.map((f) => f.type);
  if (design.roof.solar) features.push('solar');
  return {
    templateId: design.templateId,
    buildingType: design.buildingType,
    bedrooms: design.bedrooms,
    bathrooms: design.bathrooms,
    floors: design.floors.length,
    style: design.style,
    quality: design.quality,
    features,
    name: design.name,
  };
}

function normalizeLandPatch(land: Land, patch: Partial<Land>): Land {
  const next: Land = { ...land, ...patch };
  if (patch.points) next.points = patch.points.map((p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }));
  if (next.points.length >= 3) {
    next.area = Math.round(polygonArea(next.points) * 100) / 100;
    next.perimeter = Math.round(polygonPerimeter(next.points) * 100) / 100;
    const b = bbox(next.points);
    next.width = Math.round((b.x1 - b.x0) * 100) / 100;
    next.height = Math.round((b.y1 - b.y0) * 100) / 100;
  }
  next.maxFloors = Math.max(1, Math.round(next.maxFloors));
  next.maxCoverage = clamp(next.maxCoverage, 0.1, 0.95);
  next.far = clamp(next.far, 0.2, 10);
  next.setback = clamp(next.setback, 0, 15);
  next.maxHeight = clamp(next.maxHeight, 3, 80);
  next.latitude = clamp(next.latitude, -66, 66);
  next.slope = clamp(next.slope, 0, 45);
  next.rainfallMm = clamp(next.rainfallMm, 50, 5000);
  next.budget = Math.max(1000, next.budget);
  return next;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

function normalizeFeature(f: Feature): Feature {
  const def = FEATURE_CATALOG[f.type]?.vertical ?? 1;
  const raw = Number(f.vertical);
  return { ...f, vertical: clamp(Number.isFinite(raw) && raw > 0 ? raw : def, 0.02, 40) };
}

function normalizeObject(raw: Partial<SceneObject>, design: Design, land: Land): SceneObject | null {
  if (!raw || typeof raw.asset !== 'string' || !ASSET_CATALOG[raw.asset]) return null;
  const spec = ASSET_CATALOG[raw.asset];
  const fp = design.footprint;
  const b = bbox(land.points);
  const rawFloor = raw.floor;
  const floor: number | null =
    rawFloor === null || rawFloor === undefined
      ? spec.indoor && rawFloor === undefined
        ? 0
        : null
      : clamp(Math.round(Number(rawFloor) || 0), 0, Math.max(0, design.floors.length - 1));
  const maxW = Math.max(0.2, floor !== null ? fp.width : b.x1 - b.x0);
  const maxD = Math.max(0.2, floor !== null ? fp.height : b.y1 - b.y0);
  const width = clamp(Number(raw.width) || spec.w, 0.15, maxW);
  const depth = clamp(Number(raw.depth) || spec.d, 0.15, maxD);
  const height = clamp(Number(raw.height) || spec.h, 0.03, 30);
  let x = Number.isFinite(Number(raw.x)) ? Number(raw.x) : fp.x + fp.width / 2 - width / 2;
  let y = Number.isFinite(Number(raw.y)) ? Number(raw.y) : fp.y + fp.height / 2 - depth / 2;
  if (floor !== null) {
    x = clamp(x, fp.x, fp.x + fp.width - width);
    y = clamp(y, fp.y, fp.y + fp.height - depth);
  } else {
    x = clamp(x, b.x0, b.x1 - width);
    y = clamp(y, b.y0, b.y1 - depth);
  }
  const rot = Number(raw.rotation);
  const color = typeof raw.color === 'string' && raw.color ? raw.color : undefined;
  const name = typeof raw.name === 'string' && raw.name ? raw.name : undefined;
  return {
    id: raw.id || uid('o'),
    asset: raw.asset,
    ...(name ? { name } : {}),
    x: round2(x),
    y: round2(y),
    width: round2(width),
    depth: round2(depth),
    height: round2(height),
    rotation: Number.isFinite(rot) ? ((rot % 360) + 360) % 360 : 0,
    ...(color ? { color } : {}),
    floor,
  };
}

function normalizeStudioData(data: StudioData, fallbackObjects: SceneObject[] = []): StudioData {
  const design = data.design as Design & { objects?: SceneObject[] };
  const baseDesign: Design = {
    ...design,
    features: (design.features ?? []).map(normalizeFeature),
    objects: [],
    roof: {
      type: design.roof?.type === 'gable' ? 'gable' : 'flat',
      solar: Boolean(design.roof?.solar),
      pitch: Number.isFinite(Number(design.roof?.pitch)) ? Number(design.roof.pitch) : 30,
      overhang: Number.isFinite(Number(design.roof?.overhang)) ? Number(design.roof.overhang) : 0.45,
    },
  };
  const incoming = Array.isArray(design.objects) ? design.objects : fallbackObjects;
  const objects = incoming
    .map((o) => normalizeObject(o, baseDesign, data.land))
    .filter((o): o is SceneObject => Boolean(o));
  return { ...data, version: data.version ?? 1, design: { ...baseDesign, objects } };
}

function firstRoomId(floor: Floor | undefined): string | null {
  if (!floor || floor.rooms.length === 0) return null;
  const preferred =
    floor.rooms.find((r) => r.type === 'living') ??
    floor.rooms.find((r) => !['balcony', 'stairs', 'garage'].includes(r.type)) ??
    floor.rooms[0];
  return preferred.id;
}

function findRoom(design: Design, id: string | null | undefined): { floor: Floor; room: Room } | null {
  if (!id) return null;
  for (const floor of design.floors) {
    const room = floor.rooms.find((r) => r.id === id);
    if (room) return { floor, room };
  }
  return null;
}

function roomAtPoint(floor: Floor, x: number, y: number): Room | null {
  return floor.rooms.find((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) ?? null;
}

function readInitialAvatar(): AvatarKind {
  try {
    const a = window.localStorage.getItem(AVATAR_KEY);
    if (a === 'boy' || a === 'girl') return a;
  } catch {
    // storage may be unavailable
  }
  return 'boy';
}

const initialUI: UIState = {
  time: 10.5,
  month: 6,
  cutaway: false,
  labels: true,
  shadows: true,
  autoRotate: false,
  cameraPreset: 'hero',
  cameraNonce: 0,
  rightTab: 'inspect',
  dayNight: false,
  xray: false,
  houseChooser: false,
  interiorView: '3d',
  interiorRoomId: null,
  interiorRoomNonce: 0,
  interior3dMode: 'overview',
  interiorWalls: 'cut',
  avatar: readInitialAvatar(),
  showPaths: true,
};

const initialFallback = buildFallbackState();

const MODE_KEY = 'archai-studio-mode';
const MODE_IDS: Mode[] = ['homes', 'land', 'plan', 'studio', 'interior', 'simulate', 'ai'];

function persistMode(mode: Mode): void {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    // ignore storage failures
  }
}

function readInitialMode(): Mode {
  try {
    const m = window.localStorage.getItem(MODE_KEY);
    if (m && (MODE_IDS as string[]).includes(m)) return m as Mode;
  } catch {
    // storage may be unavailable in private contexts
  }
  return 'studio';
}

export const useStudio = create<StudioStore>()((set, get) => ({
  state: initialFallback,
  simulation: fallbackSimulation(initialFallback),
  ready: false,
  engineOnline: false,
  planBusy: false,
  simLoading: false,
  scenarioBusy: null,
  lastMessage: null,

  past: [],
  future: [],
  gestureBase: null,

  mode: readInitialMode(),
  landTool: 'edit',
  planTool: 'select',
  activeFloor: 0,
  selection: null,
  ui: initialUI,

  properties: [],
  activePropertyId: null,

  messages: [],
  aiBusy: false,

  toasts: [],

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------
  boot: async () => {
    const startLand = defaultLand();
    let nextState: StudioData | null = null;
    let nextSim: Simulation | null = null;
    let online = false;
    let message: string | null = null;
    let freshShowcase = false;
    try {
      // 1) Try to restore the local draft through the live engine.
      const savedRaw = loadLocal();
      if (savedRaw) {
        const saved = normalizeStudioData(savedRaw);
        try {
          const sim = await api.simulate(saved);
          nextState = saved;
          nextSim = sim.simulation;
          online = true;
        } catch {
          // fall through to fresh plan
        }
      }
      // 2) Fresh showcase generated by the local engine.
      if (!nextState) {
        const res = await api.plan(
          {
            name: 'My Site',
            points: startLand.points,
            soil: 'sand',
            roadSide: 'south',
            orientation: 'south',
            latitude: 28.6,
            budget: 300000,
            setback: 3,
            maxCoverage: 0.55,
            maxFloors: 3,
            maxHeight: 12,
            far: 1.8,
          },
          buildDefaultConfig(),
        );
        const normalized = normalizeStudioData(res.state);
        saveLocal(normalized);
        nextState = normalized;
        nextSim = res.simulation;
        online = true;
        message = res.message;
        freshShowcase = true;
      }
    } catch {
      // 3) Offline fallback so the studio still works.
      nextState = initialFallback;
      nextSim = fallbackSimulation(initialFallback);
      online = false;
      message = 'Local engine offline — showing an offline draft.';
    }

    // Saved homes: seed from the booted draft only on the very first run.
    const bootState = nextState;
    let props = loadProperties();
    let activeId = loadActivePropertyId();
    if (props === null) {
      const rec = makePropertyRecord(bootState.design.name || bootState.land.name || 'My Home', bootState);
      props = [rec];
      activeId = rec.id;
      persistProperties(props);
      persistActivePropertyId(activeId);
    } else if (props.length === 0) {
      activeId = null;
      persistActivePropertyId(null);
    } else if (!activeId || !props.some((p) => p.id === activeId)) {
      activeId = props[0].id;
      persistActivePropertyId(activeId);
    }

    set({
      state: bootState,
      simulation: nextSim,
      engineOnline: online,
      ready: true,
      lastMessage: message,
      activeFloor: 0,
      properties: props,
      activePropertyId: activeId,
    });
    if (freshShowcase) {
      seedFurniture(get as () => StudioStore);
      saveLocal(get().state);
      if (activeId) {
        const seeded = cloneStudioData(get().state);
        const updated = get().properties.map((p) => (p.id === activeId ? { ...p, state: seeded } : p));
        persistProperties(updated);
        set({ properties: updated });
      }
    }
  },

  setMode: (mode) => {
    if (mode === 'interior') {
      get().openInterior(get().ui.interiorView);
      return;
    }
    const prev = get().mode;
    set({ mode, ui: { ...get().ui, houseChooser: false } });
    persistMode(mode);
    if (mode === 'land') set({ selection: null });
    if (mode === 'studio' || mode === 'simulate') {
      const { ui } = get();
      if (mode === 'simulate' && prev !== 'simulate') set({ ui: { ...ui, rightTab: 'inspect' } });
    }
  },
  setLandTool: (landTool) => set({ landTool, selection: null }),
  setPlanTool: (planTool) => set({ planTool, selection: planTool === 'draw-room' ? null : get().selection }),
  setActiveFloor: (floor) => {
    const { state, selection, mode, ui } = get();
    const maxFloor = Math.max(0, state.design.floors.length - 1);
    const activeFloor = clamp(floor, 0, maxFloor);
    let nextSel = selection;
    if (selection && selection.kind === 'room' && selection.floor !== activeFloor) nextSel = null;
    let nextUi = ui;
    if (mode === 'interior') {
      const f = state.design.floors[activeFloor];
      if (!f?.rooms.some((r) => r.id === ui.interiorRoomId)) {
        nextUi = { ...ui, interiorRoomId: firstRoomId(f), interiorRoomNonce: ui.interiorRoomNonce + 1 };
      }
    }
    set({ activeFloor, selection: nextSel, ui: nextUi });
  },
  select: (selection) => set({ selection }),
  setUI: (patch) => {
    set({ ui: { ...get().ui, ...patch } });
    if (patch.avatar) {
      try {
        window.localStorage.setItem(AVATAR_KEY, patch.avatar);
      } catch {
        // ignore storage failures
      }
    }
  },
  toast: (text, kind = 'info') => {
    const id = uid('t');
    set({ toasts: [...get().toasts.slice(-3), { id, text, kind }] });
    window.setTimeout(() => {
      set({ toasts: get().toasts.filter((t) => t.id !== id) });
    }, 4600);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

  // -------------------------------------------------------------------------
  // State mutation & history
  // -------------------------------------------------------------------------
  applyState: (next, opts = {}) => {
    const { history = true, simulate = true, toast: toastText, toastKind, select } = opts;
    const cur = get().state;
    // Generated states from the local engine omit user-placed objects, so
    // preserve existing objects unless the incoming state explicitly has them.
    const normalized = normalizeStudioData(next, cur.design.objects);
    const past = history ? [...get().past.slice(-(MAX_HISTORY - 1)), cur] : get().past;
    const future = history ? [] : get().future;
    const maxFloor = Math.max(0, normalized.design.floors.length - 1);
    const activeFloor = Math.min(get().activeFloor, maxFloor);
    let nextSel = select !== undefined ? select : get().selection;
    if (nextSel && nextSel.kind === 'room') {
      const roomId = nextSel.id;
      const fl = normalized.design.floors[nextSel.floor];
      if (!fl?.rooms.some((r) => r.id === roomId)) nextSel = null;
    }
    if (nextSel && (nextSel.kind === 'object' || nextSel.kind === 'feature')) {
      const selId = nextSel.id;
      const exists = nextSel.kind === 'object'
        ? normalized.design.objects.some((o) => o.id === selId)
        : normalized.design.features.some((f) => f.id === selId);
      if (!exists) nextSel = null;
    }
    set({
      state: normalized,
      past,
      future,
      activeFloor,
      ...(nextSel !== get().selection ? { selection: nextSel } : {}),
    });
    saveLocal(normalized);
    if (toastText) get().toast(toastText, toastKind ?? 'success');
    if (simulate) {
      // local estimate immediately, real simulation shortly after
      const est = fallbackSimulation(normalized);
      set({ simulation: est, simLoading: true });
      scheduleSim(get as () => StudioStore);
    }
  },

  beginGesture: () => {
    if (get().gestureBase === null) set({ gestureBase: get().state });
  },
  endGesture: () => {
    const base = get().gestureBase;
    if (!base) return;
    const cur = get().state;
    set({ gestureBase: null });
    if (base !== cur) {
      set({
        past: [...get().past.slice(-(MAX_HISTORY - 1)), base],
        future: [],
      });
      saveLocal(cur);
      if (simTimer !== null) window.clearTimeout(simTimer);
      scheduleSim(get as () => StudioStore, 120);
    }
  },
  undo: () => {
    const { past, state, future } = get();
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    set({
      state: prev,
      past: past.slice(0, -1),
      future: [state, ...future].slice(0, MAX_HISTORY),
      activeFloor: Math.min(get().activeFloor, Math.max(0, prev.design.floors.length - 1)),
      selection: null,
      simLoading: true,
    });
    saveLocal(prev);
    set({ simulation: fallbackSimulation(prev) });
    scheduleSim(get as () => StudioStore, 60);
  },
  redo: () => {
    const { past, state, future } = get();
    if (future.length === 0) return;
    const next = future[0];
    set({
      state: next,
      past: [...past, state].slice(-MAX_HISTORY),
      future: future.slice(1),
      activeFloor: Math.min(get().activeFloor, Math.max(0, next.design.floors.length - 1)),
      selection: null,
      simLoading: true,
    });
    saveLocal(next);
    set({ simulation: fallbackSimulation(next) });
    scheduleSim(get as () => StudioStore, 60);
  },

  // -------------------------------------------------------------------------
  // Land
  // -------------------------------------------------------------------------
  updateLand: (patch, opts = {}) => {
    const { state } = get();
    const land = normalizeLandPatch(state.land, patch);
    get().applyState({ ...state, land }, { history: opts.history ?? true, simulate: opts.simulate ?? true });
  },
  updateLandPoints: (points, opts = {}) => {
    const { state } = get();
    const land = normalizeLandPatch(state.land, { points });
    get().applyState({ ...state, land }, { history: opts.history ?? true, simulate: opts.simulate ?? true });
  },
  resetLand: () => {
    const { state } = get();
    const land = normalizeLandPatch(defaultLand(), { name: state.land.name });
    // preserve site parameters the user configured
    land.soil = state.land.soil;
    land.roadSide = state.land.roadSide;
    land.orientation = state.land.orientation;
    land.latitude = state.land.latitude;
    land.budget = state.land.budget;
    get().applyState({ ...state, land }, { toast: 'Plot reset to a 30 × 20 m rectangle.', toastKind: 'info' });
    set({ selection: null });
  },

  // -------------------------------------------------------------------------
  // Generation
  // -------------------------------------------------------------------------
  regenerate: async (overrides, opts) => {
    const { state } = get();
    set({ planBusy: true });
    try {
      const config: PlanConfig = { ...designToConfig(state.design), ...(overrides ?? {}) };
      // when a template is explicitly applied, let the backend fill defaults from it
      const payloadConfig: PlanConfig = overrides?.templateId ? { ...overrides } : config;
      const res = await api.plan(state.land, payloadConfig);
      set({
        planBusy: false,
        engineOnline: true,
        simulation: res.simulation,
        lastMessage: res.message,
        selection: null,
        activeFloor: 0,
      });
      get().applyState(res.state, { history: true, simulate: false, toast: opts?.toast, toastKind: 'success' });
    } catch (err) {
      set({ planBusy: false });
      const msg = err instanceof Error ? err.message : 'Plan generation failed.';
      get().toast(msg, 'error');
      if (msg.includes('Cannot reach')) set({ engineOnline: false });
    }
  },
  applyTemplate: async (templateId) => {
    const cur = get().state;
    get().applyState({ ...cur, design: { ...cur.design, objects: [] } }, { history: false, simulate: false, select: null });
    await get().regenerate({ templateId }, { toast: 'Template applied to your plot.' });
    seedFurniture(get as () => StudioStore);
  },
  shuffleLayout: async () => {
    const { state } = get();
    const cfg = designToConfig(state.design);
    cfg.seed = Math.floor(Math.random() * 1_000_000) + 1;
    get().applyState({ ...state, design: { ...state.design, objects: [] } }, { history: false, simulate: false, select: null });
    await get().regenerate(cfg, { toast: 'Alternative layout generated.' });
    seedFurniture(get as () => StudioStore);
  },
  resetShowcase: async () => {
    const land = defaultLand();
    land.budget = 300000;
    const cur = get().state;
    get().applyState({ ...cur, land, design: { ...cur.design, objects: [] } }, { history: false, simulate: false, select: null });
    await get().regenerate({ templateId: 'modern-villa' }, { toast: 'Showcase villa restored.' });
    seedFurniture(get as () => StudioStore, 140);
    set({ activeFloor: 0, selection: null });
  },

  // -------------------------------------------------------------------------
  // Rooms
  // -------------------------------------------------------------------------
  addRoom: (type, x, y, width, height) => {
    const { state, activeFloor } = get();
    const spec = ROOM_CATALOG[type];
    if (!spec) return null;
    const floor = state.design.floors[activeFloor];
    if (!floor) return null;
    const fp = state.design.footprint;
    const w = clamp(width ?? spec.w, 1.2, fp.width);
    const h = clamp(height ?? spec.h, 1.2, fp.height);
    let rx = x ?? fp.x + fp.width / 2 - w / 2 + ((floor.rooms.length % 5) - 2) * 0.55;
    let ry = y ?? fp.y + fp.height / 2 - h / 2 + ((floor.rooms.length % 4) - 1.5) * 0.45;
    rx = clamp(rx, fp.x, fp.x + fp.width - w);
    ry = clamp(ry, fp.y, fp.y + fp.height - h);

    const existing = floor.rooms;
    // find an overlap-free slot near the requested position if possible
    if (x === undefined && y === undefined) {
      let placed = false;
      for (let ring = 0; ring < 6 && !placed; ring++) {
        const offsets = ring === 0 ? [[0, 0]] : [
          [ring * 0.8, 0], [-ring * 0.8, 0], [0, ring * 0.8], [0, -ring * 0.8],
          [ring * 0.6, ring * 0.6], [-ring * 0.6, ring * 0.6], [ring * 0.6, -ring * 0.6], [-ring * 0.6, -ring * 0.6],
        ];
        for (const [ox, oy] of offsets) {
          const cx = clamp(rx + ox, fp.x, fp.x + fp.width - w);
          const cy = clamp(ry + oy, fp.y, fp.y + fp.height - h);
          const candidate = { x: cx, y: cy, width: w, height: h };
          if (!existing.some((r) => rectsOverlap(r, candidate, 0.08))) {
            rx = cx;
            ry = cy;
            placed = true;
            break;
          }
        }
      }
    }

    const sameTypeAll = state.design.floors.reduce((n, f) => n + f.rooms.filter((r) => r.type === type).length, 0);
    const baseName = spec.label.split(' / ')[0];
    const name = sameTypeAll === 0 && !['hall', 'stairs', 'balcony', 'storage', 'laundry'].includes(type) ? baseName : `${baseName} ${sameTypeAll + 1}`;
    const room: Room = {
      id: uid('r'),
      type,
      name,
      x: Math.round(rx * 100) / 100,
      y: Math.round(ry * 100) / 100,
      width: Math.round(w * 100) / 100,
      height: Math.round(h * 100) / 100,
    };
    const next: StudioData = {
      ...state,
      design: {
        ...state.design,
        floors: state.design.floors.map((f, i) => (i === activeFloor ? { ...f, rooms: [...f.rooms, room] } : f)),
      },
    };
    get().applyState(next, { select: { kind: 'room', id: room.id, floor: activeFloor }, toast: `${name} added to ${floor.name}.` });
    return room;
  },
  updateRoom: (floorIdx, id, patch, opts = {}) => {
    const { state } = get();
    const fp = state.design.footprint;
    const floors = state.design.floors.map((f, i) => {
      if (i !== floorIdx) return f;
      return {
        ...f,
        rooms: f.rooms.map((r) => {
          if (r.id !== id) return r;
          const merged = { ...r, ...patch };
          merged.width = clamp(merged.width, 0.8, fp.width);
          merged.height = clamp(merged.height, 0.8, fp.height);
          merged.x = clamp(merged.x, fp.x, fp.x + fp.width - merged.width);
          merged.y = clamp(merged.y, fp.y, fp.y + fp.height - merged.height);
          merged.x = Math.round(merged.x * 100) / 100;
          merged.y = Math.round(merged.y * 100) / 100;
          merged.width = Math.round(merged.width * 100) / 100;
          merged.height = Math.round(merged.height * 100) / 100;
          return merged;
        }),
      };
    });
    get().applyState({ ...state, design: { ...state.design, floors } }, { history: opts.history ?? true, simulate: true });
  },
  removeRoom: (floorIdx, id) => {
    const { state } = get();
    let removedName = '';
    const floors = state.design.floors.map((f, i) => {
      if (i !== floorIdx) return f;
      const target = f.rooms.find((r) => r.id === id);
      removedName = target?.name ?? '';
      return { ...f, rooms: f.rooms.filter((r) => r.id !== id) };
    });
    const sel = get().selection;
    const clearSel = sel && sel.kind === 'room' && sel.id === id;
    get().applyState(
      { ...state, design: { ...state.design, floors } },
      { select: clearSel ? null : undefined, toast: removedName ? `${removedName} removed.` : undefined, toastKind: 'info' },
    );
  },
  duplicateRoom: (floorIdx, id) => {
    const { state } = get();
    const floor = state.design.floors[floorIdx];
    const src = floor?.rooms.find((r) => r.id === id);
    if (!src) return;
    const fp = state.design.footprint;
    const w = src.width;
    const h = src.height;
    const nx = clamp(src.x + 0.6, fp.x, fp.x + fp.width - w);
    const ny = clamp(src.y + 0.6, fp.y, fp.y + fp.height - h);
    const copy: Room = { ...src, id: uid('r'), name: `${src.name} copy`, x: Math.round(nx * 100) / 100, y: Math.round(ny * 100) / 100 };
    const floors = state.design.floors.map((f, i) => (i === floorIdx ? { ...f, rooms: [...f.rooms, copy] } : f));
    get().applyState({ ...state, design: { ...state.design, floors } }, { select: { kind: 'room', id: copy.id, floor: floorIdx }, toast: 'Room duplicated.' });
  },

  // -------------------------------------------------------------------------
  // Features
  // -------------------------------------------------------------------------
  addFeature: (type, x, y) => {
    const { state } = get();
    const spec = FEATURE_CATALOG[type];
    if (!spec) return null;
    if (state.design.features.some((f) => f.type === type)) {
      get().toast(`${spec.label} is already on the site plan.`, 'warn');
      return null;
    }
    const land = state.land;
    const b = bbox(land.points);
    const fp = state.design.footprint;
    const w = spec.w;
    const h = spec.h;
    let placed: { x: number; y: number } | null = null;
    if (x !== undefined && y !== undefined) {
      placed = { x: clamp(x, b.x0 + 0.2, b.x1 - w - 0.2), y: clamp(y, b.y0 + 0.2, b.y1 - h - 0.2) };
    } else {
      // grid search for a spot inside the plot that avoids building and features
      const step = Math.max(0.5, Math.min(1.0, Math.min(b.x1 - b.x0, b.y1 - b.y0) / 28));
      let best: { x: number; y: number; score: number } | null = null;
      for (let gy = b.y0 + 0.4; gy <= b.y1 - h - 0.4; gy += step) {
        for (let gx = b.x0 + 0.4; gx <= b.x1 - w - 0.4; gx += step) {
          const corners = [
            [gx, gy], [gx + w, gy], [gx, gy + h], [gx + w, gy + h],
          ];
          if (!corners.every(([cx, cy]) => pointInPolygon(cx, cy, land.points))) continue;
          const rect = { x: gx, y: gy, width: w, height: h };
          if (rectsOverlap(rect, fp, 1.0)) continue;
          if (state.design.features.some((f) => rectsOverlap(rect, f, 0.5))) continue;
          const cx = gx + w / 2;
          const cy = gy + h / 2;
          const dist = Math.hypot(cx - (fp.x + fp.width / 2), cy - (fp.y + fp.height / 2));
          const score = -dist;
          if (!best || score > best.score) best = { x: gx, y: gy, score };
        }
      }
      if (best) placed = { x: best.x, y: best.y };
    }
    if (!placed) {
      get().toast(`No open space for ${spec.label.toLowerCase()} on this plot.`, 'warn');
      return null;
    }
    const feature: Feature = {
      id: uid('f'),
      type,
      x: Math.round(placed.x * 100) / 100,
      y: Math.round(placed.y * 100) / 100,
      width: w,
      height: h,
      vertical: spec.vertical,
    };
    get().applyState(
      { ...state, design: { ...state.design, features: [...state.design.features, feature] } },
      { select: { kind: 'feature', id: feature.id }, toast: `${spec.label} placed on the site plan.` },
    );
    return feature;
  },
  updateFeature: (id, patch, opts = {}) => {
    const { state } = get();
    const b = bbox(state.land.points);
    const features = state.design.features.map((f) => {
      if (f.id !== id) return f;
      const merged = { ...f, ...patch };
      merged.width = clamp(merged.width, 0.5, 500);
      merged.height = clamp(merged.height, 0.5, 500);
      const defVertical = FEATURE_CATALOG[merged.type]?.vertical ?? 1;
      const rawV = Number(merged.vertical);
      merged.vertical = clamp(Number.isFinite(rawV) && rawV > 0 ? rawV : defVertical, 0.02, 40);
      merged.x = clamp(merged.x, b.x0 - 1, b.x1 - merged.width + 1);
      merged.y = clamp(merged.y, b.y0 - 1, b.y1 - merged.height + 1);
      merged.x = Math.round(merged.x * 100) / 100;
      merged.y = Math.round(merged.y * 100) / 100;
      merged.width = Math.round(merged.width * 100) / 100;
      merged.height = Math.round(merged.height * 100) / 100;
      merged.vertical = Math.round(merged.vertical * 100) / 100;
      return merged;
    });
    get().applyState({ ...state, design: { ...state.design, features } }, { history: opts.history ?? true, simulate: true });
  },
  removeFeature: (id) => {
    const { state } = get();
    const target = state.design.features.find((f) => f.id === id);
    const sel = get().selection;
    const clearSel = sel && sel.kind === 'feature' && sel.id === id;
    get().applyState(
      { ...state, design: { ...state.design, features: state.design.features.filter((f) => f.id !== id) } },
      {
        select: clearSel ? null : undefined,
        toast: target ? `${FEATURE_CATALOG[target.type]?.label ?? target.type} removed.` : undefined,
        toastKind: 'info',
      },
    );
  },

  // -------------------------------------------------------------------------
  // Placed assets (3D objects)
  // -------------------------------------------------------------------------
  addObject: (asset, x, y, opts = {}) => {
    const { state, activeFloor, mode, ui } = get();
    const quiet = Boolean(opts.quiet);
    const spec = ASSET_CATALOG[asset];
    if (!spec) return null;
    const { design, land } = state;
    const floors = design.floors;
    const fp = design.footprint;
    const b = bbox(land.points);
    const hasXY = x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y);
    const defaultFloor = spec.indoor ? clamp(activeFloor, 0, Math.max(0, floors.length - 1)) : null;
    let floor: number | null = opts.floor !== undefined ? opts.floor : defaultFloor;
    if (floor !== null) floor = clamp(Math.round(floor), 0, Math.max(0, floors.length - 1));
    let width = clamp(spec.w, 0.15, 60);
    let depth = clamp(spec.d, 0.15, 60);
    let height = Math.max(0.03, spec.h);
    let px: number | undefined;
    let py: number | undefined;
    let rotation = 0;

    if (floor !== null) {
      const fl = floors[floor];
      let room: Room | null = null;
      if (fl) {
        if (opts.roomId) room = fl.rooms.find((r) => r.id === opts.roomId) ?? null;
        if (!room && hasXY) {
          room = roomAtPoint(fl, x! + width / 2, y! + depth / 2);
          if (!room) {
            let bestDist = Infinity;
            for (const r of fl.rooms) {
              const d = Math.hypot(x! + width / 2 - (r.x + r.width / 2), y! + depth / 2 - (r.y + r.height / 2));
              if (d < bestDist) {
                bestDist = d;
                room = r;
              }
            }
          }
        }
        if (!room) {
          const focusId = mode === 'interior' ? ui.interiorRoomId : null;
          room = fl.rooms.find((r) => r.id === focusId) ?? null;
        }
        if (!room && fl.rooms.length > 0) {
          room = [...fl.rooms].sort((a, c) => c.width * c.height - a.width * a.height)[0];
        }
      }
      if (room) {
        const maxW = Math.max(0.15, room.width - 0.24);
        const maxD = Math.max(0.15, room.height - 0.24);
        const k = Math.min(1, maxW / width, maxD / depth);
        width = round2(Math.max(0.15, width * k));
        depth = round2(Math.max(0.15, depth * k));
        const loX = room.x + 0.08;
        const hiX = Math.max(loX, room.x + room.width - width - 0.08);
        const loY = room.y + 0.08;
        const hiY = Math.max(loY, room.y + room.height - depth - 0.08);
        if (hasXY) {
          px = clamp(x!, loX, hiX);
          py = clamp(y!, loY, hiY);
        } else {
          const placed = autoPlaceInRoom(room, asset, width, depth, design.objects.filter((o) => o.floor === floor));
          width = placed.width;
          depth = placed.depth;
          rotation = placed.rotation;
          px = placed.x;
          py = placed.y;
        }
      } else {
        const maxW = Math.max(0.2, fp.width - 0.3);
        const maxD = Math.max(0.2, fp.height - 0.3);
        const k = Math.min(1, maxW / width, maxD / depth);
        width = round2(Math.max(0.15, width * k));
        depth = round2(Math.max(0.15, depth * k));
        const loX = fp.x + 0.1;
        const hiX = Math.max(loX, fp.x + fp.width - width - 0.1);
        const loY = fp.y + 0.1;
        const hiY = Math.max(loY, fp.y + fp.height - depth - 0.1);
        px = hasXY ? clamp(x!, loX, hiX) : clamp(fp.x + (fp.width - width) / 2, loX, hiX);
        py = hasXY ? clamp(y!, loY, hiY) : clamp(fp.y + (fp.height - depth) / 2, loY, hiY);
      }
    } else {
      width = round2(clamp(width, 0.15, Math.max(0.15, b.x1 - b.x0 - 0.4)));
      depth = round2(clamp(depth, 0.15, Math.max(0.15, b.y1 - b.y0 - 0.4)));
      const collidesBuilding = (nx: number, ny: number) =>
        nx < fp.x + fp.width + 0.35 && nx + width + 0.35 > fp.x && ny < fp.y + fp.height + 0.35 && ny + depth + 0.35 > fp.y;
      if (hasXY) {
        px = clamp(x!, b.x0 + 0.2, Math.max(b.x0 + 0.2, b.x1 - width - 0.2));
        py = clamp(y!, b.y0 + 0.2, Math.max(b.y0 + 0.2, b.y1 - depth - 0.2));
        if (collidesBuilding(px, py)) {
          // Dropped on top of the house — relocate to the nearest open spot.
          px = undefined;
          py = undefined;
        }
      }
      if (px === undefined || py === undefined) {
        let best: { x: number; y: number; score: number } | null = null;
        const step = Math.max(0.4, Math.min(1.0, Math.min(b.x1 - b.x0, b.y1 - b.y0) / 30));
        for (let gy = b.y0 + 0.3; gy <= b.y1 - depth - 0.3; gy += step) {
          for (let gx = b.x0 + 0.3; gx <= b.x1 - width - 0.3; gx += step) {
            const corners: [number, number][] = [
              [gx, gy], [gx + width, gy], [gx, gy + depth], [gx + width, gy + depth],
            ];
            if (!corners.every(([cx, cy]) => pointInPolygon(cx, cy, land.points))) continue;
            if (collidesBuilding(gx, gy)) continue;
            const rect = { x: gx, y: gy, width, height: depth };
            if (design.objects.some((o) => o.floor === null && rectsOverlap(rect, { x: o.x, y: o.y, width: o.width, height: o.depth }, 0.3))) continue;
            if (design.features.some((f) => rectsOverlap(rect, f, 0.1))) continue;
            const dist = Math.hypot(gx + width / 2 - (fp.x + fp.width / 2), gy + depth / 2 - (fp.y + fp.height / 2));
            const score = -Math.abs(dist - Math.max(fp.width, fp.height) * 0.72);
            if (!best || score > best.score) best = { x: gx, y: gy, score };
          }
        }
        if (best) {
          px = best.x;
          py = best.y;
        } else {
          px = clamp(fp.x + fp.width + 0.8, b.x0 + 0.2, Math.max(b.x0 + 0.2, b.x1 - width - 0.2));
          py = clamp(fp.y + 0.8, b.y0 + 0.2, Math.max(b.y0 + 0.2, b.y1 - depth - 0.2));
        }
      }
    }

    const object: SceneObject = {
      id: uid('o'),
      asset,
      x: round2(px ?? b.x0 + 1),
      y: round2(py ?? b.y0 + 1),
      width: round2(width),
      depth: round2(depth),
      height: round2(height),
      rotation,
      floor,
    };
    get().applyState(
      { ...state, design: { ...state.design, objects: [...design.objects, object] } },
      quiet
        ? { history: false, simulate: false, select: undefined }
        : {
            select: { kind: 'object', id: object.id },
            toast: `${spec.label} placed ${floor === null ? 'on the property' : `in ${floors[floor]?.name ?? 'the building'}`}.`,
            simulate: false,
          },
    );
    if (!quiet && floor !== null && mode === 'studio' && !get().ui.cutaway) get().setUI({ cutaway: true });
    return object;
  },
  updateObject: (id, patch, opts = {}) => {
    const { state } = get();
    const cur = state.design.objects.find((o) => o.id === id);
    if (!cur) return;
    const { design, land } = state;
    const fp = design.footprint;
    const b = bbox(land.points);
    const merged: SceneObject = { ...cur, ...patch };
    const rawFloor = merged.floor;
    const floor: number | null =
      rawFloor === null || rawFloor === undefined
        ? null
        : clamp(Math.round(Number(rawFloor) || 0), 0, Math.max(0, design.floors.length - 1));
    merged.floor = floor;
    const maxW = Math.max(0.15, floor !== null ? fp.width : b.x1 - b.x0);
    const maxD = Math.max(0.15, floor !== null ? fp.height : b.y1 - b.y0);
    merged.width = round2(clamp(Number.isFinite(Number(merged.width)) ? Number(merged.width) : cur.width, 0.15, maxW));
    merged.depth = round2(clamp(Number.isFinite(Number(merged.depth)) ? Number(merged.depth) : cur.depth, 0.15, maxD));
    merged.height = round2(clamp(Number.isFinite(Number(merged.height)) ? Number(merged.height) : cur.height, 0.03, 30));
    merged.rotation = Number.isFinite(Number(merged.rotation)) ? ((Number(merged.rotation) % 360) + 360) % 360 : 0;
    merged.x = Number.isFinite(Number(merged.x)) ? Number(merged.x) : cur.x;
    merged.y = Number.isFinite(Number(merged.y)) ? Number(merged.y) : cur.y;
    if (floor !== null) {
      merged.x = clamp(merged.x, fp.x, fp.x + fp.width - merged.width);
      merged.y = clamp(merged.y, fp.y, fp.y + fp.height - merged.depth);
    } else {
      merged.x = clamp(merged.x, b.x0, b.x1 - merged.width);
      merged.y = clamp(merged.y, b.y0, b.y1 - merged.depth);
    }
    merged.x = round2(merged.x);
    merged.y = round2(merged.y);
    if (typeof merged.color !== 'string' || !merged.color) delete merged.color;
    if (typeof merged.name !== 'string' || !merged.name) delete merged.name;
    const objects = design.objects.map((o) => (o.id === id ? merged : o));
    get().applyState(
      { ...state, design: { ...design, objects } },
      { history: opts.history ?? true, simulate: false },
    );
  },
  removeObject: (id) => {
    const { state, selection } = get();
    const target = state.design.objects.find((o) => o.id === id);
    if (!target) return;
    get().applyState(
      { ...state, design: { ...state.design, objects: state.design.objects.filter((o) => o.id !== id) } },
      {
        select: selection?.kind === 'object' && selection.id === id ? null : undefined,
        toast: `${target.name || ASSET_CATALOG[target.asset]?.label || 'Object'} removed.`,
        toastKind: 'info',
        simulate: false,
      },
    );
  },
  duplicateObject: (id) => {
    const { state } = get();
    const src = state.design.objects.find((o) => o.id === id);
    if (!src) return;
    const copy = normalizeObject(
      {
        ...src,
        id: uid('o'),
        name: src.name ? `${src.name} copy` : undefined,
        x: src.x + 0.45,
        y: src.y + 0.45,
      },
      state.design,
      state.land,
    );
    if (!copy) return;
    get().applyState(
      { ...state, design: { ...state.design, objects: [...state.design.objects, copy] } },
      { select: { kind: 'object', id: copy.id }, toast: 'Object duplicated.', simulate: false },
    );
  },

  // -------------------------------------------------------------------------
  // Building editing
  // -------------------------------------------------------------------------
  updateFootprint: (patch, opts = {}) => {
    const { state } = get();
    const { design, land } = state;
    const old = design.footprint;
    const b = bbox(land.points);
    const landW = Math.max(2, b.x1 - b.x0);
    const landD = Math.max(2, b.y1 - b.y0);
    const reqW = Number(patch.width ?? old.width);
    const reqD = Number(patch.height ?? old.height);
    const width = clamp(Number.isFinite(reqW) ? reqW : old.width, Math.min(3, landW), Math.min(500, landW));
    const depth = clamp(Number.isFinite(reqD) ? reqD : old.height, Math.min(3, landD), Math.min(500, landD));
    const reqX = Number(patch.x ?? old.x);
    const reqY = Number(patch.y ?? old.y);
    const x = clamp(Number.isFinite(reqX) ? reqX : old.x, b.x0, Math.max(b.x0, b.x1 - width));
    const y = clamp(Number.isFinite(reqY) ? reqY : old.y, b.y0, Math.max(b.y0, b.y1 - depth));
    const sx = width / Math.max(0.01, old.width);
    const sy = depth / Math.max(0.01, old.height);
    const floors = design.floors.map((f) => ({
      ...f,
      rooms: f.rooms.map((r) => ({
        ...r,
        x: round2(x + (r.x - old.x) * sx),
        y: round2(y + (r.y - old.y) * sy),
        width: round2(Math.max(0.4, r.width * sx)),
        height: round2(Math.max(0.4, r.height * sy)),
      })),
    }));
    const objects = design.objects.map((o) =>
      o.floor !== null
        ? {
            ...o,
            x: round2(x + (o.x - old.x) * sx),
            y: round2(y + (o.y - old.y) * sy),
            width: round2(Math.max(0.1, o.width * sx)),
            depth: round2(Math.max(0.1, o.depth * sy)),
          }
        : o,
    );
    get().applyState(
      {
        ...state,
        design: {
          ...design,
          footprint: { x: round2(x), y: round2(y), width: round2(width), height: round2(depth) },
          floors,
          objects,
        },
      },
      { history: opts.history ?? true, simulate: true },
    );
  },
  setFloorHeight: (floorIdx, height, opts = {}) => {
    const { state } = get();
    const h = round2(clamp(Number.isFinite(height) ? height : 3, 2.3, 7));
    const floors = state.design.floors.map((f, i) => (i === floorIdx ? { ...f, height: h } : f));
    get().applyState(
      { ...state, design: { ...state.design, floors } },
      { history: opts.history ?? true, simulate: true },
    );
  },
  updateRoof: (patch, opts = {}) => {
    const { state } = get();
    const cur = state.design.roof;
    const nextType = patch.type === 'gable' || patch.type === 'flat' ? patch.type : cur.type;
    const merged: Roof = {
      type: nextType,
      solar: patch.solar ?? cur.solar,
      pitch: clamp(patch.pitch ?? cur.pitch ?? 30, 10, 55),
      overhang: clamp(patch.overhang ?? cur.overhang ?? 0.45, 0.15, 1.4),
    };
    get().applyState(
      { ...state, design: { ...state.design, roof: merged } },
      { history: opts.history ?? true, simulate: true },
    );
  },
  updateStyle: (style) => {
    const { state } = get();
    const st = STYLES[style];
    if (!st) return;
    get().applyState(
      {
        ...state,
        design: {
          ...state.design,
          style,
          palette: { ...st.palette },
          roof: { ...state.design.roof, type: st.roof },
        },
      },
      { toast: `Facade style set to ${st.label}.`, simulate: true },
    );
  },

  // -------------------------------------------------------------------------
  // Interior workspaces
  // -------------------------------------------------------------------------
  openInterior: (view, roomId) => {
    const { state, ui, activeFloor } = get();
    const { design } = state;
    const floors = design.floors;
    let floorIdx = clamp(activeFloor, 0, Math.max(0, floors.length - 1));
    let rid: string | null = null;
    const found = findRoom(design, roomId ?? null);
    if (found) {
      rid = found.room.id;
      floorIdx = floors.findIndex((f) => f.level === found.floor.level);
      if (floorIdx < 0) floorIdx = clamp(activeFloor, 0, Math.max(0, floors.length - 1));
    }
    if (!rid) {
      const order = [floorIdx, ...floors.map((_, i) => i).filter((i) => i !== floorIdx)];
      for (const i of order) {
        const candidate = firstRoomId(floors[i]);
        if (candidate) {
          rid = candidate;
          floorIdx = i;
          break;
        }
      }
    }
    const shown = floors[floorIdx] ?? floors[0];
    // Opening a specific room directly in 3D steps into the walkthrough;
    // opening the house-level 3D view starts on the whole-floor overview.
    const next3dMode = view === '3d' ? (found ? 'walk' : 'overview') : ui.interior3dMode;
    set({
      mode: 'interior',
      activeFloor: clamp(floorIdx, 0, Math.max(0, floors.length - 1)),
      selection: null,
      ui: {
        ...ui,
        interiorView: view,
        interiorRoomId: rid ?? firstRoomId(shown),
        interiorRoomNonce: ui.interiorRoomNonce + 1,
        interior3dMode: next3dMode,
        houseChooser: false,
        cameraNonce: ui.cameraNonce + 1,
      },
    });
    persistMode('interior');
  },
  enterRoom: (roomId, floor) => {
    const { state, ui } = get();
    const found = findRoom(state.design, roomId);
    if (!found) return;
    const floorIdx =
      floor !== undefined
        ? clamp(floor, 0, Math.max(0, state.design.floors.length - 1))
        : Math.max(0, state.design.floors.findIndex((f) => f.level === found.floor.level));
    set({
      activeFloor: floorIdx,
      selection: null,
      ui: { ...ui, interiorRoomId: found.room.id, interiorRoomNonce: ui.interiorRoomNonce + 1, houseChooser: false },
    });
  },
  setInteriorView: (view) => {
    const { state, ui, activeFloor, mode } = get();
    let rid = ui.interiorRoomId;
    if (view === '3d') {
      const fl = state.design.floors[activeFloor];
      if (!fl?.rooms.some((r) => r.id === rid)) rid = firstRoomId(fl) ?? firstRoomId(state.design.floors[0]);
    }
    const nextUi = { ...ui, interiorView: view, interiorRoomId: rid, houseChooser: false, cameraNonce: ui.cameraNonce + 1 };
    if (mode === 'interior') set({ ui: nextUi, selection: null });
    else set({ ui: nextUi });
  },

  // -------------------------------------------------------------------------
  // Saved homes & properties (all local)
  // -------------------------------------------------------------------------
  saveProperty: (name) => {
    const { state, properties, activePropertyId } = get();
    const existing = properties.find((p) => p.id === activePropertyId) ?? null;
    const now = Date.now();
    let record: PropertyRecord;
    let list: PropertyRecord[];
    if (existing) {
      record = {
        ...existing,
        name: (name ?? '').trim() || existing.name,
        updatedAt: now,
        state: cloneStudioData(state),
      };
      list = properties.map((p) => (p.id === record.id ? record : p));
    } else {
      record = makePropertyRecord((name ?? '').trim() || state.design.name || state.land.name || 'My Home', state);
      record.createdAt = now;
      record.updatedAt = now;
      list = [record, ...properties];
    }
    persistProperties(list);
    persistActivePropertyId(record.id);
    set({ properties: list, activePropertyId: record.id });
    get().toast(`Saved “${record.name}” to My Homes & Properties.`, 'success');
  },
  openProperty: (id) => {
    const rec = get().properties.find((p) => p.id === id);
    if (!rec) return;
    const normalized = normalizeStudioData(cloneStudioData(rec.state));
    persistActivePropertyId(rec.id);
    set({ activePropertyId: rec.id, past: [], future: [], gestureBase: null, selection: null, activeFloor: 0 });
    get().applyState(normalized, { history: false, simulate: true, select: null });
    const fl = normalized.design.floors[0];
    set({ ui: { ...get().ui, interiorRoomId: firstRoomId(fl), interiorRoomNonce: get().ui.interiorRoomNonce + 1, houseChooser: false } });
    get().toast(`Opened “${rec.name}”.`, 'info');
  },
  deleteProperty: (id) => {
    const { properties, activePropertyId } = get();
    const target = properties.find((p) => p.id === id);
    if (!target) return;
    const list = properties.filter((p) => p.id !== id);
    const nextActive = activePropertyId === id ? null : activePropertyId;
    persistProperties(list);
    if (nextActive !== activePropertyId) persistActivePropertyId(nextActive);
    set({ properties: list, activePropertyId: nextActive });
    get().toast(`Deleted “${target.name}” from My Homes.`, 'info');
  },
  duplicateProperty: (id) => {
    const src = get().properties.find((p) => p.id === id);
    if (!src) return null;
    const now = Date.now();
    const copy = makePropertyRecord(`${src.name} copy`, cloneStudioData(src.state));
    copy.createdAt = now;
    copy.updatedAt = now;
    const list = [...get().properties, copy];
    persistProperties(list);
    set({ properties: list });
    get().toast(`Duplicated as “${copy.name}”.`, 'success');
    return copy;
  },
  createHomeFromScratch: (spec) => {
    const blank = createBlankHomeState(spec);
    const rec = makePropertyRecord(spec.propertyName || blank.land.name || 'My Property', blank);
    rec.updatedAt = rec.createdAt;
    const list = [rec, ...get().properties.filter((p) => p.id !== rec.id)];
    persistProperties(list);
    persistActivePropertyId(rec.id);
    set({
      properties: list,
      activePropertyId: rec.id,
      past: [],
      future: [],
      gestureBase: null,
      selection: null,
      activeFloor: 0,
      planTool: 'draw-room',
      mode: 'plan',
    });
    persistMode('plan');
    get().applyState(cloneStudioData(rec.state), { history: false, simulate: true, select: null });
    set({
      ui: {
        ...get().ui,
        interiorRoomId: null,
        interior3dMode: 'overview',
        interiorView: 'map',
        interiorRoomNonce: get().ui.interiorRoomNonce + 1,
        cameraNonce: get().ui.cameraNonce + 1,
        houseChooser: false,
      },
    });
    get().toast(`Created “${rec.name}” — draw your rooms inside the footprint.`, 'success');
    return rec;
  },
  createHomeFromTemplate: async (templateId) => {
    const tmpl = TEMPLATES.find((t) => t.id === templateId);
    if (!tmpl) return;
    set({ planBusy: true });
    try {
      const land = defaultLand();
      land.name = tmpl.name;
      land.location = tmpl.name;
      land.soil = 'loam';
      land.budget = tmpl.budgetHint;
      land.maxCoverage = 0.62;
      land.far = 2.4;
      land.maxFloors = Math.max(3, tmpl.floors);
      land.maxHeight = Math.max(12, tmpl.floors * 4 + 4);
      const res = await api.plan(land, {
        templateId: tmpl.id,
        buildingType: tmpl.buildingType,
        bedrooms: tmpl.bedrooms,
        bathrooms: tmpl.bathrooms,
        floors: tmpl.floors,
        style: tmpl.style,
        quality: tmpl.quality,
        features: tmpl.features,
        name: tmpl.name,
      });
      const normalized = normalizeStudioData(res.state);
      normalized.design.objects = [];
      const nameBase = tmpl.name;
      const existingNames = new Set(get().properties.map((p) => p.name));
      let recName = nameBase;
      let n = 2;
      while (existingNames.has(recName)) recName = `${nameBase} ${n++}`;
      const rec = makePropertyRecord(recName, normalized);
      rec.updatedAt = rec.createdAt;
      const list = [rec, ...get().properties];
      persistProperties(list);
      persistActivePropertyId(rec.id);
      set({
        properties: list,
        activePropertyId: rec.id,
        planBusy: false,
        engineOnline: true,
        simulation: res.simulation,
        lastMessage: res.message,
        past: [],
        future: [],
        gestureBase: null,
        selection: null,
        activeFloor: 0,
        mode: 'studio',
      });
      persistMode('studio');
      get().applyState(cloneStudioData(rec.state), { history: false, simulate: false, select: null });
      seedFurniture(get as () => StudioStore, 140);
      const seededState = cloneStudioData(get().state);
      const seededList = get().properties.map((p) => (p.id === rec.id ? { ...p, state: seededState } : p));
      persistProperties(seededList);
      set({ properties: seededList });
      set({
        simulation: res.simulation,
        ui: {
          ...get().ui,
          interiorRoomId: firstRoomId(normalized.design.floors[0]),
          interior3dMode: 'overview',
          interiorRoomNonce: get().ui.interiorRoomNonce + 1,
          cameraNonce: get().ui.cameraNonce + 1,
          houseChooser: false,
        },
      });
      get().toast(`Created “${rec.name}” from the ${tmpl.name} template.`, 'success');
    } catch (err) {
      set({ planBusy: false });
      const msg = err instanceof Error ? err.message : 'Could not build home from template.';
      if (msg.includes('Cannot reach')) set({ engineOnline: false });
      get().toast(msg, 'error');
    }
  },

  // -------------------------------------------------------------------------
  // Simulation & scenarios
  // -------------------------------------------------------------------------
  runSimulation: async () => {
    const seq = ++simRequestSeq;
    const { state } = get();
    set({ simLoading: true });
    try {
      const res = await api.simulate(state);
      if (seq !== simRequestSeq) return; // stale
      set({ simulation: res.simulation, simLoading: false, engineOnline: true });
    } catch (err) {
      if (seq !== simRequestSeq) return;
      set({ simLoading: false, engineOnline: false });
      const msg = err instanceof Error ? err.message : 'Simulation failed.';
      if (msg.includes('Cannot reach')) {
        // keep the local estimate that is already displayed
        set({ simulation: fallbackSimulation(state) });
      } else {
        get().toast(msg, 'error');
      }
    }
  },

  applyScenario: async (action) => {
    const { state, scenarioBusy } = get();
    if (scenarioBusy) return;
    set({ scenarioBusy: action });
    try {
      const res = await api.scenario(state, action);
      set({ scenarioBusy: null, engineOnline: true });
      if (res.applied) {
        set({ simulation: res.simulation });
        get().applyState(res.state, { history: true, simulate: false, toast: res.message, toastKind: 'success' });
      } else {
        get().toast(res.message, 'warn');
      }
    } catch (err) {
      set({ scenarioBusy: null });
      const msg = err instanceof Error ? err.message : 'Scenario failed.';
      get().toast(msg, 'error');
      if (msg.includes('Cannot reach')) set({ engineOnline: false });
    }
  },

  toggleSolar: async () => {
    const { state } = get();
    if (state.design.roof.solar) {
      const next: StudioData = {
        ...state,
        design: { ...state.design, roof: { ...state.design.roof, solar: false } },
      };
      get().applyState(next, { toast: 'Rooftop solar removed.', toastKind: 'info' });
    } else {
      await get().applyScenario('add_solar');
    }
  },

  // -------------------------------------------------------------------------
  // AI
  // -------------------------------------------------------------------------
  sendPrompt: async (prompt) => {
    const text = prompt.trim();
    if (!text || get().aiBusy) return;
    const userMsg: ChatMessage = { id: uid('m'), role: 'user', text, time: nowTime() };
    set({ messages: [...get().messages, userMsg], aiBusy: true });
    try {
      // Local-first copilot: edits, calculations, knowledge and state questions
      // are answered instantly on this machine; anything else falls through to
      // the backend prompt engine (generative briefs, what-if scenarios).
      const local = await runCopilot(text, get);
      if (local.handled) {
        const localMsg: ChatMessage = {
          id: uid('m'),
          role: 'assistant',
          text: local.reply,
          intent: local.intent,
          understood: local.understood,
          suggestions: local.suggestions,
          applied: Boolean(local.applied),
          time: nowTime(),
        };
        set({ aiBusy: false, engineOnline: true });
        set({ messages: [...get().messages, localMsg], lastMessage: local.reply.split('\n')[0] });
        return;
      }
      const res = await api.prompt(text, get().state);
      noteBackendResponse(res);
      const assistantMsg: ChatMessage = {
        id: uid('m'),
        role: 'assistant',
        text: res.reply,
        intent: res.intent,
        understood: res.understood,
        suggestions: res.suggestions,
        applied: Boolean(res.state),
        time: nowTime(),
      };
      set({ aiBusy: false, engineOnline: true });
      if (res.state) {
        if (res.simulation) set({ simulation: res.simulation });
        get().applyState(res.state, { history: true, simulate: false });
        set({ activeFloor: 0, selection: null });
      } else if (res.simulation && res.intent === 'simulate') {
        set({ simulation: res.simulation });
      }
      set({ messages: [...get().messages, assistantMsg], lastMessage: res.reply.split('\n')[0] });
      if (res.state && res.intent === 'modify') {
        // reflect any generative change visually
        void get().runSimulation();
      }
    } catch (err) {
      set({ aiBusy: false });
      const msg = err instanceof Error ? err.message : 'ArchAI is unavailable.';
      if (msg.includes('Cannot reach')) {
        set({ engineOnline: false });
        set({
          messages: [
            ...get().messages,
            {
              id: uid('m'),
              role: 'assistant',
              text: 'The local ArchAI engine is not reachable right now. Start the studio with ./run.sh and try again — your design is safe.',
              intent: 'error',
              time: nowTime(),
            },
          ],
        });
      } else {
        get().toast(msg, 'error');
        set({
          messages: [
            ...get().messages,
            { id: uid('m'), role: 'assistant', text: `I could not process that: ${msg}`, intent: 'error', time: nowTime() },
          ],
        });
      }
    }
  },
  resetChat: () => {
    clearCopilotPending();
    set({ messages: [] });
  },

  importState: (data) => {
    // ensure palette matches style if missing
    const style = STYLES[data.design.style] ?? STYLES.modern;
    const fixed: StudioData = {
      ...data,
      design: { ...data.design, palette: data.design.palette ?? { ...style.palette } },
    };
    get().applyState(fixed, { history: true, simulate: true, toast: 'Design imported.', select: null });
    set({ activeFloor: 0 });
  },
}));
