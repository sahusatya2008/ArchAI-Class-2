// Cutaway interior dressing: furniture, fixtures and staircases.

import '@react-three/fiber';
import type { Palette } from '../../types';
import { clamp } from '../../lib/format';
import { Ball, Box, CarModel, Cyl, mixHex } from './primitives';

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

function Chair({ x, y, z, w = 0.42, color, faceSouth = true }: { x: number; y: number; z: number; w?: number; color: string; faceSouth?: boolean }) {
  const backZ = z + (faceSouth ? -w * 0.46 : w * 0.46);
  return (
    <group>
      <Box position={[x, y + 0.45, z]} size={[w, 0.06, w]} color={color} roughness={0.85} castShadow={false} />
      <Box position={[x, y + 0.72, backZ]} size={[w, 0.5, 0.06]} color={mixHex(color, '#000000', 0.08)} roughness={0.85} castShadow={false} />
      <Box position={[x, y + 0.22, z]} size={[0.08, 0.44, 0.08]} color={mixHex(color, '#000000', 0.35)} castShadow={false} />
    </group>
  );
}

function Desk({ x, z, fy, color, palette, size = 1.25, faceSouth = true }: { x: number; z: number; fy: number; color: string; palette: Palette; size?: number; faceSouth?: boolean }) {
  const d = 0.62;
  const dir = faceSouth ? 1 : -1;
  const chairZ = z - dir * (d / 2 + 0.45);
  return (
    <group>
      <Box position={[x, fy + 0.74, z]} size={[size, 0.055, d]} color={color} roughness={0.72} />
      <Box position={[x - size / 2 + 0.05, fy + 0.36, z]} size={[0.05, 0.72, d - 0.08]} color={mixHex(color, '#000000', 0.2)} />
      <Box position={[x + size / 2 - 0.05, fy + 0.36, z]} size={[0.05, 0.72, d - 0.08]} color={mixHex(color, '#000000', 0.2)} />
      <Box position={[x, fy + 1.03, z + dir * (d / 2 - 0.15)]} size={[Math.min(0.58, size * 0.5), 0.36, 0.045]} color="#0c1218" emissive="#48bfe8" emissiveIntensity={0.26} roughness={0.3} castShadow={false} />
      <Box position={[x, fy + 0.83, z + dir * (d / 2 - 0.17)]} size={[0.07, 0.16, 0.07]} color={palette.frames} castShadow={false} />
      <Chair x={x} y={fy} z={chairZ} w={0.44} color={palette.furniture} faceSouth={faceSouth} />
    </group>
  );
}

