// Whole-floor Interior 3D workspace + third-person walkthrough.
//
// Overview mode draws the entire selected floor as a life-size cut-away or
// full-wall model: every room, real door gaps + frames + open leaves, windows,
// balcony railings, procedural floor textures, room labels, a 3D path overlay
// linking rooms through doorways and a cyan entry route, built-in furniture
// until the user adds assets, and draggable / drop-targetable scene objects.
//
// Walkthrough mode drops a selectable boy/girl avatar into one room. WASD /
// arrows move (camera-relative), Q/E or dragging orbits the camera around the
// avatar, Space jumps, Shift runs, and the avatar's body + face always follows
// the camera's view direction. Movement is constrained to room interiors and
// real doorway portals, and the room HUD updates as you walk through the house.

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, MutableRefObject, PointerEvent as ReactPointerEvent } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { AvatarKind, Interior3DMode, InteriorWalls, Palette, Room, SceneObject, Side } from '../../types';
import { useStudio } from '../../store/studio';
import { ASSET_CATALOG } from '../../data/assets';
import { ROOM_TYPE_COLOR } from '../../data/catalog';
import { clamp, fmtM2 } from '../../lib/format';
import { hasDragPayload, readDragPayload } from '../../lib/dnd';
import {
  buildNavGraph,
  buildWallSegments,
  gapsForSide,
  isWalkable,
  rayWallDistance,
  roomAtPoint,
} from '../../lib/nav';
import type { NavGraph } from '../../lib/nav';
import { Icon } from '../../ui/Icon';
import { Box, LabelSprite, mixHex } from '../viewer/primitives';
import type { Vec3 } from '../viewer/primitives';
import { Furniture, Stairs } from '../viewer/furniture';
import { roomSides, windowSpec } from '../viewer/building';
import { AssetModel } from '../viewer/AssetModel';
import { AvatarModel } from './InteriorAvatar';
import type { AvatarAnimState } from './InteriorAvatar';

const SIDES: Side[] = ['north', 'south', 'west', 'east'];
const STRIP_COLOR = '#ffb347';
const CUT_H = 1.18;
const WALL_LAYER = 0.08;
const BODY_R = 0.22;
// Camera sits low enough to pass under 2.08 m door heads (below the lintel).
const SPAWN_OFFSET: [number, number, number] = [0, 0.6, 2.35];
const CAM_MAX_OY = 0.64;

// ---------------------------------------------------------------------------
// Debug bridge (window.__archaiInterior) used by local verification tools
// ---------------------------------------------------------------------------

interface CamDebug {
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  azimuth: number;
  polar: number;
  distance: number;
}

interface WalkDebug {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roomId: string | null;
  roomName: string;
  grounded: boolean;
  vy: number;
  moveBlend: number;
  camera: CamDebug;
}

interface PathSegment {
  kind: 'portal' | 'entry';
  from: string;
  to: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  portalId: string | null;
}

interface PortalDebug {
  id: string;
  a: string;
  b: string;
  aSide: Side;
  bSide: Side;
  pos: number;
  center: number;
  width: number;
  axis: 'vertical' | 'horizontal';
}

export interface InteriorDebug {
  floorIdx: number;
  floorName: string;
  floorHeight: number;
  rooms: number;
  portals: number;
  isolated: number;
  mode: Interior3DMode;
  avatar: AvatarKind;
  walls: InteriorWalls;
  showPaths: boolean;
  wallH: number;
  activeRoomId: string | null;
  roomNames: string[];
  portalsList: PortalDebug[];
  pathSegments: PathSegment[];
  canvasCount: number;
  cam: CamDebug | null;
  walk: WalkDebug | null;
}

declare global {
  interface Window {
    __archaiInterior?: InteriorDebug;
  }
}

const debugState = {
  alive: false,
  floorIdx: 0,
  floorName: '',
  floorHeight: 0,
  rooms: 0,
  portals: 0,
  isolated: 0,
  mode: 'overview' as Interior3DMode,
  avatar: 'boy' as AvatarKind,
  walls: 'cut' as InteriorWalls,
  showPaths: true,
  wallH: CUT_H,
  activeRoomId: null as string | null,
  roomNames: [] as string[],
  portalsList: [] as PortalDebug[],
  pathSegments: [] as PathSegment[],
  canvasCount: 0,
  cam: null as CamDebug | null,
  walk: null as WalkDebug | null,
};

function syncDebug(): void {
  if (!debugState.alive) return;
  window.__archaiInterior = {
    floorIdx: debugState.floorIdx,
    floorName: debugState.floorName,
    floorHeight: debugState.floorHeight,
    rooms: debugState.rooms,
    portals: debugState.portals,
    isolated: debugState.isolated,
    mode: debugState.mode,
    avatar: debugState.avatar,
    walls: debugState.walls,
    showPaths: debugState.showPaths,
    wallH: debugState.wallH,
    activeRoomId: debugState.activeRoomId,
    roomNames: [...debugState.roomNames],
    portalsList: debugState.portalsList.map((p) => ({ ...p })),
    pathSegments: debugState.pathSegments.map((s) => ({ ...s })),
    canvasCount: debugState.canvasCount,
    cam: debugState.cam ? { ...debugState.cam } : null,
    walk: debugState.walk ? { ...debugState.walk, camera: { ...debugState.walk.camera } } : null,
  };
}

function camSnapshot(camera: THREE.Camera, target: THREE.Vector3): CamDebug {
  const ox = camera.position.x - target.x;
  const oy = camera.position.y - target.y;
  const oz = camera.position.z - target.z;
  const distance = Math.hypot(ox, oy, oz) || 1;
  return {
    x: camera.position.x,
    y: camera.position.y,
    z: camera.position.z,
    targetX: target.x,
    targetY: target.y,
    targetZ: target.z,
    azimuth: Math.atan2(ox, oz),
    polar: Math.acos(clamp(oy / distance, -1, 1)),
    distance,
  };
}

function publishCam(cam: CamDebug | null): void {
  debugState.cam = cam;
  syncDebug();
}

function publishWalk(walk: WalkDebug | null): void {
  debugState.walk = walk;
  syncDebug();
}

// ---------------------------------------------------------------------------
// Procedural floor textures (module-level cache — shared across remounts)
// ---------------------------------------------------------------------------

type FloorKind = 'wood' | 'tile' | 'concrete' | 'deck';

function floorKindFor(type: string): FloorKind {
  if (type === 'balcony') return 'deck';
  if (['kitchen', 'bathroom', 'laundry'].includes(type)) return 'tile';
  if (['garage', 'storage', 'stairs'].includes(type)) return 'concrete';
  return 'wood';
}

