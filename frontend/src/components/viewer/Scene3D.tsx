// Live 3D viewport: physically-plausible sun, sky, orbit camera, memoised site
// and building meshes, plus the overlay timeline/camera controls.
// Works both full-size (Studio mode) and compact (Simulate mode).

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Sky } from '@react-three/drei';
import type { SunVector } from '../../lib/solar';
import { azimuthLabel, monthToDay, MONTH_NAMES, sunVector } from '../../lib/solar';
import { bbox, fmtHours, fmtM2 } from '../../lib/format';
import { QUALITY_LABELS, STYLES } from '../../data/catalog';
import { ASSET_CATALOG } from '../../data/assets';
import { useStudio } from '../../store/studio';
import { hasDragPayload, readDragPayload } from '../../lib/dnd';
import { Icon } from '../../ui/Icon';
import { Site3D } from './site';
import { Building3D } from './building';
import { SceneObjects } from './objects';
import HouseChooser from '../interior/HouseChooser';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const CAM_PRESETS: { id: string; label: string }[] = [
  { id: 'hero', label: 'Hero' },
  { id: 'front', label: 'Street' },
  { id: 'top', label: 'Top' },
  { id: 'rear', label: 'Rear' },
];

// ---------------------------------------------------------------------------
// Sun light (shadow camera configured imperatively to stay type-safe)
// ---------------------------------------------------------------------------

function SunLight({ sun, day, extent, shadows }: { sun: SunVector; day: number; extent: number; shadows: boolean }) {
  const ref = useRef<THREE.DirectionalLight>(null);

  useLayoutEffect(() => {
    const l = ref.current;
    if (!l) return;
    l.shadow.mapSize.set(2048, 2048);
    const cam = l.shadow.camera;
    cam.left = -extent * 1.25;
    cam.right = extent * 1.25;
    cam.top = extent * 1.25;
    cam.bottom = -extent * 1.25;
    cam.near = 1;
    cam.far = 320;
    cam.updateProjectionMatrix();
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.03;
  }, [extent]);

  const up = Math.max(sun.up, 0.08);
  return (
    <directionalLight
      ref={ref}
      castShadow={shadows && sun.up > -0.04}
      position={[sun.east * 80, up * 80, sun.south * 80]}
      intensity={0.08 + day * (1.2 + 1.8 * Math.max(sun.up, 0))}
      color={sun.up < 0.35 ? '#ffc584' : '#fff6e8'}
    />
  );
}

// ---------------------------------------------------------------------------
// Orbit camera rig
// ---------------------------------------------------------------------------

const POS_FNS: Record<string, (e: number) => [number, number, number]> = {
  hero: (e) => [e * 1.02, e * 0.52, e * 1.22],
  front: (e) => [0.01, e * 0.42, e * 1.45],
  top: (e) => [0.01, e * 1.85, 0.02],
  rear: (e) => [-e * 0.85, e * 0.62, -e * 1.15],
};

function CameraRig({ preset, nonce, autoRotate, extent }: { preset: string; nonce: number; autoRotate: boolean; extent: number }) {
  const controls = useRef<any>(null);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const fn = POS_FNS[preset] ?? POS_FNS.hero;
    const p = fn(extent);
    camera.position.set(p[0], p[1], p[2]);
    if (controls.current) {
      controls.current.target.set(0, 2.0, 0);
      controls.current.update();
    }
  }, [preset, nonce, extent, camera]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      autoRotate={autoRotate}
      autoRotateSpeed={0.9}
      maxPolarAngle={Math.PI / 2 - 0.03}
      minPolarAngle={0.02}
      minDistance={Math.max(4, extent * 0.25)}
      maxDistance={extent * 3.2}
    />
  );
}

// Advances the local clock while the day/night toggle is active.
function SunAnimator() {
  const dayNight = useStudio((s) => s.ui.dayNight);
  const acc = useRef(0);
  useFrame((_, delta) => {
    if (!dayNight) {
      acc.current = 0;
      return;
    }
    acc.current += Math.min(delta, 0.1);
    if (acc.current >= 0.085) {
      const step = acc.current * 0.9;
      acc.current = 0;
      const next = (useStudio.getState().ui.time + step) % 24;
      useStudio.getState().setUI({ time: next });
    }
  });
  return null;
}

