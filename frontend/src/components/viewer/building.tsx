// Procedural multi-storey building: slabs, walls, facade modules, partitions
// with doorways, cutaway furniture, roofs and selectable room floors.
// Memoised so sun/timeline animation never reconciles this subtree.

import { memo, useMemo } from 'react';
import '@react-three/fiber';
import type { Design, Floor, Room, Side, StudioData } from '../../types';
import { ROOM_TYPE_COLOR } from '../../data/catalog';
import { bbox, clamp } from '../../lib/format';
import { Box, LabelSprite, mixHex } from './primitives';
import { WALL_T, SLAB_T, WindowUnit, DoorUnit, BalconyUnit, FlatRoof, GableRoof } from './facade';
import { Furniture, Stairs } from './furniture';

interface BuildingProps {
  state: StudioData;
  cutaway: boolean;
  activeFloor: number;
  selectedRoom: { id: string; floor: number } | null;
  selectedBuilding?: boolean;
  night: boolean;
  showLabels: boolean;
  onSelectRoom: (id: string, floor: number) => void;
  onSelectBuilding?: () => void;
}

const EPS = 0.14;

export function roomSides(room: Room, fp: { x: number; y: number; width: number; height: number }): Side[] {
  const sides: Side[] = [];
  if (Math.abs(room.y - fp.y) <= EPS) sides.push('north');
  if (Math.abs(room.y + room.height - (fp.y + fp.height)) <= EPS) sides.push('south');
  if (Math.abs(room.x - fp.x) <= EPS) sides.push('west');
  if (Math.abs(room.x + room.width - (fp.x + fp.width)) <= EPS) sides.push('east');
  return sides;
}

function lateralSpan(room: Room, side: Side, cx: number, cy: number): { center: number; span: number } {
  if (side === 'north' || side === 'south') {
    return { center: room.x + room.width / 2 - cx, span: room.width };
  }
  return { center: room.y + room.height / 2 - cy, span: room.height };
}

interface DoorInfo {
  roomId: string;
  side: Side;
  t: number;
}

function pickDoor(design: Design, roadSide: Side, cx: number, cy: number): DoorInfo | null {
  const ground = design.floors[0];
  if (!ground) return null;
  const fp = design.footprint;
  const preferred = ['hall', 'living', 'reception', 'shop', 'dining', 'office'];
  let best: { roomId: string; side: Side; t: number; score: number; span: number } | null = null;
  const ns = roadSide === 'north' || roadSide === 'south';
  for (const room of ground.rooms) {
    if (room.type === 'balcony' || room.type === 'garage') continue;
    if (!roomSides(room, fp).includes(roadSide)) continue;
    const { center, span } = lateralSpan(room, roadSide, cx, cy);
    if (span < 1.7) continue;
    const lo = (ns ? fp.x - cx : fp.y - cy) + 0.95;
    const hi = (ns ? fp.x + fp.width - cx : fp.y + fp.height - cy) - 0.95;
    const t = clamp(center, lo, Math.max(lo, hi));
    const score = preferred.includes(room.type) ? 0 : 20;
    if (!best || score < best.score || (score === best.score && span > best.span)) {
      best = { roomId: room.id, side: roadSide, t, score, span };
    }
  }
  return best ? { roomId: best.roomId, side: best.side, t: best.t } : null;
}

interface Partition {
  x: number;
  z: number;
  len: number;
  alongZ: boolean;
  gap: boolean;
}

