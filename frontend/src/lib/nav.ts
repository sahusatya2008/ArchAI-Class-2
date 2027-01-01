// Floor navigation graph: derives doorway portals between adjacent rooms, an
// exterior entry door, the room-to-room path graph, and walkability tests used
// by the Interior 3D walkthrough (movement collision + camera collision).
//
// All coordinates are plan coordinates (metres, x east, y south) — the same
// system used by rooms, the footprint and placed objects.

import type { Room, Side } from '../types';

export const WALL_T = 0.16;
export const HALF_WALL = WALL_T / 2;
const TOUCH_TOL = 0.14;
const MIN_PORTAL_SPAN = 0.9;
const DOOR_MARGIN = 0.36;
const MAX_DOOR_W = 1.05;
const MIN_DOOR_W = 0.8;

export interface DoorPortal {
  id: string;
  a: string;
  b: string;
  aSide: Side;
  bSide: Side;
  /** Boundary coordinate: x when axis === 'vertical', y when axis === 'horizontal'. */
  pos: number;
  /** Centre along the boundary: y when vertical, x when horizontal. */
  center: number;
  width: number;
  axis: 'vertical' | 'horizontal';
}

export interface EntryDoor {
  roomId: string;
  side: Side;
  pos: number;
  center: number;
  width: number;
}

export interface NavEdge {
  portalId: string;
  other: string;
  portal: DoorPortal;
}

export interface NavGraph {
  portals: DoorPortal[];
  entry: EntryDoor | null;
  adjacency: Record<string, NavEdge[]>;
  isolatedRoomIds: string[];
  componentCount: number;
}

