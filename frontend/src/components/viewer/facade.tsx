// Facade modules (windows, entry doors, balconies) and roof assemblies.

import '@react-three/fiber';
import type { Palette, Roof, Side } from '../../types';
import { clamp } from '../../lib/format';
import { Box, TriFace, mixHex } from './primitives';
import type { Vec3 } from './primitives';

export const WALL_T = 0.2;
export const SLAB_T = 0.14;

export interface FacadeBox {
  pos: Vec3;
  size: Vec3;
}

// A box positioned relative to the outer face of an exterior wall.
// `t` is the lateral coordinate along the facade (world x for north/south,
// world z for east/west). `protrude` is the gap from the wall face to the
// inner face of the box (negative embeds it into the wall).
export function facadeBox(
  side: Side,
  t: number,
  y: number,
  width: number,
  height: number,
  thickness: number,
  protrude: number,
  hw: number,
  hd: number,
): FacadeBox {
  const off = WALL_T / 2 + protrude + thickness / 2;
  switch (side) {
    case 'north':
      return { pos: [t, y, -hd - off], size: [width, height, thickness] };
    case 'south':
      return { pos: [t, y, hd + off], size: [width, height, thickness] };
    case 'west':
      return { pos: [-hw - off, y, t], size: [thickness, height, width] };
    case 'east':
      return { pos: [hw + off, y, t], size: [thickness, height, width] };
  }
}