function seeded(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function makeFloorTexture(type: string, w: number, d: number, paletteFloor: string): THREE.CanvasTexture {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const kind = floorKindFor(type);
  if (ctx) {
    if (kind === 'wood') {
      const base = mixHex(paletteFloor, '#b98a5f', 0.55);
      const rows = 8;
      const rh = size / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * 128;
        for (let p = -1; p < 3; p++) {
          const x0 = p * 256 + offset;
          const shade = seeded(r * 17 + p * 5 + 3);
          ctx.fillStyle = mixHex(base, shade > 0.5 ? '#e0b88a' : '#7a5636', Math.abs(shade - 0.5) * 0.42);
          ctx.fillRect(x0, r * rh, 256, rh);
          ctx.strokeStyle = 'rgba(70,44,22,0.10)';
          ctx.lineWidth = 1;
          for (let g = 0; g < 5; g++) {
            const gy = r * rh + 8 + seeded(r * 31 + p * 7 + g) * (rh - 16);
            ctx.beginPath();
            ctx.moveTo(x0 + 6, gy);
            ctx.bezierCurveTo(x0 + 80, gy + (seeded(g + r) - 0.5) * 7, x0 + 170, gy - 4, x0 + 250, gy + 2);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(47,29,14,0.34)';
          ctx.fillRect(x0, r * rh, 2, rh);
        }
        ctx.fillStyle = 'rgba(47,29,14,0.36)';
        ctx.fillRect(0, r * rh, size, 2);
      }
    } else if (kind === 'tile') {
      const n = 4;
      const ts = size / n;
      for (let iy = 0; iy < n; iy++) {
        for (let ix = 0; ix < n; ix++) {
          const even = (ix + iy) % 2 === 0;
          ctx.fillStyle = even ? mixHex('#e9e4d9', paletteFloor, 0.16) : mixHex('#cfc9bc', paletteFloor, 0.22);
          ctx.fillRect(ix * ts, iy * ts, ts, ts);
          const g = ctx.createLinearGradient(ix * ts, iy * ts, ix * ts + ts, iy * ts + ts);
          g.addColorStop(0, 'rgba(255,255,255,0.16)');
          g.addColorStop(0.55, 'rgba(255,255,255,0)');
          g.addColorStop(1, 'rgba(0,0,0,0.06)');
          ctx.fillStyle = g;
          ctx.fillRect(ix * ts, iy * ts, ts, ts);
        }
      }
      ctx.strokeStyle = 'rgba(118,112,102,0.55)';
      ctx.lineWidth = 4;
      for (let i = 0; i <= n; i++) {
        ctx.beginPath();
        ctx.moveTo(i * ts, 0);
        ctx.lineTo(i * ts, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * ts);
        ctx.lineTo(size, i * ts);
        ctx.stroke();
      }
    } else if (kind === 'concrete') {
      ctx.fillStyle = mixHex('#b8b5ae', paletteFloor, 0.25);
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 900; i++) {
        const x = seeded(i * 3 + 1) * size;
        const y = seeded(i * 3 + 2) * size;
        const a = 0.03 + seeded(i * 3 + 3) * 0.07;
        ctx.fillStyle = seeded(i) > 0.5 ? `rgba(255,255,255,${a})` : `rgba(30,30,30,${a})`;
        ctx.fillRect(x, y, 2 + seeded(i + 9) * 4, 2 + seeded(i + 11) * 4);
      }
      ctx.strokeStyle = 'rgba(40,40,40,0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(256, 0);
      ctx.lineTo(256, size);
      ctx.moveTo(0, 256);
      ctx.lineTo(size, 256);
      ctx.stroke();
    } else {
      const rows = 6;
      const rh = size / rows;
      for (let r = 0; r < rows; r++) {
        const shade = seeded(r * 13 + 5);
        ctx.fillStyle = mixHex('#a9794e', shade > 0.5 ? '#d7ab7c' : '#6f4a2c', Math.abs(shade - 0.5) * 0.5);
        ctx.fillRect(0, r * rh + 3, size, rh - 6);
        ctx.fillStyle = 'rgba(37,24,13,0.65)';
        ctx.fillRect(0, r * rh, size, 3);
        ctx.fillStyle = 'rgba(37,24,13,0.32)';
        const joint = (r % 2) * 180 + 130;
        ctx.fillRect(joint, r * rh, 3, rh);
        ctx.strokeStyle = 'rgba(55,35,18,0.14)';
        ctx.lineWidth = 1;
        for (let g = 0; g < 4; g++) {
          const gy = r * rh + 14 + g * ((rh - 26) / 4);
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(150, gy + 4, 340, gy - 3, size, gy + 1);
          ctx.stroke();
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const scale = kind === 'wood' ? 2.7 : kind === 'tile' ? 2.4 : kind === 'deck' ? 2.4 : 3.2;
  tex.repeat.set(Math.max(1, w / scale), Math.max(1, d / scale));
  tex.anisotropy = 4;
  return tex;
}

const FLOOR_TEX_CACHE = new Map<string, THREE.CanvasTexture>();

function getFloorTexture(type: string, w: number, d: number, paletteFloor: string): THREE.CanvasTexture {
  const key = `${type}|${w.toFixed(1)}|${d.toFixed(1)}|${paletteFloor}`;
  const cached = FLOOR_TEX_CACHE.get(key);
  if (cached) return cached;
  const tex = makeFloorTexture(type, w, d, paletteFloor);
  if (FLOOR_TEX_CACHE.size >= 160) {
    const first = FLOOR_TEX_CACHE.keys().next();
    if (!first.done) {
      const old = FLOOR_TEX_CACHE.get(first.value);
      old?.dispose();
      FLOOR_TEX_CACHE.delete(first.value);
    }
  }
  FLOOR_TEX_CACHE.set(key, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// Wall geometry helpers
// ---------------------------------------------------------------------------

interface WallPiece {
  pos: Vec3;
  size: Vec3;
  color: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  emissive?: string;
  emissiveIntensity?: number;
}

interface WallOpening {
  a: number;
  b: number;
  y0: number;
  y1: number;
}

/**
 * Box in room-centred coordinates (the room group sits at its own centre).
 * `t` runs along the wall from the centre; `inset` shifts the wall centre into
 * the room (positive) or outside it (negative).
 */
function wallBoxLocal(
  w: number,
  d: number,
  side: Side,
  t: number,
  y: number,
  along: number,
  height: number,
  thickness: number,
  inset: number,
): { pos: Vec3; size: Vec3 } {
  switch (side) {
    case 'north':
      return { pos: [t, y, -d / 2 + inset], size: [along, height, thickness] };
    case 'south':
      return { pos: [t, y, d / 2 - inset], size: [along, height, thickness] };
    case 'west':
      return { pos: [-w / 2 + inset, y, t], size: [thickness, height, along] };
    case 'east':
      return { pos: [w / 2 - inset, y, t], size: [thickness, height, along] };
  }
}

function buildCutPieces(
  w: number,
  d: number,
  side: Side,
  span: number,
  thickness: number,
  inset: number,
  visH: number,
  color: string,
  roughness: number,
  openings: WallOpening[],
): WallPiece[] {
  const out: WallPiece[] = [];
  const lo = -span / 2;
  const hi = span / 2;
  const sorted = [...openings]
    .map((o) => ({ a: clamp(o.a, lo, hi), b: clamp(o.b, lo, hi), y0: clamp(o.y0, 0, visH), y1: clamp(o.y1, 0, visH) }))
    .filter((o) => o.b - o.a > 0.02 && o.y1 > 0.01)
    .sort((a, b) => a.a - b.a);

  const solid = (a: number, b: number, y0: number, y1: number) => {
    const len = b - a;
    const h = y1 - y0;
    if (len <= 0.005 || h <= 0.005) return;
    const box = wallBoxLocal(w, d, side, (a + b) / 2, (y0 + y1) / 2, len, h, thickness, inset);
    out.push({ pos: box.pos, size: box.size, color, roughness });
  };

  let cursor = lo;
  for (const op of sorted) {
    if (op.b <= cursor + 0.002) continue;
    const a = Math.max(op.a, cursor);
    if (a > cursor + 0.003) solid(cursor, a, 0, visH);
    if (op.y0 > 0.015) solid(a, op.b, 0, op.y0);
    if (op.y1 < visH - 0.015) solid(a, op.b, op.y1, visH);
    cursor = Math.max(cursor, op.b);
  }
  if (cursor < hi - 0.003) solid(cursor, hi, 0, visH);
  return out;
}

function WallBoxes({ pieces }: { pieces: WallPiece[] }) {
  return (
    <>
      {pieces.map((p, i) => (
        <Box
          key={i}
          position={p.pos}
          size={p.size}
          color={p.color}
          roughness={p.roughness ?? 0.94}
          metalness={p.metalness ?? 0}
          opacity={p.opacity}
          emissive={p.emissive}
          emissiveIntensity={p.emissiveIntensity}
          castShadow={false}
          receiveShadow={false}
        />
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Door leaf, window insert, railings
// ---------------------------------------------------------------------------

function DoorLeaf({
  w,
  d,
  side,
  t,
  width,
  doorH,
  color,
}: {
  w: number;
  d: number;
  side: Side;
  t: number;
  width: number;
  doorH: number;
  color: string;
}) {
  const leafW = Math.max(0.4, width);
  const leafH = Math.max(0.35, doorH - 0.02);
  let hx = 0;
  let hz = 0;
  let yaw = 0;
  switch (side) {
    case 'north':
      hx = t - leafW / 2;
      hz = -d / 2 + 0.07;
      yaw = -0.46;
      break;
    case 'south':
      hx = t - leafW / 2;
      hz = d / 2 - 0.07;
      yaw = 0.46;
      break;
    case 'west':
      hx = -w / 2 + 0.07;
      hz = t - leafW / 2;
      yaw = -Math.PI / 2 + 0.46;
      break;
    case 'east':
      hx = w / 2 - 0.07;
      hz = t - leafW / 2;
      yaw = -Math.PI / 2 - 0.46;
      break;
  }
  const dark = mixHex(color, '#000000', 0.14);
  const handleY = Math.min(1.02, leafH * 0.56);
  return (
    <group position={[hx, 0, hz]} rotation={[0, yaw, 0]}>
      <Box position={[leafW / 2, leafH / 2, 0]} size={[leafW, leafH, 0.045]} color={color} roughness={0.62} castShadow={false} receiveShadow={false} />
      {[0.026, -0.026].map((z, i) => (
        <group key={i}>
          <Box position={[leafW / 2, leafH * 0.68, z]} size={[Math.max(0.12, leafW - 0.18), leafH * 0.4, 0.016]} color={dark} roughness={0.62} castShadow={false} receiveShadow={false} />
          <Box position={[leafW / 2, leafH * 0.26, z]} size={[Math.max(0.12, leafW - 0.18), leafH * 0.34, 0.016]} color={dark} roughness={0.62} castShadow={false} receiveShadow={false} />
          <Box position={[leafW - 0.1, handleY, z > 0 ? 0.058 : -0.058]} size={[0.09, 0.022, 0.05]} color="#c9ced4" roughness={0.3} metalness={0.7} castShadow={false} receiveShadow={false} />
        </group>
      ))}
    </group>
  );
}

function WindowInsert({
  w,
  d,
  side,
  width,
  sill,
  head,
  frames,
  trim,
}: {
  w: number;
  d: number;
  side: Side;
  width: number;
  sill: number;
  head: number;
  frames: string;
  trim: string;
}) {
  const ft = 0.06;
  const openH = head - sill;
  const midY = (sill + head) / 2;
  const framePieces: WallPiece[] = [];
  const push = (t: number, y: number, along: number, height: number, thickness = 0.1) => {
    const box = wallBoxLocal(w, d, side, t, y, along, height, thickness, 0);
    framePieces.push({ pos: box.pos, size: box.size, color: frames, roughness: 0.55, metalness: 0.15 });
  };
  push(0, head - ft / 2, width, ft);
  push(0, sill + ft / 2, width, ft);
  push(-width / 2 + ft / 2, midY, ft, openH);
  push(width / 2 - ft / 2, midY, ft, openH);
  if (width > 1.55) {
    const n = width > 2.35 ? 2 : 1;
    for (let i = 1; i <= n; i++) {
      push(-width / 2 + (width * i) / (n + 1), midY, 0.045, openH - ft * 2, 0.07);
    }
  }
  if (openH > 1.6) push(0, midY + openH * 0.17, width - ft * 2, 0.045, 0.07);

  const glass = wallBoxLocal(w, d, side, 0, midY, Math.max(0.1, width - ft * 2), Math.max(0.1, openH - ft * 2), 0.024, 0.012);
  const board = wallBoxLocal(w, d, side, 0, sill - 0.025, width + 0.18, 0.05, 0.3, 0.08);
  return (
    <group>
      <mesh position={glass.pos} castShadow={false} receiveShadow={false}>
        <boxGeometry args={glass.size} />
        <meshStandardMaterial
          color="#c4e8fa"
          roughness={0.06}
          metalness={0.2}
          transparent
          opacity={0.34}
          emissive="#9bd4f5"
          emissiveIntensity={0.26}
          depthWrite={false}
        />
      </mesh>
      <WallBoxes pieces={framePieces} />
      <Box position={board.pos} size={board.size} color={trim} roughness={0.75} castShadow={false} receiveShadow={false} />
    </group>
  );
}

function RailingSide({ w, d, side, wallH }: { w: number; d: number; side: Side; wallH: number }) {
  const span = side === 'north' || side === 'south' ? w : d;
  const railH = Math.min(1.05, Math.max(0.95, wallH * 0.38));
  const segs = Math.max(1, Math.round(span / 1.1));
  const segLen = span / segs;
  const items: WallPiece[] = [];
  const add = (t: number, y: number, along: number, height: number, thickness: number, color: string, extra?: Partial<WallPiece>) => {
    const box = wallBoxLocal(w, d, side, t, y, along, height, thickness, 0);
    items.push({ pos: box.pos, size: box.size, color, roughness: 0.55, metalness: 0.25, ...extra });
  };
  add(0, railH, span, 0.06, 0.08, '#3a4048');
  add(0, 0.07, span, 0.1, 0.1, '#454c55');
  for (let i = 0; i <= segs; i++) {
    add(-span / 2 + i * segLen, railH / 2, 0.06, railH, 0.06, '#3a4048');
  }
  for (let i = 0; i < segs; i++) {
    add(-span / 2 + segLen * (i + 0.5), railH / 2 + 0.02, Math.max(0.05, segLen - 0.09), railH - 0.2, 0.02, '#bfe3f5', {
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.2,
    });
  }
  return <WallBoxes pieces={items} />;
}

function RoomSelectionFrame({ w, d }: { w: number; d: number }) {
  const t = 0.06;
  const y = 0.026;
  return (
    <group>
      <Box position={[0, y, -d / 2 + t / 2]} size={[w, 0.022, t]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.9} castShadow={false} receiveShadow={false} />
      <Box position={[0, y, d / 2 - t / 2]} size={[w, 0.022, t]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.9} castShadow={false} receiveShadow={false} />
      <Box position={[-w / 2 + t / 2, y, 0]} size={[t, 0.022, d]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.9} castShadow={false} receiveShadow={false} />
      <Box position={[w / 2 - t / 2, y, 0]} size={[t, 0.022, d]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.9} castShadow={false} receiveShadow={false} />
      {[
        [-w / 2 + t, -d / 2 + t],
        [w / 2 - t, -d / 2 + t],
        [-w / 2 + t, d / 2 - t],
        [w / 2 - t, d / 2 - t],
      ].map(([px, pz], i) => (
        <Box key={i} position={[px, 0.14, pz]} size={[0.09, 0.24, 0.09]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.7} castShadow={false} receiveShadow={false} />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Whole-room unit (floor, walls, doors, windows, built-ins, label)
// ---------------------------------------------------------------------------

interface RoomUnitProps {
  room: Room;
  palette: Palette;
  fp: { x: number; y: number; width: number; height: number };
  graph: NavGraph;
  floorObjects: SceneObject[];
  visH: number;
  wallHFull: number;
  wallsFull: boolean;
  selected: boolean;
  ceiling: boolean;
  showLabel: boolean;
  interactive: boolean;
  onSelectRoom: (id: string) => void;
  onEnterRoom: (id: string) => void;
}

const RoomUnit = memo(function RoomUnit({
  room,
  palette,
  fp,
  graph,
  floorObjects,
  visH,
  wallHFull,
  wallsFull,
  selected,
  ceiling,
  showLabel,
  interactive,
  onSelectRoom,
  onEnterRoom,
}: RoomUnitProps) {
  const w = room.width;
  const d = room.height;
  const rx = room.x + w / 2;
  const rz = room.y + d / 2;
  const isBalcony = room.type === 'balcony';
  const extSides = useMemo(() => new Set(roomSides(room, fp)), [room, fp]);
  const floorTex = useMemo(() => getFloorTexture(room.type, w, d, palette.floor), [room.type, w, d, palette.floor]);

  const hasUserObjects = useMemo(
    () =>
      floorObjects.some((o) => {
        const ox = o.x + o.width / 2;
        const oy = o.y + o.depth / 2;
        return ox >= room.x - 0.05 && ox <= room.x + room.width + 0.05 && oy >= room.y - 0.05 && oy <= room.y + room.height + 0.05;
      }),
    [floorObjects, room.x, room.y, room.width, room.height],
  );

  const interiorColor = mixHex(palette.wall, '#f7f3ec', 0.32);
  const exteriorColor = mixHex(palette.wall, '#ffffff', 0.04);
  const baseSlab = mixHex(palette.frames, '#0b141e', 0.35);
  const doorH = Math.min(2.08, Math.max(0.9, visH - 0.12));

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!interactive || e.delta > 6) return;
    e.stopPropagation();
    onSelectRoom(room.id);
  };
  const handleDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!interactive || e.delta > 6) return;
    e.stopPropagation();
    onEnterRoom(room.id);
  };

  return (
    <group position={[rx, 0, rz]}>
      {/* slab + textured floor */}
      <Box position={[0, -0.06, 0]} size={[w + 0.04, 0.12, d + 0.04]} color={baseSlab} roughness={0.9} castShadow={false} receiveShadow={false} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.002, 0]}
        receiveShadow={false}
        onClick={interactive ? handleClick : undefined}
        onDoubleClick={interactive ? handleDoubleClick : undefined}
      >
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial map={floorTex} roughness={0.84} metalness={0.02} />
      </mesh>

      {/* perimeter walls, windows, door gaps, railings */}
      {SIDES.map((side) => {
        const span = side === 'north' || side === 'south' ? w : d;
        const ext = extSides.has(side);
        if (isBalcony && ext) {
          return <RailingSide key={side} w={w} d={d} side={side} wallH={wallHFull} />;
        }
        const gaps = gapsForSide(graph, room, side);
        const openings: WallOpening[] = [];
        for (const g of gaps) {
          if (g.width <= 0.05) continue;
          openings.push({ a: g.t - g.width / 2, b: g.t + g.width / 2, y0: 0, y1: doorH });
        }
        let windowInfo: { width: number; sill: number; head: number } | null = null;
        if (wallsFull && ext && gaps.length === 0 && !['garage', 'storage', 'stairs'].includes(room.type)) {
          const spec = windowSpec(room.type);
          if (spec) {
            const winW = Math.min(spec.maxW, span * spec.frac, span - 0.5);
            const head = Math.min(spec.head, visH - 0.16);
            const sill = Math.min(spec.sill, head - 0.6);
            const winH = head - sill;
            if (winW >= 0.65 && winH >= 0.4) {
              windowInfo = { width: winW, sill, head };
              openings.push({ a: -winW / 2, b: winW / 2, y0: sill, y1: head });
            }
          }
        }

        const interiorPieces = buildCutPieces(w, d, side, span, WALL_LAYER, WALL_LAYER / 2, visH, interiorColor, 0.94, openings);
        const exteriorPieces = ext
          ? buildCutPieces(w, d, side, span, WALL_LAYER, -WALL_LAYER / 2, visH, exteriorColor, 0.9, openings)
          : null;

        // door casings, thresholds and open leaves only on the primary side
        const framePieces: WallPiece[] = [];
        for (const g of gaps) {
          if (!g.primary) continue;
          const hF = Math.min(visH, doorH + 0.05);
          const jl = wallBoxLocal(w, d, side, g.t - g.width / 2 - 0.035, hF / 2, 0.07, hF, 0.19, 0);
          const jr = wallBoxLocal(w, d, side, g.t + g.width / 2 + 0.035, hF / 2, 0.07, hF, 0.19, 0);
          framePieces.push({ pos: jl.pos, size: jl.size, color: palette.frames, roughness: 0.65 });
          framePieces.push({ pos: jr.pos, size: jr.size, color: palette.frames, roughness: 0.65 });
          const headH = Math.min(0.09, Math.max(0, visH - doorH - 0.005));
          if (headH >= 0.015) {
            const hb = wallBoxLocal(w, d, side, g.t, doorH + 0.003 + headH / 2, g.width + 0.14, headH, 0.19, 0);
            framePieces.push({ pos: hb.pos, size: hb.size, color: palette.frames, roughness: 0.65 });
          }
          const th = wallBoxLocal(w, d, side, g.t, 0.014, g.width, 0.028, 0.19, 0);
          framePieces.push({ pos: th.pos, size: th.size, color: mixHex(palette.door, '#000000', 0.25), roughness: 0.7 });
        }

        const skirting: WallPiece[] = [];
        if (!isBalcony) {
          const lo = -span / 2;
          const hi = span / 2;
          const cuts = gaps
            .map((g) => [g.t - g.width / 2 - 0.03, g.t + g.width / 2 + 0.03] as [number, number])
            .sort((a, b) => a[0] - b[0]);
          let cursor = lo;
          const addSkirt = (a: number, b: number) => {
            if (b - a < 0.05) return;
            const box = wallBoxLocal(w, d, side, (a + b) / 2, 0.055, b - a, 0.11, 0.028, WALL_LAYER + 0.014);
            skirting.push({ pos: box.pos, size: box.size, color: mixHex(palette.trim, palette.wall, 0.18), roughness: 0.62 });
          };
          for (const [a, b] of cuts) {
            if (b <= cursor) continue;
            addSkirt(cursor, Math.max(cursor, a));
            cursor = Math.max(cursor, b);
          }
          addSkirt(cursor, hi);
        }

        return (
          <group key={side}>
            <WallBoxes pieces={interiorPieces} />
            {skirting.length > 0 && <WallBoxes pieces={skirting} />}
            {exteriorPieces && <WallBoxes pieces={exteriorPieces} />}
            {windowInfo && (
              <WindowInsert w={w} d={d} side={side} width={windowInfo.width} sill={windowInfo.sill} head={windowInfo.head} frames={palette.frames} trim={palette.trim} />
            )}
            {framePieces.length > 0 && <WallBoxes pieces={framePieces} />}
            {gaps
              .filter((g) => g.primary)
              .map((g, i) => (
                <DoorLeaf key={`${g.portalId ?? 'entry'}-${i}`} w={w} d={d} side={side} t={g.t} width={g.width} doorH={doorH} color={palette.door} />
              ))}
          </group>
        );
      })}

      {/* built-in dressing only until the user adds their own assets */}
      {room.type === 'stairs' ? (
        <Stairs rx={0} rz={0} w={w} d={d} wallBase={0.012} wallH={wallHFull} color={mixHex(palette.wall, palette.floor, 0.65)} />
      ) : !hasUserObjects ? (
        <Furniture type={room.type} rx={0} rz={0} w={w} d={d} fy={0.014} palette={palette} />
      ) : null}

      {ceiling && !isBalcony && (
        <group>
          {/* enclosed ceiling slab, recessed warm downlight and cornice */}
          <Box
            position={[0, wallHFull - 0.035, 0]}
            size={[w - 0.02, 0.07, d - 0.02]}
            color={mixHex(palette.trim, '#f3eee4', 0.5)}
            roughness={0.95}
            castShadow={false}
            receiveShadow={false}
          />
          <mesh position={[0, wallHFull - 0.075, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => undefined}>
            <circleGeometry args={[clamp(Math.min(w, d) * 0.1, 0.12, 0.3), 28]} />
            <meshStandardMaterial color="#fff4dc" emissive="#ffe9bf" emissiveIntensity={1.25} roughness={0.4} toneMapped={false} />
          </mesh>
          <mesh position={[0, wallHFull - 0.078, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => undefined}>
            <ringGeometry args={[clamp(Math.min(w, d) * 0.1, 0.12, 0.3) + 0.015, clamp(Math.min(w, d) * 0.1, 0.12, 0.3) + 0.05, 28]} />
            <meshStandardMaterial color="#c9c2b4" roughness={0.5} metalness={0.3} />
          </mesh>
        </group>
      )}

      {selected && <RoomSelectionFrame w={w} d={d} />}
      {showLabel && (
        <LabelSprite text={room.name} position={[0, visH + 0.55, 0]} height={0.42} accent={selected ? STRIP_COLOR : ROOM_TYPE_COLOR(room.type)} />
      )}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Scene objects (draggable in overview, passive in walkthrough)
// ---------------------------------------------------------------------------

function ObjectSelection({ w, d }: { w: number; d: number }) {
  const t = 0.045;
  const pad = 0.045;
  const W = w + pad * 2;
  const D = d + pad * 2;
  const y = 0.025;
  return (
    <group>
      <Box position={[0, y, -D / 2]} size={[W, 0.02, t]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.9} castShadow={false} receiveShadow={false} />
      <Box position={[0, y, D / 2]} size={[W, 0.02, t]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.9} castShadow={false} receiveShadow={false} />
      <Box position={[-W / 2, y, 0]} size={[t, 0.02, D]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.9} castShadow={false} receiveShadow={false} />
      <Box position={[W / 2, y, 0]} size={[t, 0.02, D]} color={STRIP_COLOR} emissive={STRIP_COLOR} emissiveIntensity={0.9} castShadow={false} receiveShadow={false} />
    </group>
  );
}

interface ObjectLayerProps {
  objects: SceneObject[];
  floorIdx: number;
  cx: number;
  cy: number;
  fp: { x: number; y: number; width: number; height: number };
  selectedId: string | null;
  interactive: boolean;
}

function ObjectLayer({ objects, floorIdx, cx, cy, fp, selectedId, interactive }: ObjectLayerProps) {
  const { camera, gl, controls } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.015), []);
  const hit = useMemo(() => new THREE.Vector3(), []);

  const project = useCallback(
    (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return null;
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
      return raycaster.ray.intersectPlane(plane, hit) ? hit : null;
    },
    [camera, gl, hit, plane, raycaster],
  );

  const startDrag = useCallback(
    (e: ThreeEvent<PointerEvent>, o: SceneObject) => {
      if (!interactive || e.nativeEvent.button !== 0) return;
      e.stopPropagation();
      const st = useStudio.getState();
      st.select({ kind: 'object', id: o.id });
      const p = project(e.nativeEvent.clientX, e.nativeEvent.clientY);
      if (!p) return;
      const ctrl = controls as unknown as { enabled?: boolean } | null;
      if (ctrl) ctrl.enabled = false;
      st.beginGesture();
      const objCx = o.x + o.width / 2 - cx;
      const objCz = o.y + o.depth / 2 - cy;
      const drag = { id: o.id, width: o.width, depth: o.depth, offX: objCx - p.x, offZ: objCz - p.z };
      const onMove = (ev: PointerEvent) => {
        const q = project(ev.clientX, ev.clientY);
        if (!q) return;
        const halfW = Math.min(drag.width / 2, fp.width / 2);
        const halfD = Math.min(drag.depth / 2, fp.height / 2);
        const lx = clamp(q.x + drag.offX, fp.x + halfW, fp.x + fp.width - halfW);
        const lz = clamp(q.z + drag.offZ, fp.y + halfD, fp.y + fp.height - halfD);
        const planX = Math.round((lx + cx - drag.width / 2) * 1000) / 1000;
        const planY = Math.round((lz + cy - drag.depth / 2) * 1000) / 1000;
        useStudio.getState().updateObject(drag.id, { x: planX, y: planY }, { history: false });
      };
      const finish = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        if (ctrl) ctrl.enabled = true;
        useStudio.getState().endGesture();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [controls, cx, cy, fp, interactive, project],
  );

  const list = objects.filter((o) => o.floor === floorIdx);
  return (
    <group>
      {list.map((o) => {
        const lx = o.x + o.width / 2 - cx;
        const lz = o.y + o.depth / 2 - cy;
        const selected = interactive && selectedId === o.id;
        const hitH = Math.max(0.1, o.height);
        return (
          <group key={o.id} position={[lx, 0.012, lz]} rotation={[0, -(o.rotation * Math.PI) / 180, 0]}>
            <AssetModel kind={o.asset} width={o.width} depth={o.depth} height={o.height} color={o.color} />
            {selected && <ObjectSelection w={o.width} d={o.depth} />}
            {interactive && (
              <mesh
                position={[0, hitH / 2, 0]}
                onPointerDown={(e) => startDrag(e, o)}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = 'grab';
                }}
                onPointerOut={() => {
                  document.body.style.cursor = 'auto';
                }}
              >
                <boxGeometry args={[Math.max(0.14, o.width), hitH, Math.max(0.14, o.depth)]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

// ---------------------------------------------------------------------------
// 3D path overlay: amber room-to-room ribbons + portal rings + cyan entry
// ---------------------------------------------------------------------------

function entryPoint(e: { side: Side; pos: number; center: number }): { x: number; z: number } {
  if (e.side === 'north' || e.side === 'south') return { x: e.center, z: e.pos };
  return { x: e.pos, z: e.center };
}

function buildPathSegments(rooms: Room[], graph: NavGraph): PathSegment[] {
  const centers = new Map<string, { x: number; z: number }>();
  for (const r of rooms) centers.set(r.id, { x: r.x + r.width / 2, z: r.y + r.height / 2 });
  const segs: PathSegment[] = [];
  for (const p of graph.portals) {
    const mx = p.axis === 'vertical' ? p.pos : p.center;
    const mz = p.axis === 'vertical' ? p.center : p.pos;
    const ca = centers.get(p.a);
    const cb = centers.get(p.b);
    if (ca) segs.push({ kind: 'portal', from: p.a, to: p.b, x1: ca.x, z1: ca.z, x2: mx, z2: mz, portalId: p.id });
    if (cb) segs.push({ kind: 'portal', from: p.b, to: p.a, x1: cb.x, z1: cb.z, x2: mx, z2: mz, portalId: p.id });
  }
  const e = graph.entry;
  if (e) {
    const c = centers.get(e.roomId);
    if (c) {
      const ep = entryPoint(e);
      segs.push({ kind: 'entry', from: 'entry', to: e.roomId, x1: ep.x, z1: ep.z, x2: c.x, z2: c.z, portalId: null });
    }
  }
  return segs;
}

function RibbonMesh({
  x1,
  z1,
  x2,
  z2,
  width,
  y,
  color,
  opacity,
  name,
}: {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  y: number;
  color: string;
  opacity: number;
  name: string;
}) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.02) return null;
  const rot = Math.atan2(-dz, dx);
  return (
    <mesh name={name} position={[(x1 + x2) / 2, y, (z1 + z2) / 2]} rotation={[0, rot, 0]} raycast={() => undefined} renderOrder={3}>
      <boxGeometry args={[len, 0.008, width]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function PathsOverlay({ graph, segments }: { graph: NavGraph; segments: PathSegment[] }) {
  const ep = graph.entry ? entryPoint(graph.entry) : null;
  const entryOuter = graph.entry ? clamp(graph.entry.width * 0.3, 0.24, 0.36) : 0.3;
  return (
    <group>
      {segments.map((s, i) => {
        const entry = s.kind === 'entry';
        return (
          <group key={i}>
            <RibbonMesh
              x1={s.x1}
              z1={s.z1}
              x2={s.x2}
              z2={s.z2}
              width={0.24}
              y={0.032}
              color={entry ? '#38bdf8' : '#ff9d2e'}
              opacity={entry ? 0.22 : 0.24}
              name="i3d-path-glow"
            />
            <RibbonMesh
              x1={s.x1}
              z1={s.z1}
              x2={s.x2}
              z2={s.z2}
              width={0.085}
              y={0.042}
              color={entry ? '#8fe6ff' : '#ffd27d'}
              opacity={0.95}
              name="i3d-path-ribbon"
            />
          </group>
        );
      })}
      {graph.portals.map((p) => {
        const mx = p.axis === 'vertical' ? p.pos : p.center;
        const mz = p.axis === 'vertical' ? p.center : p.pos;
        const outer = clamp(p.width * 0.3, 0.24, 0.36);
        return (
          <group key={p.id}>
            <mesh name="i3d-portal-ring" position={[mx, 0.046, mz]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined} renderOrder={4}>
              <ringGeometry args={[outer - 0.075, outer, 28]} />
              <meshBasicMaterial color="#ffe0a8" transparent opacity={0.95} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
            </mesh>
            <mesh position={[mx, 0.036, mz]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined} renderOrder={2}>
              <circleGeometry args={[outer, 24]} />
              <meshBasicMaterial color="#ffb347" transparent opacity={0.15} depthWrite={false} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      {ep && (
        <group>
          <mesh name="i3d-entry-ring" position={[ep.x, 0.048, ep.z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined} renderOrder={4}>
            <ringGeometry args={[entryOuter - 0.08, entryOuter, 28]} />
            <meshBasicMaterial color="#b9f0ff" transparent opacity={0.95} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh position={[ep.x, 0.037, ep.z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined} renderOrder={2}>
            <circleGeometry args={[entryOuter, 24]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.18} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Overview camera: unrestricted 360° orbit / zoom / pan around the whole floor
// ---------------------------------------------------------------------------

function OverviewControls({ fp }: { fp: { x: number; y: number; width: number; height: number } }) {
  const { camera } = useThree();
  const ctrlRef = useRef<OrbitControlsImpl | null>(null);
  const lastPubRef = useRef(-1);
  const radius = Math.max(fp.width, fp.height, 8);
  const dist = clamp(radius * 1.22, 7.5, 48);
  const maxDist = Math.max(40, radius * 3.2);

  useEffect(() => {
    publishWalk(null);
    const cam = camera as THREE.PerspectiveCamera;
    cam.fov = 46;
    cam.near = 0.05;
    cam.far = 220;
    cam.updateProjectionMatrix();
    const target = new THREE.Vector3(0, 0.45, 0);
    const az = 0.72;
    const polar = 1.02;
    camera.position.set(
      target.x + dist * Math.sin(polar) * Math.sin(az),
      target.y + dist * Math.cos(polar),
      target.z + dist * Math.sin(polar) * Math.cos(az),
    );
    camera.lookAt(target);
    const c = ctrlRef.current;
    if (c) {
      c.target.copy(target);
      c.minDistance = 2.2;
      c.maxDistance = maxDist;
      c.update();
      publishCam(camSnapshot(camera, c.target));
    } else {
      publishCam(camSnapshot(camera, target));
    }
    lastPubRef.current = -1;
  }, [camera, dist, maxDist]);

  useFrame((state) => {
    const c = ctrlRef.current;
    if (!c) return;
    const t = state.clock.elapsedTime;
    if (lastPubRef.current < 0 || t - lastPubRef.current >= 0.1) {
      lastPubRef.current = t;
      publishCam(camSnapshot(camera, c.target));
    }
  });

  return (
    <OrbitControls
      ref={ctrlRef}
      makeDefault
      enablePan
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.65}
      zoomSpeed={0.8}
      minDistance={2.2}
      maxDistance={maxDist}
      minPolarAngle={0.1}
      maxPolarAngle={Math.PI / 2 - 0.035}
    />
  );
}

// ---------------------------------------------------------------------------
// Walkthrough: third-person avatar + camera-relative controls + collision
// ---------------------------------------------------------------------------

interface WalkPadState {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  jump: boolean;
}

interface WalkPos {
  x: number;
  z: number;
  y: number;
  vy: number;
  grounded: boolean;
}

interface WallSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const WALK_KEYS = [
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyQ', 'KeyE', 'Space', 'ShiftLeft', 'ShiftRight',
];

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/** Distance along a 2D ray to an axis-aligned box, or null when it misses. */
function rayAabb2D(ox: number, oz: number, dx: number, dz: number, x0: number, z0: number, x1: number, z1: number): number | null {
  let tmin = 0;
  let tmax = Infinity;
  const slabs: [number, number, number, number][] = [
    [ox, dx, x0, x1],
    [oz, dz, z0, z1],
  ];
  for (const [o, d, lo, hi] of slabs) {
    if (Math.abs(d) < 1e-6) {
      if (o < lo || o > hi) return null;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin > 0 ? tmin : null;
}

interface SpawnRect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/**
 * Conservative footprints of the procedural built-in <Furniture> dressing,
 * expressed in room-centred coordinates (x right, z/south positive). Used to
 * keep the avatar from spawning inside a sofa, bed or table in an unfurnished
 * (zero placed assets) room.
 */
function builtinFootprints(type: string, w: number, d: number): SpawnRect[] {
  const R = (cx: number, cz: number, rw: number, rd: number): SpawnRect => ({
    x0: cx - rw / 2,
    z0: cz - rd / 2,
    x1: cx + rw / 2,
    z1: cz + rd / 2,
  });
  switch (type) {
    case 'living':
      return [
        R(0, -d * 0.24, Math.min(w * 0.48, 2.6), Math.min(d * 0.2, 0.95)),
        R(0, d * 0.04, Math.min(w * 0.26, 1.3), Math.min(d * 0.16, 0.7)),
        R(0, d * 0.37, Math.min(w * 0.4, 1.9), 0.34),
        R(w * 0.35, -d * 0.33, 0.6, 0.6),
      ];
    case 'bedroom':
    case 'kids':
      return [
        R(-w * 0.08, -d * 0.04, Math.min(w * 0.44, 1.85), Math.min(d * 0.52, 2.1)),
        R(w / 2 - 0.34, d * 0.15, 0.62, Math.min(d * 0.42, 1.5)),
        R(-w * 0.08 - Math.min(w * 0.44, 1.85) / 2 - 0.34, -d * 0.04 - Math.min(d * 0.52, 2.1) / 2 + 0.15, 0.42, 0.4),
        R(-w * 0.08 + Math.min(w * 0.44, 1.85) / 2 + 0.34, -d * 0.04 - Math.min(d * 0.52, 2.1) / 2 + 0.15, 0.42, 0.4),
      ];
    case 'kitchen':
      return [
        R(-w * 0.04, -d * 0.34, Math.min(w * 0.72, 3.4), 0.62),
        R(Math.min(w / 2 - 0.46, -w * 0.04 + Math.min(w * 0.72, 3.4) / 2 + 0.5), -d * 0.34, 0.76, 0.72),
      ];
    case 'dining':
      return [R(0, 0, Math.min(w * 0.46, 1.95) + 0.9, Math.min(d * 0.3, 0.95) + 1.0)];
    case 'bathroom':
      return [
        R(-w / 2 + Math.min(w * 0.42, 1.6) / 2 + 0.14, -d / 2 + Math.min(d * 0.34, 0.78) / 2 + 0.14, Math.min(w * 0.42, 1.6), Math.min(d * 0.34, 0.78)),
        R(w / 2 - 0.52, -d / 2 + 0.46, 0.5, 0.66),
        R(w / 2 - 0.32, d * 0.1, 0.54, 0.48),
      ];
    case 'study':
      return [
        R(-w * 0.06, -d * 0.2, Math.min(w * 0.56, 1.7), 0.72),
        R(-w * 0.06, -d * 0.2 + 0.78, 0.5, 0.5),
        R(w / 2 - 0.28, d * 0.14, 0.36, Math.min(d * 0.5, 1.3)),
      ];
    case 'office':
      return [
        R(-w * 0.22, -d * 0.2, Math.min(w * 0.28, 1.35), 0.7),
        R(w * 0.22, -d * 0.2, Math.min(w * 0.28, 1.35), 0.7),
        R(0, d * 0.2, Math.min(w * 0.28, 1.35), 0.7),
      ];
    case 'conference':
      return [R(0, 0, Math.min(w * 0.54, 3.2) + 0.9, Math.min(d * 0.34, 1.3) + 1.0)];
    case 'reception':
      return [R(0, d * 0.12, Math.min(w * 0.62, 2.8), 0.7), R(0, d * 0.12 - 0.8, 0.55, 0.55)];
    case 'shop':
      return [
        R(-w * 0.27, -d * 0.06, Math.min(w * 0.2, 1.5), Math.min(d * 0.5, 2)),
        R(0, -d * 0.06, Math.min(w * 0.2, 1.5), Math.min(d * 0.5, 2)),
        R(w * 0.27, -d * 0.06, Math.min(w * 0.2, 1.5), Math.min(d * 0.5, 2)),
        R(w * 0.26, d / 2 - 0.75, Math.min(w * 0.18, 1.4), 0.66),
      ];
    case 'laundry':
      return [
        R(-w * 0.24, -d * 0.28, 0.68, 0.68),
        R(-w * 0.24 + 0.74, -d * 0.28, 0.68, 0.68),
        R(w * 0.16, -d * 0.28, Math.min(w * 0.48, 1.6), 0.66),
      ];
    case 'storage':
      return [
        R(-Math.min(w * 0.22, 0.72), -d * 0.32, Math.min(w * 0.36, 1.1), 0.5),
        R(Math.min(w * 0.22, 0.72), -d * 0.32, Math.min(w * 0.36, 1.1), 0.5),
      ];
    case 'garage':
      return [R(0, 0, 2.1, 4.4)];
    default:
      return [];
  }
}

function circleHitsRect(x: number, z: number, radius: number, rc: SpawnRect, pad = 0): boolean {
  const nx = clamp(x, rc.x0 - pad, rc.x1 + pad);
  const nz = clamp(z, rc.z0 - pad, rc.z1 + pad);
  return Math.hypot(x - nx, z - nz) < radius;
}

function distToRect(x: number, z: number, rc: SpawnRect): number {
  const dx = Math.max(rc.x0 - x, 0, x - rc.x1);
  const dz = Math.max(rc.z0 - z, 0, z - rc.z1);
  return Math.hypot(dx, dz);
}

interface WalkSpawn {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
}

/**
 * Choose where the avatar starts (and the initial camera side).
 *
 * Furnished rooms keep the historical room-centre spawn (the auto-placement
 * engine keeps that zone clear). Unfurnished rooms spawn just inside a door so
 * the avatar never stands on the procedural built-in furniture, and the
 * camera starts on the door side looking into the room.
 */
function resolveWalkSpawn(args: {
  room: Room | undefined;
  graph: NavGraph;
  rooms: Room[];
  wallSegments: { x1: number; y1: number; x2: number; y2: number }[];
  objectsLocal: SceneObject[];
}): WalkSpawn {
  const { room, graph, rooms, wallSegments, objectsLocal } = args;
  if (!room) return { x: 0, z: 0, dirX: 0, dirZ: 1 };
  const rcx = room.x + room.width / 2;
  const rcz = room.y + room.height / 2;

  const inRoomObjects = objectsLocal.filter((o) => {
    const ox = o.x + o.width / 2;
    const oz = o.y + o.depth / 2;
    return ox >= room.x && ox <= room.x + room.width && oz >= room.y && oz <= room.y + room.height;
  });

  // Furniture footprints the avatar must not spawn inside. Placed assets use
  // their stored (already rotation-aware) AABB; empty rooms additionally use
  // the procedural built-in dressing footprints. Flat rugs stay walkable.
  const obstacles: SpawnRect[] = inRoomObjects
    .filter((o) => o.height >= 0.25)
    .map((o) => ({ x0: o.x, z0: o.y, x1: o.x + o.width, z1: o.y + o.depth }));
  if (inRoomObjects.length === 0) {
    for (const rc of builtinFootprints(room.type, room.width, room.height)) {
      obstacles.push({ x0: rcx + rc.x0, z0: rcz + rc.z0, x1: rcx + rc.x1, z1: rcz + rc.z1 });
    }
  }
  const blocked = (x: number, z: number) =>
    obstacles.some((rc) => circleHitsRect(x, z, BODY_R * 0.95, rc, 0.06));

  // Door leaves swing into the room; keep the avatar and camera clear of the
  // portal zone so a leaf never fills the first-person frame.
  const entry = graph.entry;
  const doorPoints: { x: number; z: number }[] = [];
  for (const p of graph.portals) {
    if (p.a === room.id || p.b === room.id) {
      if (p.axis === 'vertical') doorPoints.push({ x: p.pos, z: p.center });
      else doorPoints.push({ x: p.center, z: p.pos });
    }
  }
  if (entry && entry.roomId === room.id) {
    if (entry.side === 'north' || entry.side === 'south') doorPoints.push({ x: entry.center, z: entry.pos });
    else doorPoints.push({ x: entry.pos, z: entry.center });
  }
  const nearDoor = (x: number, z: number, pad: number) =>
    doorPoints.some((dp) => Math.hypot(x - dp.x, z - dp.z) < pad);

  const CAM_DIST = 2.35;

  // Camera endpoint must stay inside the room and out of furniture.
  const cameraPoseOk = (x: number, z: number, dx: number, dz: number): boolean => {
    const ex = x + dx * CAM_DIST;
    const ez = z + dz * CAM_DIST;
    if (
      ex < room.x + 0.15 ||
      ex > room.x + room.width - 0.15 ||
      ez < room.y + 0.15 ||
      ez > room.y + room.height - 0.15
    ) {
      return false;
    }
    for (const rc of obstacles) {
      if (circleHitsRect(ex, ez, 0.18, rc, 0.04)) return false;
    }
    return true;
  };

  // Pick the initial camera direction: the classic +Z framing when it works,
  // otherwise the direction with the longest clear interior view.
  const chooseDir = (x: number, z: number): { dirX: number; dirZ: number } => {
    if (cameraPoseOk(x, z, 0, 1)) return { dirX: 0, dirZ: 1 };
    let best: { dirX: number; dirZ: number; score: number } = { dirX: 0, dirZ: 1, score: -Infinity };
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      if (!cameraPoseOk(x, z, dx, dz)) continue;
      const wall = rayWallDistance(wallSegments, x, z, dx, dz, 3.0);
      const score = Math.min(wall, 2.8) + (k === 0 ? 0.05 : 0);
      if (score > best.score) best = { dirX: dx, dirZ: dz, score };
    }
    return { dirX: best.dirX, dirZ: best.dirZ };
  };

  // Avatar point must be inside the room, clear of walls/doors/furniture.
  const avatarOk = (x: number, z: number, strictFurniture = true): boolean => {
    if (
      x < room.x + BODY_R ||
      x > room.x + room.width - BODY_R ||
      z < room.y + BODY_R ||
      z > room.y + room.height - BODY_R
    ) {
      return false;
    }
    if (!isWalkable(graph, rooms, x, z, BODY_R)) return false;
    if (nearDoor(x, z, 0.7)) return false;
    if (strictFurniture && blocked(x, z)) return false;
    return true;
  };

  // 1) Room centre when the exact centre is not inside furniture — this
  //    preserves the curated showcase framing (a lamp may graze the radius).
  const centreInsideFurniture = obstacles.some((rc) => circleHitsRect(rcx, rcz, 0.02, rc, 0));
  if (!centreInsideFurniture && avatarOk(rcx, rcz, false)) {
    return { x: rcx, z: rcz, ...chooseDir(rcx, rcz) };
  }

  // 2) Expanding ring around the centre: nearest clear patch of floor.
  for (const rad of [0.45, 0.8, 1.15, 1.5, 1.9, 2.3]) {
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2;
      const x = Math.round((rcx + Math.cos(a) * rad) * 100) / 100;
      const z = Math.round((rcz + Math.sin(a) * rad) * 100) / 100;
      if (!avatarOk(x, z)) continue;
      return { x, z, ...chooseDir(x, z) };
    }
  }

  // 3) Full grid fallback for unusually crowded / shaped rooms.
  let best: (WalkSpawn & { score: number }) | null = null;
  for (let gx = room.x + 0.5; gx <= room.x + room.width - 0.5 + 1e-6; gx += 0.55) {
    for (let gz = room.y + 0.5; gz <= room.y + room.height - 0.5 + 1e-6; gz += 0.55) {
      const x = Math.round(gx * 100) / 100;
      const z = Math.round(gz * 100) / 100;
      if (!avatarOk(x, z)) continue;
      const d = chooseDir(x, z);
      const objClear = Math.min(...obstacles.map((rc) => distToRect(x, z, rc)), 2.4);
      const wallClear = Math.min(x - room.x, room.x + room.width - x, z - room.y, room.y + room.height - z);
      const score = objClear * 1.3 + Math.min(wallClear, 1.5) * 0.5;
      if (!best || score > best.score) best = { x, z, dirX: d.dirX, dirZ: d.dirZ, score };
    }
  }
  if (best) return { x: best.x, z: best.z, dirX: best.dirX, dirZ: best.dirZ };
  return { x: rcx, z: rcz, dirX: 0, dirZ: 1 };
}

function WalkControls({
  rooms,
  graph,
  wallSegments,
  avatar,
  startRoomId,
  teleportNonce,
  padRef,
  objects,
  cx,
  cy,
}: {
  rooms: Room[];
  graph: NavGraph;
  wallSegments: WallSeg[];
  avatar: AvatarKind;
  startRoomId: string;
  teleportNonce: number;
  padRef: MutableRefObject<WalkPadState>;
  objects: SceneObject[];
  cx: number;
  cy: number;
}) {
  const { camera } = useThree();
  const ctrlRef = useRef<OrbitControlsImpl | null>(null);
  const avatarRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const shadowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const animRef = useRef<AvatarAnimState>({ phase: 0, moveBlend: 0, airborne: 0 });
  const pressedRef = useRef<Set<string>>(new Set());
  const jumpQueuedRef = useRef(false);
  const lastNonceRef = useRef(teleportNonce);
  const lastPubRef = useRef(-1);
  const needCameraResetRef = useRef(true);
  const yawRef = useRef(Math.PI);
  const camDirRef = useRef<{ x: number; z: number }>({ x: 0, z: 1 });

  // Scene objects arrive in world plan coordinates; the walk simulation works
  // in the house-centred local frame.
  const objectsLocal = useMemo(
    () => objects.map((o) => ({ ...o, x: o.x - cx, y: o.y - cy })),
    [objects, cx, cy],
  );

  const spawnForRoom = (roomId: string | undefined): WalkSpawn => {
    const room = rooms.find((r) => r.id === roomId) ?? rooms[0];
    return resolveWalkSpawn({ room, graph, rooms, wallSegments, objectsLocal });
  };

  const posRef = useRef<WalkPos | null>(null);
  if (!posRef.current) {
    const spawn = spawnForRoom(startRoomId);
    camDirRef.current = { x: spawn.dirX, z: spawn.dirZ };
    posRef.current = {
      x: spawn.x,
      z: spawn.z,
      y: 0,
      vy: 0,
      grounded: true,
    };
  }
  const currentRoomRef = useRef<string | null>(null);
  if (currentRoomRef.current === null) {
    currentRoomRef.current = rooms.find((r) => r.id === startRoomId)?.id ?? rooms[0]?.id ?? null;
  }

  // Camera format on mount.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.fov = 58;
    cam.near = 0.05;
    cam.far = 220;
    cam.updateProjectionMatrix();
    needCameraResetRef.current = true;
    lastPubRef.current = -1;
  }, [camera]);

  // Teleport when a room chip / room list / reset action bumps the nonce.
  useEffect(() => {
    if (lastNonceRef.current === teleportNonce) return;
    lastNonceRef.current = teleportNonce;
    const room = rooms.find((r) => r.id === startRoomId) ?? rooms[0];
    if (!room) return;
    const spawn = resolveWalkSpawn({ room, graph, rooms, wallSegments, objectsLocal });
    camDirRef.current = { x: spawn.dirX, z: spawn.dirZ };
    posRef.current = {
      x: spawn.x,
      z: spawn.z,
      y: 0,
      vy: 0,
      grounded: true,
    };
    currentRoomRef.current = room.id;
    needCameraResetRef.current = true;
    yawRef.current = Math.PI;
    pressedRef.current.clear();
    jumpQueuedRef.current = false;
    const pad = padRef.current;
    pad.forward = false;
    pad.back = false;
    pad.left = false;
    pad.right = false;
    pad.turnLeft = false;
    pad.turnRight = false;
    pad.jump = false;
    const anim = animRef.current;
    anim.phase = 0;
    anim.moveBlend = 0;
    anim.airborne = 0;
    lastPubRef.current = -1;
  }, [teleportNonce, startRoomId, rooms, padRef]);

  // Keyboard state (WASD/arrows, Q/E camera turn, Space jump, Shift run).
  useEffect(() => {
    const pressed = pressedRef.current;
    const relevant = new Set(WALK_KEYS);
    const onDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (!relevant.has(e.code)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) jumpQueuedRef.current = true;
      } else if (e.code.startsWith('Arrow')) {
        e.preventDefault();
      }
      pressed.add(e.code);
    };
    const onUp = (e: KeyboardEvent) => {
      pressed.delete(e.code);
    };
    const onBlur = () => {
      pressed.clear();
      jumpQueuedRef.current = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      pressed.clear();
    };
  }, []);

  // Reset shared pad flags + debug walk state when leaving walkthrough.
  useEffect(
    () => () => {
      const pad = padRef.current;
      pad.forward = false;
      pad.back = false;
      pad.left = false;
      pad.right = false;
      pad.turnLeft = false;
      pad.turnRight = false;
      pad.jump = false;
      publishWalk(null);
    },
    [padRef],
  );

  useFrame((state, rawDelta) => {
    const ctrl = ctrlRef.current;
    const pos = posRef.current;
    if (!ctrl || !pos) return;
    const dt = Math.min(0.05, Math.max(0.001, rawDelta));

    // Re-seat the camera behind the avatar after mount / teleport.
    if (needCameraResetRef.current) {
      needCameraResetRef.current = false;
      const ty0 = 1.32 + pos.y;
      ctrl.target.set(pos.x, ty0, pos.z);
      const cd = camDirRef.current;
      camera.position.set(pos.x + cd.x * SPAWN_OFFSET[2], ty0 + SPAWN_OFFSET[1], pos.z + cd.z * SPAWN_OFFSET[2]);
      ctrl.minDistance = 1.3;
      ctrl.maxDistance = 7.5;
      ctrl.update();
    }

    const pressed = pressedRef.current;
    const pad = padRef.current;
    const fwdIn =
      (pressed.has('KeyW') || pressed.has('ArrowUp') || pad.forward ? 1 : 0) -
      (pressed.has('KeyS') || pressed.has('ArrowDown') || pad.back ? 1 : 0);
    const strafeIn =
      (pressed.has('KeyD') || pressed.has('ArrowRight') || pad.right ? 1 : 0) -
      (pressed.has('KeyA') || pressed.has('ArrowLeft') || pad.left ? 1 : 0);
    const turnIn =
      (pressed.has('KeyQ') || pad.turnLeft ? 1 : 0) -
      (pressed.has('KeyE') || pad.turnRight ? 1 : 0);
    const running = pressed.has('ShiftLeft') || pressed.has('ShiftRight');

    // Camera-relative horizontal movement.
    let fwdX = ctrl.target.x - camera.position.x;
    let fwdZ = ctrl.target.z - camera.position.z;
    const fl = Math.hypot(fwdX, fwdZ);
    if (fl < 1e-4) {
      fwdX = 0;
      fwdZ = -1;
    } else {
      fwdX /= fl;
      fwdZ /= fl;
    }
    const rightX = -fwdZ;
    const rightZ = fwdX;
    let mx = fwdX * fwdIn + rightX * strafeIn;
    let mz = fwdZ * fwdIn + rightZ * strafeIn;
    const ml = Math.hypot(mx, mz);
    const moving = ml > 1e-4;
    if (moving) {
      mx /= ml;
      mz /= ml;
      const speed = running ? 4.4 : 2.35;
      const nx = pos.x + mx * speed * dt;
      const nz = pos.z + mz * speed * dt;
      if (isWalkable(graph, rooms, nx, nz, BODY_R)) {
        pos.x = nx;
        pos.z = nz;
      } else {
        if (isWalkable(graph, rooms, nx, pos.z, BODY_R)) pos.x = nx;
        if (isWalkable(graph, rooms, pos.x, nz, BODY_R)) pos.z = nz;
      }
    }

    // Jump + gravity.
    if (jumpQueuedRef.current) {
      jumpQueuedRef.current = false;
      if (pos.grounded) {
        pos.vy = 4.7;
        pos.grounded = false;
      }
    }
    if (pad.jump) {
      pad.jump = false;
      if (pos.grounded) {
        pos.vy = 4.7;
        pos.grounded = false;
      }
    }
    if (!pos.grounded || pos.y > 0) {
      pos.vy -= 12.5 * dt;
      pos.y += pos.vy * dt;
      if (pos.y <= 0) {
        pos.y = 0;
        pos.vy = 0;
        pos.grounded = true;
      }
    }

    // Animation blending shared with AvatarModel.
    const anim = animRef.current;
    const targetBlend = moving ? 1 : 0;
    anim.moveBlend += (targetBlend - anim.moveBlend) * Math.min(1, dt * 12);
    if (moving && pos.grounded) anim.phase += dt * (running ? 12.2 : 8.4);
    const targetAir = pos.grounded ? 0 : 1;
    anim.airborne += (targetAir - anim.airborne) * Math.min(1, dt * 10);

    // Orbit camera follows the avatar; Q/E (or pad) orbit around it.
    const tx = pos.x;
    const ty = 1.32 + pos.y;
    const tz = pos.z;
    const dtx = tx - ctrl.target.x;
    const dty = ty - ctrl.target.y;
    const dtz = tz - ctrl.target.z;
    camera.position.x += dtx;
    camera.position.y += dty;
    camera.position.z += dtz;
    ctrl.target.set(tx, ty, tz);
    if (turnIn !== 0) {
      const ang = turnIn * 1.9 * dt;
      const ox0 = camera.position.x - tx;
      const oz0 = camera.position.z - tz;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      camera.position.x = tx + ox0 * ca + oz0 * sa;
      camera.position.z = tz - ox0 * sa + oz0 * ca;
    }

    // Pull the camera in front of solid walls (door gaps stay open).
    const ox = camera.position.x - tx;
    const oz = camera.position.z - tz;
    let oy = camera.position.y - ty;
    const hd = Math.hypot(ox, oz);
    let dynMin = 1.3;
    if (hd > 1e-4) {
      const dirX = ox / hd;
      const dirZ = oz / hd;
      const wallMax = hd + 0.3;
      const hit = rayWallDistance(wallSegments, pos.x, pos.z, dirX, dirZ, wallMax);
      // rayWallDistance returns maxDist when nothing is hit — only clamp when a wall actually intersects.
      let limit = hit < wallMax - 1e-4 ? Math.max(0.55, hit - 0.32) : Infinity;
      // Tall furniture also blocks the third-person camera so it never sits inside a wardrobe or fridge.
      for (const ob of objects) {
        if (ob.height < 1.45) continue;
        const t = rayAabb2D(pos.x, pos.z, dirX, dirZ, ob.x - cx - 0.12, ob.y - cy - 0.12, ob.x - cx + ob.width + 0.12, ob.y - cy + ob.depth + 0.12);
        if (t !== null && t > 0.3 && t < limit + 0.14) limit = Math.min(limit, Math.max(0.6, t - 0.14));
      }
      dynMin = Math.min(1.3, Math.max(0.45, limit - 0.02));
      if (hd > limit) {
        const ratio = limit / hd;
        const yScale = Math.max(0.25, 0.6 + 0.4 * ratio);
        camera.position.x = tx + ox * ratio;
        camera.position.z = tz + oz * ratio;
        oy = oy * yScale;
      }
    }
    // Keep the lens below the door-head lintels and above the floor so the
    // 2D doorway gaps are always valid camera openings in the full-wall house.
    if (oy > CAM_MAX_OY) oy = CAM_MAX_OY;
    const minOy = 0.45 - ty;
    if (oy < minOy) oy = minOy;
    camera.position.y = ty + oy;
    ctrl.minDistance = dynMin;
    ctrl.maxDistance = 7.5;
    ctrl.update();

    // Body + face follow the camera's view direction (model faces +Z).
    const cfx = tx - camera.position.x;
    const cfz = tz - camera.position.z;
    const cfl = Math.hypot(cfx, cfz);
    if (cfl > 1e-3) {
      yawRef.current = Math.atan2(cfx / cfl, cfz / cfl);
    }
    const avatarGroup = avatarRef.current;
    if (avatarGroup) {
      avatarGroup.position.set(pos.x, pos.y, pos.z);
      avatarGroup.rotation.y = yawRef.current;
    }

    // Contact shadow under the feet.
    if (shadowRef.current) {
      shadowRef.current.position.set(pos.x, 0.026, pos.z);
      const sc = 1 + pos.y * 0.35;
      shadowRef.current.scale.set(sc, sc, 1);
    }
    if (shadowMatRef.current) {
      shadowMatRef.current.opacity = Math.max(0.08, 0.42 - pos.y * 0.3);
    }

    // Track the room the avatar is standing in (no teleport nonce bump).
    const found = roomAtPoint(rooms, pos.x, pos.z);
    if (found && found.id !== currentRoomRef.current) {
      currentRoomRef.current = found.id;
      const st = useStudio.getState();
      if (st.ui.interiorRoomId !== found.id) st.setUI({ interiorRoomId: found.id });
    }

    // Throttled debug snapshot.
    const now = state.clock.elapsedTime;
    if (lastPubRef.current < 0 || now - lastPubRef.current >= 0.1) {
      lastPubRef.current = now;
      const camInfo = camSnapshot(camera, ctrl.target);
      publishCam(camInfo);
      const rid = currentRoomRef.current;
      const roomName = rooms.find((r) => r.id === rid)?.name ?? '';
      publishWalk({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        yaw: yawRef.current,
        roomId: rid,
        roomName,
        grounded: pos.grounded,
        vy: pos.vy,
        moveBlend: anim.moveBlend,
        camera: camInfo,
      });
    }
  });

  return (
    <>
      <AvatarModel kind={avatar} groupRef={avatarRef} animRef={animRef} />
      <mesh ref={shadowRef} rotation={[-Math.PI / 2, 0, 0]} position={[posRef.current?.x ?? 0, 0.026, posRef.current?.z ?? 0]} renderOrder={2}>
        <circleGeometry args={[0.44, 28]} />
        <meshBasicMaterial ref={shadowMatRef} color="#000000" transparent opacity={0.42} depthWrite={false} toneMapped={false} />
      </mesh>
      <OrbitControls
        ref={ctrlRef}
        makeDefault
        enablePan={false}
        enableDamping={false}
        enableRotate
        enableZoom
        rotateSpeed={0.62}
        zoomSpeed={0.75}
        minDistance={1.3}
        maxDistance={7.5}
        minPolarAngle={0.3}
        maxPolarAngle={1.52}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// R3F scene contents for the active floor
// ---------------------------------------------------------------------------

interface FloorSceneProps {
  floorIdx: number;
  roomsLocal: Room[];
  fpLocal: { x: number; y: number; width: number; height: number };
  palette: Palette;
  graph: NavGraph;
  wallSegments: WallSeg[];
  pathSegments: PathSegment[];
  floorObjects: SceneObject[];
  visH: number;
  wallH: number;
  wallsFull: boolean;
  mode: Interior3DMode;
  showPaths: boolean;
  avatar: AvatarKind;
  selectedRoomId: string | null;
  selectedObjectId: string | null;
  startRoomId: string;
  teleportNonce: number;
  padRef: MutableRefObject<WalkPadState>;
  cx: number;
  cy: number;
  onSelectRoom: (id: string) => void;
  onEnterRoom: (id: string) => void;
}

function FloorScene({
  floorIdx,
  roomsLocal,
  fpLocal,
  palette,
  graph,
  wallSegments,
  pathSegments,
  floorObjects,
  visH,
  wallH,
  wallsFull,
  mode,
  showPaths,
  avatar,
  selectedRoomId,
  selectedObjectId,
  startRoomId,
  teleportNonce,
  padRef,
  cx,
  cy,
  onSelectRoom,
  onEnterRoom,
}: FloorSceneProps) {
  const overview = mode === 'overview';
  return (
    <>
      <color attach="background" args={['#0b141e']} />
      <hemisphereLight args={['#eef7ff', '#465364', 0.95]} />
      <ambientLight color="#fff6ea" intensity={0.34} />
      <directionalLight position={[8, 16, 10]} intensity={1.25} color="#fff3e2" />
      <directionalLight position={[-9, 10, -7]} intensity={0.42} color="#cfe6ff" />

      {/* blueprint ground + grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.18, 0]} raycast={() => undefined}>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial color="#0e1925" roughness={1} metalness={0} />
      </mesh>
      <gridHelper args={[80, 80, '#28425b', '#182b3d']} position={[0, -0.15, 0]} />
      <Box
        position={[0, -0.08, 0]}
        size={[fpLocal.width + 0.6, 0.12, fpLocal.height + 0.6]}
        color="#172431"
        roughness={0.95}
        castShadow={false}
        receiveShadow={false}
      />

      {roomsLocal.map((room) => (
        <RoomUnit
          key={room.id}
          room={room}
          palette={palette}
          fp={fpLocal}
          graph={graph}
          floorObjects={floorObjects}
          visH={visH}
          wallHFull={wallH}
          wallsFull={wallsFull}
          selected={overview && selectedRoomId === room.id}
          ceiling={!overview}
          showLabel={overview}
          interactive={overview}
          onSelectRoom={onSelectRoom}
          onEnterRoom={onEnterRoom}
        />
      ))}

      {overview && showPaths && <PathsOverlay graph={graph} segments={pathSegments} />}

      <ObjectLayer
        objects={floorObjects}
        floorIdx={floorIdx}
        cx={cx}
        cy={cy}
        fp={fpLocal}
        selectedId={selectedObjectId}
        interactive={overview}
      />

      {overview ? (
        <OverviewControls fp={fpLocal} />
      ) : (
        <WalkControls
          key={`walk-${floorIdx}`}
          rooms={roomsLocal}
          graph={graph}
          wallSegments={wallSegments}
          avatar={avatar}
          startRoomId={startRoomId}
          teleportNonce={teleportNonce}
          padRef={padRef}
          objects={floorObjects}
          cx={cx}
          cy={cy}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Interior3D workspace (HUD, drag & drop, mode/avatar/walls/path controls)
// ---------------------------------------------------------------------------

export default function Interior3D() {
  const state = useStudio((s) => s.state);
  const activeFloor = useStudio((s) => s.activeFloor);
  const ui = useStudio((s) => s.ui);
  const selection = useStudio((s) => s.selection);
  const setUI = useStudio((s) => s.setUI);
  const enterRoom = useStudio((s) => s.enterRoom);
  const openInterior = useStudio((s) => s.openInterior);
  const setMode = useStudio((s) => s.setMode);

  const { design, land } = state;
  const floors = design.floors;
  const floorIdx = clamp(activeFloor, 0, Math.max(0, floors.length - 1));
  const floor = floors[floorIdx] ?? floors[0];
  const fp = design.footprint;
  const cx = fp.x + fp.width / 2;
  const cy = fp.y + fp.height / 2;

  const roomsLocal = useMemo(
    () => (floor ? floor.rooms.map((r) => ({ ...r, x: r.x - cx, y: r.y - cy })) : []),
    [floor, cx, cy],
  );
  const fpLocal = useMemo(
    () => ({ x: fp.x - cx, y: fp.y - cy, width: fp.width, height: fp.height }),
    [fp.x, fp.y, fp.width, fp.height, cx, cy],
  );
  const graph = useMemo(() => buildNavGraph(roomsLocal, fpLocal, land.roadSide), [roomsLocal, fpLocal, land.roadSide]);
  const wallSegments = useMemo(() => buildWallSegments(graph, roomsLocal), [graph, roomsLocal]);
  const pathSegments = useMemo(() => buildPathSegments(roomsLocal, graph), [roomsLocal, graph]);
  const floorObjects = useMemo(() => design.objects.filter((o) => o.floor === floorIdx), [design.objects, floorIdx]);

  const mode = ui.interior3dMode;
  const showPaths = ui.showPaths;
  const wallH = floor ? Math.max(2.35, floor.height - 0.12) : 3;
  const visH = mode === 'walk' || ui.interiorWalls === 'cut' ? (mode === 'walk' ? wallH : CUT_H) : wallH;
  const wallsFull = mode === 'walk' || (mode === 'overview' && ui.interiorWalls === 'full' && visH > CUT_H + 0.05);
  const roomList = floor?.rooms ?? [];
  const focusId =
    (ui.interiorRoomId && roomList.some((r) => r.id === ui.interiorRoomId) ? ui.interiorRoomId : roomList[0]?.id) ?? null;
  const activeRoom = focusId ? roomList.find((r) => r.id === focusId) ?? null : null;
  const selectedRoomId = mode === 'overview' && (selection === null || selection.kind === 'room') ? focusId : null;
  const selectedObjectId = selection?.kind === 'object' ? selection.id : null;
  const floorArea = roomList.reduce((s, r) => s + r.width * r.height, 0);
  const floorObjectCount = floorObjects.length;

  const wrapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<{ camera: THREE.Camera; gl: THREE.WebGLRenderer } | null>(null);
  const [dropOver, setDropOver] = useState(false);
  const padRef = useRef<WalkPadState>({
    forward: false,
    back: false,
    left: false,
    right: false,
    turnLeft: false,
    turnRight: false,
    jump: false,
  });

  // Publish the debug bridge (base fields + canvas count) for local checks.
  useEffect(() => {
    debugState.alive = true;
    debugState.floorIdx = floorIdx;
    debugState.floorName = floor?.name ?? '';
    debugState.floorHeight = floor?.height ?? 0;
    debugState.rooms = roomList.length;
    debugState.portals = graph.portals.length;
    debugState.isolated = graph.isolatedRoomIds.length;
    debugState.mode = mode;
    debugState.avatar = ui.avatar;
    debugState.walls = ui.interiorWalls;
    debugState.showPaths = showPaths;
    debugState.wallH = visH;
    debugState.activeRoomId = focusId;
    debugState.roomNames = roomList.map((r) => r.name);
    debugState.portalsList = graph.portals.map((p) => ({
      id: p.id,
      a: p.a,
      b: p.b,
      aSide: p.aSide,
      bSide: p.bSide,
      pos: p.pos,
      center: p.center,
      width: p.width,
      axis: p.axis,
    }));
    debugState.pathSegments = pathSegments.map((s) => ({ ...s }));
    debugState.canvasCount = wrapRef.current ? wrapRef.current.querySelectorAll('canvas').length : 0;
    syncDebug();
    return () => {
      debugState.alive = false;
      delete window.__archaiInterior;
    };
  }, [
    floorIdx,
    floor,
    roomList,
    graph,
    mode,
    ui.avatar,
    ui.interiorWalls,
    showPaths,
    visH,
    focusId,
    pathSegments,
  ]);

  const handleSelectRoom = useCallback(
    (id: string) => {
      const st = useStudio.getState();
      st.select({ kind: 'room', id, floor: floorIdx });
      st.setUI({ interiorRoomId: id });
    },
    [floorIdx],
  );

  const handleEnterRoom = useCallback((id: string) => {
    useStudio.getState().openInterior('3d', id);
  }, []);

  const resetView = useCallback(() => {
    const st = useStudio.getState();
    if (st.ui.interior3dMode === 'walk' && focusId) st.enterRoom(focusId, floorIdx);
    else st.setUI({ cameraNonce: st.ui.cameraNonce + 1 });
  }, [floorIdx, focusId]);

  // Drag & drop assets from the left rail onto the 3D floor.
  const onDragOver = (e: ReactDragEvent) => {
    if (!hasDragPayload(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dropOver) setDropOver(true);
  };
  const onDragLeave = (e: ReactDragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDropOver(false);
  };
  const onDrop = (e: ReactDragEvent) => {
    e.preventDefault();
    setDropOver(false);
    const payload = readDragPayload(e);
    if (!payload || payload.kind !== 'asset') return;
    const spec = ASSET_CATALOG[payload.asset];
    if (!spec) return;
    if (!spec.indoor) {
      useStudio.getState().toast('Outdoor assets go on the property — use the Map or 3D Studio.', 'info');
      return;
    }
    const view = viewRef.current;
    let planX: number | undefined;
    let planY: number | undefined;
    if (view) {
      const rect = view.gl.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        const rc = new THREE.Raycaster();
        rc.setFromCamera(new THREE.Vector2(nx, ny), view.camera);
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02);
        const pt = new THREE.Vector3();
        if (rc.ray.intersectPlane(plane, pt)) {
          planX = pt.x + cx;
          planY = pt.z + cy;
        }
      }
    }
    let targetId: string | undefined;
    let xArg: number | undefined;
    let yArg: number | undefined;
    if (mode === 'walk' && focusId) {
      targetId = focusId;
    } else {
      const hitRoom = planX !== undefined && planY !== undefined ? roomAtPoint(roomList, planX, planY) : null;
      if (hitRoom) {
        targetId = hitRoom.id;
        xArg = planX! - spec.w / 2;
        yArg = planY! - spec.d / 2;
      } else if (focusId) {
        targetId = focusId;
      }
    }
    const opts: { floor: number; roomId?: string } = { floor: floorIdx };
    if (targetId) opts.roomId = targetId;
    useStudio.getState().addObject(payload.asset, xArg, yArg, opts);
  };

  // On-screen walk pad (shared flags consumed by WalkControls).
  const padHandlers = (key: keyof WalkPadState) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // pointer capture may be unavailable
      }
      padRef.current[key] = true;
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (key !== 'jump') padRef.current[key] = false;
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (key !== 'jump') padRef.current[key] = false;
    },
    onLostPointerCapture: () => {
      if (key !== 'jump') padRef.current[key] = false;
    },
  });

  if (!floor || floor.rooms.length === 0) {
    return (
      <div
        ref={wrapRef}
        className="interior3d-wrap empty-wrap"
        data-mode={mode}
        data-avatar={ui.avatar}
        data-walls={ui.interiorWalls}
        data-show-paths={showPaths ? 'true' : 'false'}
        data-floor={floorIdx}
        data-rooms={0}
        data-portals={0}
        data-isolated={0}
      >
        <div className="interior-empty">
          <span className="interior-empty-icon">
            <Icon name="sofa" size={28} />
          </span>
          <div className="interior-empty-title">No rooms on this floor yet</div>
          <div className="interior-empty-sub">
            Draw rooms on the interior map or the floor plan, then come back to see the whole floor in 3D, connect rooms with
            3D doorway paths and walk through the house with your avatar.
          </div>
          <div className="interior-empty-actions">
            <button className="btn btn-primary btn-sm" onClick={() => openInterior('map')}>
              <Icon name="map" size={14} /> Open interior map
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setMode('plan');
                useStudio.getState().setPlanTool('draw-room');
              }}
            >
              <Icon name="drafting" size={14} /> Draw rooms on the plan
            </button>
          </div>
        </div>
      </div>
    );
  }

  const topName = mode === 'walk' && activeRoom ? activeRoom.name : floor.name;
  const topSub =
    mode === 'walk' && activeRoom
      ? `${floor.name} · ${activeRoom.width.toFixed(1)} × ${activeRoom.height.toFixed(1)} m · ${fmtM2(activeRoom.width * activeRoom.height, 1)}`
      : `Whole-floor 3D · ${roomList.length} room${roomList.length === 1 ? '' : 's'} · ${fmtM2(floorArea, 1)} · ${floorObjectCount} asset${floorObjectCount === 1 ? '' : 's'}`;
  const tint = mode === 'walk' && activeRoom ? ROOM_TYPE_COLOR(activeRoom.type) : '#f6a94a';
  const pathCount = graph.portals.length + (graph.entry ? 1 : 0);

  return (
    <div
      ref={wrapRef}
      className={`interior3d-wrap scene-wrap ${dropOver ? 'drop-active' : ''}`}
      data-mode={mode}
      data-avatar={ui.avatar}
      data-walls={ui.interiorWalls}
      data-show-paths={showPaths ? 'true' : 'false'}
      data-floor={floorIdx}
      data-rooms={roomList.length}
      data-portals={graph.portals.length}
      data-isolated={graph.isolatedRoomIds.length}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ fov: 46, near: 0.05, far: 220, position: [8, 9, 10] }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
          viewRef.current = { camera, gl };
        }}
      >
        <FloorScene
          floorIdx={floorIdx}
          roomsLocal={roomsLocal}
          fpLocal={fpLocal}
          palette={design.palette}
          graph={graph}
          wallSegments={wallSegments}
          pathSegments={pathSegments}
          floorObjects={floorObjects}
          visH={visH}
          wallH={wallH}
          wallsFull={wallsFull}
          mode={mode}
          showPaths={showPaths}
          avatar={ui.avatar}
          selectedRoomId={selectedRoomId}
          selectedObjectId={selectedObjectId}
          startRoomId={focusId ?? roomList[0].id}
          teleportNonce={ui.interiorRoomNonce}
          padRef={padRef}
          cx={cx}
          cy={cy}
          onSelectRoom={handleSelectRoom}
          onEnterRoom={handleEnterRoom}
        />
      </Canvas>

      {/* top-left: floor / room title + stage chips */}
      <div className="scene-overlay scene-top-left">
        <div className="scene-title-chip interior-title">
          <span className="interior-room-dot" style={{ background: tint }} />
          <div>
            <div className="name">{topName}</div>
            <div className="sub">{topSub}</div>
          </div>
        </div>
        <div className="interior3d-stages">
          <div className="interior-stage-chip" data-stage="view">
            <Icon name={mode === 'overview' ? 'layers' : 'drive'} size={12} />
            {mode === 'overview' ? 'Whole-floor overview' : `Walkthrough · ${ui.avatar === 'boy' ? 'Boy' : 'Girl'}`}
          </div>
          <div className="interior-stage-chip" data-stage="paths">
            <Icon name="compass" size={12} /> {pathCount} path link{pathCount === 1 ? '' : 's'}
            {showPaths ? '' : ' · hidden'}
          </div>
          {graph.isolatedRoomIds.length > 0 && (
            <div className="interior-stage-chip warn" data-stage="isolated">
              <Icon name="alert" size={12} /> {graph.isolatedRoomIds.length} isolated room{graph.isolatedRoomIds.length === 1 ? '' : 's'}
            </div>
          )}
          <div className="interior-stage-chip" data-stage="assets">
            <Icon name="sofa" size={12} /> {floorObjectCount} asset{floorObjectCount === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* top-right: two-row toolbar */}
      <div className="scene-overlay scene-top-right interior3d-toolbar">
        <div className="scene-toolgroup">
          <button
            className={`seg-btn ${mode === 'overview' ? 'active amber' : ''}`}
            data-i3d-mode="overview"
            onClick={() => setUI({ interior3dMode: 'overview' })}
            title="Whole-floor 3D overview"
          >
            <Icon name="layers" size={13} /> Overview
          </button>
          <button
            className={`seg-btn ${mode === 'walk' ? 'active amber' : ''}`}
            data-i3d-mode="walk"
            onClick={() => setUI({ interior3dMode: 'walk' })}
            title="Walk through the house in third person"
          >
            <Icon name="drive" size={13} /> Walkthrough
          </button>
          <span className="toolbar-sep" />
          <button className="icon-btn" data-i3d-action="reset" onClick={resetView} title="Reset camera">
            <Icon name="rotate" size={15} />
          </button>
          <button
            className="icon-btn"
            data-i3d-action="map"
            onClick={() => openInterior('map', focusId ?? undefined)}
            title="Open interior map"
          >
            <Icon name="map" size={15} />
          </button>
        </div>
        <div className="scene-toolgroup">
          <button
            className={`seg-btn ${ui.avatar === 'boy' ? 'active amber' : ''}`}
            data-avatar-choice="boy"
            onClick={() => setUI({ avatar: 'boy' })}
            title="Explore as a boy"
          >
            <span className="avatar-swatch boy" /> Boy
          </button>
          <button
            className={`seg-btn ${ui.avatar === 'girl' ? 'active amber' : ''}`}
            data-avatar-choice="girl"
            onClick={() => setUI({ avatar: 'girl' })}
            title="Explore as a girl"
          >
            <span className="avatar-swatch girl" /> Girl
          </button>
          {mode === 'overview' && (
            <>
              <span className="toolbar-sep" />
              <button
                className={`seg-btn ${ui.interiorWalls === 'cut' ? 'active amber' : ''}`}
                data-i3d-walls="cut"
                onClick={() => setUI({ interiorWalls: 'cut' })}
                title="Low cut-away walls (see every room)"
              >
                <Icon name="eye" size={13} /> Cutaway
              </button>
              <button
                className={`seg-btn ${ui.interiorWalls === 'full' ? 'active amber' : ''}`}
                data-i3d-walls="full"
                onClick={() => setUI({ interiorWalls: 'full' })}
                title="Full-height walls with windows"
              >
                <Icon name="building" size={13} /> Full walls
              </button>
              <span className="toolbar-sep" />
              <button
                className={`seg-btn ${showPaths ? 'active amber' : ''}`}
                data-i3d-action="paths"
                onClick={() => setUI({ showPaths: !showPaths })}
                title="Toggle the 3D doorway path overlay"
              >
                <Icon name="compass" size={13} /> Paths
              </button>
            </>
          )}
        </div>
      </div>

      {/* bottom-left: walk pad */}
      {mode === 'walk' && (
        <div className="walk-pad" role="group" aria-label="Walk controls">
          <button
            type="button"
            className="walk-pad-btn"
            data-walk-btn="turnLeft"
            title="Orbit camera left (Q)"
            aria-label="Orbit camera left"
            {...padHandlers('turnLeft')}
          >
            <Icon name="rotate" size={17} />
          </button>
          <button
            type="button"
            className="walk-pad-btn"
            data-walk-btn="forward"
            title="Move forward (W / ↑)"
            aria-label="Move forward"
            {...padHandlers('forward')}
          >
            <Icon name="arrowUp" size={18} />
          </button>
          <button
            type="button"
            className="walk-pad-btn"
            data-walk-btn="turnRight"
            title="Orbit camera right (E)"
            aria-label="Orbit camera right"
            {...padHandlers('turnRight')}
          >
            <Icon name="rotate" size={17} className="flip-x" />
          </button>
          <button
            type="button"
            className="walk-pad-btn"
            data-walk-btn="left"
            title="Strafe left (A / ←)"
            aria-label="Strafe left"
            {...padHandlers('left')}
          >
            <Icon name="arrowLeft" size={18} />
          </button>
          <button
            type="button"
            className="walk-pad-btn jump"
            data-walk-btn="jump"
            title="Jump (Space)"
            aria-label="Jump"
            {...padHandlers('jump')}
          >
            <span className="walk-jump-label">JUMP</span>
          </button>
          <button
            type="button"
            className="walk-pad-btn"
            data-walk-btn="right"
            title="Strafe right (D / →)"
            aria-label="Strafe right"
            {...padHandlers('right')}
          >
            <Icon name="arrowRight" size={18} />
          </button>
          <span className="walk-pad-spacer" />
          <button
            type="button"
            className="walk-pad-btn"
            data-walk-btn="back"
            title="Move back (S / ↓)"
            aria-label="Move back"
            {...padHandlers('back')}
          >
            <Icon name="arrowDown" size={18} />
          </button>
          <span className="walk-pad-spacer" />
        </div>
      )}

      {/* bottom: room chips + hint */}
      <div className={`scene-overlay scene-bottom interior-bottom${mode === 'walk' ? ' walk-bottom' : ''}`}>
        <div className="interior-room-strip">
          {roomList.map((r) => {
            const active = r.id === focusId;
            return (
              <button
                key={r.id}
                className={`interior-room-chip${active ? ' active' : ''}`}
                data-room-chip={r.id}
                onClick={() => {
                  if (mode === 'walk') enterRoom(r.id, floorIdx);
                  else handleSelectRoom(r.id);
                }}
                title={mode === 'walk' ? `Walk to ${r.name}` : `Select ${r.name} · double-click to walk inside`}
              >
                <span className="dot" style={{ background: ROOM_TYPE_COLOR(r.type) }} />
                {r.name}
              </button>
            );
          })}
        </div>
        <div className="hint-pill">
          {mode === 'walk' ? (
            <>
              <Icon name="info" size={13} /> WASD / arrows to move · drag to look around · Q / E or pad to turn · Space to jump · Shift to run
            </>
          ) : (
            <>
              <Icon name="info" size={13} /> Click room to select · double-click to walk in · drag to orbit 360° · scroll to zoom · drag or drop furniture
            </>
          )}
        </div>
      </div>

      {dropOver && (
        <div className="scene-drop-veil">
          <div className="scene-drop-pill">
            <Icon name="sparkles" size={16} /> Drop to place {mode === 'walk' && activeRoom ? `in ${activeRoom.name}` : 'on this floor'}
          </div>
        </div>
      )}
    </div>
  );
}
