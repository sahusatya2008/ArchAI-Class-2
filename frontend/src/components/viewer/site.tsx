// Procedural site layer: terrain, plot pad, road, landscaped features.
// Memoised so sun/timeline animation never reconciles this subtree.

import { memo, useMemo } from 'react';
import '@react-three/fiber';
import type { Feature, Land, Pt } from '../../types';
import { FEATURE_CATALOG, SOILS } from '../../data/catalog';
import { bbox } from '../../lib/format';
import { Ball, Box, CarModel, Cyl, ShapePlane, mixHex } from './primitives';
import type { Vec3 } from './primitives';

interface SiteProps {
  land: Land;
  features: Feature[];
  selectedFeatureId: string | null;
  onSelectFeature: (id: string) => void;
}

interface LocalRect {
  x: number;
  z: number;
  w: number;
  d: number;
  mx: number;
  mz: number;
}

function localRect(f: Feature, cx: number, cy: number): LocalRect {
  return {
    x: f.x - cx,
    z: f.y - cy,
    w: f.width,
    d: f.height,
    mx: f.x + f.width / 2 - cx,
    mz: f.y + f.height / 2 - cy,
  };
}

// ---------------------------------------------------------------------------
// Selection highlight frame
// ---------------------------------------------------------------------------

function SelectFrame({ r, y = 0.1, color = '#f6a94a' }: { r: LocalRect; y?: number; color?: string }) {
  const t = 0.1;
  const h = 0.1;
  return (
    <group>
      <Box position={[r.mx, y, r.z + t / 2]} size={[r.w + t, h, t]} color={color} emissive={color} emissiveIntensity={0.75} castShadow={false} />
      <Box position={[r.mx, y, r.z + r.d - t / 2]} size={[r.w + t, h, t]} color={color} emissive={color} emissiveIntensity={0.75} castShadow={false} />
      <Box position={[r.x + t / 2, y, r.mz]} size={[t, h, r.d + t]} color={color} emissive={color} emissiveIntensity={0.75} castShadow={false} />
      <Box position={[r.x + r.w - t / 2, y, r.mz]} size={[t, h, r.d + t]} color={color} emissive={color} emissiveIntensity={0.75} castShadow={false} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Feature meshes
// ---------------------------------------------------------------------------

function Pool({ r }: { r: LocalRect }) {
  return (
    <group>
      <Box position={[r.mx, 0.035, r.mz]} size={[r.w, 0.07, r.d]} color="#d8cdbc" roughness={0.9} />
      <Box position={[r.mx, 0.055, r.mz]} size={[Math.max(0.4, r.w - 0.56), 0.04, Math.max(0.4, r.d - 0.56)]} color="#e9e2d6" roughness={0.8} />
      <Box
        position={[r.mx, 0.07, r.mz]}
        size={[Math.max(0.3, r.w - 0.8), 0.03, Math.max(0.3, r.d - 0.8)]}
        color="#2f9fd6"
        roughness={0.07}
        metalness={0.25}
        emissive="#1c6f9c"
        emissiveIntensity={0.22}
        castShadow={false}
      />
      <Box
        position={[r.mx - r.w * 0.12, 0.088, r.mz - r.d * 0.1]}
        size={[Math.max(0.2, (r.w - 0.8) * 0.36), 0.012, Math.max(0.2, (r.d - 0.8) * 0.3)]}
        color="#9be2fa"
        opacity={0.45}
        roughness={0.05}
        metalness={0.1}
        castShadow={false}
      />
      <Box
        position={[r.mx + r.w * 0.16, 0.088, r.mz + r.d * 0.14]}
        size={[Math.max(0.15, (r.w - 0.8) * 0.22), 0.012, Math.max(0.12, (r.d - 0.8) * 0.18)]}
        color="#c7f0fd"
        opacity={0.4}
        roughness={0.05}
        castShadow={false}
      />
    </group>
  );
}

function Patio({ r }: { r: LocalRect }) {
  const planks: number[] = [];
  const count = Math.max(3, Math.min(14, Math.floor(r.w / 0.5)));
  for (let i = 1; i < count; i++) planks.push(r.x + (r.w * i) / count);
  return (
    <group>
      <Box position={[r.mx, 0.03, r.mz]} size={[r.w, 0.06, r.d]} color="#b98a5b" roughness={0.88} />
      {planks.map((px, i) => (
        <Box key={i} position={[px, 0.064, r.mz]} size={[0.025, 0.01, r.d - 0.08]} color="#8f653c" castShadow={false} />
      ))}
    </group>
  );
}

function Driveway({ r }: { r: LocalRect }) {
  const joints: Vec3[] = [];
  const alongX = r.w >= r.d;
  const count = 3;
  for (let i = 1; i <= count; i++) {
    if (alongX) joints.push([r.x + (r.w * i) / (count + 1), 0.035, r.mz]);
    else joints.push([r.mx, 0.035, r.z + (r.d * i) / (count + 1)]);
  }
  return (
    <group>
      <Box position={[r.mx, 0.012, r.mz]} size={[r.w, 0.03, r.d]} color="#858a90" roughness={0.95} />
      {joints.map((p, i) =>
        alongX ? (
          <Box key={i} position={p} size={[0.04, 0.012, r.d - 0.1]} color="#5c6167" castShadow={false} />
        ) : (
          <Box key={i} position={p} size={[r.w - 0.1, 0.012, 0.04]} color="#5c6167" castShadow={false} />
        ),
      )}
      <Box position={[r.x + 0.14, 0.03, r.mz]} size={[0.14, 0.012, r.d - 0.1]} color="#c9ced4" castShadow={false} />
      <Box position={[r.x + r.w - 0.14, 0.03, r.mz]} size={[0.14, 0.012, r.d - 0.1]} color="#c9ced4" castShadow={false} />
    </group>
  );
}

function Parking({ r }: { r: LocalRect }) {
  const alongX = r.w >= r.d;
  const stallLen = alongX ? r.d : r.w;
  const stallW = alongX ? r.w : r.d;
  const stalls = Math.max(1, Math.min(3, Math.floor(stallLen / 2.6)));
  const lines: { pos: Vec3; size: Vec3 }[] = [];
  for (let i = 0; i <= stalls; i++) {
    const offset = (i / stalls - 0.5) * stallLen;
    const alongPos = (alongX ? r.mz : r.mx) + offset;
    if (alongX) lines.push({ pos: [r.mx, 0.043, alongPos], size: [r.w - 0.24, 0.012, 0.08] });
    else lines.push({ pos: [alongPos, 0.043, r.mz], size: [0.08, 0.012, r.d - 0.24] });
  }
  const carScale = Math.min(1, (Math.max(2.2, stallW) - 0.5) / 1.9, (Math.max(2.8, Math.min(stallLen, 5.2)) - 0.4) / 4.0);
  return (
    <group>
      <Box position={[r.mx, 0.02, r.mz]} size={[r.w, 0.04, r.d]} color="#3b4047" roughness={0.94} />
      {lines.map((l, i) => (
        <Box key={i} position={l.pos} size={l.size} color="#d7dce2" roughness={0.7} castShadow={false} />
      ))}
      <CarModel
        position={[r.mx, 0.04, r.mz]}
        rotationY={alongX ? Math.PI / 2 : 0}
        scale={Math.max(0.55, carScale)}
        color={mixHex('#b0413e', '#3e6ea8', 0.35)}
      />
    </group>
  );
}

function Garden({ r }: { r: LocalRect }) {
  const plants = useMemo(() => {
    const cols = Math.max(2, Math.min(6, Math.floor((r.w - 0.3) / 0.55)));
    const rows = Math.max(2, Math.min(5, Math.floor((r.d - 0.3) / 0.55)));
    const out: { x: number; z: number; s: number; color: string; flower: boolean }[] = [];
    const palette = ['#4ea85a', '#5fb568', '#3f9350', '#6cbf73'];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const fx = (i + 0.5) / cols;
        const fz = (j + 0.5) / rows;
        const jitter = Math.sin(i * 12.9 + j * 4.7) * 0.07;
        out.push({
          x: r.x + 0.16 + fx * (r.w - 0.32) + jitter,
          z: r.z + 0.16 + fz * (r.d - 0.32) - jitter,
          s: 0.8 + ((i + j) % 3) * 0.14,
          color: palette[(i + j * 2) % palette.length],
          flower: (i + j) % 4 === 1,
        });
      }
    }
    return out;
  }, [r.x, r.z, r.w, r.d]);
  return (
    <group>
      <Box position={[r.mx, 0.018, r.mz]} size={[r.w, 0.036, r.d]} color="#5b4636" roughness={1} />
      {plants.map((p, i) => (
        <group key={i} position={[p.x, 0.04, p.z]}>
          <Ball position={[0, 0.16 * p.s, 0]} radius={0.17 * p.s} color={p.color} roughness={0.95} detail={1} scale={[1, 1.35, 1]} />
          {p.flower && <Ball position={[0.05, 0.4 * p.s, 0.02]} radius={0.075 * p.s} color={i % 2 ? '#f7c948' : '#f28bb1'} roughness={0.8} detail={0} castShadow={false} />}
        </group>
      ))}
    </group>
  );
}