export interface WallGap {
  /** Local offset along the wall from the room centre (x for N/S, y for W/E). */
  t: number;
  width: number;
  kind: 'portal' | 'entry';
  /** Only one side of a shared wall renders frames and the door leaf. */
  primary: boolean;
  portalId: string | null;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

function doorWidthFor(span: number): number {
  return Math.min(MAX_DOOR_W, Math.max(MIN_DOOR_W, span - DOOR_MARGIN));
}

export function buildNavGraph(
  rooms: Room[],
  footprint: { x: number; y: number; width: number; height: number },
  roadSide: Side,
): NavGraph {
  const portals: DoorPortal[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i];
      const b = rooms[j];
      const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
      if (seen.has(key)) continue;

      // --- Vertical boundary (rooms side by side, east/west neighbours) ---
      let left: Room | null = null;
      let right: Room | null = null;
      let bx = 0;
      if (Math.abs(a.x + a.width - b.x) <= TOUCH_TOL) {
        left = a;
        right = b;
        bx = a.x + a.width;
      } else if (Math.abs(b.x + b.width - a.x) <= TOUCH_TOL) {
        left = b;
        right = a;
        bx = b.x + b.width;
      }
      if (left && right) {
        const y0 = Math.max(left.y, right.y);
        const y1 = Math.min(left.y + left.height, right.y + right.height);
        const span = y1 - y0;
        if (span >= MIN_PORTAL_SPAN) {
          const width = doorWidthFor(span);
          portals.push({
            id: `door-${portals.length}`,
            a: left.id,
            b: right.id,
            aSide: 'east',
            bSide: 'west',
            pos: r2(bx),
            center: r2((y0 + y1) / 2),
            width: r2(width),
            axis: 'vertical',
          });
          seen.add(key);
          continue;
        }
      }

      // --- Horizontal boundary (rooms stacked, north/south neighbours) ---
      let top: Room | null = null;
      let bottom: Room | null = null;
      let by = 0;
      if (Math.abs(a.y + a.height - b.y) <= TOUCH_TOL) {
        top = a;
        bottom = b;
        by = a.y + a.height;
      } else if (Math.abs(b.y + b.height - a.y) <= TOUCH_TOL) {
        top = b;
        bottom = a;
        by = b.y + b.height;
      }
      if (top && bottom) {
        const x0 = Math.max(top.x, bottom.x);
        const x1 = Math.min(top.x + top.width, bottom.x + bottom.width);
        const span = x1 - x0;
        if (span >= MIN_PORTAL_SPAN) {
          const width = doorWidthFor(span);
          portals.push({
            id: `door-${portals.length}`,
            a: top.id,
            b: bottom.id,
            aSide: 'south',
            bSide: 'north',
            pos: r2(by),
            center: r2((x0 + x1) / 2),
            width: r2(width),
            axis: 'horizontal',
          });
          seen.add(key);
        }
      }
    }
  }

  // --- Exterior entry door on the road-facing footprint facade ---
  const eps = 0.14;
  let entry: EntryDoor | null = null;
  let bestScore = Infinity;
  const preferred = ['hall', 'living', 'reception', 'dining', 'office', 'shop'];
  for (const room of rooms) {
    if (room.type === 'balcony' || room.type === 'garage') continue;
    const horizontal = roadSide === 'north' || roadSide === 'south';
    const onSide =
      roadSide === 'north'
        ? Math.abs(room.y - footprint.y) <= eps
        : roadSide === 'south'
          ? Math.abs(room.y + room.height - (footprint.y + footprint.height)) <= eps
          : roadSide === 'west'
            ? Math.abs(room.x - footprint.x) <= eps
            : Math.abs(room.x + room.width - (footprint.x + footprint.width)) <= eps;
    if (!onSide) continue;
    const span = horizontal ? room.width : room.height;
    if (span < 1.5) continue;
    const typeScore = preferred.includes(room.type) ? 0 : 20;
    const score = typeScore - span * 0.05;
    if (score >= bestScore) continue;
    bestScore = score;

    const width = Math.min(1.2, Math.max(0.95, span - 0.7));
    let pos: number;
    let centerRaw: number;
    if (roadSide === 'north') {
      pos = footprint.y;
      centerRaw = room.x + room.width / 2;
    } else if (roadSide === 'south') {
      pos = footprint.y + footprint.height;
      centerRaw = room.x + room.width / 2;
    } else if (roadSide === 'west') {
      pos = footprint.x;
      centerRaw = room.y + room.height / 2;
    } else {
      pos = footprint.x + footprint.width;
      centerRaw = room.y + room.height / 2;
    }
    entry = {
      roomId: room.id,
      side: roadSide,
      pos: r2(pos),
      center: r2(centerRaw),
      width: r2(width),
    };
  }

  // --- Adjacency + connectivity ---
  const adjacency: Record<string, NavEdge[]> = {};
  for (const room of rooms) adjacency[room.id] = [];
  for (const p of portals) {
    if (!adjacency[p.a]) adjacency[p.a] = [];
    if (!adjacency[p.b]) adjacency[p.b] = [];
    adjacency[p.a].push({ portalId: p.id, other: p.b, portal: p });
    adjacency[p.b].push({ portalId: p.id, other: p.a, portal: p });
  }

  const visited = new Set<string>();
  let componentCount = 0;
  for (const room of rooms) {
    if (visited.has(room.id)) continue;
    componentCount++;
    const stack = [room.id];
    visited.add(room.id);
    while (stack.length) {
      const cur = stack.pop() as string;
      for (const edge of adjacency[cur] ?? []) {
        if (!visited.has(edge.other)) {
          visited.add(edge.other);
          stack.push(edge.other);
        }
      }
    }
  }
  const isolatedRoomIds = rooms.length > 1 ? rooms.filter((r) => (adjacency[r.id]?.length ?? 0) === 0).map((r) => r.id) : [];

  return { portals, entry, adjacency, isolatedRoomIds, componentCount };
}