function computePartitions(rooms: Room[], cx: number, cy: number): Partition[] {
  const out: Partition[] = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i];
      const b = rooms[j];
      const aR = a.x + a.width;
      const bR = b.x + b.width;
      const xTouch = Math.abs(aR - b.x) < 0.09 || Math.abs(bR - a.x) < 0.09;
      if (xTouch) {
        const x = Math.abs(aR - b.x) < 0.09 ? aR : a.x;
        const z0 = Math.max(a.y, b.y);
        const z1 = Math.min(a.y + a.height, b.y + b.height);
        const len = z1 - z0;
        if (len > 0.45) out.push({ x: x - cx, z: (z0 + z1) / 2 - cy, len, alongZ: true, gap: len >= 1.5 });
        continue;
      }
      const aB = a.y + a.height;
      const bB = b.y + b.height;
      const yTouch = Math.abs(aB - b.y) < 0.09 || Math.abs(bB - a.y) < 0.09;
      if (yTouch) {
        const y = Math.abs(aB - b.y) < 0.09 ? aB : a.y;
        const x0 = Math.max(a.x, b.x);
        const x1 = Math.min(a.x + a.width, b.x + b.width);
        const len = x1 - x0;
        if (len > 0.45) out.push({ x: (x0 + x1) / 2 - cx, z: y - cy, len, alongZ: false, gap: len >= 1.5 });
      }
    }
  }
  return out;
}

