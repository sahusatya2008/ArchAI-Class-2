// Shared React Three Fiber primitives used across the procedural 3D scene.

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import '@react-three/fiber';
import type { Pt } from '../../types';

export type Vec3 = [number, number, number];

interface BoxProps {
  position: Vec3;
  size: Vec3;
  color: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  emissive?: string;
  emissiveIntensity?: number;
  rotation?: Vec3;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export function Box({
  position,
  size,
  color,
  roughness = 0.85,
  metalness = 0,
  opacity,
  emissive,
  emissiveIntensity = 0,
  rotation,
  castShadow = true,
  receiveShadow = true,
}: BoxProps) {
  const transparent = opacity !== undefined && opacity < 1;
  return (
    <mesh position={position} rotation={rotation} castShadow={castShadow} receiveShadow={receiveShadow}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        metalness={metalness}
        transparent={transparent}
        opacity={opacity ?? 1}
        emissive={emissive ?? '#000000'}
        emissiveIntensity={emissiveIntensity}
        depthWrite={!transparent || (opacity ?? 1) > 0.6}
      />
    </mesh>
  );
}

interface CylProps {
  position: Vec3;
  radiusTop: number;
  radiusBottom?: number;
  height: number;
  segments?: number;
  color: string;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  rotation?: Vec3;
  castShadow?: boolean;
  receiveShadow?: boolean;
  scale?: Vec3;
}

export function Cyl({
  position,
  radiusTop,
  radiusBottom,
  height,
  segments = 18,
  color,
  roughness = 0.8,
  metalness = 0,
  emissive,
  emissiveIntensity = 0,
  rotation,
  castShadow = true,
  receiveShadow = true,
  scale,
}: CylProps) {
  return (
    <mesh position={position} rotation={rotation} scale={scale} castShadow={castShadow} receiveShadow={receiveShadow}>
      <cylinderGeometry args={[radiusTop, radiusBottom ?? radiusTop, height, segments]} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} emissive={emissive ?? '#000000'} emissiveIntensity={emissiveIntensity} />
    </mesh>
  );
}

interface SphereProps {
  position: Vec3;
  radius: number;
  color: string;
  roughness?: number;
  scale?: Vec3;
  detail?: number;
  emissive?: string;
  emissiveIntensity?: number;
  castShadow?: boolean;
}

export function Ball({
  position,
  radius,
  color,
  roughness = 0.9,
  scale,
  detail = 1,
  emissive,
  emissiveIntensity = 0,
  castShadow = true,
}: SphereProps) {
  return (
    <mesh position={position} scale={scale} castShadow={castShadow}>
      <icosahedronGeometry args={[radius, detail]} />
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        emissive={emissive ?? '#000000'}
        emissiveIntensity={emissiveIntensity}
        flatShading={detail === 0}
      />
    </mesh>
  );
}

// Mix two hex colors (t=0 → a, t=1 → b).
export function mixHex(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  ca.lerp(cb, Math.max(0, Math.min(1, t)));
  return `#${ca.getHexString()}`;
}

// Build an XZ-plane shape from plan points (plan y maps to world +z).
export function makeShapeGeometry(points: Pt[]): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  points.forEach((p, i) => {
    const x = p.x;
    const y = -p.y;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

export function ShapePlane({
  points,
  color,
  y = 0,
  opacity = 1,
  roughness = 0.96,
  metalness = 0,
  outline,
  outlineColor = '#f6a94a',
  outlineOpacity = 0.75,
  emissive,
  emissiveIntensity = 0,
}: {
  points: Pt[];
  color: string;
  y?: number;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  outline?: boolean;
  outlineColor?: string;
  outlineOpacity?: number;
  emissive?: string;
  emissiveIntensity?: number;
}) {
  const geom = useMemo(() => makeShapeGeometry(points), [points]);
  const edges = useMemo(() => (outline ? new THREE.EdgesGeometry(geom, 20) : null), [geom, outline]);
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => edges?.dispose(), [edges]);
  return (
    <>
      <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow>
        <meshStandardMaterial
          color={color}
          roughness={roughness}
          metalness={metalness}
          transparent={opacity < 1}
          opacity={opacity}
          emissive={emissive ?? '#000000'}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
      {edges && (
        <lineSegments geometry={edges} rotation={[-Math.PI / 2, 0, 0]} position={[0, y + 0.03, 0]}>
          <lineBasicMaterial color={outlineColor} transparent opacity={outlineOpacity} />
        </lineSegments>
      )}
    </>
  );
}

// Flat triangular face in 3D (used for gable ends).
export function TriFace({ points, color, doubleSide = true }: { points: [Vec3, Vec3, Vec3]; color: string; doubleSide?: boolean }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...points[0], ...points[1], ...points[2]], 3));
    g.computeVertexNormals();
    return g;
  }, [points]);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <mesh geometry={geom} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={0.9} side={doubleSide ? THREE.DoubleSide : THREE.FrontSide} />
    </mesh>
  );
}