function Trees({ r }: { r: LocalRect }) {
  const s = Math.max(0.5, Math.min(1.25, (Math.min(r.w, r.d) / 3) * 0.92));
  const spots: { dx: number; dz: number; k: number; color: string }[] = [
    { dx: -0.24, dz: -0.22, k: 1.05, color: '#3c8c4a' },
    { dx: 0.25, dz: -0.25, k: 0.86, color: '#4d9c55' },
    { dx: -0.2, dz: 0.24, k: 0.92, color: '#468f4f' },
    { dx: 0.23, dz: 0.2, k: 1.0, color: '#337a41' },
  ];
  return (
    <group>
      {spots.map((t, i) => {
        const x = r.mx + t.dx * r.w;
        const z = r.mz + t.dz * r.d;
        const k = s * t.k;
        return (
          <group key={i} position={[x, 0, z]}>
            <Cyl position={[0, 0.75 * k, 0]} radiusTop={0.11 * k} radiusBottom={0.17 * k} height={1.5 * k} segments={10} color="#6b4a2f" roughness={0.95} />
            <Ball position={[0, 2.05 * k, 0]} radius={0.86 * k} color={t.color} roughness={0.95} detail={1} scale={[1, 1.05, 1]} />
            <Ball position={[0.42 * k, 1.72 * k, 0.22 * k]} radius={0.58 * k} color={mixHex(t.color, '#9ad47e', 0.22)} roughness={0.95} detail={1} />
            <Ball position={[-0.36 * k, 1.8 * k, -0.28 * k]} radius={0.54 * k} color={mixHex(t.color, '#1c4a28', 0.25)} roughness={0.95} detail={1} />
          </group>
        );
      })}
    </group>
  );
}

