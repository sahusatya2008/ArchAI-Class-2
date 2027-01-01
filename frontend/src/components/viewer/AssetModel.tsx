// Procedural parametric furniture, fixture and outdoor asset models.
// Local frame: footprint centred on the origin, base resting on y = 0.
// All geometry derives from width (X), depth (Z) and height (Y), so editing
// an object's dimensions in the inspector reshapes the 3D model live.

import '@react-three/fiber';
import { Ball, Box, CarModel, Cyl, mixHex } from './primitives';
import type { Vec3 } from './primitives';
import { ASSET_CATALOG } from '../../data/assets';

export interface AssetModelProps {
  kind: string;
  width: number;
  depth: number;
  height: number;
  color?: string;
  night?: boolean;
}

function Legs({ w, d, h, inset = 0.07, color, t = 0.055 }: { w: number; d: number; h: number; inset?: number; color: string; t?: number }) {
  const xs = Math.max(0.03, w / 2 - inset - t / 2);
  const zs = Math.max(0.03, d / 2 - inset - t / 2);
  const tw = Math.min(t, w * 0.24);
  const td = Math.min(t, d * 0.24);
  return (
    <>
      {[[-xs, -zs], [xs, -zs], [-xs, zs], [xs, zs]].map(([x, z], i) => (
        <Box key={i} position={[x, h / 2, z]} size={[tw, h, td]} color={color} roughness={0.7} metalness={0.1} />
      ))}
    </>
  );
}

