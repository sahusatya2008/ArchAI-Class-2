// Freely placed scene objects (furniture, decor, outdoor assets).
// Outdoor assets live on the ground; indoor assets sit on the floor slab of
// their chosen storey and are visible in cutaway mode.
//
// Objects can be clicked to edit and dragged across the horizontal plane
// directly in the 3D viewport (OrbitControls is temporarily suspended).

import { useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import type { SceneObject } from '../../types';
import { useStudio } from '../../store/studio';
import { SLAB_T } from './facade';
import { Box } from './primitives';
import { AssetModel } from './AssetModel';

interface SceneObjectsProps {
  objects: SceneObject[];
  origin: { cx: number; cy: number };
  /** Base elevation of each storey (index = floor index). */
  baseYs: number[];
  selectedId: string | null;
  night: boolean;
  /** Highest indoor floor to show. `null` = outdoor objects only. */
  maxFloor: number | null;
  onSelect: (id: string) => void;
}

function SelectionFrame({ w, d, h }: { w: number; d: number; h: number }) {
  const c = '#ffb347';
  const t = 0.055;
  const pad = 0.07;
  const W = w + pad * 2;
  const D = d + pad * 2;
  const y = 0.035;
  const postH = Math.min(1.6, Math.max(0.28, h + 0.14));
  return (
    <group>
      <Box position={[0, y, -D / 2]} size={[W, 0.035, t]} color={c} emissive={c} emissiveIntensity={0.85} castShadow={false} />
      <Box position={[0, y, D / 2]} size={[W, 0.035, t]} color={c} emissive={c} emissiveIntensity={0.85} castShadow={false} />
      <Box position={[-W / 2, y, 0]} size={[t, 0.035, D]} color={c} emissive={c} emissiveIntensity={0.85} castShadow={false} />
      <Box position={[W / 2, y, 0]} size={[t, 0.035, D]} color={c} emissive={c} emissiveIntensity={0.85} castShadow={false} />
      {[
        [-W / 2, -D / 2],
        [W / 2, -D / 2],
        [-W / 2, D / 2],
        [W / 2, D / 2],
      ].map(([px, pz], i) => (
        <Box key={i} position={[px, postH / 2, pz]} size={[t * 0.9, postH, t * 0.9]} color={c} emissive={c} emissiveIntensity={0.7} castShadow={false} />
      ))}
    </group>
  );
}

export function SceneObjects({
  objects,
  origin,
  baseYs,
  selectedId,
  night,
  maxFloor,
  onSelect,
}: SceneObjectsProps) {
  const { camera, gl, controls } = useThree();
  const updateObject = useStudio((s) => s.updateObject);
  const beginGesture = useStudio((s) => s.beginGesture);
  const endGesture = useStudio((s) => s.endGesture);

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const dragPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);

  const projectToPlane = useCallback(
    (clientX: number, clientY: number, planeY: number): THREE.Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return null;
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
      dragPlane.constant = -planeY;
      return raycaster.ray.intersectPlane(dragPlane, hitPoint) ? hitPoint : null;
    },
    [camera, dragPlane, gl, hitPoint, raycaster],
  );

  const startDrag = useCallback(
    (e: ThreeEvent<PointerEvent>, o: SceneObject, baseY: number) => {
      if (e.nativeEvent.button !== 0) return;
      e.stopPropagation();
      onSelect(o.id);
      const hit = projectToPlane(e.nativeEvent.clientX, e.nativeEvent.clientY, baseY);
      if (!hit) return;
      const ctrl = controls as unknown as { enabled?: boolean } | null;
      if (ctrl) ctrl.enabled = false;
      beginGesture();
      const cxWorld = o.x + o.width / 2 - origin.cx;
      const czWorld = o.y + o.depth / 2 - origin.cy;
      const drag = {
        id: o.id,
        width: o.width,
        depth: o.depth,
        offsetX: hit.x - cxWorld,
        offsetZ: hit.z - czWorld,
        planeY: baseY,
      };
      const onMove = (ev: PointerEvent) => {
        const p = projectToPlane(ev.clientX, ev.clientY, drag.planeY);
        if (!p) return;
        updateObject(
          drag.id,
          {
            x: p.x - drag.offsetX + origin.cx - drag.width / 2,
            y: p.z - drag.offsetZ + origin.cy - drag.depth / 2,
          },
          { history: false },
        );
      };
      const finish = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        if (ctrl) ctrl.enabled = true;
        endGesture();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [beginGesture, controls, endGesture, onSelect, origin.cx, origin.cy, projectToPlane, updateObject],
  );

  const visible = objects.filter(
    (o) => o.floor === null || (maxFloor !== null && o.floor <= maxFloor),
  );

  return (
    <group>
      {visible.map((o) => {
        const floor = o.floor;
        const baseY = floor === null ? 0 : (baseYs[floor] ?? 0) + SLAB_T;
        const selected = selectedId === o.id;
        const hitH = Math.max(0.14, o.height);
        return (
          <group
            key={o.id}
            position={[o.x + o.width / 2 - origin.cx, baseY + 0.014, o.y + o.depth / 2 - origin.cy]}
            rotation={[0, -(o.rotation * Math.PI) / 180, 0]}
          >
            <AssetModel
              kind={o.asset}
              width={o.width}
              depth={o.depth}
              height={o.height}
              color={o.color}
              night={night}
            />
            {selected && <SelectionFrame w={o.width} d={o.depth} h={o.height} />}
            {/* invisible hit volume — click to edit, drag to move */}
            <mesh
              position={[0, hitH / 2, 0]}
              onPointerDown={(e) => startDrag(e, o, baseY)}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'grab';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <boxGeometry args={[Math.max(0.16, o.width), hitH, Math.max(0.16, o.depth)]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