// Outward slab (entry step, canopy) – extends `depth` outward from the wall.
export function outwardBox(side: Side, t: number, y: number, width: number, height: number, depth: number, gap: number, hw: number, hd: number): FacadeBox {
  return facadeBox(side, t, y, width, height, depth, gap, hw, hd);
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

interface WindowProps {
  side: Side;
  t: number;
  centerY: number;
  width: number;
  height: number;
  palette: Palette;
  night: boolean;
  hw: number;
  hd: number;
}

export function WindowUnit({ side, t, centerY, width, height, palette, night, hw, hd }: WindowProps) {
  const ft = 0.075;
  const fd = 0.09;
  const glass = facadeBox(side, t, centerY, width - ft, height - ft, 0.035, 0.035, hw, hd);
  const top = facadeBox(side, t, centerY + height / 2 - ft / 2, width, ft, fd, 0.02, hw, hd);
  const bottom = facadeBox(side, t, centerY - height / 2 + ft / 2, width, ft, fd, 0.02, hw, hd);
  const left = facadeBox(side, t - width / 2 + ft / 2, centerY, ft, height, fd, 0.02, hw, hd);
  const right = facadeBox(side, t + width / 2 - ft / 2, centerY, ft, height, fd, 0.02, hw, hd);
  const bars: FacadeBox[] = [];
  if (width > 1.55) {
    const n = width > 2.35 ? 2 : 1;
    for (let i = 1; i <= n; i++) {
      const mt = t - width / 2 + (width * i) / (n + 1);
      bars.push(facadeBox(side, mt, centerY, 0.05, height - ft, 0.07, 0.035, hw, hd));
    }
  }
  if (height > 1.62) {
    bars.push(facadeBox(side, t, centerY + height * 0.17, width - ft, 0.05, 0.07, 0.035, hw, hd));
  }
  const sill = facadeBox(side, t, centerY - height / 2 - 0.035, width + 0.22, 0.07, 0.22, 0.02, hw, hd);
  const glassColor = mixHex(palette.glass, '#0f2634', night ? 0.18 : 0.34);
  return (
    <group>
      <Box
        position={glass.pos}
        size={glass.size}
        color={glassColor}
        roughness={0.06}
        metalness={0.35}
        opacity={0.62}
        emissive="#ffd08f"
        emissiveIntensity={night ? 0.95 : 0.03}
        castShadow={false}
      />
      <Box position={top.pos} size={top.size} color={palette.frames} roughness={0.6} metalness={0.15} castShadow={false} />
      <Box position={bottom.pos} size={bottom.size} color={palette.frames} roughness={0.6} metalness={0.15} castShadow={false} />
      <Box position={left.pos} size={left.size} color={palette.frames} roughness={0.6} metalness={0.15} castShadow={false} />
      <Box position={right.pos} size={right.size} color={palette.frames} roughness={0.6} metalness={0.15} castShadow={false} />
      {bars.map((b, i) => (
        <Box key={i} position={b.pos} size={b.size} color={palette.frames} roughness={0.6} metalness={0.15} castShadow={false} />
      ))}
      <Box position={sill.pos} size={sill.size} color={palette.trim} roughness={0.8} castShadow={false} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Entry door with frame, glazing, canopy and step
// ---------------------------------------------------------------------------

interface DoorProps {
  side: Side;
  t: number;
  wallBase: number;
  palette: Palette;
  night: boolean;
  hw: number;
  hd: number;
}

export function DoorUnit({ side, t, wallBase, palette, night, hw, hd }: DoorProps) {
  const w = 1.12;
  const h = 2.15;
  const cy = wallBase + h / 2;
  const fd = 0.1;
  const panel = facadeBox(side, t, cy, w - 0.08, h - 0.03, 0.07, 0.02, hw, hd);
  const glass = facadeBox(side, t, wallBase + h * 0.68, 0.52, h * 0.32, 0.03, 0.075, hw, hd);
  const inlay = facadeBox(side, t, wallBase + 0.42, 0.6, 0.42, 0.02, 0.09, hw, hd);
  const jambL = facadeBox(side, t - w / 2 - 0.05, wallBase + (h + 0.08) / 2, 0.1, h + 0.08, fd, 0.02, hw, hd);
  const jambR = facadeBox(side, t + w / 2 + 0.05, wallBase + (h + 0.08) / 2, 0.1, h + 0.08, fd, 0.02, hw, hd);
  const head = facadeBox(side, t, wallBase + h + 0.08, w + 0.3, 0.12, fd + 0.03, 0.02, hw, hd);
  const handleSide = t + w * 0.32;
  const handle = facadeBox(side, handleSide, wallBase + 1.05, 0.045, 0.34, 0.06, 0.09, hw, hd);
  const canopy = outwardBox(side, t, wallBase + h + 0.34, w + 0.9, 0.09, 0.85, 0.0, hw, hd);
  const canopyLip = outwardBox(side, t, wallBase + h + 0.39, w + 0.98, 0.05, 0.92, 0.0, hw, hd);
  const step1 = outwardBox(side, t, 0.065, w + 0.9, 0.11, 0.95, 0.0, hw, hd);
  const step2 = outwardBox(side, t, 0.03, w + 1.4, 0.07, 1.45, 0.0, hw, hd);
  // small wall lamps either side of the door
  const lampL = facadeBox(side, t - w / 2 - 0.28, wallBase + 1.85, 0.12, 0.22, 0.1, 0.02, hw, hd);
  const lampR = facadeBox(side, t + w / 2 + 0.28, wallBase + 1.85, 0.12, 0.22, 0.1, 0.02, hw, hd);
  return (
    <group>
      <Box position={panel.pos} size={panel.size} color={palette.door} roughness={0.62} />
      <Box
        position={glass.pos}
        size={glass.size}
        color={mixHex(palette.glass, '#122b3a', 0.25)}
        roughness={0.06}
        metalness={0.3}
        opacity={0.6}
        emissive="#ffd08f"
        emissiveIntensity={night ? 0.95 : 0.04}
        castShadow={false}
      />
      <Box position={inlay.pos} size={inlay.size} color={mixHex(palette.door, '#000000', 0.22)} roughness={0.7} castShadow={false} />
      <Box position={jambL.pos} size={jambL.size} color={palette.frames} roughness={0.6} castShadow={false} />
      <Box position={jambR.pos} size={jambR.size} color={palette.frames} roughness={0.6} castShadow={false} />
      <Box position={head.pos} size={head.size} color={palette.frames} roughness={0.6} castShadow={false} />
      <Box position={handle.pos} size={handle.size} color="#d9b36a" roughness={0.3} metalness={0.75} castShadow={false} />
      <Box position={canopy.pos} size={canopy.size} color={palette.roof} roughness={0.8} />
      <Box position={canopyLip.pos} size={canopyLip.size} color={palette.trim} roughness={0.75} castShadow={false} />
      <Box position={step1.pos} size={step1.size} color={mixHex(palette.trim, '#9aa0a6', 0.45)} roughness={0.92} />
      <Box position={step2.pos} size={step2.size} color={mixHex(palette.trim, '#7c838a', 0.55)} roughness={0.94} />
      <Box position={lampL.pos} size={lampL.size} color="#ffe3ac" emissive="#ffcf7a" emissiveIntensity={night ? 1.1 : 0.25} castShadow={false} />
      <Box position={lampR.pos} size={lampR.size} color="#ffe3ac" emissive="#ffcf7a" emissiveIntensity={night ? 1.1 : 0.25} castShadow={false} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Balcony glazing + glass balustrade
// ---------------------------------------------------------------------------

interface BalconyProps {
  side: Side;
  t: number;
  span: number;
  wallBase: number;
  wallH: number;
  palette: Palette;
  night: boolean;
  hw: number;
  hd: number;
}

export function BalconyUnit({ side, t, span, wallBase, wallH, palette, night, hw, hd }: BalconyProps) {
  const gw = Math.max(1.0, Math.min(span - 0.4, span * 0.84));
  const gh = Math.max(1.5, Math.min(2.36, wallH - 0.3));
  const gy = wallBase + 0.06 + gh / 2;
  const glass = facadeBox(side, t, gy, gw - 0.08, gh - 0.08, 0.035, 0.035, hw, hd);
  const bars: FacadeBox[] = [];
  const doors = gw > 1.6 ? 2 : 1;
  for (let i = 1; i < 2 * doors; i++) {
    const mt = t - gw / 2 + (gw * i) / (2 * doors);
    bars.push(facadeBox(side, mt, gy, 0.06, gh, 0.08, 0.02, hw, hd));
  }
  const top = facadeBox(side, t, gy + gh / 2 - 0.045, gw, 0.09, 0.1, 0.02, hw, hd);
  const bottom = facadeBox(side, t, gy - gh / 2 + 0.045, gw, 0.09, 0.1, 0.02, hw, hd);
  // balustrade sits proud of the glazing
  const railW = Math.max(0.8, span - 0.26);
  const panel = facadeBox(side, t, wallBase + 0.56, railW, 0.9, 0.045, 0.2, hw, hd);
  const rail = facadeBox(side, t, wallBase + 1.04, railW + 0.06, 0.07, 0.11, 0.17, hw, hd);
  const posts: FacadeBox[] = [];
  const nPosts = Math.max(2, Math.round(railW / 1.4) + 1);
  for (let i = 0; i < nPosts; i++) {
    const pt = t - railW / 2 + (railW * i) / (nPosts - 1);
    posts.push(facadeBox(side, pt, wallBase + 0.56, 0.07, 0.98, 0.09, 0.18, hw, hd));
  }
  return (
    <group>
      <Box
        position={glass.pos}
        size={glass.size}
        color={mixHex(palette.glass, '#0f2634', night ? 0.2 : 0.3)}
        roughness={0.06}
        metalness={0.35}
        opacity={0.5}
        emissive="#ffd08f"
        emissiveIntensity={night ? 0.75 : 0.03}
        castShadow={false}
      />
      {bars.map((b, i) => (
        <Box key={i} position={b.pos} size={b.size} color={palette.frames} roughness={0.55} castShadow={false} />
      ))}
      <Box position={top.pos} size={top.size} color={palette.frames} roughness={0.55} castShadow={false} />
      <Box position={bottom.pos} size={bottom.size} color={palette.frames} roughness={0.55} castShadow={false} />
      <Box position={panel.pos} size={panel.size} color="#bfe6f2" roughness={0.06} metalness={0.15} opacity={0.3} castShadow={false} />
      <Box position={rail.pos} size={rail.size} color={palette.frames} roughness={0.5} metalness={0.2} castShadow={false} />
      {posts.map((p, i) => (
        <Box key={i} position={p.pos} size={p.size} color={palette.frames} roughness={0.5} castShadow={false} />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Solar arrays
// ---------------------------------------------------------------------------

function SolarFlat({ w, d, y, tilt }: { w: number; d: number; y: number; tilt: number }) {
  const pw = 1.0;
  const pl = 1.56;
  const cols = Math.max(1, Math.min(7, Math.floor((w * 0.62) / (pw + 0.13))));
  const rows = Math.max(1, Math.min(3, Math.floor((d * 0.55) / (pl * Math.cos(tilt) + 0.34))));
  const totalW = cols * pw + (cols - 1) * 0.13;
  const totalD = rows * pl * Math.cos(tilt) + (rows - 1) * 0.34;
  const zStart = d * 0.08 - totalD / 2;
  const items: { x: number; z: number }[] = [];
  const rowStep = pl * Math.cos(tilt) + 0.34;
  for (let r = 0; r < rows; r++) {
    const z = zStart + (pl * Math.cos(tilt)) / 2 + r * rowStep;
    for (let c = 0; c < cols; c++) {
      items.push({ x: -totalW / 2 + pw / 2 + c * (pw + 0.13), z });
    }
  }
  const yc = y + 0.06 + (pl / 2) * Math.sin(tilt);
  return (
    <group>
      {items.map((p, i) => (
        <group key={i} position={[p.x, yc, p.z]} rotation={[tilt, 0, 0]}>
          <Box position={[0, 0, 0]} size={[pw, 0.05, pl]} color="#11283f" roughness={0.22} metalness={0.5} emissive="#1b5a8f" emissiveIntensity={0.18} />
          <Box position={[0, -0.035, 0]} size={[pw + 0.04, 0.03, pl + 0.04]} color="#8ea3b6" roughness={0.5} metalness={0.4} castShadow={false} />
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Roofs
// ---------------------------------------------------------------------------

interface RoofProps {
  fw: number;
  fd: number;
  roofY0: number;
  palette: Palette;
  roof: Roof;
}

export function FlatRoof({ fw, fd, roofY0, palette, roof }: RoofProps) {
  const ov = Math.max(0.2, roof.overhang || 0.45);
  const w = fw + ov * 2;
  const d = fd + ov * 2;
  const slabY = roofY0 + 0.11;
  const pH = 0.5;
  const pT = 0.18;
  const py = slabY + 0.11 + pH / 2;
  const membrane = mixHex(palette.roof, '#7d8794', 0.4);
  const tilt = (12 * Math.PI) / 180;
  const capY = py + pH / 2 + 0.035;
  return (
    <group>
      <Box position={[0, slabY, 0]} size={[w, 0.22, d]} color={palette.roof} roughness={0.85} />
      <Box position={[0, slabY + 0.125, 0]} size={[Math.max(1, w - 0.5), 0.03, Math.max(1, d - 0.5)]} color={membrane} roughness={0.98} castShadow={false} />
      <Box position={[0, py, d / 2 - pT / 2]} size={[w, pH, pT]} color={palette.wall} roughness={0.9} />
      <Box position={[0, py, -d / 2 + pT / 2]} size={[w, pH, pT]} color={palette.wall} roughness={0.9} />
      <Box position={[w / 2 - pT / 2, py, 0]} size={[pT, pH, d - pT * 2]} color={palette.wall} roughness={0.9} />
      <Box position={[-w / 2 + pT / 2, py, 0]} size={[pT, pH, d - pT * 2]} color={palette.wall} roughness={0.9} />
      <Box position={[0, capY, d / 2 - pT / 2]} size={[w + 0.06, 0.07, pT + 0.08]} color={palette.trim} roughness={0.75} castShadow={false} />
      <Box position={[0, capY, -d / 2 + pT / 2]} size={[w + 0.06, 0.07, pT + 0.08]} color={palette.trim} roughness={0.75} castShadow={false} />
      <Box position={[w / 2 - pT / 2, capY, 0]} size={[pT + 0.08, 0.07, d - pT * 2]} color={palette.trim} roughness={0.75} castShadow={false} />
      <Box position={[-w / 2 + pT / 2, capY, 0]} size={[pT + 0.08, 0.07, d - pT * 2]} color={palette.trim} roughness={0.75} castShadow={false} />
      {roof.solar && <SolarFlat w={fw} d={fd} y={slabY + 0.14} tilt={tilt} />}
    </group>
  );
}

export function GableRoof({ fw, fd, roofY0, palette, roof }: RoofProps) {
  const pitchDeg = clamp(roof.pitch && roof.pitch > 5 ? roof.pitch : 30, 14, 50);
  const pitch = (pitchDeg * Math.PI) / 180;
  const ov = Math.max(0.25, roof.overhang || 0.45);
  const halfD = fd / 2;
  const halves = halfD + ov;
  const rise = Math.tan(pitch) * halfD;
  const eaveY = roofY0 - 0.01;
  const ridgeY = eaveY + rise;
  const slopeLen = halves / Math.cos(pitch);
  const roofW = fw + ov * 2;
  const lowEaveY = eaveY - Math.tan(pitch) * ov;
  const slopeMidY = (ridgeY + lowEaveY) / 2 + 0.09;
  const slopeMidZ = halves / 2;
  const boxLen = slopeLen + 0.06;
  const roofDark = mixHex(palette.roof, '#000000', 0.18);

  const panels: { x: number; s: number }[] = [];
  if (roof.solar) {
    const pw = 1.0;
    const pl = 1.52;
    const cols = Math.max(1, Math.min(7, Math.floor((fw * 0.66) / (pw + 0.14))));
    const rows = Math.max(0, Math.min(3, Math.floor((slopeLen - 1.5) / (pl + 0.3))));
    const totalW = cols * pw + (cols - 1) * 0.14;
    for (let r = 0; r < rows; r++) {
      const s = 0.9 + pl / 2 + r * (pl + 0.3);
      for (let c = 0; c < cols; c++) {
        panels.push({ x: -totalW / 2 + pw / 2 + c * (pw + 0.14), s });
      }
    }
  }

  return (
    <group>
      <Box position={[0, slopeMidY, slopeMidZ]} size={[roofW, 0.16, boxLen]} rotation={[pitch, 0, 0]} color={palette.roof} roughness={0.82} />
      <Box position={[0, slopeMidY, -slopeMidZ]} size={[roofW, 0.16, boxLen]} rotation={[-pitch, 0, 0]} color={palette.roof} roughness={0.82} />
      <Box position={[0, ridgeY + 0.17, 0]} size={[roofW + 0.06, 0.14, 0.32]} color={roofDark} roughness={0.8} />
      <TriFace points={[[-fw / 2, roofY0, -halfD], [-fw / 2, roofY0, halfD], [-fw / 2, ridgeY - 0.04, 0]]} color={palette.wall} />
      <TriFace points={[[fw / 2, roofY0, -halfD], [fw / 2, roofY0, halfD], [fw / 2, ridgeY - 0.04, 0]]} color={palette.wall} />
      <Box position={[0, lowEaveY + 0.01, halves + 0.02]} size={[roofW, 0.14, 0.1]} color={palette.trim} roughness={0.8} castShadow={false} />
      <Box position={[0, lowEaveY + 0.01, -halves - 0.02]} size={[roofW, 0.14, 0.1]} color={palette.trim} roughness={0.8} castShadow={false} />
      {panels.map((p, i) => {
        const py = ridgeY - p.s * Math.sin(pitch) + 0.115 * Math.cos(pitch);
        const pz = p.s * Math.cos(pitch) + 0.115 * Math.sin(pitch);
        return (
          <group key={i} position={[p.x, py, pz]} rotation={[pitch, 0, 0]}>
            <Box position={[0, 0, 0]} size={[1.0, 0.05, 1.52]} color="#11283f" roughness={0.22} metalness={0.5} emissive="#1b5a8f" emissiveIntensity={0.16} />
            <Box position={[0, -0.04, 0]} size={[1.04, 0.03, 1.56]} color="#8ea3b6" roughness={0.5} metalness={0.4} castShadow={false} />
          </group>
        );
      })}
    </group>
  );
}