// ---------------------------------------------------------------------------
// Scene contents (inside Canvas)
// ---------------------------------------------------------------------------

function SceneContent() {
  const state = useStudio((s) => s.state);
  const ui = useStudio((s) => s.ui);
  const selection = useStudio((s) => s.selection);
  const activeFloor = useStudio((s) => s.activeFloor);
  const select = useStudio((s) => s.select);
  const setUI = useStudio((s) => s.setUI);

  const { land, design } = state;

  const extent = useMemo(() => {
    const b = bbox(land.points);
    return Math.max(14, Math.max(b.x1 - b.x0, b.y1 - b.y0));
  }, [land.points]);
  const origin = useMemo(() => {
    const b = bbox(land.points);
    return { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 };
  }, [land.points]);
  const baseYs = useMemo(() => {
    let acc = 0;
    return design.floors.map((f) => {
      const y = acc;
      acc += f.height;
      return y;
    });
  }, [design.floors]);

  const sun = useMemo(
    () => sunVector(land.latitude, monthToDay(ui.month), ui.time),
    [land.latitude, ui.month, ui.time],
  );
  const day = smoothstep(0, 0.22, sun.up);
  const night = day < 0.18;

  // Horizon haze that blends the terrain edge into the sky at any time of day.
  const fogColor = useMemo(() => {
    const c = new THREE.Color('#0b1320');
    c.lerp(new THREE.Color('#d99a66'), smoothstep(0.02, 0.35, day));
    c.lerp(new THREE.Color('#c6d9ec'), smoothstep(0.35, 0.85, day));
    return `#${c.getHexString()}`;
  }, [day]);

  const onSelectFeature = useCallback((id: string) => select({ kind: 'feature', id }), [select]);
  const onSelectRoom = useCallback((id: string, floor: number) => select({ kind: 'room', id, floor }), [select]);
  const onSelectObject = useCallback((id: string) => select({ kind: 'object', id }), [select]);
  const onSelectBuilding = useCallback(() => {
    select({ kind: 'building' });
    setUI({ houseChooser: true });
  }, [select, setUI]);
  const selectedRoom = useMemo(
    () => (selection?.kind === 'room' ? { id: selection.id, floor: selection.floor } : null),
    [selection],
  );
  const selectedFeatureId = selection?.kind === 'feature' ? selection.id : null;
  const selectedObjectId = selection?.kind === 'object' ? selection.id : null;
  const selectedBuilding = selection?.kind === 'building';

  const sunDist = extent * 1.9;

  return (
    <>
      <fog attach="fog" args={[fogColor, extent * 1.5, extent * 7.5]} />
      <Sky
        distance={800}
        sunPosition={[sun.east, Math.max(sun.up, -0.08), sun.south]}
        turbidity={day > 0.5 ? 2.4 : 6}
        rayleigh={day > 0.5 ? 2.6 : 3.2}
        mieCoefficient={0.006}
        mieDirectionalG={0.82}
      />
      <hemisphereLight color="#bcd6ff" groundColor="#3a3228" intensity={0.35 + day * 0.75} />
      <ambientLight color="#cfe0ff" intensity={0.12 + day * 0.12 + (ui.cutaway ? 0.35 : 0)} />
      <SunLight sun={sun} day={day} extent={extent} shadows={ui.shadows} />
      <directionalLight
        position={[-sun.east * 40, 30 + day * 20, -sun.south * 40]}
        intensity={0.12 + day * 0.28}
        color="#9db8e8"
      />

      {/* visible sun disc */}
      {sun.up > 0.02 && (
        <mesh position={[sun.east * sunDist, sun.up * sunDist, sun.south * sunDist]}>
          <sphereGeometry args={[Math.max(0.55, extent * 0.032), 20, 20]} />
          <meshBasicMaterial color={sun.up > 0.3 ? '#fff3c4' : '#ffb056'} toneMapped={false} />
        </mesh>
      )}

      <Site3D land={land} features={design.features} selectedFeatureId={selectedFeatureId} onSelectFeature={onSelectFeature} />
      <Building3D
        state={state}
        cutaway={ui.cutaway}
        activeFloor={activeFloor}
        selectedRoom={selectedRoom}
        selectedBuilding={selectedBuilding}
        night={night}
        showLabels={ui.labels}
        onSelectRoom={onSelectRoom}
        onSelectBuilding={onSelectBuilding}
      />
      <SceneObjects
        objects={design.objects}
        origin={origin}
        baseYs={baseYs}
        selectedId={selectedObjectId}
        night={night}
        maxFloor={ui.cutaway ? activeFloor : null}
        onSelect={onSelectObject}
      />

      <CameraRig preset={ui.cameraPreset} nonce={ui.cameraNonce} autoRotate={ui.autoRotate} extent={extent} />
      <SunAnimator />
    </>
  );
}