export function windowSpec(type: string): { sill: number; head: number; frac: number; maxW: number } | null {
  switch (type) {
    case 'bathroom':
      return { sill: 1.35, head: 2.15, frac: 0.55, maxW: 1.05 };
    case 'bedroom':
      return { sill: 0.85, head: 2.25, frac: 0.6, maxW: 1.9 };
    case 'living':
    case 'dining':
    case 'study':
    case 'office':
    case 'shop':
    case 'reception':
      return { sill: 0.42, head: 2.4, frac: 0.74, maxW: 2.9 };
    case 'kitchen':
      return { sill: 1.05, head: 2.25, frac: 0.55, maxW: 1.7 };
    case 'conference':
      return { sill: 0.6, head: 2.35, frac: 0.62, maxW: 2.4 };
    case 'stairs':
    case 'hall':
      return { sill: 1.0, head: 2.25, frac: 0.45, maxW: 1.4 };
    case 'laundry':
    case 'storage':
      return { sill: 1.45, head: 2.2, frac: 0.45, maxW: 0.9 };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Selection frame for the active room
// ---------------------------------------------------------------------------

function RoomSelection({ rx, rz, w, d, wallBase, wallH }: { rx: number; rz: number; w: number; d: number; wallBase: number; wallH: number }) {
  const c = '#ffb347';
  const t = 0.08;
  const y = wallBase + 0.06;
  const postY = wallBase + wallH / 2;
  const corners: [number, number][] = [
    [rx - w / 2, rz - d / 2],
    [rx + w / 2, rz - d / 2],
    [rx - w / 2, rz + d / 2],
    [rx + w / 2, rz + d / 2],
  ];
  return (
    <group>
      <Box position={[rx, y, rz - d / 2 + t / 2]} size={[w, t, t]} color={c} emissive={c} emissiveIntensity={0.7} castShadow={false} />
      <Box position={[rx, y, rz + d / 2 - t / 2]} size={[w, t, t]} color={c} emissive={c} emissiveIntensity={0.7} castShadow={false} />
      <Box position={[rx - w / 2 + t / 2, y, rz]} size={[t, t, d]} color={c} emissive={c} emissiveIntensity={0.7} castShadow={false} />
      <Box position={[rx + w / 2 - t / 2, y, rz]} size={[t, t, d]} color={c} emissive={c} emissiveIntensity={0.7} castShadow={false} />
      {corners.map(([px, pz], i) => (
        <Box key={i} position={[px, postY, pz]} size={[0.06, wallH, 0.06]} color={c} emissive={c} emissiveIntensity={0.55} opacity={0.8} castShadow={false} />
      ))}
    </group>
  );
}

function BuildingSelection({ fw, fd }: { fw: number; fd: number }) {
  const c = '#ffb347';
  const t = 0.12;
  const pad = 0.55;
  const w = fw + pad * 2;
  const d = fd + pad * 2;
  const y = 0.11;
  return (
    <group>
      <Box position={[0, y, -d / 2]} size={[w, 0.07, t]} color={c} emissive={c} emissiveIntensity={0.75} castShadow={false} />
      <Box position={[0, y, d / 2]} size={[w, 0.07, t]} color={c} emissive={c} emissiveIntensity={0.75} castShadow={false} />
      <Box position={[-w / 2, y, 0]} size={[t, 0.07, d]} color={c} emissive={c} emissiveIntensity={0.75} castShadow={false} />
      <Box position={[w / 2, y, 0]} size={[t, 0.07, d]} color={c} emissive={c} emissiveIntensity={0.75} castShadow={false} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Building
// ---------------------------------------------------------------------------

function Building3DImpl({ state, cutaway, activeFloor, selectedRoom, selectedBuilding = false, night, showLabels, onSelectRoom, onSelectBuilding }: BuildingProps) {
  const { design, land } = state;
  const fp = design.footprint;
  const palette = design.palette;
  const cx = fp.x + fp.width / 2;
  const cy = fp.y + fp.height / 2;
  const fw = fp.width;
  const fd = fp.height;
  const hw = fw / 2;
  const hd = fd / 2;

  const origin = useMemo(() => {
    const b = bbox(land.points);
    return { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 };
  }, [land.points]);

  const door = useMemo(() => pickDoor(design, land.roadSide, cx, cy), [design, land.roadSide, cx, cy]);
  const partitionsByFloor = useMemo(
    () => design.floors.map((f) => computePartitions(f.rooms, cx, cy)),
    [design.floors, cx, cy],
  );

  const baseYs: number[] = [];
  let acc = 0;
  for (const f of design.floors) {
    baseYs.push(acc);
    acc += f.height;
  }
  const roofY0 = acc;
  const floorsToRender: Floor[] = cutaway ? design.floors.slice(0, Math.min(design.floors.length, activeFloor + 1)) : design.floors;

  const wallColor = palette.wall;
  const plinthColor = mixHex(wallColor, palette.frames, 0.32);
  const trimBandColor = palette.trim;
  const partColor = mixHex(wallColor, palette.trim, 0.35);
  const jambColor = palette.frames;

  const roofRise =
    design.roof.type === 'gable'
      ? (Math.tan(clamp(design.roof.pitch, 10, 55) * Math.PI / 180) * Math.min(fw, fd)) / 2
      : 0.9;
  const totalH = Math.max(3, roofY0 + roofRise + 0.35);
  const selectBuilding = onSelectBuilding
    ? (e: { stopPropagation: () => void }) => {
        e.stopPropagation();
        onSelectBuilding();
      }
    : undefined;

  return (
    <group position={[cx - origin.cx, 0, cy - origin.cy]} onClick={selectBuilding}>
      {/* invisible full-volume hit box so clicking any part of the house selects it */}
      {!cutaway && onSelectBuilding && (
        <mesh
          position={[0, totalH / 2, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectBuilding();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <boxGeometry args={[fw + 0.45, totalH, fd + 0.45]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {selectedBuilding && <BuildingSelection fw={fw} fd={fd} />}
      {floorsToRender.map((floor, level) => {
        const baseY = baseYs[floor.level] ?? baseYs[level] ?? 0;
        const wallBase = baseY + SLAB_T;
        const wallH = Math.max(1.8, floor.height - SLAB_T);
        const wallCenterY = wallBase + wallH / 2;
        const top = wallBase + wallH;
        const showTrim = !cutaway || level < activeFloor;
        const partitions = partitionsByFloor[floor.level] ?? partitionsByFloor[level] ?? [];
        const lintelH = wallH - 2.08;

        return (
          <group key={floor.level}>
            {/* structural slab */}
            <Box position={[0, baseY + SLAB_T / 2, 0]} size={[fw + 0.14, SLAB_T, fd + 0.14]} color={palette.trim} roughness={0.88} />

            {/* exterior walls */}
            <Box position={[0, wallCenterY, -hd]} size={[fw + WALL_T * 2, wallH, WALL_T]} color={wallColor} roughness={0.92} />
            <Box position={[0, wallCenterY, hd]} size={[fw + WALL_T * 2, wallH, WALL_T]} color={wallColor} roughness={0.92} />
            <Box position={[-hw, wallCenterY, 0]} size={[WALL_T, wallH, fd]} color={wallColor} roughness={0.92} />
            <Box position={[hw, wallCenterY, 0]} size={[WALL_T, wallH, fd]} color={wallColor} roughness={0.92} />

            {/* plinth (ground floor only) */}
            {level === 0 && (
              <>
                <Box position={[0, 0.16, -hd - 0.02]} size={[fw + WALL_T * 2 + 0.12, 0.32, WALL_T + 0.08]} color={plinthColor} roughness={0.95} />
                <Box position={[0, 0.16, hd + 0.02]} size={[fw + WALL_T * 2 + 0.12, 0.32, WALL_T + 0.08]} color={plinthColor} roughness={0.95} />
                <Box position={[-hw - 0.02, 0.16, 0]} size={[WALL_T + 0.08, 0.32, fd]} color={plinthColor} roughness={0.95} />
                <Box position={[hw + 0.02, 0.16, 0]} size={[WALL_T + 0.08, 0.32, fd]} color={plinthColor} roughness={0.95} />
              </>
            )}

            {/* top trim band */}
            {showTrim && (
              <>
                <Box position={[0, top - 0.08, -hd]} size={[fw + WALL_T * 2 + 0.08, 0.16, WALL_T + 0.04]} color={trimBandColor} roughness={0.8} />
                <Box position={[0, top - 0.08, hd]} size={[fw + WALL_T * 2 + 0.08, 0.16, WALL_T + 0.04]} color={trimBandColor} roughness={0.8} />
                <Box position={[-hw, top - 0.08, 0]} size={[WALL_T + 0.04, 0.16, fd]} color={trimBandColor} roughness={0.8} />
                <Box position={[hw, top - 0.08, 0]} size={[WALL_T + 0.04, 0.16, fd]} color={trimBandColor} roughness={0.8} />
              </>
            )}

            {/* rooms: floor, furniture, labels, selection */}
            {floor.rooms.map((room) => {
              const rx = room.x + room.width / 2 - cx;
              const rz = room.y + room.height / 2 - cy;
              const w = room.width;
              const d = room.height;
              const isBalcony = room.type === 'balcony';
              const baseColor = ROOM_TYPE_COLOR(room.type);
              const floorColor = isBalcony ? mixHex(palette.wallAccent, '#8a5a36', 0.45) : mixHex(baseColor, palette.floor, 0.76);
              const selected = cutaway && selectedRoom?.floor === floor.level && selectedRoom.id === room.id;
              return (
                <group key={room.id}>
                  <mesh
                    rotation={[-Math.PI / 2, 0, 0]}
                    position={[rx, wallBase + 0.008, rz]}
                    receiveShadow
                    onClick={
                      cutaway
                        ? (e) => {
                            e.stopPropagation();
                            onSelectRoom(room.id, floor.level);
                          }
                        : undefined
                    }
                    onPointerOver={
                      cutaway
                        ? (e) => {
                            e.stopPropagation();
                            document.body.style.cursor = 'pointer';
                          }
                        : undefined
                    }
                    onPointerOut={cutaway ? () => (document.body.style.cursor = 'auto') : undefined}
                  >
                    <planeGeometry args={[Math.max(0.2, w - 0.06), Math.max(0.2, d - 0.06)]} />
                    <meshStandardMaterial color={floorColor} roughness={0.9} />
                  </mesh>
                  {(cutaway || isBalcony) && room.type !== 'stairs' && (
                    <Furniture type={room.type} rx={rx} rz={rz} w={w} d={d} fy={wallBase + 0.012} palette={palette} />
                  )}
                  {cutaway && room.type === 'stairs' && (
                    <Stairs rx={rx} rz={rz} w={w} d={d} wallBase={wallBase} wallH={wallH} color={mixHex(palette.wall, palette.floor, 0.65)} />
                  )}
                  {cutaway && showLabels && floor.level === activeFloor && (
                    <LabelSprite text={room.name} position={[rx, baseY + floor.height + 0.15, rz]} height={0.5} accent={baseColor} />
                  )}
                  {selected && <RoomSelection rx={rx} rz={rz} w={w} d={d} wallBase={wallBase} wallH={wallH} />}
                </group>
              );
            })}

            {/* interior partitions with doorway gaps */}
            {partitions.map((p, i) => {
              const pt = 0.12;
              if (p.gap && wallH >= 2.35) {
                const gapW = 0.88;
                const sideLen = Math.max(0.1, (p.len - gapW) / 2);
                const off = gapW / 2 + sideLen / 2;
                const lintelCenter = wallBase + 2.08 + lintelH / 2;
                const jambY = wallBase + 1.04;
                return (
                  <group key={i}>
                    {p.alongZ ? (
                      <>
                        <Box position={[p.x, wallCenterY, p.z - off]} size={[pt, wallH, sideLen]} color={partColor} roughness={0.92} />
                        <Box position={[p.x, wallCenterY, p.z + off]} size={[pt, wallH, sideLen]} color={partColor} roughness={0.92} />
                        <Box position={[p.x, lintelCenter, p.z]} size={[pt, lintelH, gapW]} color={partColor} roughness={0.92} />
                        <Box position={[p.x, jambY, p.z - gapW / 2 + 0.025]} size={[0.15, 2.08, 0.05]} color={jambColor} roughness={0.7} castShadow={false} />
                        <Box position={[p.x, jambY, p.z + gapW / 2 - 0.025]} size={[0.15, 2.08, 0.05]} color={jambColor} roughness={0.7} castShadow={false} />
                      </>
                    ) : (
                      <>
                        <Box position={[p.x - off, wallCenterY, p.z]} size={[sideLen, wallH, pt]} color={partColor} roughness={0.92} />
                        <Box position={[p.x + off, wallCenterY, p.z]} size={[sideLen, wallH, pt]} color={partColor} roughness={0.92} />
                        <Box position={[p.x, lintelCenter, p.z]} size={[gapW, lintelH, pt]} color={partColor} roughness={0.92} />
                        <Box position={[p.x - gapW / 2 + 0.025, jambY, p.z]} size={[0.05, 2.08, 0.15]} color={jambColor} roughness={0.7} castShadow={false} />
                        <Box position={[p.x + gapW / 2 - 0.025, jambY, p.z]} size={[0.05, 2.08, 0.15]} color={jambColor} roughness={0.7} castShadow={false} />
                      </>
                    )}
                  </group>
                );
              }
              return (
                <Box
                  key={i}
                  position={[p.x, wallCenterY, p.z]}
                  size={p.alongZ ? [pt, wallH, p.len] : [p.len, wallH, pt]}
                  color={partColor}
                  roughness={0.92}
                />
              );
            })}

            {/* facade modules */}
            {floor.rooms.flatMap((room) =>
              roomSides(room, fp).map((side) => {
                const { center, span } = lateralSpan(room, side, cx, cy);
                const key = `${room.id}-${side}`;
                if (room.type === 'balcony') {
                  return (
                    <BalconyUnit key={key} side={side} t={center} span={span} wallBase={wallBase} wallH={wallH} palette={palette} night={night} hw={hw} hd={hd} />
                  );
                }
                if (floor.level === 0 && door && door.roomId === room.id && door.side === side) {
                  return <DoorUnit key={key} side={side} t={door.t} wallBase={wallBase} palette={palette} night={night} hw={hw} hd={hd} />;
                }
                const spec = windowSpec(room.type);
                if (!spec) return null;
                const winW = Math.min(spec.maxW, span * spec.frac, span - 0.5);
                if (winW < 0.65) return null;
                const head = Math.min(spec.head, wallH - 0.18);
                const sill = Math.min(spec.sill, head - 0.6);
                const winH = head - sill;
                if (winH < 0.4) return null;
                return (
                  <WindowUnit
                    key={key}
                    side={side}
                    t={center}
                    centerY={wallBase + sill + winH / 2}
                    width={winW}
                    height={winH}
                    palette={palette}
                    night={night}
                    hw={hw}
                    hd={hd}
                  />
                );
              }),
            )}
          </group>
        );
      })}

      {/* roof */}
      {!cutaway &&
        (design.roof.type === 'gable' ? (
          <GableRoof fw={fw} fd={fd} roofY0={roofY0} palette={palette} roof={design.roof} />
        ) : (
          <FlatRoof fw={fw} fd={fd} roofY0={roofY0} palette={palette} roof={design.roof} />
        ))}
    </group>
  );
}

export const Building3D = memo(Building3DImpl);