export function AssetModel({ kind, width, depth, height, color, night = false }: AssetModelProps) {
  const spec = ASSET_CATALOG[kind];
  const w = Math.max(0.03, width);
  const d = Math.max(0.03, depth);
  const h = Math.max(0.02, height);
  const c = color || spec?.color || '#8a94a3';
  const dark = mixHex(c, '#000000', 0.42);
  const mid = mixHex(c, '#000000', 0.2);
  const light = mixHex(c, '#ffffff', 0.28);
  const cushion = mixHex(c, '#f4f0e8', 0.34);
  const metal = '#aab4bf';
  const glass = '#a7d7ec';
  const green = '#4f9457';
  const green2 = '#3d7c48';

  switch (kind) {
    // ------------------------------------------------------------- living
    case 'sofa': {
      const arm = Math.min(0.2, w * 0.09);
      const backT = Math.min(0.22, d * 0.22);
      const seatH = h * 0.44;
      const baseH = h * 0.26;
      const innerW = Math.max(0.2, w - arm * 2);
      const cushions = innerW > 1.8 ? 3 : 2;
      const cw = innerW / cushions;
      return (
        <>
          <Legs w={w} d={d} h={baseH} inset={0.12} color={dark} t={0.07} />
          <Box position={[0, baseH + (seatH - baseH) / 2, 0.03]} size={[w, seatH - baseH, d - 0.04]} color={mid} roughness={0.9} />
          <Box position={[0, h * 0.62, -d / 2 + backT / 2]} size={[w, h * 0.76, backT]} color={c} roughness={0.88} />
          <Box position={[-w / 2 + arm / 2, h * 0.52, 0]} size={[arm, h * 0.62, d]} color={mid} roughness={0.88} />
          <Box position={[w / 2 - arm / 2, h * 0.52, 0]} size={[arm, h * 0.62, d]} color={mid} roughness={0.88} />
          {Array.from({ length: cushions }).map((_, i) => (
            <Box
              key={i}
              position={[-innerW / 2 + cw * (i + 0.5), seatH + Math.min(0.08, h * 0.1), d * 0.08]}
              size={[cw * 0.94, Math.min(0.16, h * 0.22), d * 0.62]}
              color={i % 2 === 0 ? cushion : c}
              roughness={0.95}
            />
          ))}
          {cushions >= 3 && (
            <Box position={[-innerW / 2 + cw * 0.5, seatH + 0.26, -d * 0.13]} size={[cw * 0.66, 0.34, 0.13]} rotation={[0.18, 0, 0.08]} color={light} roughness={0.95} />
          )}
        </>
      );
    }
    case 'armchair': {
      const arm = Math.min(0.16, w * 0.16);
      const seatY = h * 0.44;
      const baseY = seatY - Math.min(0.14, h * 0.16);
      return (
        <>
          <Legs w={w} d={d} h={baseY} inset={0.09} color={dark} t={0.06} />
          <Box position={[0, baseY + 0.045, 0.02]} size={[w, 0.09, d]} color={mid} roughness={0.88} />
          <Box position={[0, h * 0.76, -d / 2 + Math.min(0.16, d * 0.18)]} size={[w, h * 0.46, Math.min(0.16, d * 0.18)]} color={c} roughness={0.88} />
          <Box position={[-w / 2 + arm / 2, (seatY + h * 0.68) / 2 + 0.02, 0]} size={[arm, h * 0.36, d * 0.94]} color={mid} roughness={0.88} />
          <Box position={[w / 2 - arm / 2, (seatY + h * 0.68) / 2 + 0.02, 0]} size={[arm, h * 0.36, d * 0.94]} color={mid} roughness={0.88} />
          <Box position={[0, seatY, d * 0.07]} size={[Math.max(0.1, w - arm * 2), 0.12, d * 0.56]} color={cushion} roughness={0.95} />
        </>
      );
    }
    case 'coffee_table': {
      const topT = Math.min(0.055, h * 0.16);
      return (
        <>
          <Box position={[0, h - topT / 2, 0]} size={[w, topT, d]} color={c} roughness={0.62} />
          <Box position={[0, h - topT - Math.min(0.1, h * 0.16), 0]} size={[w * 0.82, 0.035, d * 0.74]} color={mid} roughness={0.7} />
          <Legs w={w} d={d} h={h - topT} inset={0.06} color={dark} t={0.055} />
          {/* small decor book + cup */}
          <Box position={[-w * 0.18, h + 0.025, 0]} size={[w * 0.24, 0.045, d * 0.36]} color="#d9d2c5" roughness={0.85} />
          <Cyl position={[w * 0.2, h + 0.055, d * 0.06]} radiusTop={Math.min(0.06, w * 0.06)} radiusBottom={Math.min(0.05, w * 0.05)} height={0.11} segments={14} color={light} roughness={0.4} />
        </>
      );
    }
    case 'tv_unit': {
      const cabinetH = Math.min(h * 0.36, 0.56);
      const tvH = Math.max(0.2, h - cabinetH);
      const tvW = Math.min(w * 0.78, 1.55);
      const tvT = 0.055;
      return (
        <>
          <Legs w={w} d={d} h={Math.min(0.12, cabinetH * 0.25)} inset={0.08} color={dark} t={0.05} />
          <Box position={[0, cabinetH * 0.24 + cabinetH / 2, 0]} size={[w, cabinetH * 0.86, d]} color={c} roughness={0.68} />
          <Box position={[0, cabinetH * 0.24 + cabinetH * 0.9, d / 2 + 0.005]} size={[w * 0.9, 0.025, 0.02]} color={metal} roughness={0.35} metalness={0.6} />
          <Box position={[-w * 0.24, cabinetH * 0.66, d / 2 + 0.008]} size={[0.12, 0.025, 0.025]} color={metal} roughness={0.35} metalness={0.6} />
          <Box position={[w * 0.24, cabinetH * 0.66, d / 2 + 0.008]} size={[0.12, 0.025, 0.025]} color={metal} roughness={0.35} metalness={0.6} />
          <Box position={[0, cabinetH + 0.06, -d * 0.08]} size={[Math.min(w * 0.3, 0.36), 0.04, 0.2]} color={dark} roughness={0.5} metalness={0.3} />
          <Box position={[0, cabinetH + 0.05 + tvH / 2, -d * 0.08]} size={[tvW, tvH, tvT]} color="#0d1116" roughness={0.28} metalness={0.35} />
          <Box position={[0, cabinetH + 0.05 + tvH / 2, -d * 0.08 + tvT / 2 + 0.004]} size={[tvW * 0.94, tvH * 0.9, 0.012]} color="#173245" emissive="#2a7ea8" emissiveIntensity={night ? 0.85 : 0.35} roughness={0.15} castShadow={false} />
          <Box position={[0, cabinetH + 0.05 + tvH + 0.015, -d * 0.08]} size={[0.06, 0.05, 0.06]} color={dark} />
        </>
      );
    }
    case 'bookshelf': {
      const frame = Math.min(0.045, w * 0.05);
      const shelves = Math.max(3, Math.min(6, Math.round(h / 0.42)));
      const shelfGap = (h - frame) / shelves;
      const cols = Math.max(2, Math.min(4, Math.floor(w / 0.3)));
      const bookColors = ['#c25b56', '#4d7ea8', '#d3a04a', '#5e8f63', '#8f6aa8', '#d1c6ae', '#b06a42'];
      const books: { x: number; y: number; bw: number; bh: number; color: string }[] = [];
      for (let s = 0; s < shelves; s++) {
        for (let b = 0; b < cols; b++) {
          if ((s + b) % 4 === 3) continue;
          const bw = (w - frame * 2) / cols;
          books.push({
            x: -w / 2 + frame + bw * (b + 0.5),
            y: s * shelfGap + frame + shelfGap * 0.34,
            bw: bw * 0.72,
            bh: shelfGap * (0.46 + ((s * 3 + b) % 3) * 0.1),
            color: bookColors[(s * 2 + b) % bookColors.length],
          });
        }
      }
      return (
        <>
          <Box position={[-w / 2 + frame / 2, h / 2, 0]} size={[frame, h, d]} color={c} roughness={0.75} />
          <Box position={[w / 2 - frame / 2, h / 2, 0]} size={[frame, h, d]} color={c} roughness={0.75} />
          <Box position={[0, h / 2, -d / 2 + 0.02]} size={[w, h, 0.04]} color={dark} roughness={0.8} />
          <Box position={[0, 0.015, 0]} size={[w, frame, d]} color={dark} roughness={0.78} />
          {Array.from({ length: shelves + 1 }).map((_, i) => (
            <Box key={i} position={[0, Math.min(h - frame / 2, i * shelfGap + frame / 2), 0]} size={[w, frame * 0.7, d]} color={c} roughness={0.75} />
          ))}
          {books.map((b, i) => (
            <Box key={i} position={[b.x, b.y, 0]} size={[b.bw, b.bh, d * 0.68]} color={b.color} roughness={0.88} />
          ))}
        </>
      );
    }
    case 'dining_table': {
      const topT = Math.min(0.065, h * 0.14);
      return (
        <>
          <Box position={[0, h - topT / 2, 0]} size={[w, topT, d]} color={c} roughness={0.58} />
          <Legs w={w} d={d} h={h - topT} inset={Math.min(0.16, w * 0.1)} color={dark} t={0.075} />
          <Box position={[0, h * 0.62, 0]} size={[w * 0.8, 0.035, Math.min(0.12, d * 0.2)]} color={mid} />
          {/* simple table setting */}
          {[-0.26, 0.26].map((f, i) => (
            <Cyl key={i} position={[w * f, h + 0.014, 0]} radiusTop={Math.min(0.14, w * 0.07)} radiusBottom={Math.min(0.1, w * 0.05)} height={0.022} segments={18} color="#eef1f3" roughness={0.4} />
          ))}
          <Cyl position={[0, h + 0.1, 0]} radiusTop={Math.min(0.05, w * 0.03)} radiusBottom={Math.min(0.07, w * 0.04)} height={0.2} segments={14} color="#8fb8c9" roughness={0.3} />
          <Ball position={[0, h + 0.25, 0]} radius={Math.min(0.08, w * 0.035)} color="#d98b8b" roughness={0.8} />
        </>
      );
    }
    case 'dining_chair': {
      const seatY = h * 0.48;
      const seatT = Math.min(0.06, h * 0.08);
      return (
        <>
          <Legs w={w} d={d} h={seatY - seatT} inset={0.05} color={dark} t={0.04} />
          <Box position={[0, seatY, 0.02]} size={[w, seatT, d * 0.92]} color={c} roughness={0.72} />
          <Box position={[0, seatY + Math.min(0.03, h * 0.03), 0.02]} size={[w * 0.82, 0.04, d * 0.74]} color={cushion} roughness={0.92} />
          <Box position={[-w / 2 + 0.035, (seatY + h) / 2, -d / 2 + 0.04]} size={[0.04, h - seatY, 0.04]} color={dark} roughness={0.74} />
          <Box position={[w / 2 - 0.035, (seatY + h) / 2, -d / 2 + 0.04]} size={[0.04, h - seatY, 0.04]} color={dark} roughness={0.74} />
          <Box position={[0, h * 0.82, -d / 2 + 0.04]} size={[w * 0.92, h * 0.28, 0.045]} color={c} roughness={0.76} />
        </>
      );
    }

    // ------------------------------------------------------------ bedroom
    case 'bed': {
      const frameH = Math.min(0.28, h * 0.4);
      const headT = Math.min(0.14, d * 0.08);
      const headH = h + Math.min(0.42, h * 0.55);
      return (
        <>
          <Box position={[0, 0.06, 0]} size={[w, 0.12, d]} color={dark} roughness={0.7} />
          <Box position={[0, frameH / 2 + 0.08, 0]} size={[w, frameH, d - 0.06]} color={c} roughness={0.82} />
          <Box position={[0, h - 0.1, d * 0.02]} size={[w - 0.1, 0.2, d - 0.34]} color="#f0efe9" roughness={0.96} />
          <Box position={[0, h - 0.085, d * 0.24]} size={[w - 0.06, 0.07, d * 0.45]} color={light} roughness={0.95} />
          <Box position={[0, h + headH * 0.12, -d / 2 + headT / 2]} size={[w, headH, headT]} color={mid} roughness={0.82} />
          {[-1, 1].map((s) => (
            <Box key={s} position={[s * w * 0.23, h + 0.045, -d / 2 + 0.34]} size={[w * 0.36, 0.12, 0.34]} rotation={[0.08, 0, 0]} color="#ffffff" roughness={0.96} />
          ))}
          <Box position={[0, h + 0.035, d * 0.37]} size={[w * 0.72, 0.045, d * 0.16]} color={mid} roughness={0.9} />
        </>
      );
    }
    case 'nightstand': {
      const legH = Math.min(0.12, h * 0.22);
      const bodyH = h - legH;
      const lampH = Math.min(0.34, h * 0.55);
      return (
        <>
          <Legs w={w} d={d} h={legH} inset={0.045} color={dark} t={0.04} />
          <Box position={[0, legH + bodyH / 2, 0]} size={[w, bodyH, d]} color={c} roughness={0.68} />
          <Box position={[0, h - 0.015, 0]} size={[w * 1.04, 0.035, d * 1.04]} color={light} roughness={0.55} />
          <Box position={[0, legH + bodyH * 0.66, d / 2 + 0.008]} size={[w * 0.78, bodyH * 0.28, 0.02]} color={mid} roughness={0.62} />
          <Cyl position={[0, legH + bodyH * 0.66, d / 2 + 0.035]} radiusTop={0.022} radiusBottom={0.022} height={0.035} segments={10} color={metal} rotation={[Math.PI / 2, 0, 0]} roughness={0.3} metalness={0.7} />
          {/* lamp */}
          <Cyl position={[-w * 0.12, h + 0.015, -d * 0.1]} radiusTop={Math.min(0.07, w * 0.16)} radiusBottom={Math.min(0.09, w * 0.2)} height={0.03} segments={14} color={dark} roughness={0.4} metalness={0.4} />
          <Cyl position={[-w * 0.12, h + 0.03 + lampH * 0.32, -d * 0.1]} radiusTop={0.022} radiusBottom={0.022} height={lampH * 0.64} segments={10} color={metal} roughness={0.35} metalness={0.7} />
          <Cyl position={[-w * 0.12, h + 0.03 + lampH * 0.78, -d * 0.1]} radiusTop={Math.min(0.08, w * 0.2)} radiusBottom={Math.min(0.14, w * 0.33)} height={lampH * 0.44} segments={16} color="#f5dfb3" emissive="#ffd58f" emissiveIntensity={night ? 1.1 : 0.25} roughness={0.7} castShadow={false} />
        </>
      );
    }
    case 'wardrobe': {
      const legH = Math.min(0.1, h * 0.06);
      const bodyH = h - legH;
      return (
        <>
          <Legs w={w} d={d} h={legH} inset={0.08} color={dark} t={0.06} />
          <Box position={[0, legH + bodyH / 2, 0]} size={[w, bodyH, d]} color={c} roughness={0.68} />
          <Box position={[0, legH + bodyH + 0.02, 0]} size={[w * 1.02, 0.04, d * 1.03]} color={mid} roughness={0.62} />
          {[-1, 1].map((s) => (
            <Box key={s} position={[s * w * 0.25, legH + bodyH / 2 + 0.03, d / 2 + 0.01]} size={[w * 0.46, bodyH * 0.9, 0.025]} color={mid} roughness={0.62} />
          ))}
          {[-1, 1].map((s) => (
            <Box key={s} position={[s * 0.045, legH + bodyH * 0.52, d / 2 + 0.045]} size={[0.025, Math.min(0.36, bodyH * 0.22), 0.035]} color={metal} roughness={0.3} metalness={0.75} />
          ))}
          <Box position={[0, legH + 0.015, 0]} size={[w, 0.03, d]} color={dark} roughness={0.7} />
        </>
      );
    }

    // ------------------------------------------------------------ kitchen
    case 'kitchen_island': {
      const topT = Math.min(0.065, h * 0.12);
      const bodyH = h - topT;
      const topCol = mixHex(c, '#ffffff', 0.45);
      return (
        <>
          <Box position={[0, bodyH / 2 + 0.03, 0]} size={[w * 0.94, bodyH - 0.04, d * 0.82]} color={c} roughness={0.72} />
          <Box position={[0, 0.03, 0]} size={[w * 0.9, 0.06, d * 0.78]} color={dark} roughness={0.85} />
          <Box position={[0, h - topT / 2, 0]} size={[w, topT, d]} color={topCol} roughness={0.32} metalness={0.05} />
          {[-0.3, -0.1, 0.1, 0.3].map((f, i) => (
            <Box key={i} position={[w * f, bodyH * 0.58, d * 0.41 + 0.006]} size={[w * 0.17, bodyH * 0.62, 0.022]} color={mid} roughness={0.66} />
          ))}
          {[-0.3, -0.1, 0.1, 0.3].map((f, i) => (
            <Box key={i} position={[w * f, bodyH * 0.78, d * 0.41 + 0.035]} size={[w * 0.1, 0.022, 0.03]} color={metal} roughness={0.3} metalness={0.7} />
          ))}
          {/* sink + tap */}
          <Box position={[-w * 0.2, h + 0.008, 0]} size={[Math.min(w * 0.3, 0.65), 0.016, Math.min(d * 0.45, 0.38)]} color="#b7c2cc" roughness={0.25} metalness={0.65} />
          <Cyl position={[-w * 0.2, h + 0.14, -d * 0.12]} radiusTop={0.022} radiusBottom={0.025} height={0.26} segments={12} color={metal} roughness={0.25} metalness={0.75} />
          <Box position={[-w * 0.2, h + 0.27, -d * 0.06]} size={[0.04, 0.04, 0.16]} color={metal} roughness={0.25} metalness={0.75} />
          {/* fruit bowl */}
          <Cyl position={[w * 0.24, h + 0.05, 0]} radiusTop={Math.min(0.18, w * 0.11)} radiusBottom={Math.min(0.11, w * 0.07)} height={0.09} segments={18} color="#e8ddd0" roughness={0.6} />
          <Ball position={[w * 0.24 - 0.05, h + 0.11, 0]} radius={0.04} color="#e09a3c" roughness={0.8} />
          <Ball position={[w * 0.24 + 0.05, h + 0.11, 0.02]} radius={0.04} color="#c9534b" roughness={0.8} />
        </>
      );
    }
    case 'fridge': {
      const seamY = h * 0.62;
      return (
        <>
          <Box position={[0, h / 2, 0]} size={[w, h, d]} color={c} roughness={0.35} metalness={0.35} />
          <Box position={[0, 0.025, 0]} size={[w * 0.96, 0.05, d * 0.94]} color={dark} roughness={0.7} />
          <Box position={[0, seamY, d / 2 + 0.008]} size={[w * 0.96, 0.022, 0.018]} color={dark} roughness={0.5} metalness={0.4} />
          <Box position={[-w * 0.34, seamY + (h - seamY) * 0.45, d / 2 + 0.045]} size={[0.028, Math.min(0.42, h * 0.24), 0.04]} color={metal} roughness={0.25} metalness={0.8} />
          <Box position={[-w * 0.34, seamY * 0.58, d / 2 + 0.04]} size={[0.028, Math.min(0.36, h * 0.2), 0.04]} color={metal} roughness={0.25} metalness={0.8} />
          <Box position={[w * 0.14, seamY + (h - seamY) * 0.62, d / 2 + 0.012]} size={[w * 0.26, Math.min(0.15, h * 0.09), 0.012]} color="#222a32" roughness={0.25} metalness={0.4} />
          <Box position={[w * 0.14, seamY + (h - seamY) * 0.62, d / 2 + 0.02]} size={[w * 0.18, Math.min(0.08, h * 0.05), 0.01]} color="#56c7ef" emissive="#3ab4df" emissiveIntensity={0.6} roughness={0.2} castShadow={false} />
        </>
      );
    }
    case 'stove': {
      const topY = h - 0.025;
      const burners: [number, number][] = [
        [-w * 0.23, -d * 0.2], [w * 0.23, -d * 0.2],
        [-w * 0.23, d * 0.2], [w * 0.23, d * 0.2],
      ];
      return (
        <>
          <Box position={[0, h / 2, 0]} size={[w, h, d]} color={c} roughness={0.4} metalness={0.35} />
          <Box position={[0, topY, 0]} size={[w * 1.02, 0.05, d * 1.02]} color={mixHex(c, '#000000', 0.5)} roughness={0.3} metalness={0.5} />
          {burners.map(([bx, bz], i) => (
            <group key={i}>
              <Cyl position={[bx, topY + 0.03, bz]} radiusTop={Math.min(0.11, w * 0.16)} radiusBottom={Math.min(0.11, w * 0.16)} height={0.018} segments={18} color="#20262d" roughness={0.5} metalness={0.4} />
              <Cyl position={[bx, topY + 0.045, bz]} radiusTop={Math.min(0.045, w * 0.065)} radiusBottom={Math.min(0.045, w * 0.065)} height={0.02} segments={14} color="#3a434d" roughness={0.4} metalness={0.5} />
            </group>
          ))}
          <Box position={[0, h * 0.4, d / 2 + 0.012]} size={[w * 0.78, h * 0.5, 0.028]} color="#1a2027" roughness={0.25} metalness={0.35} />
          <Box position={[0, h * 0.4, d / 2 + 0.03]} size={[w * 0.62, h * 0.3, 0.018]} color="#0e151c" emissive="#ff9c4a" emissiveIntensity={night ? 0.3 : 0.08} roughness={0.15} castShadow={false} />
          <Box position={[0, h * 0.71, d / 2 + 0.03]} size={[w * 0.82, 0.028, 0.035]} color={metal} roughness={0.3} metalness={0.75} />
          {[-0.3, -0.1, 0.1, 0.3].map((f, i) => (
            <Cyl key={i} position={[w * f, h * 0.9, d / 2 + 0.025]} radiusTop={0.025} radiusBottom={0.025} height={0.03} segments={12} rotation={[Math.PI / 2, 0, 0]} color={metal} roughness={0.3} metalness={0.7} />
          ))}
        </>
      );
    }

    // --------------------------------------------------------------- bath
    case 'bathtub': {
      const rim = Math.min(0.09, h * 0.2);
      return (
        <>
          <Box position={[0, h / 2, 0]} size={[w, h, d]} color={c} roughness={0.3} metalness={0.05} />
          <Box position={[0, h - 0.02, 0]} size={[w * 0.86, 0.04, d * 0.72]} color="#c9e4ef" roughness={0.1} metalness={0.1} opacity={0.86} emissive="#7fc4df" emissiveIntensity={0.15} castShadow={false} />
          <Box position={[0, h + 0.018, -d / 2 + rim]} size={[w, rim, rim]} color={mixHex(c, '#ffffff', 0.3)} roughness={0.32} />
          <Box position={[0, h + 0.018, d / 2 - rim]} size={[w, rim, rim]} color={mixHex(c, '#ffffff', 0.3)} roughness={0.32} />
          <Box position={[-w / 2 + rim, h + 0.018, 0]} size={[rim, rim, d - rim * 2]} color={mixHex(c, '#ffffff', 0.3)} roughness={0.32} />
          <Box position={[w / 2 - rim, h + 0.018, 0]} size={[rim, rim, d - rim * 2]} color={mixHex(c, '#ffffff', 0.3)} roughness={0.32} />
          <Cyl position={[-w * 0.4, h + 0.13, 0]} radiusTop={0.03} radiusBottom={0.035} height={0.28} segments={12} color={metal} roughness={0.25} metalness={0.75} />
          <Box position={[-w * 0.34, h + 0.26, 0]} size={[0.14, 0.035, 0.035]} color={metal} roughness={0.25} metalness={0.75} />
        </>
      );
    }
    case 'shower': {
      const baseH = Math.min(0.12, h * 0.08);
      return (
        <>
          <Box position={[0, baseH / 2, 0]} size={[w, baseH, d]} color={mixHex(c, '#ffffff', 0.35)} roughness={0.35} />
          <Box position={[0, baseH / 2 + 0.01, 0]} size={[w * 0.86, 0.02, d * 0.86]} color="#d7e3e9" roughness={0.45} />
          <Box position={[0, h / 2, -d / 2 + 0.025]} size={[w, h, 0.035]} color={glass} roughness={0.06} metalness={0.2} opacity={0.36} castShadow={false} />
          <Box position={[-w / 2 + 0.025, h / 2, 0]} size={[0.035, h, d]} color={glass} roughness={0.06} metalness={0.2} opacity={0.36} castShadow={false} />
          <Box position={[0, h / 2, d / 2 - 0.06]} size={[w * 0.64, h * 0.96, 0.03]} color={glass} roughness={0.06} metalness={0.2} opacity={0.32} castShadow={false} />
          <Box position={[w / 2 - 0.035, h / 2, 0]} size={[0.05, h, 0.05]} color={metal} roughness={0.25} metalness={0.8} />
          <Box position={[0, h - 0.025, -d / 2 + 0.04]} size={[w, 0.05, 0.07]} color={metal} roughness={0.25} metalness={0.75} />
          <Box position={[0, h * 0.76, -d / 2 + 0.17]} size={[0.04, 0.04, 0.26]} color={metal} roughness={0.25} metalness={0.75} />
          <Cyl position={[0, h * 0.72, -d / 2 + 0.3]} radiusTop={Math.min(0.12, w * 0.15)} radiusBottom={Math.min(0.12, w * 0.15)} height={0.035} segments={18} color={metal} roughness={0.25} metalness={0.75} />
          <Box position={[w * 0.28, h * 0.55, d / 2 - 0.045]} size={[0.05, 0.22, 0.05]} color={metal} roughness={0.25} metalness={0.75} />
        </>
      );
    }
    case 'toilet': {
      const tankH = h * 0.48;
      const bowlH = h * 0.44;
      return (
        <>
          <Box position={[0, h * 0.1, -d * 0.15]} size={[w * 0.6, h * 0.2, d * 0.56]} color={c} roughness={0.35} />
          <Cyl position={[0, bowlH / 2 + 0.02, d * 0.08]} radiusTop={w * 0.44} radiusBottom={w * 0.32} height={bowlH} segments={18} color={c} roughness={0.32} />
          <Cyl position={[0, bowlH + 0.055, d * 0.08]} radiusTop={w * 0.48} radiusBottom={w * 0.48} height={0.055} segments={20} color={mixHex(c, '#ffffff', 0.35)} roughness={0.3} />
          <Box position={[0, h - tankH / 2, -d / 2 + d * 0.16]} size={[w, tankH, d * 0.32]} color={c} roughness={0.34} />
          <Box position={[0, h + 0.018, -d / 2 + d * 0.16]} size={[w * 0.96, 0.036, d * 0.34]} color={mixHex(c, '#ffffff', 0.35)} roughness={0.32} />
          <Cyl position={[w * 0.24, h + 0.045, -d / 2 + d * 0.16]} radiusTop={Math.min(0.035, w * 0.07)} radiusBottom={Math.min(0.035, w * 0.07)} height={0.03} segments={12} color={metal} roughness={0.25} metalness={0.75} />
        </>
      );
    }
    case 'basin': {
      const topT = Math.min(0.07, h * 0.1);
      const bodyH = h - topT;
      return (
        <>
          <Box position={[0, bodyH / 2 + 0.04, -d * 0.05]} size={[w * 0.92, bodyH - 0.05, d * 0.78]} color={c} roughness={0.55} />
          <Box position={[0, bodyH + 0.02, 0]} size={[w, topT, d]} color={mixHex(c, '#ffffff', 0.38)} roughness={0.32} />
          <Cyl position={[0, bodyH + topT + 0.025, d * 0.04]} radiusTop={w * 0.34} radiusBottom={w * 0.26} height={0.11} segments={22} color="#f7f9fb" roughness={0.25} />
          <Cyl position={[0, bodyH + topT + 0.085, d * 0.04]} radiusTop={w * 0.27} radiusBottom={w * 0.27} height={0.012} segments={22} color="#d5e8f0" roughness={0.12} metalness={0.1} />
          <Cyl position={[0, bodyH + topT + 0.12, -d * 0.28]} radiusTop={0.022} radiusBottom={0.025} height={0.2} segments={12} color={metal} roughness={0.25} metalness={0.8} />
          <Box position={[0, bodyH + topT + 0.22, -d * 0.2]} size={[0.04, 0.04, 0.18]} color={metal} roughness={0.25} metalness={0.8} />
          <Box position={[0, bodyH * 0.62, d * 0.37]} size={[w * 0.82, bodyH * 0.28, 0.025]} color={mid} roughness={0.6} />
          <Box position={[0, bodyH * 0.74, d * 0.37 + 0.03]} size={[w * 0.34, 0.025, 0.035]} color={metal} roughness={0.3} metalness={0.75} />
          <Legs w={w} d={d} h={0.045} inset={0.09} color={dark} t={0.045} />
        </>
      );
    }
    case 'washer': {
      const doorR = Math.min(w, h) * 0.27;
      return (
        <>
          <Box position={[0, h / 2, 0]} size={[w, h, d]} color={c} roughness={0.42} metalness={0.18} />
          <Box position={[0, h - 0.08, d / 2 + 0.01]} size={[w * 0.94, 0.11, 0.03]} color={mid} roughness={0.5} />
          <Cyl position={[w * 0.22, h - 0.08, d / 2 + 0.035]} radiusTop={Math.min(0.055, w * 0.09)} radiusBottom={Math.min(0.055, w * 0.09)} height={0.025} segments={16} rotation={[Math.PI / 2, 0, 0]} color={dark} roughness={0.35} metalness={0.4} />
          {[-0.26, -0.15].map((f, i) => (
            <Cyl key={i} position={[w * f, h - 0.08, d / 2 + 0.032]} radiusTop={0.024} radiusBottom={0.024} height={0.02} segments={12} rotation={[Math.PI / 2, 0, 0]} color="#8ed0ea" emissive="#4cbfe8" emissiveIntensity={0.55} roughness={0.2} castShadow={false} />
          ))}
          <Cyl position={[0, h * 0.43, d / 2 + 0.015]} radiusTop={doorR} radiusBottom={doorR} height={0.035} segments={24} rotation={[Math.PI / 2, 0, 0]} color={dark} roughness={0.35} metalness={0.45} />
          <Cyl position={[0, h * 0.43, d / 2 + 0.04]} radiusTop={doorR * 0.8} radiusBottom={doorR * 0.8} height={0.03} segments={24} rotation={[Math.PI / 2, 0, 0]} color="#1a2934" roughness={0.08} metalness={0.4} />
          <Box position={[doorR * 0.55, h * 0.43, d / 2 + 0.07]} size={[0.05, doorR * 0.6, 0.15]} color={dark} roughness={0.4} metalness={0.4} />
          <Box position={[0, 0.025, 0]} size={[w * 0.94, 0.05, d * 0.94]} color={dark} roughness={0.75} />
        </>
      );
    }

    // -------------------------------------------------------------- office
    case 'desk': {
      const topT = Math.min(0.06, h * 0.1);
      const sideH = h - topT;
      const monW = Math.min(w * 0.42, 0.62);
      const monH = Math.min(h * 0.56, 0.4);
      return (
        <>
          <Box position={[0, h - topT / 2, 0]} size={[w, topT, d]} color={c} roughness={0.62} />
          <Box position={[-w / 2 + Math.min(0.06, w * 0.035) + 0.015, sideH / 2, 0]} size={[0.055, sideH, d * 0.9]} color={mid} roughness={0.7} />
          <Box position={[w / 2 - Math.min(0.06, w * 0.035) - 0.015, sideH / 2, 0]} size={[0.055, sideH, d * 0.9]} color={mid} roughness={0.7} />
          <Box position={[w * 0.22, sideH * 0.7, d * 0.1]} size={[w * 0.3, sideH * 0.2, d * 0.66]} color={mid} roughness={0.65} />
          <Box position={[w * 0.22, sideH * 0.86, d * 0.1 + d * 0.33 + 0.006]} size={[w * 0.26, 0.02, 0.025]} color={metal} roughness={0.3} metalness={0.7} />
          <Box position={[0, sideH * 0.56, -d * 0.26]} size={[w * 0.86, sideH * 0.1, 0.025]} color={mid} roughness={0.68} />
          {/* monitor + keyboard */}
          <Box position={[-w * 0.08, h + 0.045, -d * 0.18]} size={[Math.min(w * 0.24, 0.34), 0.025, 0.18]} color={dark} roughness={0.45} metalness={0.3} />
          <Box position={[-w * 0.08, h + 0.06 + 0.1, -d * 0.2]} size={[0.045, 0.2, 0.045]} color={dark} roughness={0.45} metalness={0.3} />
          <Box position={[-w * 0.08, h + 0.06 + monH / 2 + 0.04, -d * 0.22]} size={[monW, monH, 0.045]} color="#0e1318" roughness={0.28} metalness={0.3} />
          <Box position={[-w * 0.08, h + 0.06 + monH / 2 + 0.04, -d * 0.22 + 0.026]} size={[monW * 0.93, monH * 0.88, 0.012]} color="#16354a" emissive="#3ca5d8" emissiveIntensity={night ? 0.8 : 0.35} roughness={0.15} castShadow={false} />
          <Box position={[-w * 0.08, h + 0.012, d * 0.12]} size={[Math.min(w * 0.42, 0.44), 0.025, 0.15]} color="#252c34" roughness={0.5} />
          <Cyl position={[w * 0.3, h + 0.06, d * 0.06]} radiusTop={Math.min(0.045, w * 0.035)} radiusBottom={Math.min(0.04, w * 0.03)} height={0.11} segments={14} color={light} roughness={0.4} />
          {/* desk lamp */}
          <Cyl position={[w * 0.38, h + 0.015, -d * 0.2]} radiusTop={0.08} radiusBottom={0.09} height={0.03} segments={14} color={dark} roughness={0.4} metalness={0.3} />
          <Cyl position={[w * 0.38, h + 0.18, -d * 0.2]} radiusTop={0.018} radiusBottom={0.022} height={0.32} segments={10} color={metal} roughness={0.3} metalness={0.7} />
          <Cyl position={[w * 0.35, h + 0.36, -d * 0.16]} radiusTop={Math.min(0.07, w * 0.05)} radiusBottom={Math.min(0.12, w * 0.09)} height={Math.min(0.15, h * 0.22)} segments={16} color="#f0d9ab" emissive="#ffd48c" emissiveIntensity={night ? 1.1 : 0.2} roughness={0.65} rotation={[0, 0, 0.45]} castShadow={false} />
        </>
      );
    }
    case 'office_chair': {
      const seatY = h * 0.46;
      const armW = 0.055;
      return (
        <>
          <Cyl position={[0, 0.05, 0]} radiusTop={Math.min(0.3, w * 0.44)} radiusBottom={Math.min(0.3, w * 0.44)} height={0.05} segments={16} color={dark} roughness={0.5} metalness={0.35} />
          {[0, 1, 2, 3, 4].map((i) => {
            const a = (i / 5) * Math.PI * 2;
            return <Box key={i} position={[Math.cos(a) * w * 0.2, 0.045, Math.sin(a) * w * 0.2]} size={[w * 0.38, 0.035, 0.055]} rotation={[0, -a + Math.PI / 2, 0]} color={dark} roughness={0.5} metalness={0.3} />;
          })}
          <Cyl position={[0, (0.06 + seatY) / 2, 0]} radiusTop={0.035} radiusBottom={0.045} height={seatY - 0.06} segments={12} color={metal} roughness={0.3} metalness={0.8} />
          <Box position={[0, seatY, 0.02]} size={[w * 0.88, Math.min(0.11, h * 0.11), d * 0.84]} color={c} roughness={0.86} />
          <Box position={[0, h * 0.76, -d * 0.36]} size={[w * 0.82, h * 0.42, 0.09]} rotation={[-0.1, 0, 0]} color={mid} roughness={0.86} />
          <Box position={[0, h * 0.96, -d * 0.43]} size={[w * 0.68, Math.min(0.14, h * 0.14), 0.09]} rotation={[-0.14, 0, 0]} color={c} roughness={0.86} />
          {[-1, 1].map((s) => (
            <group key={s}>
              <Box position={[s * (w / 2 - armW * 0.2), seatY + 0.16, 0]} size={[armW, 0.055, d * 0.5]} color={dark} roughness={0.6} />
              <Box position={[s * (w / 2 - armW * 0.2), seatY + 0.08, -d * 0.1]} size={[0.045, 0.18, 0.055]} color={dark} roughness={0.6} />
            </group>
          ))}
        </>
      );
    }

    // --------------------------------------------------------------- decor
    case 'rug': {
      const stripes = Math.max(3, Math.min(9, Math.floor(w / 0.24)));
      return (
        <>
          <Box position={[0, h / 2, 0]} size={[w, h, d]} color={c} roughness={0.98} />
          {Array.from({ length: stripes }).map((_, i) => (
            <Box key={i} position={[0, h + 0.002, -d / 2 + (d * (i + 0.5)) / stripes]} size={[w * 0.94, 0.006, (d / stripes) * 0.28]} color={i % 2 === 0 ? light : dark} roughness={0.98} castShadow={false} />
          ))}
          <Box position={[-w * 0.08, h + 0.003, 0]} size={[w * 0.42, 0.006, d * 0.72]} color={mid} roughness={0.98} castShadow={false} />
        </>
      );
    }
    case 'floor_lamp': {
      const shadeH = Math.min(0.34, h * 0.24);
      const shadeW = Math.min(0.42, w * 0.9);
      return (
        <>
          <Cyl position={[0, 0.025, 0]} radiusTop={Math.min(0.2, w * 0.42)} radiusBottom={Math.min(0.2, w * 0.42)} height={0.05} segments={20} color={dark} roughness={0.45} metalness={0.45} />
          <Cyl position={[0, h * 0.48, 0]} radiusTop={0.025} radiusBottom={0.03} height={h * 0.92} segments={14} color={metal} roughness={0.3} metalness={0.8} />
          <Cyl position={[0, h - shadeH / 2, 0]} radiusTop={shadeW * 0.36} radiusBottom={shadeW * 0.52} height={shadeH} segments={22} color="#f3dfb8" emissive="#ffd48a" emissiveIntensity={night ? 1.3 : 0.35} roughness={0.76} castShadow={false} />
          <Cyl position={[0, h - shadeH - 0.02, 0]} radiusTop={0.035} radiusBottom={0.035} height={0.06} segments={12} color={dark} roughness={0.4} metalness={0.4} />
        </>
      );
    }
    case 'plant': {
      const potH = Math.min(0.38, h * 0.28);
      const potW = Math.min(0.38, w * 0.62);
      const foliageH = h - potH;
      return (
        <>
          <Cyl position={[0, potH / 2, 0]} radiusTop={potW / 2} radiusBottom={(potW / 2) * 0.78} height={potH} segments={20} color={mixHex(c, '#b46a4a', 0.55)} roughness={0.82} />
          <Cyl position={[0, potH - 0.025, 0]} radiusTop={potW * 0.46} radiusBottom={potW * 0.46} height={0.05} segments={20} color="#3b2c20" roughness={0.98} />
          <Cyl position={[0, potH + foliageH * 0.34, 0]} radiusTop={0.035} radiusBottom={0.05} height={foliageH * 0.66} segments={10} color="#5f4730" roughness={0.92} />
          <Ball position={[0, potH + foliageH * 0.7, 0]} radius={Math.min(w * 0.44, foliageH * 0.4)} color={green} roughness={0.95} detail={1} scale={[1, 0.92, 1]} />
          <Ball position={[-w * 0.22, potH + foliageH * 0.58, d * 0.1]} radius={Math.min(w * 0.28, foliageH * 0.26)} color={green2} roughness={0.95} detail={1} />
          <Ball position={[w * 0.22, potH + foliageH * 0.64, -d * 0.12]} radius={Math.min(w * 0.26, foliageH * 0.24)} color={mixHex(green, '#a3d58a', 0.25)} roughness={0.95} detail={1} />
          <Ball position={[0.02, potH + foliageH * 0.98, 0]} radius={Math.min(w * 0.24, foliageH * 0.22)} color={light} roughness={0.95} detail={1} />
        </>
      );
    }
    case 'painting': {
      const frame = Math.min(0.06, Math.min(w, h) * 0.08);
      const tone = ['#e0a85a', '#5a8fb0', '#b85f58', '#628f68'];
      return (
        <>
          <Box position={[0, h / 2, 0]} size={[w, h, Math.max(0.04, d)]} color={dark} roughness={0.6} />
          <Box position={[0, h / 2, d / 2 + 0.006]} size={[w - frame * 2, h - frame * 2, 0.02]} color="#ece4d4" roughness={0.85} />
          <Box position={[-w * 0.1, h * 0.56, d / 2 + 0.02]} size={[w * 0.46, h * 0.48, 0.015]} color={mixHex(c, tone[0], 0.3)} roughness={0.72} />
          <Box position={[w * 0.22, h * 0.4, d / 2 + 0.02]} size={[w * 0.36, h * 0.38, 0.015]} color={mixHex(c, tone[1], 0.5)} roughness={0.72} />
          <Ball position={[0, h * 0.34, d / 2 + 0.035]} radius={Math.min(w, h) * 0.13} color={light} roughness={0.8} scale={[1.4, 0.9, 0.18]} />
          <Box position={[0, h / 2, -d / 2 - 0.02]} size={[w * 0.7, 0.3, 0.025]} color={mid} roughness={0.7} />
          <Box position={[0, 0.015, 0]} size={[w * 0.72, 0.03, Math.max(0.05, d)]} color={dark} roughness={0.6} />
        </>
      );
    }
    case 'mirror': {
      const frame = Math.min(0.06, Math.min(w, h) * 0.07);
      return (
        <>
          <Box position={[0, h / 2, 0]} size={[w, h, Math.max(0.04, d)]} color={mixHex(c, '#d8c59a', 0.35)} roughness={0.4} metalness={0.45} />
          <Box position={[0, h / 2, d / 2 + 0.008]} size={[w - frame * 2, h - frame * 2, 0.018]} color="#bfdbe8" roughness={0.05} metalness={0.75} emissive="#7fb7cf" emissiveIntensity={0.22} castShadow={false} />
          <Box position={[-w * 0.18, h * 0.62, d / 2 + 0.02]} size={[w * 0.18, h * 0.56, 0.008]} rotation={[0, 0, -0.45]} color="#eef7fb" roughness={0.05} metalness={0.3} opacity={0.55} castShadow={false} />
          <Box position={[w * 0.22, h * 0.38, d / 2 + 0.02]} size={[w * 0.08, h * 0.3, 0.008]} rotation={[0, 0, -0.45]} color="#eef7fb" roughness={0.05} metalness={0.3} opacity={0.45} castShadow={false} />
          <Box position={[0, 0.015, 0]} size={[w * 0.72, 0.03, Math.max(0.06, d * 1.2)]} color={dark} roughness={0.6} />
        </>
      );
    }

    // ------------------------------------------------------------- outdoor
    case 'car': {
      const sx = w / 1.9;
      const sy = h / 1.3;
      const sz = d / 4.3;
      return (
        <group scale={[sx, sy, sz]}>
          <CarModel position={[0, 0, 0]} rotationY={0} scale={1} color={c} />
        </group>
      );
    }
    case 'tree': {
      const trunkH = h * 0.42;
      const canopyR = Math.max(0.25, Math.min(w, d) * 0.4);
      const centerY = trunkH + (h - trunkH) * 0.45;
      return (
        <>
          <Cyl position={[0, trunkH / 2, 0]} radiusTop={Math.max(0.06, Math.min(w, d) * 0.055)} radiusBottom={Math.max(0.1, Math.min(w, d) * 0.085)} height={trunkH} segments={12} color="#6b4a2f" roughness={0.95} />
          <Ball position={[0, centerY, 0]} radius={canopyR} color={c} roughness={0.95} detail={1} scale={[1, (h - trunkH) / (canopyR * 2.1), 1]} />
          <Ball position={[canopyR * 0.42, centerY - (h - trunkH) * 0.12, canopyR * 0.16]} radius={canopyR * 0.68} color={green} roughness={0.95} detail={1} />
          <Ball position={[-canopyR * 0.38, centerY - (h - trunkH) * 0.05, -canopyR * 0.2]} radius={canopyR * 0.64} color={green2} roughness={0.95} detail={1} />
          <Ball position={[canopyR * 0.04, centerY + (h - trunkH) * 0.28, 0]} radius={canopyR * 0.58} color={light} roughness={0.95} detail={1} />
        </>
      );
    }
    case 'bench': {
      const legH = h * 0.42;
      const seatT = Math.min(0.07, h * 0.09);
      const slats = Math.max(2, Math.min(4, Math.round(d / 0.16)));
      return (
        <>
          {[-1, 1].map((s) => (
            <group key={s}>
              <Box position={[s * (w * 0.4), legH / 2, 0]} size={[0.07, legH, d * 0.84]} color={dark} roughness={0.72} />
              <Box position={[s * (w * 0.4), legH + (h - legH) * 0.45, -d / 2 + 0.04]} size={[0.06, h - legH, 0.06]} color={dark} roughness={0.72} />
            </group>
          ))}
          {Array.from({ length: slats }).map((_, i) => (
            <Box key={i} position={[0, legH + seatT / 2, -d / 2 + 0.08 + ((d - 0.16) * (i + 0.5)) / slats]} size={[w, seatT, (d - 0.16) / slats * 0.82]} color={c} roughness={0.78} />
          ))}
          {[0.35, 0.62, 0.88].map((f, i) => (
            <Box key={i} position={[0, legH + (h - legH) * f, -d / 2 + 0.04]} size={[w, (h - legH) * 0.2, 0.045]} color={c} roughness={0.78} />
          ))}
        </>
      );
    }
    case 'patio_set': {
      const topR = Math.min(w, d) * 0.32;
      const tableH = h * 0.76;
      const chairR = Math.min(w, d) * 0.16;
      return (
        <>
          <Cyl position={[0, tableH, 0]} radiusTop={topR} radiusBottom={topR} height={Math.min(0.06, h * 0.08)} segments={24} color={c} roughness={0.62} />
          <Cyl position={[0, tableH / 2, 0]} radiusTop={0.05} radiusBottom={0.09} height={tableH} segments={14} color={dark} roughness={0.55} metalness={0.25} />
          <Cyl position={[0, 0.035, 0]} radiusTop={topR * 0.46} radiusBottom={topR * 0.5} height={0.07} segments={20} color={dark} roughness={0.55} metalness={0.3} />
          {[[0, -topR * 1.12], [0, topR * 1.12], [-topR * 1.12, 0], [topR * 1.12, 0]].map(([cx, cz], i) => (
            <group key={i} position={[cx, 0, cz]}>
              <Cyl position={[0, chairR * 0.95, 0]} radiusTop={chairR} radiusBottom={chairR} height={0.06} segments={18} color={mixHex(c, '#ffffff', 0.28)} roughness={0.82} />
              <Cyl position={[0, chairR * 0.46, 0]} radiusTop={0.035} radiusBottom={0.055} height={chairR * 0.94} segments={10} color={dark} roughness={0.55} metalness={0.25} />
              <Cyl position={[cx * 0.08, chairR * 1.45, cz * 0.08]} radiusTop={chairR} radiusBottom={chairR} height={0.05} segments={18} rotation={[cx === 0 ? Math.sign(cz) * 0.25 : 0, 0, cx === 0 ? 0 : -Math.sign(cx) * 0.25]} color={c} roughness={0.8} />
            </group>
          ))}
          <Cyl position={[0, tableH + 0.13, 0]} radiusTop={Math.min(0.07, topR * 0.22)} radiusBottom={Math.min(0.1, topR * 0.3)} height={0.2} segments={14} color="#9cc3d2" roughness={0.3} />
        </>
      );
    }
    case 'umbrella': {
      const canopyY = h - Math.min(0.32, h * 0.16);
      const r = Math.min(w, d) / 2;
      return (
        <>
          <Cyl position={[0, 0.05, 0]} radiusTop={Math.min(0.28, r * 0.3)} radiusBottom={Math.min(0.3, r * 0.32)} height={0.1} segments={20} color="#545c64" roughness={0.6} metalness={0.25} />
          <Cyl position={[0, canopyY / 2 + 0.04, 0]} radiusTop={0.035} radiusBottom={0.045} height={canopyY} segments={12} color={dark} roughness={0.65} />
          <Cyl position={[0, canopyY - 0.15, 0]} radiusTop={0.04} radiusBottom={r} height={0.3} segments={10} color={c} roughness={0.86} />
          <Cyl position={[0, canopyY - 0.29, 0]} radiusTop={r * 0.985} radiusBottom={r * 0.985} height={0.035} segments={10} color={mixHex(c, '#000000', 0.22)} roughness={0.86} />
          <Cyl position={[0, h - 0.08, 0]} radiusTop={0.055} radiusBottom={0.055} height={0.16} segments={10} color={dark} roughness={0.6} />
          <Ball position={[0, h, 0]} radius={0.06} color={c} roughness={0.7} />
        </>
      );
    }
    case 'lounger': {
      const frameY = h * 0.62;
      const cushionH = Math.min(0.1, h * 0.24);
      return (
        <>
          <Box position={[0, frameY, d * 0.24]} size={[w * 0.92, 0.06, d * 0.5]} color={c} roughness={0.58} />
          <Box position={[0, frameY + d * 0.14, -d * 0.12]} size={[w * 0.92, 0.06, d * 0.44]} rotation={[-0.42, 0, 0]} color={c} roughness={0.58} />
          <Box position={[0, frameY + cushionH / 2 + 0.03, d * 0.24]} size={[w * 0.84, cushionH, d * 0.46]} color={mixHex(c, '#ffffff', 0.4)} roughness={0.95} />
          <Box position={[0, frameY + d * 0.14 + 0.08, -d * 0.12]} size={[w * 0.84, cushionH, d * 0.4]} rotation={[-0.42, 0, 0]} color={mixHex(c, '#ffffff', 0.4)} roughness={0.95} />
          {[-1, 1].map((s) => (
            <group key={s}>
              <Cyl position={[s * w * 0.4, frameY * 0.7, d * 0.44]} radiusTop={0.035} radiusBottom={0.04} height={frameY * 1.3} segments={10} color={dark} roughness={0.55} metalness={0.3} />
              <Cyl position={[s * w * 0.4, frameY * 0.4, d * 0.04]} radiusTop={0.035} radiusBottom={0.04} height={frameY * 0.8} segments={10} color={dark} roughness={0.55} metalness={0.3} />
              <Cyl position={[s * w * 0.4, h * 0.82, -d * 0.34]} radiusTop={0.035} radiusBottom={0.04} height={h * 0.7} segments={10} color={dark} roughness={0.55} metalness={0.3} />
              <Cyl position={[s * w * 0.4, frameY * 0.22, d * 0.25]} radiusTop={0.035} radiusBottom={0.04} height={frameY * 0.44} segments={10} color={dark} roughness={0.55} metalness={0.3} />
            </group>
          ))}
        </>
      );
    }
    case 'bbq': {
      const lidY = h * 0.72;
      return (
        <>
          {[-1, 1].map((s) => (
            <group key={s}>
              <Cyl position={[s * w * 0.34, h * 0.34, d * 0.26]} radiusTop={0.03} radiusBottom={0.035} height={h * 0.68} segments={10} color={dark} roughness={0.5} metalness={0.45} />
              <Cyl position={[s * w * 0.34, h * 0.34, -d * 0.26]} radiusTop={0.03} radiusBottom={0.035} height={h * 0.68} segments={10} color={dark} roughness={0.5} metalness={0.45} />
            </group>
          ))}
          <Box position={[0, h * 0.3, 0]} size={[w * 0.84, 0.05, d * 0.72]} color={dark} roughness={0.5} metalness={0.4} />
          <Box position={[0, lidY, 0]} size={[w * 0.86, h * 0.2, d * 0.78]} color={c} roughness={0.36} metalness={0.45} />
          <Box position={[0, lidY + h * 0.11, -d * 0.08]} size={[w * 0.86, h * 0.14, d * 0.66]} color={mixHex(c, '#000000', 0.25)} roughness={0.36} metalness={0.45} />
          <Box position={[0, lidY + h * 0.11, -d * 0.08]} size={[w * 0.86, 0.02, d * 0.76]} color={metal} roughness={0.3} metalness={0.75} />
          <Box position={[0, lidY + h * 0.18, 0]} size={[w * 0.5, 0.035, 0.05]} color={metal} roughness={0.3} metalness={0.75} />
          <Box position={[0, lidY + h * 0.2, d * 0.13]} size={[w * 0.52, 0.035, 0.05]} color={metal} roughness={0.3} metalness={0.75} />
          {[-0.28, -0.08, 0.12, 0.3].map((f, i) => (
            <Cyl key={i} position={[w * f, lidY - h * 0.02, d * 0.4]} radiusTop={0.03} radiusBottom={0.03} height={0.03} segments={12} rotation={[Math.PI / 2, 0, 0]} color={metal} roughness={0.3} metalness={0.75} />
          ))}
          <Cyl position={[w * 0.44, h * 0.5, -d * 0.2]} radiusTop={Math.min(0.16, w * 0.14)} radiusBottom={Math.min(0.16, w * 0.14)} height={0.05} segments={16} color="#5a4a3a" roughness={0.8} />
        </>
      );
    }
    case 'outdoor_lamp': {
      const lanternY = h - 0.24;
      return (
        <>
          <Cyl position={[0, 0.04, 0]} radiusTop={Math.min(0.18, w * 0.42)} radiusBottom={Math.min(0.2, w * 0.46)} height={0.08} segments={18} color="#3d444c" roughness={0.55} metalness={0.35} />
          <Cyl position={[0, lanternY / 2 + 0.05, 0]} radiusTop={0.032} radiusBottom={0.045} height={lanternY} segments={12} color="#39414a" roughness={0.5} metalness={0.45} />
          <Box position={[0, lanternY + 0.12, 0]} size={[Math.min(0.26, w * 0.6), 0.24, Math.min(0.26, d * 0.6)]} color="#f4dcae" emissive="#ffd48a" emissiveIntensity={night ? 1.5 : 0.6} roughness={0.55} castShadow={false} />
          <Cyl position={[0, lanternY + 0.27, 0]} radiusTop={0.02} radiusBottom={Math.min(0.2, w * 0.48)} height={0.07} segments={4} color="#39414a" roughness={0.5} metalness={0.45} />
          <Cyl position={[0, lanternY, 0]} radiusTop={Math.min(0.21, w * 0.48)} radiusBottom={Math.min(0.17, w * 0.4)} height={0.05} segments={16} color="#39414a" roughness={0.5} metalness={0.45} />
        </>
      );
    }
    case 'fountain': {
      const basinH = Math.min(0.34, h * 0.32);
      const r = Math.min(w, d) / 2;
      return (
        <>
          <Cyl position={[0, 0.05, 0]} radiusTop={r} radiusBottom={r * 1.02} height={0.1} segments={28} color={mixHex(c, '#d8d2c6', 0.45)} roughness={0.82} />
          <Cyl position={[0, basinH / 2, 0]} radiusTop={r * 0.9} radiusBottom={r * 0.94} height={basinH} segments={28} color="#b9b1a4" roughness={0.86} />
          <Cyl position={[0, basinH - 0.025, 0]} radiusTop={r * 0.83} radiusBottom={r * 0.83} height={0.05} segments={28} color="#4ba7c9" roughness={0.08} metalness={0.25} emissive="#277ba0" emissiveIntensity={0.25} castShadow={false} />
          <Cyl position={[0, basinH + (h - basinH) * 0.32, 0]} radiusTop={0.07} radiusBottom={0.13} height={(h - basinH) * 0.64} segments={16} color="#c9c2b5" roughness={0.82} />
          <Cyl position={[0, h * 0.73, 0]} radiusTop={r * 0.34} radiusBottom={r * 0.2} height={0.08} segments={22} color="#cfc8ba" roughness={0.82} />
          <Cyl position={[0, h * 0.74, 0]} radiusTop={r * 0.29} radiusBottom={r * 0.29} height={0.03} segments={22} color="#5eb6d5" roughness={0.08} metalness={0.25} emissive="#2c85aa" emissiveIntensity={0.25} castShadow={false} />
          <Cyl position={[0, h * 0.86, 0]} radiusTop={r * 0.14} radiusBottom={r * 0.1} height={0.08} segments={18} color="#d2ccc0" roughness={0.8} />
          <Box position={[0, h * 0.95, 0]} size={[Math.min(0.06, w * 0.03), h * 0.16, Math.min(0.06, d * 0.03)]} color="#bfe4f1" opacity={0.75} roughness={0.1} emissive="#78c2de" emissiveIntensity={0.4} castShadow={false} />
        </>
      );
    }
    case 'planter': {
      const boxH = h * 0.62;
      const r = Math.min(w, d) * 0.38;
      return (
        <>
          <Box position={[0, boxH / 2, 0]} size={[w, boxH, d]} color={c} roughness={0.82} />
          <Box position={[0, boxH + 0.012, 0]} size={[w * 0.9, 0.03, d * 0.82]} color="#3e3024" roughness={0.98} />
          {[-0.3, 0, 0.3].map((f, i) => (
            <Ball key={i} position={[w * f, boxH + (h - boxH) * 0.45, 0]} radius={Math.min(r * 0.62, (h - boxH) * 0.62)} color={i === 1 ? green : green2} roughness={0.95} detail={1} scale={[1, 1.05, 1]} />
          ))}
          {[-0.22, 0.22].map((f, i) => (
            <Ball key={`f${i}`} position={[w * f, boxH + (h - boxH) * 0.72, d * 0.14]} radius={Math.min(0.07, w * 0.07)} color={i ? '#f2a7a0' : '#f6c95c'} roughness={0.85} detail={0} castShadow={false} />
          ))}
        </>
      );
    }
    // ------------------------------------------- expanded interior collection
    case 'sectional_sofa': {
      const arm = Math.min(0.2, w * 0.07);
      const backT = Math.min(0.22, d * 0.16);
      const seatY = h * 0.42;
      const baseY = h * 0.24;
      const mainD = d * 0.6;
      const mainZ = -d / 2 + mainD / 2;
      const chW = w * 0.34;
      const chD = d - mainD;
      const chX = w / 2 - chW / 2;
      const chZ = -d / 2 + mainD + chD / 2;
      const cw = (w - arm * 2) / 3;
      return (
        <>
          <Legs w={w} d={mainD} h={baseY} inset={0.1} color={dark} t={0.06} />
          <Box position={[0, baseY + (seatY - baseY) / 2, mainZ]} size={[w, seatY - baseY, mainD]} color={mid} roughness={0.88} />
          <Box position={[chX, baseY + (seatY - baseY) / 2, chZ]} size={[chW, seatY - baseY, chD + 0.02]} color={mid} roughness={0.88} />
          <Box position={[0, h * 0.64, -d / 2 + backT / 2]} size={[w, h * 0.72, backT]} color={c} roughness={0.86} />
          <Box position={[chX + chW / 2 - arm / 2, h * 0.5, chZ - 0.02]} size={[arm, h * 0.6, chD]} color={mid} roughness={0.86} />
          <Box position={[-w / 2 + arm / 2, h * 0.52, mainZ]} size={[arm, h * 0.6, mainD]} color={mid} roughness={0.86} />
          {[0, 1, 2].map((i) => (
            <Box key={i} position={[-w / 2 + arm + cw * (i + 0.5), seatY + 0.035, mainZ + 0.04]} size={[cw * 0.94, 0.14, mainD * 0.74]} color={i === 1 ? cushion : c} roughness={0.94} />
          ))}
          <Box position={[chX, seatY + 0.035, chZ - 0.02]} size={[chW - arm * 0.4, 0.14, chD * 0.86]} color={cushion} roughness={0.94} />
          {[-1, 0, 1].map((i) => (
            <Box key={`p${i}`} position={[-w * 0.22 + i * 0.36, seatY + 0.27, -d / 2 + backT + 0.07]} rotation={[-0.22, 0, i * 0.08]} size={[cw * 0.52, 0.36, 0.13]} color={i === 0 ? light : i === 1 ? '#e6b35a' : mixHex(c, '#4f7fa8', 0.5)} roughness={0.95} />
          ))}
        </>
      );
    }
    case 'recliner': {
      const seatY = h * 0.4;
      const baseY = h * 0.2;
      return (
        <>
          <Box position={[0, baseY / 2, 0.02]} size={[w * 0.86, baseY, d * 0.82]} color={dark} roughness={0.7} />
          <Box position={[0, seatY, 0.02]} size={[w, 0.17, d * 0.7]} color={c} roughness={0.9} />
          <Box position={[0, seatY + 0.015, d * 0.42]} rotation={[0.18, 0, 0]} size={[w * 0.86, 0.14, d * 0.34]} color={c} roughness={0.9} />
          <Box position={[0, h * 0.7, -d / 2 + 0.16]} rotation={[-0.12, 0, 0]} size={[w, h * 0.56, 0.2]} color={c} roughness={0.9} />
          <Box position={[0, h * 0.93, -d / 2 + 0.12]} rotation={[-0.1, 0, 0]} size={[w * 0.72, 0.18, 0.15]} color={cushion} roughness={0.94} />
          {[-1, 1].map((s) => (
            <Box key={s} position={[s * (w / 2 - 0.055), h * 0.56, -d * 0.02]} size={[0.11, h * 0.42, d * 0.72]} color={mid} roughness={0.88} />
          ))}
          <Box position={[w / 2 + 0.025, h * 0.68, -d * 0.08]} size={[0.05, 0.03, 0.16]} color={metal} roughness={0.35} metalness={0.6} />
        </>
      );
    }
    case 'sideboard': {
      const legH = Math.min(0.16, h * 0.24);
      const bodyH = h - legH;
      return (
        <>
          <Legs w={w} d={d} h={legH} inset={0.07} color={dark} t={0.045} />
          <Box position={[0, legH + bodyH / 2, 0]} size={[w, bodyH, d]} color={c} roughness={0.66} />
          <Box position={[0, h - 0.015, 0]} size={[w * 1.02, 0.035, d * 1.04]} color={light} roughness={0.5} />
          {[0, 1, 2].map((i) => (
            <group key={i}>
              <Box position={[-w * 0.32 + i * w * 0.32, legH + bodyH * 0.5, d / 2 + 0.008]} size={[w * 0.29, bodyH * 0.82, 0.022]} color={mid} roughness={0.62} />
              <Box position={[-w * 0.32 + i * w * 0.32, legH + bodyH * 0.52, d / 2 + 0.026]} size={[0.09, 0.022, 0.03]} color={metal} roughness={0.3} metalness={0.7} />
            </group>
          ))}
          <Cyl position={[-w * 0.28, h + 0.11, 0]} radiusTop={Math.min(0.055, w * 0.055)} radiusBottom={Math.min(0.085, w * 0.08)} height={0.22} segments={14} color="#7fa8b8" roughness={0.35} />
          <Ball position={[-w * 0.28, h + 0.3, 0]} radius={0.075} color={mixHex(green, '#f2d17a', 0.25)} roughness={0.9} />
        </>
      );
    }
    case 'console_table': {
      const topT = Math.min(0.05, h * 0.12);
      return (
        <>
          <Box position={[0, h - topT / 2, 0]} size={[w, topT, d]} color={c} roughness={0.58} />
          <Box position={[0, h * 0.22, 0]} size={[w * 0.9, 0.035, d * 0.78]} color={mid} roughness={0.68} />
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <Box key={`${sx}-${sz}`} position={[sx * (w / 2 - 0.035), (h - topT) / 2, sz * (d / 2 - 0.035)]} size={[0.04, h - topT, 0.04]} color={dark} roughness={0.6} />
            )),
          )}
          <Box position={[0, h * 0.3, 0]} size={[w * 0.3, 0.07, d * 0.6]} color="#d9d2c4" roughness={0.8} />
          <Cyl position={[w * 0.28, h + 0.14, 0]} radiusTop={0.055} radiusBottom={0.09} height={0.28} segments={14} color={light} roughness={0.5} />
          <Ball position={[w * 0.28, h + 0.34, 0]} radius={0.11} color={mixHex(green, '#d8e6c0', 0.35)} roughness={0.95} />
        </>
      );
    }
    case 'ottoman': {
      const baseH = h * 0.3;
      return (
        <>
          <Legs w={w} d={d} h={baseH} inset={0.08} color={dark} t={0.055} />
          <Box position={[0, baseH + (h - baseH) / 2, 0]} size={[w, h - baseH, d]} color={c} roughness={0.92} />
          <Box position={[0, h + 0.012, 0]} size={[w * 0.86, 0.03, d * 0.8]} color={cushion} roughness={0.96} />
          {[-1, 0, 1].map((ix) =>
            [-1, 1].map((iz) => (
              <Ball key={`${ix}-${iz}`} position={[ix * w * 0.24, h + 0.035, iz * d * 0.22]} radius={0.018} color={dark} roughness={0.6} />
            )),
          )}
        </>
      );
    }
    case 'fireplace': {
      const mantelT = Math.min(0.1, h * 0.12);
      const fireH = h * 0.46;
      const fireW = w * 0.5;
      const pillarW = (w - fireW) / 2;
      return (
        <>
          <Box position={[0, 0.035, 0.02]} size={[w * 1.08, 0.07, d * 1.25]} color={mixHex(c, '#5b5249', 0.3)} roughness={0.88} />
          <Box position={[-w / 2 + pillarW / 2, 0.07 + (h - 0.07) / 2, 0]} size={[pillarW, h - 0.07, d]} color={c} roughness={0.84} />
          <Box position={[w / 2 - pillarW / 2, 0.07 + (h - 0.07) / 2, 0]} size={[pillarW, h - 0.07, d]} color={c} roughness={0.84} />
          <Box position={[0, 0.07 + fireH + mantelT / 2, 0]} size={[w, mantelT, d]} color={c} roughness={0.8} />
          <Box position={[0, 0.07 + fireH + mantelT + (h - fireH - mantelT - 0.07) / 2, 0]} size={[fireW + 0.12, h - fireH - mantelT - 0.07, d * 0.88]} color={mid} roughness={0.86} />
          <Box position={[0, 0.07 + fireH / 2, -d / 2 + 0.06]} size={[fireW, fireH, 0.1]} color="#15171a" roughness={0.92} />
          <Box position={[0, 0.07 + fireH * 0.35, -d / 2 + 0.125]} size={[fireW * 0.82, fireH * 0.5, 0.03]} color="#3a2a22" roughness={0.9} />
          {[-1, 0, 1].map((i) => (
            <Ball key={i} position={[i * fireW * 0.2, 0.16, -d / 2 + 0.16]} radius={fireW * 0.14} color={i === 0 ? '#ffd27a' : '#ff9d3c'} emissive={i === 0 ? '#ffcf6b' : '#ff7b1c'} emissiveIntensity={1.4} roughness={0.6} scale={[1, 1.35, 0.6]} />
          ))}
          <Box position={[0, h + 0.03, 0]} size={[w * 0.5, 0.06, 0.16]} color={dark} roughness={0.6} />
          <Cyl position={[-w * 0.34, h + 0.15, 0]} radiusTop={0.04} radiusBottom={0.055} height={0.24} segments={12} color="#d7c9b4" roughness={0.5} />
        </>
      );
    }
    case 'display_cabinet': {
      const baseH = h * 0.34;
      return (
        <>
          <Legs w={w} d={d} h={0.1} inset={0.06} color={dark} t={0.045} />
          <Box position={[0, 0.1 + baseH / 2, 0]} size={[w, baseH, d]} color={c} roughness={0.68} />
          <Box position={[0, 0.1 + baseH * 0.55, d / 2 + 0.008]} size={[w * 0.44, baseH * 0.7, 0.02]} color={mid} roughness={0.62} />
          <Box position={[0, 0.1 + baseH * 0.55, d / 2 + 0.024]} size={[0.07, 0.02, 0.03]} color={metal} roughness={0.3} metalness={0.7} />
          {/* glass display top */}
          {[-1, 1].map((s) => (
            <Box key={s} position={[s * (w / 2 - 0.025), h * 0.67, 0]} size={[0.05, h * 0.66, d]} color={c} roughness={0.7} />
          ))}
          <Box position={[0, h - 0.02, 0]} size={[w, 0.04, d]} color={c} roughness={0.68} />
          {[0, 1, 2].map((i) => (
            <Box key={i} position={[0, 0.1 + baseH + 0.08 + i * (h - baseH - 0.2) / 2.6, 0]} size={[w - 0.1, 0.02, d * 0.86]} color={mid} roughness={0.6} />
          ))}
          <Box position={[0, 0.1 + baseH + (h - baseH) / 2, d / 2 - 0.01]} size={[w - 0.1, h - baseH - 0.08, 0.02]} color="#bfe0ee" roughness={0.06} metalness={0.2} opacity={0.22} castShadow={false} />
          {[0, 1, 2].map((i) => (
            <Cyl key={`v${i}`} position={[-w * 0.25 + i * w * 0.25, 0.1 + baseH + 0.07 + (i % 2) * (h - baseH) / 2.6 + 0.12, 0]} radiusTop={0.045} radiusBottom={0.065} height={0.22} segments={12} color={['#8fb7c9', '#c9a36b', '#b86b6b'][i]} roughness={0.35} />
          ))}
        </>
      );
    }
    case 'dining_bench': {
      const seatT = Math.min(0.09, h * 0.22);
      return (
        <>
          <Legs w={w} d={d} h={h - seatT} inset={0.09} color={dark} t={0.06} />
          <Box position={[0, h - seatT / 2, 0]} size={[w, seatT, d]} color={c} roughness={0.7} />
          <Box position={[0, h + 0.02, 0]} size={[w * 0.94, 0.05, d * 0.84]} color={cushion} roughness={0.94} />
          <Box position={[0, h * 0.45, 0]} size={[w * 0.82, 0.035, 0.045]} color={mid} roughness={0.7} />
        </>
      );
    }
    case 'bar_stool': {
      const seatY = h * 0.72;
      return (
        <>
          <Cyl position={[0, 0.025, 0]} radiusTop={Math.min(0.22, w * 0.48)} radiusBottom={Math.min(0.24, w * 0.52)} height={0.05} segments={22} color={metal} roughness={0.32} metalness={0.7} />
          <Cyl position={[0, seatY * 0.5, 0]} radiusTop={0.032} radiusBottom={0.04} height={seatY} segments={14} color={metal} roughness={0.3} metalness={0.75} />
          <Cyl position={[0, seatY, 0]} radiusTop={Math.min(0.22, w * 0.48)} radiusBottom={Math.min(0.2, w * 0.44)} height={0.09} segments={22} color={c} roughness={0.78} />
          <Cyl position={[0, seatY + 0.06, 0]} radiusTop={Math.min(0.2, w * 0.43)} radiusBottom={Math.min(0.21, w * 0.45)} height={0.035} segments={22} color={cushion} roughness={0.92} />
          <Box position={[0, seatY * 0.38, d * 0.2]} rotation={[0, 0, 0]} size={[w * 0.78, 0.025, 0.05]} color={metal} roughness={0.35} metalness={0.7} />
          <Box position={[0, seatY + 0.22, -d * 0.36]} rotation={[-0.14, 0, 0]} size={[w * 0.72, 0.055, 0.04]} color={c} roughness={0.76} />
          {[-1, 1].map((s) => (
            <Box key={s} position={[s * w * 0.28, seatY + 0.11, -d * 0.32]} size={[0.03, 0.24, 0.03]} color={metal} roughness={0.35} metalness={0.7} />
          ))}
        </>
      );
    }
    case 'kitchen_cabinet': {
      const topT = Math.min(0.06, h * 0.09);
      const doors = Math.max(2, Math.round(w / 0.55));
      const dw = (w - 0.06) / doors;
      return (
        <>
          <Box position={[0, 0.05, 0]} size={[w * 0.96, 0.1, d * 0.86]} color={dark} roughness={0.75} />
          <Box position={[0, 0.1 + (h - topT - 0.1) / 2, 0]} size={[w, h - topT - 0.1, d - 0.04]} color={c} roughness={0.72} />
          <Box position={[0, h - topT / 2, 0]} size={[w * 1.02, topT, d * 1.04]} color={mixHex(c, '#3b4048', 0.25)} roughness={0.32} metalness={0.15} />
          {Array.from({ length: doors }).map((_, i) => (
            <group key={i}>
              <Box position={[-w / 2 + 0.03 + dw * (i + 0.5), 0.1 + (h - topT - 0.1) * 0.52, d / 2 - 0.012]} size={[dw * 0.93, (h - topT - 0.1) * 0.84, 0.025]} color={mixHex(c, i % 2 ? '#000000' : '#ffffff', 0.06)} roughness={0.66} />
              <Box position={[-w / 2 + 0.03 + dw * (i + 0.5) + (i % 2 ? -1 : 1) * dw * 0.32, 0.1 + (h - topT - 0.1) * 0.66, d / 2 + 0.018]} size={[0.018, 0.12, 0.028]} color={metal} roughness={0.3} metalness={0.75} />
            </group>
          ))}
          {/* inset sink + tap on the counter */}
          <Box position={[-w * 0.18, h + 0.003, 0]} size={[w * 0.34, 0.012, d * 0.56]} color="#8e9aa4" roughness={0.25} metalness={0.7} />
          <Cyl position={[-w * 0.18, h + 0.1, -d * 0.18]} radiusTop={0.018} radiusBottom={0.022} height={0.2} segments={10} color={metal} roughness={0.25} metalness={0.8} />
          <Box position={[-w * 0.18, h + 0.195, -d * 0.05]} rotation={[0.2, 0, 0]} size={[0.03, 0.03, d * 0.28]} color={metal} roughness={0.25} metalness={0.8} />
          <Cyl position={[w * 0.27, h + 0.05, d * 0.08]} radiusTop={Math.min(0.11, w * 0.09)} radiusBottom={Math.min(0.08, w * 0.07)} height={0.1} segments={16} color="#d9d3c7" roughness={0.6} />
          <Cyl position={[w * 0.27, h + 0.11, d * 0.08]} radiusTop={0.03} radiusBottom={0.03} height={0.03} segments={12} color="#aab4bf" roughness={0.3} metalness={0.7} />
        </>
      );
    }
    case 'microwave': {
      const glassW = w * 0.6;
      return (
        <>
          <Box position={[0, h / 2, 0]} size={[w, h, d]} color={c} roughness={0.45} metalness={0.25} />
          <Box position={[-w * 0.14, h / 2, d / 2 + 0.008]} size={[glassW, h * 0.72, 0.02]} color="#10151b" roughness={0.18} metalness={0.3} />
          <Box position={[-w * 0.14, h / 2, d / 2 + 0.02]} size={[glassW * 0.8, h * 0.56, 0.01]} color="#7fb4cc" roughness={0.1} metalness={0.3} opacity={0.32} emissive="#6fa9c4" emissiveIntensity={night ? 0.6 : 0.18} castShadow={false} />
          <Box position={[w * 0.3, h / 2, d / 2 + 0.008]} size={[w * 0.2, h * 0.74, 0.02]} color={mixHex(c, '#000000', 0.3)} roughness={0.4} />
          <Cyl position={[w * 0.3, h * 0.64, d / 2 + 0.03]} radiusTop={0.03} radiusBottom={0.03} height={0.02} segments={12} color={metal} rotation={[Math.PI / 2, 0, 0]} roughness={0.3} metalness={0.7} />
          <Cyl position={[w * 0.3, h * 0.45, d / 2 + 0.03]} radiusTop={0.03} radiusBottom={0.03} height={0.02} segments={12} color={metal} rotation={[Math.PI / 2, 0, 0]} roughness={0.3} metalness={0.7} />
          <Box position={[-w * 0.47, h * 0.52, d / 2 + 0.03]} size={[0.022, h * 0.62, 0.035]} color={metal} roughness={0.3} metalness={0.7} />
          {[-1, 1].map((s) => (
            <Box key={s} position={[s * w * 0.4, 0.012, 0]} size={[0.05, 0.024, d * 0.8]} color="#16191d" roughness={0.8} />
          ))}
        </>
      );
    }
    case 'coffee_machine': {
      const groupH = h * 0.42;
      return (
        <>
          <Box position={[0, 0.02, 0]} size={[w * 0.96, 0.04, d * 0.9]} color={dark} roughness={0.5} metalness={0.3} />
          <Box position={[0, 0.04 + (h - 0.04) * 0.42, -d * 0.15]} size={[w * 0.82, (h - 0.04) * 0.84, d * 0.55]} color={c} roughness={0.36} metalness={0.4} />
          <Box position={[0, 0.04 + (h - 0.04) * 0.66, d * 0.18]} size={[w * 0.5, groupH * 0.42, d * 0.52]} color={mid} roughness={0.34} metalness={0.45} />
          <Cyl position={[-w * 0.12, 0.04 + (h - 0.04) * 0.78, d * 0.46]} radiusTop={0.028} radiusBottom={0.04} height={0.08} segments={12} color={metal} roughness={0.25} metalness={0.8} />
          <Cyl position={[w * 0.13, 0.04 + (h - 0.04) * 0.78, d * 0.46]} radiusTop={0.028} radiusBottom={0.04} height={0.08} segments={12} color={metal} roughness={0.25} metalness={0.8} />
          <Box position={[0, 0.06, d * 0.3]} size={[w * 0.74, 0.025, d * 0.36]} color={metal} roughness={0.32} metalness={0.7} />
          <Cyl position={[w * 0.05, 0.04 + (h - 0.04) * 0.2, d * 0.28]} radiusTop={0.052} radiusBottom={0.04} height={0.1} segments={16} color="#f1ece3" roughness={0.45} />
          <Cyl position={[w * 0.05, 0.04 + (h - 0.04) * 0.2 + 0.052, d * 0.28]} radiusTop={0.046} radiusBottom={0.046} height={0.008} segments={16} color="#4a2c1a" roughness={0.38} />
          <Box position={[0, h - 0.035, -d * 0.15]} size={[w * 0.86, 0.03, d * 0.6]} color={dark} roughness={0.36} metalness={0.4} />
        </>
      );
    }
    case 'kids_bed': {
      const frameH = h * 0.32;
      const headT = Math.min(0.1, d * 0.06);
      return (
        <>
          <Box position={[0, 0.05, 0]} size={[w, 0.1, d]} color={c} roughness={0.7} />
          <Box position={[0, frameH / 2 + 0.07, 0]} size={[w, frameH, d - 0.05]} color={c} roughness={0.76} />
          <Box position={[0, h - 0.08, d * 0.03]} size={[w - 0.06, 0.17, d - 0.24]} color="#f2f0ea" roughness={0.95} />
          <Box position={[0, h - 0.05, d * 0.22]} size={[w - 0.04, 0.065, d * 0.44]} color={light} roughness={0.95} />
          <Box position={[0, h + 0.04, -d / 2 + headT / 2]} size={[w, h * 0.95, headT]} color={mid} roughness={0.76} />
          <Ball position={[w * 0.15, h + 0.09, -d * 0.24]} radius={w * 0.16} color="#ffd166" roughness={0.9} />
          <Ball position={[w * 0.1, h + 0.26, -d * 0.24]} radius={w * 0.1} color="#f0b65a" roughness={0.9} scale={[1, 0.9, 0.9]} />
          {[-1, 1].map((s) => (
            <Ball key={s} position={[w * 0.1 + s * w * 0.07, h + 0.33, -d * 0.22]} radius={w * 0.035} color="#e3a04c" roughness={0.85} />
          ))}
          <Box position={[0, h + 0.02, d * 0.38]} size={[w * 0.78, 0.04, d * 0.12]} color={mixHex(c, '#ffffff', 0.35)} roughness={0.92} />
        </>
      );
    }
    case 'bunk_bed': {
      const postT = 0.065;
      const level2 = h * 0.72;
      return (
        <>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <Box key={`${sx}-${sz}`} position={[sx * (w / 2 - postT / 2), h / 2, sz * (d / 2 - postT / 2)]} size={[postT, h, postT]} color={c} roughness={0.72} />
            )),
          )}
          {/* lower bunk */}
          <Box position={[0, 0.27, 0]} size={[w - postT, 0.08, d - postT]} color={mid} roughness={0.8} />
          <Box position={[0, 0.4, 0]} size={[w - 0.14, 0.16, d - 0.16]} color="#f0efe9" roughness={0.95} />
          <Box position={[0, 0.43, d * 0.2]} size={[w - 0.16, 0.07, d * 0.44]} color={light} roughness={0.94} />
          <Box position={[-w * 0.16, 0.55, -d / 2 + 0.2]} size={[w * 0.44, 0.12, 0.3]} color="#ffffff" roughness={0.96} />
          {/* upper bunk */}
          <Box position={[0, level2, 0]} size={[w - postT, 0.075, d - postT]} color={mid} roughness={0.8} />
          <Box position={[0, level2 + 0.13, 0]} size={[w - 0.14, 0.16, d - 0.16]} color="#f0efe9" roughness={0.95} />
          <Box position={[0, level2 + 0.165, d * 0.18]} size={[w - 0.16, 0.07, d * 0.48]} color={light} roughness={0.94} />
          <Box position={[w * 0.14, level2 + 0.285, -d / 2 + 0.2]} size={[w * 0.42, 0.12, 0.3]} color="#ffffff" roughness={0.96} />
          {/* guard rail */}
          <Box position={[0, level2 + 0.42, d / 2 - postT / 2]} size={[w - postT * 2, 0.055, 0.05]} color={c} roughness={0.72} />
          <Box position={[0, level2 + 0.26, d / 2 - postT / 2]} size={[w - postT * 2, 0.045, 0.04]} color={c} roughness={0.72} />
          {[-1, 0, 1].map((i) => (
            <Box key={i} position={[i * (w - 0.3) * 0.42, level2 + 0.26, d / 2 - postT / 2]} size={[0.045, 0.36, 0.045]} color={c} roughness={0.72} />
          ))}
          {/* ladder */}
          {[0, 1, 2, 3, 4].map((i) => (
            <Box key={i} position={[w / 2 + 0.035, 0.22 + i * (h * 0.165), -d * 0.18]} size={[0.05, 0.04, d * 0.28]} color={c} roughness={0.72} />
          ))}
          {[-1, 1].map((s) => (
            <Box key={s} position={[w / 2 + 0.035, h * 0.42, -d * 0.18 + s * d * 0.14]} size={[0.05, h * 0.86, 0.05]} color={c} roughness={0.72} />
          ))}
        </>
      );
    }
    case 'dresser': {
      const legH = Math.min(0.11, h * 0.14);
      const bodyH = h - legH;
      return (
        <>
          <Legs w={w} d={d} h={legH} inset={0.06} color={dark} t={0.05} />
          <Box position={[0, legH + bodyH / 2, 0]} size={[w, bodyH, d]} color={c} roughness={0.68} />
          <Box position={[0, h - 0.015, 0]} size={[w * 1.02, 0.035, d * 1.04]} color={light} roughness={0.55} />
          {[0, 1, 2].map((i) => (
            <group key={i}>
              <Box position={[0, legH + bodyH * (0.2 + i * 0.3), d / 2 + 0.008]} size={[w * 0.9, bodyH * 0.24, 0.022]} color={mid} roughness={0.62} />
              {[-1, 1].map((s) => (
                <Box key={s} position={[s * w * 0.22, legH + bodyH * (0.2 + i * 0.3), d / 2 + 0.032]} size={[0.09, 0.022, 0.03]} color={metal} roughness={0.3} metalness={0.72} />
              ))}
            </group>
          ))}
          <Cyl position={[-w * 0.3, h + 0.035, -d * 0.08]} radiusTop={0.05} radiusBottom={0.06} height={0.05} segments={14} color="#d9c9b4" roughness={0.6} />
          <Ball position={[-w * 0.3, h + 0.1, -d * 0.08]} radius={0.065} color={mixHex(green, '#cfe0b5', 0.3)} roughness={0.95} />
          <Box position={[w * 0.26, h + 0.035, 0]} size={[0.18, 0.035, 0.12]} color="#22314a" roughness={0.5} />
        </>
      );
    }
    case 'vanity': {
      const tableH = h * 0.52;
      const mirrorY = tableH + (h - tableH) * 0.52;
      const mirrorH = (h - tableH) * 0.82;
      return (
        <>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <Box key={`${sx}-${sz}`} position={[sx * (w / 2 - 0.04), tableH / 2, sz * (d / 2 - 0.04)]} size={[0.045, tableH, 0.045]} color={dark} roughness={0.6} />
            )),
          )}
          <Box position={[0, tableH - 0.025, 0]} size={[w, 0.05, d]} color={c} roughness={0.55} />
          <Box position={[0, tableH * 0.68, d / 2 - 0.035]} size={[w * 0.86, tableH * 0.24, 0.04]} color={light} roughness={0.62} />
          <Box position={[0, tableH * 0.68, d / 2 - 0.012]} size={[w * 0.12, 0.022, 0.025]} color={metal} roughness={0.3} metalness={0.75} />
          {/* mirror */}
          <Box position={[0, mirrorY, -d * 0.18]} size={[w * 0.84, mirrorH, 0.05]} color={mixHex(c, '#c9a36b', 0.45)} roughness={0.42} metalness={0.4} />
          <Box position={[0, mirrorY, -d * 0.18 + 0.032]} size={[w * 0.74, mirrorH * 0.86, 0.015]} color="#c2dbe8" roughness={0.05} metalness={0.78} emissive="#7fb7cf" emissiveIntensity={0.2} castShadow={false} />
          {[-1, 1].map((sx) =>
            [-1, 1, 0].map((col) => (
              <Ball key={`${sx}-${col}`} position={[sx * w * 0.36, mirrorY + mirrorH * 0.24 * col, -d * 0.1]} radius={0.038} color="#fff1cf" emissive="#ffe2a6" emissiveIntensity={0.85} roughness={0.4} />
            )),
          )}
          {/* cosmetics */}
          <Cyl position={[-w * 0.24, tableH + 0.045, 0]} radiusTop={0.035} radiusBottom={0.04} height={0.09} segments={12} color="#e88fa7" roughness={0.4} />
          <Cyl position={[-w * 0.15, tableH + 0.06, 0.08]} radiusTop={0.025} radiusBottom={0.03} height={0.12} segments={12} color="#9a7fd1" roughness={0.35} />
          <Box position={[w * 0.24, tableH + 0.035, 0]} size={[0.22, 0.07, 0.16]} color="#d9b98c" roughness={0.6} />
          <Cyl position={[w * 0.24, tableH + 0.08, 0]} radiusTop={0.085} radiusBottom={0.095} height={0.035} segments={18} color="#cabfa9" roughness={0.4} />
        </>
      );
    }
    case 'towel_rail': {
      const barT = 0.032;
      return (
        <>
          <Box position={[0, 0.035, 0]} size={[w, 0.07, d * 0.9]} color={dark} roughness={0.5} metalness={0.4} />
          {[-1, 1].map((s) => (
            <Cyl key={s} position={[s * (w / 2 - 0.04), h / 2, 0]} radiusTop={barT} radiusBottom={barT} height={h} segments={12} color={metal} roughness={0.28} metalness={0.8} />
          ))}
          {[0.28, 0.46, 0.64, 0.82, 0.96].map((f, i) => (
            <Cyl key={i} position={[0, h * f, 0]} rotation={[0, 0, Math.PI / 2]} radiusTop={barT} radiusBottom={barT} height={w - 0.1} segments={12} color={metal} roughness={0.28} metalness={0.8} />
          ))}
          {/* draped towels */}
          <Box position={[-w * 0.08, h * 0.74, 0.05]} size={[w * 0.42, h * 0.38, 0.075]} color={c} roughness={0.95} />
          <Box position={[-w * 0.08, h * 0.74, -0.035]} size={[w * 0.42, h * 0.44, 0.05]} color={light} roughness={0.95} />
          <Box position={[w * 0.24, h * 0.52, 0.04]} size={[w * 0.32, h * 0.28, 0.065]} color={mixHex(c, '#8fb7c9', 0.5)} roughness={0.95} />
        </>
      );
    }
    case 'desk_lamp': {
      const baseR = Math.min(0.12, w * 0.4);
      const stemH = h * 0.58;
      return (
        <>
          <Cyl position={[0, 0.025, 0]} radiusTop={baseR} radiusBottom={baseR * 1.12} height={0.05} segments={20} color={dark} roughness={0.42} metalness={0.4} />
          <Cyl position={[0, 0.05 + stemH * 0.5, 0]} radiusTop={0.02} radiusBottom={0.024} height={stemH} segments={12} color={metal} roughness={0.3} metalness={0.75} />
          <Box position={[0, 0.05 + stemH + 0.03, d * 0.08]} rotation={[0.55, 0, 0]} size={[0.035, 0.035, d * 0.55]} color={metal} roughness={0.3} metalness={0.75} />
          <Cyl position={[0, h - 0.08, d * 0.26]} radiusTop={Math.min(0.11, w * 0.34)} radiusBottom={Math.min(0.16, w * 0.5)} height={0.16} segments={18} color="#f1c97f" roughness={0.55} emissive="#ffd68f" emissiveIntensity={night ? 1.15 : 0.25} castShadow={false} />
          <Ball position={[0, h - 0.115, d * 0.26]} radius={0.05} color="#fff3d4" emissive="#ffe8b5" emissiveIntensity={0.9} roughness={0.4} />
        </>
      );
    }
    case 'filing_cabinet': {
      const drawers = 3;
      const dh = (h - 0.12) / drawers;
      return (
        <>
          <Box position={[0, 0.03, 0]} size={[w, 0.06, d]} color={dark} roughness={0.5} metalness={0.3} />
          <Box position={[0, 0.06 + (h - 0.06) / 2, 0]} size={[w, h - 0.06, d]} color={c} roughness={0.42} metalness={0.35} />
          {Array.from({ length: drawers }).map((_, i) => (
            <group key={i}>
              <Box position={[0, 0.09 + dh * (i + 0.5), d / 2 + 0.008]} size={[w * 0.9, dh * 0.86, 0.02]} color={mid} roughness={0.38} metalness={0.35} />
              <Box position={[0, 0.09 + dh * (i + 0.74), d / 2 + 0.032]} size={[w * 0.34, 0.026, 0.03]} color={metal} roughness={0.25} metalness={0.8} />
              <Box position={[0, 0.09 + dh * (i + 0.88), d / 2 + 0.024]} size={[w * 0.32, 0.03, 0.012]} color="#e8e2d6" roughness={0.7} />
            </group>
          ))}
          <Box position={[-w * 0.18, h + 0.01, 0]} size={[w * 0.42, 0.02, d * 0.6]} color="#f2efe7" roughness={0.85} />
        </>
      );
    }
    case 'bean_bag': {
      const r = Math.min(w, d) * 0.46;
      return (
        <>
          <Ball position={[0, r * 0.52, 0]} radius={r} color={c} roughness={0.97} detail={2} scale={[1.08, 0.72, 1.04]} />
          <Ball position={[0, r * 1.05, -r * 0.22]} radius={r * 0.76} color={c} roughness={0.97} detail={2} scale={[1.06, 1.12, 0.86]} />
          <Ball position={[0, r * 0.98, -r * 0.3]} radius={r * 0.5} color={mid} roughness={0.97} detail={2} scale={[1.15, 1.0, 0.55]} />
          <Ball position={[0, r * 0.94, r * 0.02]} radius={r * 0.12} color={dark} roughness={0.8} />
          {[-1, 1].map((s) => (
            <Ball key={s} position={[s * r * 0.74, r * 0.5, r * 0.28]} radius={r * 0.2} color={mixHex(c, '#ffffff', 0.1)} roughness={0.97} scale={[0.9, 0.7, 1.1]} />
          ))}
        </>
      );
    }
    case 'pouf': {
      const r = Math.min(w, d) * 0.48;
      return (
        <>
          <Cyl position={[0, h * 0.5, 0]} radiusTop={r * 0.92} radiusBottom={r} height={h * 0.88} segments={22} color={c} roughness={0.94} />
          {[0.18, 0.45, 0.72].map((f, i) => (
            <Cyl key={i} position={[0, h * f, 0]} radiusTop={r * 0.985} radiusBottom={r * 1.005} height={0.035} segments={22} color={mixHex(c, '#4a3a28', 0.35)} roughness={0.9} />
          ))}
          <Cyl position={[0, h * 0.95, 0]} radiusTop={r * 0.7} radiusBottom={r * 0.9} height={h * 0.1} segments={22} color={light} roughness={0.94} />
          <Ball position={[0, h + 0.015, 0]} radius={0.03} color={dark} roughness={0.8} />
        </>
      );
    }
    case 'tall_plant': {
      const potH = Math.min(0.42, h * 0.22);
      const potR = Math.min(w, d) * 0.3;
      const trunkTop = h * 0.72;
      const stems = [-0.5, -0.15, 0.2, 0.55];
      return (
        <>
          <Cyl position={[0, potH / 2, 0]} radiusTop={potR} radiusBottom={potR * 0.78} height={potH} segments={20} color={mixHex(c, '#c9b8a2', 0.72)} roughness={0.82} />
          <Cyl position={[0, potH - 0.02, 0]} radiusTop={potR * 0.9} radiusBottom={potR * 0.9} height={0.045} segments={20} color="#3b2c20" roughness={0.98} />
          <Cyl position={[0, potH + (trunkTop - potH) / 2, 0]} radiusTop={0.045} radiusBottom={0.065} height={trunkTop - potH} segments={10} color="#6a5238" roughness={0.95} />
          {stems.map((ang, i) => {
            const len = Math.min(w, 0.78) * (0.62 + (i % 2) * 0.16);
            const y = h - 0.22 - (i % 2) * 0.16;
            const x = Math.sin(ang) * len * 0.42;
            const z = Math.cos(ang * 1.7) * len * 0.24;
            return (
              <group key={i} position={[x, y, z]} rotation={[0.2 * (i % 2 ? 1 : -1), ang, ang * 0.55]}>
                <Box position={[0, 0, 0]} size={[len, 0.035, len * 0.36]} color={i % 2 ? green : green2} roughness={0.9} />
                <Box position={[len * 0.26, 0.05, 0]} rotation={[0, 0, -0.45]} size={[len * 0.62, 0.03, len * 0.28]} color={mixHex(green, '#d7e8a8', 0.25)} roughness={0.9} />
              </group>
            );
          })}
          <Ball position={[0, h - 0.06, 0]} radius={Math.min(w * 0.25, 0.2)} color={green} roughness={0.92} detail={1} scale={[1.25, 0.6, 1.1]} />
          <Ball position={[w * 0.16, h - 0.2, -0.1]} radius={Math.min(w * 0.2, 0.16)} color={green2} roughness={0.92} detail={1} scale={[1.1, 0.56, 1.0]} />
        </>
      );
    }
    case 'fire_pit': {
      const outerR = Math.min(w, d) / 2;
      return (
        <>
          <Cyl position={[0, h * 0.3, 0]} radiusTop={outerR * 0.94} radiusBottom={outerR} height={h * 0.6} segments={10} color={c} roughness={0.95} />
          <Cyl position={[0, h * 0.6 + 0.025, 0]} radiusTop={outerR * 0.72} radiusBottom={outerR * 0.75} height={0.05} segments={22} color="#2b2622" roughness={0.98} />
          {[0, 1, 2].map((i) => (
            <group key={i} rotation={[0, (i * Math.PI * 2) / 3, 0]}>
              <Box position={[outerR * 0.24, h * 0.6 + 0.06, 0]} rotation={[0, 0.4, Math.PI / 2 + 0.3]} size={[outerR * 0.62, 0.075, 0.075]} color="#5a3a25" roughness={0.95} />
            </group>
          ))}
          <Ball position={[0, h * 0.6 + 0.16, 0]} radius={outerR * 0.22} color="#ffb347" emissive="#ff8a1f" emissiveIntensity={1.3} roughness={0.6} scale={[1.1, 1.7, 1.1]} />
          <Ball position={[outerR * 0.08, h * 0.6 + 0.22, 0.02]} radius={outerR * 0.12} color="#ffe4a3" emissive="#ffd27a" emissiveIntensity={1.6} roughness={0.5} scale={[1, 1.8, 1]} />
        </>
      );
    }
    case 'garden_swing': {
      const seatY = h * 0.38;
      const topY = h - 0.06;
      const halfD = d * 0.42;
      return (
        <>
          {[-1, 1].map((sx) => (
            <group key={sx} position={[sx * (w / 2 - 0.04), 0, 0]}>
              <Box position={[0, topY / 2, halfD]} rotation={[-0.32, 0, 0]} size={[0.075, h / 0.94, 0.075]} color={c} roughness={0.78} />
              <Box position={[0, topY / 2, -halfD]} rotation={[0.32, 0, 0]} size={[0.075, h / 0.94, 0.075]} color={c} roughness={0.78} />
              <Box position={[0, topY + 0.02, 0]} size={[0.11, 0.07, halfD * 2.05]} color={dark} roughness={0.72} />
            </group>
          ))}
          <Box position={[0, topY + 0.02, 0]} size={[w, 0.085, 0.09]} color={c} roughness={0.75} />
          {/* chains + bench */}
          {[-0.38, 0.38].map((f, i) => (
            <group key={i} position={[w * f, 0, 0]}>
              {[-1, 1].map((s) => (
                <Box key={s} position={[0, (topY + seatY) / 2, s * d * 0.2]} rotation={[s * 0.16, 0, 0]} size={[0.022, topY - seatY, 0.022]} color={metal} roughness={0.35} metalness={0.7} />
              ))}
            </group>
          ))}
          <Box position={[0, seatY, d * 0.05]} size={[w * 0.8, 0.07, d * 0.46]} color={mid} roughness={0.75} />
          <Box position={[0, seatY + 0.055, d * 0.05]} size={[w * 0.74, 0.075, d * 0.38]} color={cushion} roughness={0.94} />
          <Box position={[0, seatY + 0.32, -d * 0.17]} rotation={[-0.16, 0, 0]} size={[w * 0.8, 0.5, 0.065]} color={mid} roughness={0.75} />
          <Box position={[0, seatY + 0.32, -d * 0.13]} rotation={[-0.16, 0, 0]} size={[w * 0.74, 0.42, 0.06]} color={cushion} roughness={0.94} />
          <Box position={[-w * 0.26, seatY + 0.3, -d * 0.06]} rotation={[-0.16, 0, 0.1]} size={[w * 0.2, 0.28, 0.1]} color={light} roughness={0.95} />
        </>
      );
    }
    default: {
      // Generic parametric prop for future catalogue additions.
      return <Box position={[0, h / 2, 0]} size={[w, h, d]} color={c} roughness={0.7} />;
    }
  }
}

/** Returns the 3D position of the object's base centre in local scene space. */
export function assetBaseOffset(x: number, y: number, width: number, depth: number, origin: { cx: number; cy: number }): Vec3 {
  return [x + width / 2 - origin.cx, 0, y + depth / 2 - origin.cy];
}