// ---------------------------------------------------------------------------
// Scene shell with overlay controls
// ---------------------------------------------------------------------------

function Scene3DImpl({ compact = false }: { compact?: boolean }) {
  const state = useStudio((s) => s.state);
  const ui = useStudio((s) => s.ui);
  const activeFloor = useStudio((s) => s.activeFloor);
  const planBusy = useStudio((s) => s.planBusy);
  const setUI = useStudio((s) => s.setUI);
  const setActiveFloor = useStudio((s) => s.setActiveFloor);
  const select = useStudio((s) => s.select);
  const applyTemplate = useStudio((s) => s.applyTemplate);
  const addRoom = useStudio((s) => s.addRoom);
  const addFeature = useStudio((s) => s.addFeature);
  const addObject = useStudio((s) => s.addObject);
  const [dropOver, setDropOver] = useState(false);
  const viewRef = useRef<{ camera: THREE.Camera; gl: THREE.WebGLRenderer } | null>(null);

  const onDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    if (compact || !hasDragPayload(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dropOver) setDropOver(true);
  };

  const onDragLeave = (e: ReactDragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDropOver(false);
  };

  const onDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    if (compact) return;
    e.preventDefault();
    setDropOver(false);
    const payload = readDragPayload(e);
    if (!payload) return;
    if (payload.kind === 'template') void applyTemplate(payload.id);
    else if (payload.kind === 'room') addRoom(payload.type);
    else if (payload.kind === 'feature') addFeature(payload.type);
    else if (payload.kind === 'asset') {
      const spec = ASSET_CATALOG[payload.asset];
      if (!spec) return;
      const floor = spec.indoor ? activeFloor : null;
      let x: number | undefined;
      let y: number | undefined;
      const view = viewRef.current;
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
            const b = bbox(state.land.points);
            x = pt.x + (b.x0 + b.x1) / 2 - spec.w / 2;
            y = pt.z + (b.y0 + b.y1) / 2 - spec.d / 2;
          }
        }
      }
      addObject(payload.asset, x, y, { floor });
    }
  };

  const { land, design } = state;
  const sun = useMemo(
    () => sunVector(land.latitude, monthToDay(ui.month), ui.time),
    [land.latitude, ui.month, ui.time],
  );
  const styleLabel = STYLES[design.style]?.label ?? design.style;
  const qualityLabel = QUALITY_LABELS[design.quality] ?? design.quality;
  const builtArea = useMemo(
    () => design.floors.reduce((sum, f) => sum + f.rooms.reduce((a, r) => a + r.width * r.height, 0), 0),
    [design.floors],
  );

  const cyclePreset = (id: string) => setUI({ cameraPreset: id, cameraNonce: ui.cameraNonce + 1 });

  return (
    <div
      className={`scene-wrap${dropOver ? ' drop-active' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ fov: 42, near: 0.1, far: 2500, position: [20, 16, 24] }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
          viewRef.current = { camera, gl };
        }}
        onPointerMissed={() => select(null)}
      >
        <SceneContent />
      </Canvas>

      {!compact && (
        <>
          <div className="scene-overlay scene-top-left">
            <div className="scene-title-chip">
              <Icon name="building" size={15} />
              <div>
                <div className="name">{design.name}</div>
                <div className="sub">
                  {styleLabel} · {qualityLabel} · {design.floors.length} floor{design.floors.length > 1 ? 's' : ''} ·{' '}
                  {fmtM2(builtArea)}
                </div>
              </div>
            </div>
            {ui.cutaway && (
              <div className="scene-toolgroup">
                {design.floors.map((f) => (
                  <button
                    key={f.level}
                    className={`seg-btn${activeFloor === f.level ? ' active amber' : ''}`}
                    onClick={() => setActiveFloor(f.level)}
                    title={f.name}
                  >
                    {f.level === 0 ? 'Ground' : `Level ${f.level}`}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="scene-overlay scene-top-right">
            <div className="scene-toolgroup">
              {CAM_PRESETS.map((p) => (
                <button
                  key={p.id}
                  className={`seg-btn${ui.cameraPreset === p.id ? ' active' : ''}`}
                  onClick={() => cyclePreset(p.id)}
                  title={`${p.label} view`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="scene-toolgroup">
              <button
                className={`icon-btn${ui.autoRotate ? ' active' : ''}`}
                onClick={() => setUI({ autoRotate: !ui.autoRotate })}
                title="Orbit auto-rotate"
              >
                <Icon name="orbit" size={15} />
              </button>
              <button
                className={`icon-btn${ui.cutaway ? ' active' : ''}`}
                onClick={() => setUI({ cutaway: !ui.cutaway })}
                title="Cutaway view (show interior)"
              >
                <Icon name="layers" size={15} />
              </button>
              <button
                className={`icon-btn${ui.labels ? ' active' : ''}`}
                onClick={() => setUI({ labels: !ui.labels })}
                title="Room labels"
              >
                <Icon name={ui.labels ? 'eye' : 'eyeOff'} size={15} />
              </button>
              <button
                className={`icon-btn${ui.shadows ? ' active' : ''}`}
                onClick={() => setUI({ shadows: !ui.shadows })}
                title="Sun shadows"
              >
                <Icon name="sun" size={15} />
              </button>
            </div>
          </div>

          <div className="scene-overlay scene-bottom">
            <button
              className={`icon-btn${ui.dayNight ? ' active' : ''}`}
              onClick={() => setUI({ dayNight: !ui.dayNight })}
              title={ui.dayNight ? 'Pause sun animation' : 'Animate the sun across the day'}
            >
              <Icon name={ui.dayNight ? 'pause' : 'play'} size={15} />
            </button>
            <div className="sun-label">
              <span className="t">{fmtHours(ui.time)}</span>
              <span className="s">
                {sun.up > -0.02 ? `${azimuthLabel(sun.azimuth)} · alt ${Math.round(sun.altitude)}°` : 'Sun below horizon'}
              </span>
            </div>
            <label className="scene-slider">
              <span className="field-label">Time of day</span>
              <input
                className="range cyan"
                type="range"
                min={0}
                max={24}
                step={0.05}
                value={ui.time}
                onChange={(e) => setUI({ time: Number(e.target.value), dayNight: false })}
              />
            </label>
            <label className="scene-slider">
              <span className="field-label">Month · {MONTH_NAMES[Math.max(0, Math.min(11, ui.month - 1))]}</span>
              <input
                className="range cyan"
                type="range"
                min={1}
                max={12}
                step={1}
                value={ui.month}
                onChange={(e) => setUI({ month: Number(e.target.value) })}
              />
            </label>
          </div>
        </>
      )}

      {compact && (
        <div className="scene-compact-hint">
          <Icon name="orbit" size={12} /> Drag to orbit · scroll to zoom
        </div>
      )}

      {dropOver && (
        <div className="scene-drop-veil">
          <div className="scene-drop-pill">
            <Icon name="sparkles" size={16} /> Drop to place in your design
          </div>
        </div>
      )}

      {planBusy && (
        <div className="scene-loader">
          <Icon name="loader" size={26} className="spin" />
          <span>Generating design…</span>
        </div>
      )}

      {!compact && <HouseChooser />}
    </div>
  );
}

export const Scene3D = memo(Scene3DImpl);