export function Stairs({ rx, rz, w, d, wallBase, wallH, color }: { rx: number; rz: number; w: number; d: number; wallBase: number; wallH: number; color: string }) {
  const alongX = w >= d;
  const run = (alongX ? w : d) * 0.8;
  const width = (alongX ? d : w) * 0.58;
  const steps = 13;
  const stepLen = run / steps;
  const totalH = Math.min(wallH, 2.9);
  const items: { pos: [number, number, number]; size: [number, number, number] }[] = [];
  for (let i = 0; i < steps; i++) {
    const h = (totalH * (i + 1)) / steps;
    const along = -run / 2 + stepLen * (i + 0.5);
    items.push(
      alongX
        ? { pos: [rx + along, wallBase + h / 2, rz], size: [stepLen, h, width] }
        : { pos: [rx, wallBase + h / 2, rz + along], size: [width, h, stepLen] },
    );
  }
  // handrail strip along one edge
  const railX = alongX ? rx : rx + width / 2 + 0.04;
  const railZ = alongX ? rz + width / 2 + 0.04 : rz;
  const railSize: [number, number, number] = alongX ? [run * 0.92, 0.05, 0.05] : [0.05, 0.05, run * 0.92];
  return (
    <group>
      {items.map((s, i) => (
        <Box key={i} position={s.pos} size={s.size} color={color} roughness={0.86} castShadow={false} />
      ))}
      <Box position={[railX, wallBase + totalH * 0.62, railZ]} size={railSize} color="#2b3138" roughness={0.5} metalness={0.3} castShadow={false} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Room furniture
// ---------------------------------------------------------------------------

export function Furniture({ type, rx, rz, w, d, fy, palette }: { type: string; rx: number; rz: number; w: number; d: number; fy: number; palette: Palette }) {
  const wood = mixHex(palette.wallAccent, '#8a5a32', 0.45);
  const soft = mixHex(palette.furniture, '#8894a3', 0.3);
  const white = mixHex(palette.trim, '#ffffff', 0.4);
  const darkWood = mixHex(wood, '#000000', 0.22);

  switch (type) {
    case 'living': {
      const sw = Math.min(w * 0.48, 2.6);
      const sd = Math.min(d * 0.2, 0.95);
      const sofaZ = rz - d * 0.24;
      const tableW = Math.min(w * 0.26, 1.3);
      const tableD = Math.min(d * 0.16, 0.7);
      const consoleW = Math.min(w * 0.4, 1.9);
      return (
        <group>
          <Box position={[rx, fy + 0.015, rz + d * 0.02]} size={[w * 0.52, 0.03, d * 0.42]} color={mixHex(soft, '#e8dcc8', 0.5)} roughness={0.95} castShadow={false} />
          <Box position={[rx, fy + 0.22, sofaZ]} size={[sw, 0.34, sd]} color={soft} roughness={0.88} />
          <Box position={[rx, fy + 0.54, sofaZ - sd / 2 + 0.06]} size={[sw, 0.52, 0.14]} color={mixHex(soft, '#000000', 0.12)} roughness={0.88} />
          <Box position={[rx - sw / 2 + 0.07, fy + 0.38, sofaZ]} size={[0.14, 0.44, sd]} color={soft} roughness={0.88} castShadow={false} />
          <Box position={[rx + sw / 2 - 0.07, fy + 0.38, sofaZ]} size={[0.14, 0.44, sd]} color={soft} roughness={0.88} castShadow={false} />
          <Box position={[rx - sw * 0.22, fy + 0.46, sofaZ + 0.02]} size={[sw * 0.3, 0.12, sd * 0.78]} color={mixHex(soft, '#ffffff', 0.22)} roughness={0.9} castShadow={false} />
          <Box position={[rx + sw * 0.22, fy + 0.46, sofaZ + 0.02]} size={[sw * 0.3, 0.12, sd * 0.78]} color={mixHex(soft, '#ffffff', 0.22)} roughness={0.9} castShadow={false} />
          <Box position={[rx, fy + 0.38, rz + d * 0.04]} size={[tableW, 0.06, tableD]} color={wood} roughness={0.7} />
          <Box position={[rx, fy + 0.19, rz + d * 0.04]} size={[tableW * 0.74, 0.34, tableD * 0.56]} color={darkWood} roughness={0.8} castShadow={false} />
          <Box position={[rx, fy + 0.2, rz + d * 0.37]} size={[consoleW, 0.4, 0.32]} color={palette.furniture} roughness={0.8} />
          <Box position={[rx, fy + 0.88, rz + d * 0.37]} size={[consoleW * 0.82, Math.min(0.72, w * 0.14), 0.06]} color="#0c1117" emissive="#3fb7e0" emissiveIntensity={0.28} roughness={0.3} castShadow={false} />
          <Cyl position={[rx + w * 0.35, fy + 0.2, rz - d * 0.33]} radiusTop={0.16} radiusBottom={0.12} height={0.4} segments={12} color="#c8bda9" roughness={0.9} />
          <Ball position={[rx + w * 0.35, fy + 0.62, rz - d * 0.33]} radius={0.28} color="#3f8f4f" roughness={0.95} detail={1} />
        </group>
      );
    }

    case 'bedroom': {
      const bedW = clamp(w * 0.44, 1.1, 1.85);
      const bedL = clamp(d * 0.52, 1.65, 2.1);
      const bx = rx - w * 0.08;
      const bz = rz - d * 0.04;
      const nbW = 0.4;
      return (
        <group>
          <Box position={[bx, fy + 0.12, bz]} size={[bedW, 0.24, bedL]} color={mixHex(wood, palette.frames, 0.3)} roughness={0.82} />
          <Box position={[bx, fy + 0.32, bz]} size={[bedW - 0.1, 0.18, bedL - 0.1]} color="#f2eee6" roughness={0.92} />
          <Box position={[bx, fy + 0.44, bz + bedL * 0.16]} size={[bedW - 0.06, 0.09, bedL * 0.62]} color={mixHex(soft, '#7f9fbd', 0.45)} roughness={0.9} />
          <Box position={[bx, fy + 0.38, bz - bedL / 2 - 0.045]} size={[bedW + 0.16, 0.66, 0.09]} color={soft} roughness={0.85} />
          <Box position={[bx - bedW * 0.24, fy + 0.47, bz - bedL * 0.34]} size={[bedW * 0.36, 0.11, 0.34]} color="#ffffff" roughness={0.92} castShadow={false} />
          <Box position={[bx + bedW * 0.24, fy + 0.47, bz - bedL * 0.34]} size={[bedW * 0.36, 0.11, 0.34]} color="#ffffff" roughness={0.92} castShadow={false} />
          <Box position={[bx - bedW / 2 - 0.34, fy + 0.2, bz - bedL / 2 + 0.15]} size={[nbW, 0.4, 0.38]} color={wood} roughness={0.8} />
          <Box position={[bx + bedW / 2 + 0.34, fy + 0.2, bz - bedL / 2 + 0.15]} size={[nbW, 0.4, 0.38]} color={wood} roughness={0.8} />
          <Cyl position={[bx - bedW / 2 - 0.34, fy + 0.5, bz - bedL / 2 + 0.15]} radiusTop={0.09} radiusBottom={0.12} height={0.22} segments={10} color="#f7e2b8" emissive="#ffd58a" emissiveIntensity={0.35} roughness={0.7} castShadow={false} />
          <Cyl position={[bx + bedW / 2 + 0.34, fy + 0.5, bz - bedL / 2 + 0.15]} radiusTop={0.09} radiusBottom={0.12} height={0.22} segments={10} color="#f7e2b8" emissive="#ffd58a" emissiveIntensity={0.35} roughness={0.7} castShadow={false} />
          {w > 3.3 && <Box position={[rx + w / 2 - 0.34, fy + 0.95, bz + 0.15]} size={[0.58, 1.9, Math.min(d * 0.42, 1.5)]} color={wood} roughness={0.82} />}
        </group>
      );
    }

    case 'kitchen': {
      const counterL = Math.min(w * 0.72, 3.4);
      const backZ = rz - d * 0.34;
      const cx = rx - w * 0.04;
      const fridgeX = Math.min(rx + w / 2 - 0.46, cx + counterL / 2 + 0.5);
      return (
        <group>
          <Box position={[cx, fy + 0.43, backZ]} size={[counterL, 0.86, 0.58]} color={mixHex(white, '#d7d0c4', 0.4)} roughness={0.75} />
          <Box position={[cx, fy + 0.89, backZ]} size={[counterL + 0.06, 0.06, 0.64]} color="#41474f" roughness={0.45} />
          <Box position={[cx - counterL * 0.18, fy + 0.925, backZ + 0.03]} size={[0.55, 0.03, 0.38]} color="#b9c3cb" metalness={0.55} roughness={0.3} castShadow={false} />
          <Cyl position={[cx - counterL * 0.18, fy + 1.04, backZ - 0.14]} radiusTop={0.025} radiusBottom={0.025} height={0.28} segments={8} color="#b9c3cb" metalness={0.6} roughness={0.3} castShadow={false} />
          <Box position={[cx - counterL * 0.08, fy + 1.68, backZ - 0.13]} size={[counterL * 0.55, 0.6, 0.34]} color={palette.furniture} roughness={0.8} />
          <Box position={[fridgeX, fy + 0.93, backZ]} size={[0.72, 1.86, 0.68]} color="#cfd5db" metalness={0.35} roughness={0.35} />
          <Box position={[fridgeX, fy + 1.2, backZ + 0.35]} size={[0.05, 0.5, 0.04]} color="#7d8791" metalness={0.6} roughness={0.3} castShadow={false} />
        </group>
      );
    }

    case 'dining': {
      const tw = Math.min(w * 0.46, 1.95);
      const td = Math.min(d * 0.3, 0.95);
      const n = tw > 1.5 ? 3 : 2;
      const chairs: { x: number; z: number; faceSouth: boolean }[] = [];
      for (let i = 0; i < n; i++) {
        const cx = rx + (i - (n - 1) / 2) * (tw / n);
        chairs.push({ x: cx, z: rz - td / 2 - 0.38, faceSouth: true });
        chairs.push({ x: cx, z: rz + td / 2 + 0.38, faceSouth: false });
      }
      return (
        <group>
          <Box position={[rx, fy + 0.75, rz]} size={[tw, 0.06, td]} color={wood} roughness={0.68} />
          <Box position={[rx - tw * 0.3, fy + 0.37, rz]} size={[0.1, 0.72, td * 0.7]} color={darkWood} roughness={0.8} />
          <Box position={[rx + tw * 0.3, fy + 0.37, rz]} size={[0.1, 0.72, td * 0.7]} color={darkWood} roughness={0.8} />
          <Cyl position={[rx, fy + 0.83, rz]} radiusTop={0.14} radiusBottom={0.16} height={0.12} segments={14} color={mixHex(palette.wallAccent, '#d9c7a8', 0.5)} roughness={0.6} castShadow={false} />
          {chairs.map((c, i) => (
            <Chair key={i} x={c.x} y={fy} z={c.z} w={0.42} color={palette.furniture} faceSouth={c.faceSouth} />
          ))}
        </group>
      );
    }

    case 'bathroom': {
      const tubW = Math.min(w * 0.42, 1.6);
      const tubD = Math.min(d * 0.34, 0.78);
      const tx = rx + w / 2 - 0.52;
      const tz = rz - d / 2 + 0.46;
      const sx = rx + w / 2 - 0.32;
      const sz = rz + d * 0.1;
      return (
        <group>
          <Box position={[rx - w / 2 + tubW / 2 + 0.14, fy + 0.28, rz - d / 2 + tubD / 2 + 0.14]} size={[tubW, 0.56, tubD]} color={white} roughness={0.4} />
          <Box position={[rx - w / 2 + tubW / 2 + 0.14, fy + 0.55, rz - d / 2 + tubD / 2 + 0.14]} size={[Math.max(0.2, tubW - 0.2), 0.04, Math.max(0.2, tubD - 0.2)]} color="#bfe4f2" roughness={0.08} metalness={0.15} opacity={0.85} castShadow={false} />
          <Cyl position={[tx, fy + 0.21, tz]} radiusTop={0.2} radiusBottom={0.16} height={0.42} segments={14} color={white} roughness={0.4} />
          <Box position={[tx, fy + 0.52, tz - 0.26]} size={[0.44, 0.46, 0.18]} color={white} roughness={0.4} />
          <Box position={[sx, fy + 0.31, sz]} size={[0.5, 0.62, 0.44]} color={mixHex(wood, white, 0.55)} roughness={0.75} />
          <Box position={[sx, fy + 0.66, sz]} size={[0.54, 0.07, 0.48]} color={white} roughness={0.4} />
          <Box position={[rx + w / 2 - 0.12, fy + 1.36, sz]} size={[0.03, 0.72, 0.6]} color="#bfe0ea" metalness={0.6} roughness={0.12} castShadow={false} />
        </group>
      );
    }

    case 'study': {
      const dw = Math.min(w * 0.56, 1.7);
      const dd = 0.68;
      const dx = rx - w * 0.06;
      const deskZ = rz - d * 0.2;
      const chairZ = deskZ + dd / 2 + 0.44;
      return (
        <group>
          <Box position={[dx, fy + 0.75, deskZ]} size={[dw, 0.06, dd]} color={wood} roughness={0.7} />
          <Box position={[dx - dw / 2 + 0.06, fy + 0.36, deskZ]} size={[0.06, 0.72, dd - 0.06]} color={darkWood} roughness={0.8} />
          <Box position={[dx + dw / 2 - 0.06, fy + 0.36, deskZ]} size={[0.06, 0.72, dd - 0.06]} color={darkWood} roughness={0.8} />
          <Box position={[dx, fy + 1.04, deskZ - dd / 2 + 0.14]} size={[Math.min(dw * 0.5, 0.62), 0.38, 0.045]} color="#0d1218" emissive="#4cc9f0" emissiveIntensity={0.3} roughness={0.3} castShadow={false} />
          <Box position={[dx, fy + 0.84, deskZ - dd / 2 + 0.16]} size={[0.08, 0.16, 0.08]} color={palette.frames} castShadow={false} />
          <Chair x={dx} y={fy} z={chairZ} w={0.46} color={palette.furniture} faceSouth={false} />
          {w > 2.7 && (
            <group>
              <Box position={[rx + w / 2 - 0.28, fy + 0.88, rz + d * 0.14]} size={[0.32, 1.76, Math.min(d * 0.5, 1.3)]} color={palette.furniture} roughness={0.8} />
              <Box position={[rx + w / 2 - 0.44, fy + 1.05, rz + d * 0.14]} size={[0.46, 0.05, Math.min(d * 0.48, 1.26)]} color={mixHex(palette.furniture, '#ffffff', 0.3)} castShadow={false} />
              <Box position={[rx + w / 2 - 0.44, fy + 1.45, rz + d * 0.14]} size={[0.46, 0.05, Math.min(d * 0.48, 1.26)]} color={mixHex(palette.furniture, '#ffffff', 0.3)} castShadow={false} />
            </group>
          )}
        </group>
      );
    }

    case 'office': {
      const dw = Math.min(w * 0.28, 1.35);
      const spots = [
        { x: rx - w * 0.22, z: rz - d * 0.2, faceSouth: true },
        { x: rx + w * 0.22, z: rz - d * 0.2, faceSouth: true },
        { x: rx, z: rz + d * 0.2, faceSouth: false },
      ];
      return (
        <group>
          {spots.map((s, i) => (
            <Desk key={i} x={s.x} z={s.z} fy={fy} color={wood} palette={palette} size={dw} faceSouth={s.faceSouth} />
          ))}
        </group>
      );
    }

    case 'conference': {
      const tw = Math.min(w * 0.54, 3.2);
      const td = Math.min(d * 0.34, 1.3);
      const cols = tw > 2.2 ? 3 : 2;
      const chairs: { x: number; z: number; faceSouth: boolean }[] = [];
      for (let i = 0; i < cols; i++) {
        const cx = rx + (i - (cols - 1) / 2) * (tw / cols);
        chairs.push({ x: cx, z: rz - td / 2 - 0.4, faceSouth: true });
        chairs.push({ x: cx, z: rz + td / 2 + 0.4, faceSouth: false });
      }
      return (
        <group>
          <Box position={[rx, fy + 0.75, rz]} size={[tw, 0.07, td]} color={wood} roughness={0.65} />
          <Box position={[rx - tw * 0.3, fy + 0.37, rz]} size={[0.14, 0.72, td * 0.6]} color={darkWood} roughness={0.8} />
          <Box position={[rx + tw * 0.3, fy + 0.37, rz]} size={[0.14, 0.72, td * 0.6]} color={darkWood} roughness={0.8} />
          <Box position={[rx, fy + 1.55, rz - d / 2 + 0.07]} size={[Math.min(tw * 0.9, 2.4), 0.9, 0.05]} color="#0d1218" emissive="#4cc9f0" emissiveIntensity={0.22} roughness={0.3} castShadow={false} />
          {chairs.map((c, i) => (
            <Chair key={i} x={c.x} y={fy} z={c.z} w={0.44} color={palette.furniture} faceSouth={c.faceSouth} />
          ))}
        </group>
      );
    }

    case 'reception': {
      const cw = Math.min(w * 0.62, 2.8);
      const cz = rz + d * 0.12;
      return (
        <group>
          <Box position={[rx, fy + 0.48, cz]} size={[cw, 0.96, 0.6]} color={wood} roughness={0.7} />
          <Box position={[rx, fy + 0.99, cz]} size={[cw + 0.08, 0.06, 0.7]} color={palette.trim} roughness={0.6} />
          <Box position={[rx, fy + 0.55, cz + 0.315]} size={[cw * 0.86, 0.56, 0.025]} color={palette.wallAccent} roughness={0.65} castShadow={false} />
          <Box position={[rx - cw * 0.18, fy + 1.2, cz - 0.02]} size={[0.6, 0.38, 0.045]} color="#0c1218" emissive="#4cc9f0" emissiveIntensity={0.3} roughness={0.3} castShadow={false} />
          <Box position={[rx - cw * 0.18, fy + 1.02, cz - 0.02]} size={[0.07, 0.12, 0.07]} color={palette.frames} castShadow={false} />
          <Chair x={rx} y={fy} z={cz - 0.8} w={0.48} color={palette.furniture} faceSouth={true} />
          <Box position={[rx, fy + 1.15, rz - d / 2 + 0.08]} size={[Math.min(w * 0.7, 2.4), 0.8, 0.06]} color={palette.wallAccent} roughness={0.7} />
        </group>
      );
    }

    case 'shop': {
      const unitW = Math.min(w * 0.2, 1.5);
      const unitD = Math.min(d * 0.5, 2.0);
      const strips = ['#f6a94a', '#4cc9f0', '#8bd17c'];
      return (
        <group>
          {[0, 1, 2].map((i) => {
            const ux = rx + (i - 1) * w * 0.27;
            return (
              <group key={i} position={[ux, 0, rz - d * 0.06]}>
                <Box position={[0, fy + 0.68, 0]} size={[unitW, 1.36, unitD]} color={palette.furniture} roughness={0.82} />
                {[0.42, 0.86, 1.24].map((h, k) => (
                  <Box key={k} position={[0, fy + h, 0]} size={[unitW * 0.9, 0.12, unitD + 0.04]} color={strips[(i + k) % strips.length]} roughness={0.7} castShadow={false} />
                ))}
              </group>
            );
          })}
          <Box position={[rx + w * 0.26, fy + 0.46, rz + d / 2 - 0.75]} size={[Math.min(w * 0.18, 1.4), 0.92, 0.6]} color={wood} roughness={0.72} />
          <Box position={[rx + w * 0.26, fy + 0.95, rz + d / 2 - 0.75]} size={[Math.min(w * 0.18, 1.4) + 0.06, 0.06, 0.66]} color={palette.trim} roughness={0.6} />
        </group>
      );
    }

    case 'laundry': {
      const backZ = rz - d * 0.28;
      return (
        <group>
          {[0, 1].map((i) => {
            const mx = rx - w * 0.24 + i * 0.74;
            return (
              <group key={i}>
                <Box position={[mx, fy + 0.43, backZ]} size={[0.64, 0.86, 0.64]} color="#dfe4ea" metalness={0.3} roughness={0.35} />
                <Cyl position={[mx, fy + 0.48, backZ + 0.335]} radiusTop={0.21} radiusBottom={0.21} height={0.04} segments={18} color="#2d3a46" metalness={0.4} roughness={0.3} rotation={[Math.PI / 2, 0, 0]} castShadow={false} />
              </group>
            );
          })}
          <Box position={[rx + w * 0.16, fy + 0.9, backZ]} size={[Math.min(w * 0.48, 1.6), 0.06, 0.62]} color={wood} roughness={0.72} />
          <Box position={[rx + w * 0.16 - 0.6, fy + 0.44, backZ]} size={[0.06, 0.88, 0.56]} color={mixHex(wood, '#000000', 0.25)} roughness={0.8} />
          <Box position={[rx + w * 0.16 + 0.6, fy + 0.44, backZ]} size={[0.06, 0.88, 0.56]} color={mixHex(wood, '#000000', 0.25)} roughness={0.8} />
          <Box position={[rx + w * 0.16 - 0.36, fy + 1.06, backZ - 0.04]} size={[0.5, 0.26, 0.42]} color="#c4a484" roughness={0.95} />
        </group>
      );
    }

    case 'storage': {
      return (
        <group>
          {[-1, 1].map((s, i) => {
            const ux = rx + s * Math.min(w * 0.22, 0.72);
            const uz = rz - d * 0.32;
            return (
              <group key={i}>
                <Box position={[ux, fy + 0.9, uz]} size={[Math.min(w * 0.36, 1.1), 1.8, 0.46]} color="#8a8f96" roughness={0.85} />
                {[0.42, 0.92, 1.42].map((h, k) => (
                  <Box key={k} position={[ux + (k - 1) * 0.14, fy + h, uz + 0.01]} size={[0.38, 0.3, 0.5]} color={k % 2 ? '#c4a484' : '#a08c74'} roughness={0.95} castShadow={false} />
                ))}
              </group>
            );
          })}
        </group>
      );
    }

    case 'garage': {
      const alongX = w >= d;
      const s = clamp(Math.min(alongX ? (w - 0.9) / 4.0 : (d - 0.9) / 4.0, alongX ? (d - 0.7) / 2.0 : (w - 0.7) / 2.0), 0.5, 1.12);
      return <CarModel position={[rx, fy, rz]} rotationY={alongX ? Math.PI / 2 : 0} scale={s} color={mixHex('#b0413e', '#335f8f', 0.4)} />;
    }

    case 'balcony': {
      const chair1X = rx - w * 0.2;
      const chair2X = rx + w * 0.14;
      const cz = rz + d * 0.08;
      const cushion = mixHex(palette.furniture, '#ffffff', 0.28);
      const frame = mixHex(palette.frames, '#6b7480', 0.35);
      const planterW = Math.min(w * 0.28, 1.05);
      return (
        <group>
          {[chair1X, chair2X].map((cx, i) => (
            <group key={i}>
              <Box position={[cx, fy + 0.42, cz]} size={[0.52, 0.07, 0.52]} color={frame} roughness={0.7} />
              <Box position={[cx, fy + 0.46, cz + 0.02]} size={[0.44, 0.05, 0.42]} color={cushion} roughness={0.9} castShadow={false} />
              <Box position={[cx, fy + 0.7, cz - 0.25]} size={[0.52, 0.5, 0.07]} color={frame} roughness={0.7} />
              <Box position={[cx - 0.21, fy + 0.21, cz]} size={[0.05, 0.42, 0.46]} color={frame} roughness={0.7} castShadow={false} />
              <Box position={[cx + 0.21, fy + 0.21, cz]} size={[0.05, 0.42, 0.46]} color={frame} roughness={0.7} castShadow={false} />
            </group>
          ))}
          <Cyl position={[(chair1X + chair2X) / 2, fy + 0.5, cz + 0.05]} radiusTop={0.26} radiusBottom={0.26} height={0.05} segments={18} color={palette.wallAccent} roughness={0.6} />
          <Cyl position={[(chair1X + chair2X) / 2, fy + 0.25, cz + 0.05]} radiusTop={0.04} radiusBottom={0.06} height={0.5} segments={10} color={frame} roughness={0.6} />
          {[-1, 1].map((s) => (
            <group key={s}>
              <Box position={[rx + s * (w / 2 - planterW / 2 - 0.16), fy + 0.2, rz - d / 2 + 0.26]} size={[planterW, 0.4, 0.3]} color={mixHex(palette.wallAccent, '#5b4636', 0.35)} roughness={0.9} />
              <Ball position={[rx + s * (w / 2 - planterW / 2 - 0.16), fy + 0.52, rz - d / 2 + 0.26]} radius={0.24} color="#3f8f4f" roughness={0.95} detail={1} scale={[planterW / 0.55, 0.9, 0.8]} />
            </group>
          ))}
        </group>
      );
    }

    default:
      return null;
  }
}