function WaterTank({ r }: { r: LocalRect }) {
  const rad = Math.max(0.4, Math.min(r.w, r.d) * 0.36);
  const h = 1.65;
  return (
    <group>
      <Box position={[r.mx, 0.035, r.mz]} size={[r.w + 0.15, 0.07, r.d + 0.15]} color="#8b9096" roughness={0.95} />
      <Cyl position={[r.mx, 0.07 + h / 2, r.mz]} radiusTop={rad} radiusBottom={rad} height={h} segments={22} color="#3f7a92" roughness={0.5} metalness={0.3} />
      {[0.32, 0.72, 0.82].map((f, i) => (
        <Cyl key={i} position={[r.mx, 0.07 + h * f, r.mz]} radiusTop={rad + 0.025} radiusBottom={rad + 0.025} height={0.055} segments={22} color="#2c566b" roughness={0.55} metalness={0.3} castShadow={false} />
      ))}
      <Cyl position={[r.mx, 0.07 + h + 0.06, r.mz]} radiusTop={rad * 0.72} radiusBottom={rad} height={0.14} segments={22} color="#2c5a70" roughness={0.5} metalness={0.3} />
      <Cyl position={[r.mx + rad * 0.55, 0.07 + h + 0.16, r.mz]} radiusTop={0.07} radiusBottom={0.07} height={0.22} segments={12} color="#9aa7b2" roughness={0.4} metalness={0.5} />
    </group>
  );
}