/** Door gaps belonging to a specific room side, expressed in local wall coordinates. */
export function gapsForSide(graph: NavGraph, room: Room, side: Side): WallGap[] {
  const out: WallGap[] = [];
  for (const p of graph.portals) {
    const isA = p.a === room.id && p.aSide === side;
    const isB = p.b === room.id && p.bSide === side;
    if (!isA && !isB) continue;
    const t =
      p.axis === 'vertical'
        ? p.center - (room.y + room.height / 2)
        : p.center - (room.x + room.width / 2);
    out.push({ t: r2(t), width: p.width, kind: 'portal', primary: isA, portalId: p.id });
  }
  const e = graph.entry;
  if (e && e.roomId === room.id && e.side === side) {
    const t =
      side === 'north' || side === 'south'
        ? e.center - (room.x + room.width / 2)
        : e.center - (room.y + room.height / 2);
    out.push({ t: r2(t), width: e.width, kind: 'entry', primary: true, portalId: null });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** True when a circle of radius r centred at (x, y) can stand at plan point (x, y). */
export function isWalkable(graph: NavGraph, rooms: Room[], x: number, y: number, r: number): boolean {
  for (const room of rooms) {
    if (x >= room.x + r && x <= room.x + room.width - r && y >= room.y + r && y <= room.y + room.height - r) {
      return true;
    }
  }
  const alongLimit = 0.8;
  // Rooms can be separated by up to TOUCH_TOL while still sharing a portal;
  // the portal corridor must bridge the largest such gap plus the body radius.
  const pad = TOUCH_TOL + r;
  for (const p of graph.portals) {
    if (p.axis === 'vertical') {
      if (Math.abs(x - p.pos) <= pad && Math.abs(y - p.center) <= p.width / 2 - r * alongLimit) return true;
    } else if (Math.abs(y - p.pos) <= pad && Math.abs(x - p.center) <= p.width / 2 - r * alongLimit) {
      return true;
    }
  }
  return false;
}

export function roomAtPoint(rooms: Room[], x: number, y: number): Room | null {
  for (const room of rooms) {
    if (x >= room.x && x <= room.x + room.width && y >= room.y && y <= room.y + room.height) return room;
  }
  return null;
}

export function nearestRoom(rooms: Room[], x: number, y: number): Room | null {
  let best: Room | null = null;
  let bestD = Infinity;
  for (const room of rooms) {
    const dx = x - (room.x + room.width / 2);
    const dy = y - (room.y + room.height / 2);
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = room;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Camera collision: the nearest solid wall along a ray from the avatar to the
// orbiting camera. Door gaps are left open so the camera may pass through a
// doorway, but never through a solid wall.
// ---------------------------------------------------------------------------

interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Solid wall segments for all rooms minus their door openings. Plan coords. */
export function buildWallSegments(graph: NavGraph, rooms: Room[]): Seg[] {
  const segs: Seg[] = [];
  const clip = (lo: number, hi: number, gaps: { a: number; b: number }[]): [number, number][] => {
    const sorted = gaps
      .map((g) => ({ a: Math.max(lo, g.a), b: Math.min(hi, g.b) }))
      .filter((g) => g.b > g.a)
      .sort((x, y) => x.a - y.a);
    const out: [number, number][] = [];
    let cursor = lo;
    for (const g of sorted) {
      if (g.b <= cursor) continue;
      if (g.a > cursor) out.push([cursor, g.a]);
      cursor = Math.max(cursor, g.b);
    }
    if (cursor < hi) out.push([cursor, hi]);
    return out;
  };

  for (const room of rooms) {
    const x0 = room.x;
    const x1 = room.x + room.width;
    const y0 = room.y;
    const y1 = room.y + room.height;

    // North wall at y = y0 (gap centers are offsets from room centre along x)
    const northGaps = gapsForSide(graph, room, 'north').map((g) => ({ a: g.t + room.width / 2 - g.width / 2, b: g.t + room.width / 2 + g.width / 2 }));
    for (const [a, b] of clip(0, room.width, northGaps)) segs.push({ x1: x0 + a, y1: y0, x2: x0 + b, y2: y0 });

    const southGaps = gapsForSide(graph, room, 'south').map((g) => ({ a: g.t + room.width / 2 - g.width / 2, b: g.t + room.width / 2 + g.width / 2 }));
    for (const [a, b] of clip(0, room.width, southGaps)) segs.push({ x1: x0 + a, y1: y1, x2: x0 + b, y2: y1 });

    const westGaps = gapsForSide(graph, room, 'west').map((g) => ({ a: g.t + room.height / 2 - g.width / 2, b: g.t + room.height / 2 + g.width / 2 }));
    for (const [a, b] of clip(0, room.height, westGaps)) segs.push({ x1: x0, y1: y0 + a, x2: x0, y2: y0 + b });

    const eastGaps = gapsForSide(graph, room, 'east').map((g) => ({ a: g.t + room.height / 2 - g.width / 2, b: g.t + room.height / 2 + g.width / 2 }));
    for (const [a, b] of clip(0, room.height, eastGaps)) segs.push({ x1: x1, y1: y0 + a, x2: x1, y2: y0 + b });
  }
  return segs;
}

/**
 * Distance along a plan-space ray (ox, oy) -> (dx, dy) before it hits a solid
 * wall. Returns `maxDist` when the ray reaches its destination unobstructed.
 */
export function rayWallDistance(segments: Seg[], ox: number, oy: number, dx: number, dy: number, maxDist: number): number {
  let best = maxDist;
  const len = Math.hypot(dx, dy);
  if (len < 1e-5) return 0;
  for (const s of segments) {
    const sx = s.x2 - s.x1;
    const sy = s.y2 - s.y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-8) continue;
    const qx = s.x1 - ox;
    const qy = s.y1 - oy;
    const t = (qx * sy - qy * sx) / denom;
    const u = (qx * dy - qy * dx) / denom;
    if (t <= 0.03 || t >= best || u < -0.001 || u > 1.001) continue;
    best = t;
  }
  return best;
}