// Low-poly car. Local frame: length along Z, width along X, wheels resting on y=0.
export function CarModel({
  position,
  rotationY = 0,
  scale = 1,
  color = '#b0413e',
}: {
  position: Vec3;
  rotationY?: number;
  scale?: number;
  color?: string;
}) {
  const wheelPositions: Vec3[] = [
    [-0.78, 0.3, 1.2],
    [0.78, 0.3, 1.2],
    [-0.78, 0.3, -1.2],
    [0.78, 0.3, -1.2],
  ];
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      <Box position={[0, 0.48, 0]} size={[1.72, 0.48, 3.9]} color={color} roughness={0.42} metalness={0.35} />
      <Box position={[0, 0.86, -0.18]} size={[1.5, 0.42, 1.95]} color="#222b34" roughness={0.25} metalness={0.5} />
      <Box position={[0, 1.08, -0.18]} size={[1.42, 0.05, 1.6]} color={color} roughness={0.4} metalness={0.35} />
      <Box position={[0, 0.52, 1.97]} size={[1.4, 0.14, 0.05]} color="#ffe9b8" emissive="#ffe9b8" emissiveIntensity={0.35} castShadow={false} />
      <Box position={[0, 0.54, -1.97]} size={[1.4, 0.12, 0.05]} color="#d94b4b" emissive="#d94b4b" emissiveIntensity={0.3} castShadow={false} />
      {wheelPositions.map((p, i) => (
        <Cyl key={i} position={p} radiusTop={0.31} radiusBottom={0.31} height={0.24} segments={14} color="#14171b" rotation={[0, 0, Math.PI / 2]} roughness={0.9} />
      ))}
    </group>
  );
}

// Rounded-rect text label rendered as a sprite (no external fonts fetched).
export function LabelSprite({ text, position, height = 0.44, accent = '#f6a94a' }: { text: string; position: Vec3; height?: number; accent?: string }) {
  const made = useMemo(() => {
    const canvas = document.createElement('canvas');
    const probe = canvas.getContext('2d');
    if (!probe) return null;
    const font = '600 46px Inter, -apple-system, "Segoe UI", sans-serif';
    probe.font = font;
    const pad = 30;
    const w = Math.max(120, Math.ceil(probe.measureText(text).width) + pad * 2);
    const h = 96;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const r = 22;
    const rr = (x: number, y: number, rw: number, rh: number, rad: number) => {
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + rw, y, x + rw, y + rh, rad);
      ctx.arcTo(x + rw, y + rh, x, y + rh, rad);
      ctx.arcTo(x, y + rh, x, y, rad);
      ctx.arcTo(x, y, x + rw, y, rad);
      ctx.closePath();
    };
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(9, 15, 22, 0.88)';
    rr(3, 3, w - 6, h - 6, r);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 4;
    rr(3, 3, w - 6, h - 6, r);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f7fd';
    ctx.fillText(text, pad, h / 2 + 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return { texture, aspect: w / h };
  }, [text, accent]);

  useEffect(() => () => made?.texture.dispose(), [made]);

  if (!made) return null;
  return (
    <sprite position={position} scale={[height * made.aspect, height, 1]} renderOrder={20}>
      <spriteMaterial map={made.texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}