function FeatureMesh({ feature, cx, cy, selected }: { feature: Feature; cx: number; cy: number; selected: boolean }) {
  const r = localRect(feature, cx, cy);
  let body: JSX.Element | null = null;
  switch (feature.type) {
    case 'pool':
      body = <Pool r={r} />;
      break;
    case 'patio':
      body = <Patio r={r} />;
      break;
    case 'driveway':
      body = <Driveway r={r} />;
      break;
    case 'parking':
      body = <Parking r={r} />;
      break;
    case 'garden':
      body = <Garden r={r} />;
      break;
    case 'trees':
      body = <Trees r={r} />;
      break;
    case 'water_tank':
      body = <WaterTank r={r} />;
      break;
    default:
      body = <Box position={[r.mx, 0.08, r.mz]} size={[r.w, 0.16, r.d]} color="#6b7c8f" />;
  }
  const defaultV = FEATURE_CATALOG[feature.type]?.vertical ?? 1;
  const vertical = feature.vertical ?? defaultV;
  const scaleY = defaultV > 0.001 ? Math.max(0.02, vertical / defaultV) : 1;
  return (
    <group>
      <group scale={[1, scaleY, 1]}>{body}</group>
      {selected && <SelectFrame r={r} y={0.16} />}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Road strip
// ---------------------------------------------------------------------------

function RoadStrip({ side, x0, x1, z0, z1 }: { side: Land['roadSide']; x0: number; x1: number; z0: number; z1: number }) {
  const gap = 1.6;
  const width = 5.2;
  const dashCount = 11;
  const asphalt = '#2b3037';
  const sidewalk = '#767d85';
  const curb = '#9aa2ab';
  const lineColor = '#e4e8ee';
  const y = 0.005;

  if (side === 'south' || side === 'north') {
    const span = x1 - x0;
    const len = span + 18;
    const mx = (x0 + x1) / 2;
    const sign = side === 'south' ? 1 : -1;
    const roadEdge = side === 'south' ? z1 : z0; // edge nearest the plot
    const roadCenter = roadEdge + sign * (gap + width / 2);
    const walkCenter = roadEdge + sign * (gap * 0.5 + 0.1);
    return (
      <group>
        <Box position={[mx, y, walkCenter]} size={[len, 0.07, gap * 0.92]} color={sidewalk} roughness={0.95} castShadow={false} />
        <Box position={[mx, y + 0.01, roadCenter]} size={[len, 0.05, width]} color={asphalt} roughness={0.92} castShadow={false} />
        <Box position={[mx, y + 0.03, roadCenter - sign * (width / 2 - 0.14)]} size={[len, 0.09, 0.24]} color={curb} roughness={0.9} castShadow={false} />
        <Box position={[mx, y + 0.03, roadCenter + sign * (width / 2 - 0.14)]} size={[len, 0.09, 0.24]} color={curb} roughness={0.9} castShadow={false} />
        {Array.from({ length: dashCount }).map((_, i) => {
          const dx = mx - len / 2 + 2.2 + (i * (len - 4.4)) / (dashCount - 1);
          return <Box key={i} position={[dx, y + 0.045, roadCenter]} size={[1.5, 0.012, 0.14]} color={lineColor} roughness={0.8} castShadow={false} />;
        })}
      </group>
    );
  }
  const span = z1 - z0;
  const len = span + 18;
  const mz = (z0 + z1) / 2;
  const sign = side === 'east' ? 1 : -1;
  const roadEdge = side === 'east' ? x1 : x0;
  const roadCenter = roadEdge + sign * (gap + width / 2);
  const walkCenter = roadEdge + sign * (gap * 0.5 + 0.1);
  return (
    <group>
      <Box position={[walkCenter, y, mz]} size={[gap * 0.92, 0.07, len]} color={sidewalk} roughness={0.95} castShadow={false} />
      <Box position={[roadCenter, y + 0.01, mz]} size={[width, 0.05, len]} color={asphalt} roughness={0.92} castShadow={false} />
      <Box position={[roadCenter - sign * (width / 2 - 0.14), y + 0.03, mz]} size={[0.24, 0.09, len]} color={curb} roughness={0.9} castShadow={false} />
      <Box position={[roadCenter + sign * (width / 2 - 0.14), y + 0.03, mz]} size={[0.24, 0.09, len]} color={curb} roughness={0.9} castShadow={false} />
      {Array.from({ length: dashCount }).map((_, i) => {
        const dz = mz - len / 2 + 2.2 + (i * (len - 4.4)) / (dashCount - 1);
        return <Box key={i} position={[roadCenter, y + 0.045, dz]} size={[0.14, 0.012, 1.5]} color={lineColor} roughness={0.8} castShadow={false} />;
      })}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Context trees (outside the plot, avoiding the road corridor)
// ---------------------------------------------------------------------------

function ContextTrees({ x0, x1, z0, z1, roadSide }: { x0: number; x1: number; z0: number; z1: number; roadSide: Land['roadSide'] }) {
  const trees = useMemo(() => {
    const hw = (x1 - x0) / 2;
    const hd = (z1 - z0) / 2;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const out: { x: number; z: number; s: number; color: string }[] = [];
    const colors = ['#357a43', '#3f8a4b', '#2f6e3b', '#4a9354'];
    for (let i = 0; i < 12; i++) {
      const ang = i * 0.74 + 0.35;
      const rx = hw + 5.5 + ((i * 7) % 5) * 1.9;
      const rz = hd + 5.5 + ((i * 5) % 4) * 2.1;
      const x = mx + Math.cos(ang) * rx;
      const z = mz + Math.sin(ang) * rz;
      // keep clear of the road corridor
      const m = 4.2;
      if (roadSide === 'south' && z > z1 + 0.5) continue;
      if (roadSide === 'north' && z < z0 - 0.5) continue;
      if (roadSide === 'east' && x > x1 + 0.5) continue;
      if (roadSide === 'west' && x < x0 - 0.5) continue;
      if (x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m) continue;
      out.push({ x, z, s: 0.85 + ((i * 3) % 5) * 0.13, color: colors[i % colors.length] });
    }
    return out;
  }, [x0, x1, z0, z1, roadSide]);

  return (
    <group>
      {trees.map((t, i) => (
        <group key={i} position={[t.x, 0, t.z]}>
          <Cyl position={[0, 0.8 * t.s, 0]} radiusTop={0.13 * t.s} radiusBottom={0.2 * t.s} height={1.7 * t.s} segments={8} color="#654629" roughness={0.95} />
          <Ball position={[0, 2.25 * t.s, 0]} radius={0.95 * t.s} color={t.color} roughness={0.95} detail={1} scale={[1, 1.08, 1]} />
          <Ball position={[0.45 * t.s, 1.85 * t.s, 0.25 * t.s]} radius={0.62 * t.s} color={mixHex(t.color, '#a2d887', 0.2)} roughness={0.95} detail={1} />
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Site (memoised)
// ---------------------------------------------------------------------------

function Site3DImpl({ land, features, selectedFeatureId, onSelectFeature }: SiteProps) {
  const pts = land.points;
  const b = useMemo(() => bbox(pts), [pts]);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;

  const localPts: Pt[] = useMemo(() => pts.map((p) => ({ x: p.x - cx, y: p.y - cy })), [pts, cx, cy]);
  const x0 = b.x0 - cx;
  const x1 = b.x1 - cx;
  const z0 = b.y0 - cy;
  const z1 = b.y1 - cy;

  const soil = SOILS[land.soil] ?? SOILS.loam;

  return (
    <group>
      {/* terrain */}
      <mesh position={[0, -0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[340, 340]} />
        <meshStandardMaterial color="#2a3a30" roughness={1} />
      </mesh>
      {/* subtle lighter meadow around plot */}
      <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[Math.max(x1 - x0, z1 - z0) * 0.95, 48]} />
        <meshStandardMaterial color="#324536" roughness={1} />
      </mesh>

      {/* road + sidewalk */}
      <RoadStrip side={land.roadSide} x0={x0} x1={x1} z0={z0} z1={z1} />

      {/* plot pad */}
      <ShapePlane
        points={localPts}
        y={0.005}
        color={mixHex(soil.color, '#3d5a3f', 0.42)}
        roughness={0.97}
        outline
        outlineColor="#8fd8f7"
        outlineOpacity={0.85}
      />

      {/* contextual trees */}
      <ContextTrees x0={x0} x1={x1} z0={z0} z1={z1} roadSide={land.roadSide} />

      {/* orange marker strip on the road-facing boundary */}
      {land.roadSide === 'south' && (
        <Box position={[(x0 + x1) / 2, 0.025, z1 + 0.03]} size={[x1 - x0, 0.03, 0.16]} color="#f6a94a" opacity={0.55} castShadow={false} />
      )}
      {land.roadSide === 'north' && (
        <Box position={[(x0 + x1) / 2, 0.025, z0 - 0.03]} size={[x1 - x0, 0.03, 0.16]} color="#f6a94a" opacity={0.55} castShadow={false} />
      )}
      {land.roadSide === 'east' && (
        <Box position={[x1 + 0.03, 0.025, (z0 + z1) / 2]} size={[0.16, 0.03, z1 - z0]} color="#f6a94a" opacity={0.55} castShadow={false} />
      )}
      {land.roadSide === 'west' && (
        <Box position={[x0 - 0.03, 0.025, (z0 + z1) / 2]} size={[0.16, 0.03, z1 - z0]} color="#f6a94a" opacity={0.55} castShadow={false} />
      )}

      {/* features with click targets */}
      {features.map((f) => {
        const r = localRect(f, cx, cy);
        const selected = selectedFeatureId === f.id;
        const hitH = Math.max(0.5, f.vertical ?? FEATURE_CATALOG[f.type]?.vertical ?? 1);
        return (
          <group key={f.id}>
            <FeatureMesh feature={f} cx={cx} cy={cy} selected={selected} />
            {/* invisible 3D hit volume so every feature is easy to click and edit */}
            <mesh
              position={[r.mx, hitH / 2, r.mz]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectFeature(f.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <boxGeometry args={[Math.max(0.4, r.w), hitH, Math.max(0.4, r.d)]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export const Site3D = memo(Site3DImpl);
