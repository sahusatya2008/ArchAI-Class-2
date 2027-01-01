// Detailed procedural 3D boy / girl avatars for the Interior 3D walkthrough.
//
// The model faces +Z, feet rest at y = 0 and the boy is ~1.72 m tall (the girl
// ~1.62 m). WalkControls moves the root group and rotates it so the body and
// face follow the camera's forward direction. This component animates hips,
// knees, shoulders, elbows, the head and (for the girl) the ponytail from the
// shared animation state: walk phase, movement blend and jump blend.

import { useRef } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { AvatarKind } from '../../types';

export interface AvatarAnimState {
  phase: number;
  moveBlend: number;
  airborne: number;
}

const SKIN = '#f0c19a';
const SKIN_SHADE = '#dfa77e';
const BROW = '#2a211c';
const LASH = '#241c18';

interface AvatarPalette {
  top: string;
  topDark: string;
  topLight: string;
  sleeves: string;
  cuffs: string;
  collar: string;
  pants: string;
  pantsShade: string;
  shoes: string;
  sole: string;
  laces: string;
  hair: string;
  hairShade: string;
  hairLight: string;
  accent: string;
  lips: string;
  iris: string;
  skirt?: string;
  skirtShade?: string;
  height: number;
}

const PALETTES: Record<AvatarKind, AvatarPalette> = {
  boy: {
    top: '#2f8fd0',
    topDark: '#226fa6',
    topLight: '#58b0e6',
    sleeves: '#2a84c1',
    cuffs: '#1f6498',
    collar: '#f2f6fa',
    pants: '#2d3d55',
    pantsShade: '#223047',
    shoes: '#f4f6f8',
    sole: '#b8c3cf',
    laces: '#5f7fa8',
    hair: '#2d241e',
    hairShade: '#1f1814',
    hairLight: '#4b3a2f',
    accent: '#ffd166',
    lips: '#b86a63',
    iris: '#4a2f1d',
    height: 1.72,
  },
  girl: {
    top: '#ee6f9a',
    topDark: '#cf517d',
    topLight: '#ff9cbe',
    sleeves: '#ec6b97',
    cuffs: '#c94c78',
    collar: '#fff3f8',
    pants: '#35435f',
    pantsShade: '#29344c',
    shoes: '#fbf3f7',
    sole: '#d7bfcd',
    laces: '#e57fa4',
    hair: '#5c3524',
    hairShade: '#44251a',
    hairLight: '#8a563c',
    accent: '#ffd166',
    lips: '#c9566f',
    iris: '#3f2a1a',
    skirt: '#6a59cf',
    skirtShade: '#5443ad',
    height: 1.62,
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function AvatarModel({
  kind,
  groupRef,
  animRef,
}: {
  kind: AvatarKind;
  groupRef: RefObject<THREE.Group>;
  animRef: MutableRefObject<AvatarAnimState>;
}) {
  const pal = PALETTES[kind];
  const isGirl = kind === 'girl';
  const bodyRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const elbowL = useRef<THREE.Group>(null);
  const elbowR = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const kneeL = useRef<THREE.Group>(null);
  const kneeR = useRef<THREE.Group>(null);
  const ponyRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const a = animRef.current;
    const t = state.clock.elapsedTime;
    const blend = clamp01(a.moveBlend);
    const air = clamp01(a.airborne);
    const swing = Math.sin(a.phase) * 0.62 * blend;
    const stride = Math.abs(Math.sin(a.phase)) * blend;
    const breath = Math.sin(t * 1.65) * (1 - blend);

    if (bodyRef.current) {
      const bob = stride * 0.035 + breath * 0.004;
      bodyRef.current.position.y = lerp(0, 0.035, air) + bob;
      bodyRef.current.rotation.y = Math.sin(a.phase) * 0.06 * blend;
      bodyRef.current.rotation.x = lerp(0.015 * blend, -0.075, air);
      bodyRef.current.rotation.z = Math.sin(a.phase) * 0.018 * blend;
    }
    if (torsoRef.current) {
      torsoRef.current.scale.y = 1 + breath * 0.012;
      torsoRef.current.rotation.y = -Math.sin(a.phase) * 0.1 * blend;
      torsoRef.current.rotation.z = -Math.sin(a.phase) * 0.025 * blend;
    }
    if (headRef.current) {
      headRef.current.rotation.x = lerp(breath * 0.025, -0.13, air) + Math.sin(a.phase * 2) * 0.02 * blend;
      headRef.current.rotation.y = Math.sin(a.phase) * 0.09 * blend + Math.sin(t * 0.55) * 0.05 * (1 - blend);
      headRef.current.rotation.z = Math.sin(t * 0.8) * 0.02 * (1 - blend);
    }

    // hips + knees (thigh rotation positive swings the leg backward; bend the
    // knee as the leg recovers forward so the stride reads as a real walk).
    if (legL.current && legR.current) {
      legL.current.rotation.x = lerp(swing, 0.52, air);
      legR.current.rotation.x = lerp(-swing, -0.3, air);
      legL.current.rotation.z = lerp(0.02, 0.12, air);
      legR.current.rotation.z = lerp(-0.02, -0.12, air);
    }
    if (kneeL.current && kneeR.current) {
      const bendL = Math.max(0, -swing) * 1.05 + 0.05 * blend;
      const bendR = Math.max(0, swing) * 1.05 + 0.05 * blend;
      kneeL.current.rotation.x = lerp(bendL, 1.05, air);
      kneeR.current.rotation.x = lerp(bendR, 0.72, air);
    }

    // arms swing opposite to the legs, with a natural elbow bend.
    if (armL.current && armR.current) {
      const idle = breath * 0.025;
      const armSwingL = -swing * 0.82 + idle;
      const armSwingR = swing * 0.82 - idle;
      armL.current.rotation.x = lerp(armSwingL, -2.05, air);
      armR.current.rotation.x = lerp(armSwingR, -2.05, air);
      armL.current.rotation.z = lerp(-0.09, -0.42, air);
      armR.current.rotation.z = lerp(0.09, 0.42, air);
      if (elbowL.current && elbowR.current) {
        elbowL.current.rotation.x = lerp(-(0.16 + 0.38 * blend + Math.max(0, -swing) * 0.55), -0.35, air);
        elbowR.current.rotation.x = lerp(-(0.16 + 0.38 * blend + Math.max(0, swing) * 0.55), -0.35, air);
      }
    }

    if (ponyRef.current) {
      ponyRef.current.rotation.x = 0.16 + Math.sin(a.phase * 2) * 0.2 * blend + air * 0.55 + breath * 0.03;
      ponyRef.current.rotation.z = Math.sin(a.phase) * 0.12 * blend;
    }
  });

  const scale = pal.height / 1.72;

  return (
    <group ref={groupRef}>
      <group ref={bodyRef} scale={[scale, scale, scale]}>
        {/* ------------------------------------------------------- pelvis */}
        <mesh position={[0, 0.93, 0]} castShadow>
          <sphereGeometry args={[0.168, 16, 12]} />
          <meshStandardMaterial color={pal.pants} roughness={0.86} />
        </mesh>

        {/* -------------------------------------------------------- torso */}
        <group ref={torsoRef} position={[0, 0, 0]}>
          {/* chest / jacket */}
          <mesh position={[0, 1.235, 0]} scale={[1, 1, 0.82]} castShadow>
            <capsuleGeometry args={[0.17, 0.27, 6, 16]} />
            <meshStandardMaterial color={pal.top} roughness={0.74} />
          </mesh>
          {/* shoulder yoke for a natural silhouette */}
          <mesh position={[0, 1.385, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <capsuleGeometry args={[0.068, 0.31, 4, 12]} />
            <meshStandardMaterial color={pal.top} roughness={0.74} />
          </mesh>
          {/* ribbed hem */}
          <mesh position={[0, 0.985, 0]} scale={[1, 1, 0.84]} castShadow>
            <cylinderGeometry args={[0.174, 0.182, 0.085, 18]} />
            <meshStandardMaterial color={pal.topDark} roughness={0.82} />
          </mesh>

          {/* shirt front + buttons / zipper */}
          <mesh position={[0, 1.26, 0.132]} rotation={[-0.05, 0, 0]}>
            <planeGeometry args={[0.085, 0.44]} />
            <meshStandardMaterial color={isGirl ? pal.collar : '#eef5fb'} roughness={0.7} side={THREE.DoubleSide} />
          </mesh>
          {[1.11, 1.21, 1.31, 1.41].map((y) => (
            <mesh key={y} position={[0, y, 0.143]}>
              <sphereGeometry args={[0.011, 8, 6]} />
              <meshStandardMaterial color={isGirl ? pal.topDark : '#2a5f8e'} roughness={0.4} metalness={0.25} />
            </mesh>
          ))}

          {/* collar */}
          {isGirl ? (
            <>
              <mesh position={[-0.052, 1.445, 0.085]} rotation={[0.35, 0.25, 0.35]} castShadow>
                <sphereGeometry args={[0.062, 12, 10]} />
                <meshStandardMaterial color={pal.collar} roughness={0.72} />
              </mesh>
              <mesh position={[0.052, 1.445, 0.085]} rotation={[0.35, -0.25, -0.35]} castShadow>
                <sphereGeometry args={[0.062, 12, 10]} />
                <meshStandardMaterial color={pal.collar} roughness={0.72} />
              </mesh>
              {/* bow at the collar */}
              <group position={[0, 1.4, 0.148]}>
                <mesh position={[-0.032, 0, 0]} rotation={[0, 0, 0.5]} scale={[1, 0.62, 0.35]}>
                  <sphereGeometry args={[0.036, 10, 8]} />
                  <meshStandardMaterial color={pal.topDark} roughness={0.6} />
                </mesh>
                <mesh position={[0.032, 0, 0]} rotation={[0, 0, -0.5]} scale={[1, 0.62, 0.35]}>
                  <sphereGeometry args={[0.036, 10, 8]} />
                  <meshStandardMaterial color={pal.topDark} roughness={0.6} />
                </mesh>
                <mesh>
                  <sphereGeometry args={[0.016, 10, 8]} />
                  <meshStandardMaterial color={pal.topLight} roughness={0.5} />
                </mesh>
              </group>
            </>
          ) : (
            <>
              {/* hood behind the neck + drawstrings + kangaroo pocket */}
              <mesh position={[0, 1.42, -0.105]} castShadow>
                <sphereGeometry args={[0.135, 14, 10]} />
                <meshStandardMaterial color={pal.topDark} roughness={0.82} />
              </mesh>
              {[-0.045, 0.045].map((x) => (
                <mesh key={x} position={[x, 1.34, 0.144]} rotation={[0.06, 0, x > 0 ? -0.06 : 0.06]}>
                  <capsuleGeometry args={[0.008, 0.15, 3, 6]} />
                  <meshStandardMaterial color={pal.collar} roughness={0.6} />
                </mesh>
              ))}
              <mesh position={[0, 1.075, 0.132]}>
                <boxGeometry args={[0.2, 0.085, 0.024]} />
                <meshStandardMaterial color={pal.topDark} roughness={0.82} />
              </mesh>
              <mesh position={[0, 1.075, 0.146]}>
                <boxGeometry args={[0.185, 0.07, 0.008]} />
                <meshStandardMaterial color={pal.top} roughness={0.78} />
              </mesh>
            </>
          )}

          {/* girl: flared pleated skirt over leggings */}
          {isGirl && (
            <>
              <mesh position={[0, 0.83, 0]} castShadow>
                <cylinderGeometry args={[0.158, 0.285, 0.31, 20, 1, true]} />
                <meshStandardMaterial color={pal.skirt} roughness={0.72} side={THREE.DoubleSide} />
              </mesh>
              {/* pleat shading strips */}
              {[-0.2, -0.1, 0, 0.1, 0.2].map((x) => (
                <mesh key={x} position={[x, 0.83, 0.232 - Math.abs(x) * 0.45]} rotation={[0.07 * Math.sign(x), 0, -x * 0.9]}>
                  <boxGeometry args={[0.012, 0.3, 0.01]} />
                  <meshStandardMaterial color={pal.skirtShade} roughness={0.76} />
                </mesh>
              ))}
              <mesh position={[0, 0.675, 0]}>
                <cylinderGeometry args={[0.288, 0.292, 0.032, 20]} />
                <meshStandardMaterial color={pal.collar} roughness={0.62} />
              </mesh>
              {/* waist belt */}
              <mesh position={[0, 0.99, 0]} scale={[1, 1, 0.86]}>
                <cylinderGeometry args={[0.174, 0.176, 0.04, 18]} />
                <meshStandardMaterial color={pal.topDark} roughness={0.55} />
              </mesh>
            </>
          )}
        </group>

        {/* ------------------------------------------------- neck + head */}
        <mesh position={[0, 1.475, 0]} castShadow>
          <cylinderGeometry args={[0.048, 0.058, 0.11, 12]} />
          <meshStandardMaterial color={SKIN_SHADE} roughness={0.82} />
        </mesh>

        <group ref={headRef} position={[0, 1.595, 0]}>
          {/* cranium + jaw */}
          <mesh scale={[0.94, 1.04, 0.98]} castShadow>
            <sphereGeometry args={[0.128, 24, 18]} />
            <meshStandardMaterial color={SKIN} roughness={0.76} />
          </mesh>
          <mesh position={[0, -0.062, 0.024]} scale={[0.82, 0.72, 0.86]}>
            <sphereGeometry args={[0.104, 18, 14]} />
            <meshStandardMaterial color={SKIN} roughness={0.78} />
          </mesh>

          {/* ears */}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.12, -0.005, 0.0]} scale={[0.55, 1.0, 0.8]}>
              <sphereGeometry args={[0.03, 10, 8]} />
              <meshStandardMaterial color={SKIN_SHADE} roughness={0.82} />
            </mesh>
          ))}

          {/* eyes: sclera, iris, pupil, glint */}
          {[-1, 1].map((s) => (
            <group key={s} position={[s * 0.044, 0.014, 0.107]}>
              <mesh scale={[1.0, 1.12, 0.42]}>
                <sphereGeometry args={[0.026, 14, 12]} />
                <meshStandardMaterial color="#fbfaf7" roughness={0.25} />
              </mesh>
              <mesh position={[0, 0, 0.008]}>
                <sphereGeometry args={[0.0135, 12, 10]} />
                <meshStandardMaterial color={pal.iris} roughness={0.2} />
              </mesh>
              <mesh position={[0, 0, 0.014]}>
                <sphereGeometry args={[0.007, 10, 8]} />
                <meshStandardMaterial color="#120d0a" roughness={0.15} />
              </mesh>
              <mesh position={[s * -0.003 + 0.004, 0.006, 0.019]}>
                <sphereGeometry args={[0.0036, 6, 6]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.5} />
              </mesh>
              {/* upper lash line */}
              <mesh position={[0, 0.017, 0.008]} rotation={[0.25, 0, s * -0.08]}>
                <boxGeometry args={[0.05, 0.007, 0.012]} />
                <meshStandardMaterial color={LASH} roughness={0.6} />
              </mesh>
            </group>
          ))}

          {/* eyebrows */}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.045, 0.055, 0.113]} rotation={[0, 0, s * -0.1]}>
              <boxGeometry args={[0.046, 0.0095, 0.012]} />
              <meshStandardMaterial color={BROW} roughness={0.72} />
            </mesh>
          ))}

          {/* nose bridge + tip */}
          <mesh position={[0, -0.004, 0.122]} rotation={[0.26, 0, 0]}>
            <capsuleGeometry args={[0.013, 0.038, 3, 8]} />
            <meshStandardMaterial color={SKIN_SHADE} roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.03, 0.134]} scale={[1.1, 0.9, 0.95]}>
            <sphereGeometry args={[0.017, 10, 8]} />
            <meshStandardMaterial color={SKIN} roughness={0.8} />
          </mesh>

          {/* lips: upper + lower, gentle smile */}
          <mesh position={[0, -0.058, 0.113]} rotation={[0.14, 0, 0]}>
            <boxGeometry args={[0.048, 0.007, 0.012]} />
            <meshStandardMaterial color={pal.lips} roughness={0.62} />
          </mesh>
          <mesh position={[0, -0.066, 0.111]} rotation={[-0.12, 0, 0]}>
            <boxGeometry args={[0.036, 0.008, 0.011]} />
            <meshStandardMaterial color={isGirl ? '#e27c94' : pal.lips} roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.077, 0.1]} scale={[1.2, 0.6, 0.6]}>
            <sphereGeometry args={[0.02, 8, 6]} />
            <meshStandardMaterial color={SKIN_SHADE} roughness={0.85} />
          </mesh>

          {/* soft cheek blush */}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.08, -0.036, 0.091]} scale={[1, 0.75, 0.4]}>
              <sphereGeometry args={[0.026, 8, 8]} />
              <meshStandardMaterial color="#f09b93" roughness={0.9} transparent opacity={isGirl ? 0.5 : 0.22} />
            </mesh>
          ))}

          {isGirl ? (
            <>
              {/* long hair: crown, swept bangs, sides, back fall and ponytail */}
              <mesh position={[0, 0.038, -0.018]} scale={[1.08, 1.02, 1.12]} castShadow>
                <sphereGeometry args={[0.138, 22, 16]} />
                <meshStandardMaterial color={pal.hair} roughness={0.8} />
              </mesh>
              <mesh position={[-0.062, 0.07, 0.086]} rotation={[0.35, 0.3, 0.55]} scale={[1.15, 0.62, 0.7]} castShadow>
                <sphereGeometry args={[0.07, 12, 10]} />
                <meshStandardMaterial color={pal.hair} roughness={0.8} />
              </mesh>
              <mesh position={[0.062, 0.072, 0.086]} rotation={[0.35, -0.3, -0.55]} scale={[1.15, 0.62, 0.7]} castShadow>
                <sphereGeometry args={[0.07, 12, 10]} />
                <meshStandardMaterial color={pal.hairLight} roughness={0.8} />
              </mesh>
              {[-1, 1].map((s) => (
                <mesh key={s} position={[s * 0.108, -0.055, 0.018]} rotation={[0.05, 0, s * -0.08]} scale={[0.52, 1.55, 0.85]} castShadow>
                  <capsuleGeometry args={[0.052, 0.13, 4, 10]} />
                  <meshStandardMaterial color={pal.hair} roughness={0.82} />
                </mesh>
              ))}
              <mesh position={[0, -0.11, -0.085]} scale={[1.18, 1.75, 0.62]} castShadow>
                <sphereGeometry args={[0.13, 18, 14]} />
                <meshStandardMaterial color={pal.hairShade} roughness={0.84} />
              </mesh>
              <group ref={ponyRef} position={[0.03, 0.02, -0.135]}>
                <mesh position={[0, -0.18, -0.06]} rotation={[0.25, 0, 0.04]} castShadow>
                  <capsuleGeometry args={[0.05, 0.25, 5, 12]} />
                  <meshStandardMaterial color={pal.hair} roughness={0.82} />
                </mesh>
                <mesh position={[0, -0.3, -0.095]} rotation={[0.4, 0, 0.05]}>
                  <capsuleGeometry args={[0.028, 0.13, 4, 10]} />
                  <meshStandardMaterial color={pal.hairLight} roughness={0.82} />
                </mesh>
                <mesh position={[0, 0.008, -0.012]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.044, 0.016, 8, 16]} />
                  <meshStandardMaterial color={pal.accent} roughness={0.45} />
                </mesh>
              </group>
            </>
          ) : (
            <>
              {/* short textured crop: crown, quiff, faded sides and nape */}
              <mesh position={[0, 0.046, -0.014]} scale={[1.05, 0.94, 1.08]} castShadow>
                <sphereGeometry args={[0.137, 22, 16]} />
                <meshStandardMaterial color={pal.hair} roughness={0.84} />
              </mesh>
              <mesh position={[0.03, 0.087, 0.076]} rotation={[0.38, -0.25, -0.32]} scale={[1.25, 0.62, 0.7]} castShadow>
                <sphereGeometry args={[0.078, 12, 10]} />
                <meshStandardMaterial color={pal.hair} roughness={0.84} />
              </mesh>
              <mesh position={[-0.045, 0.082, 0.078]} rotation={[0.42, 0.3, 0.38]} scale={[1.05, 0.55, 0.66]} castShadow>
                <sphereGeometry args={[0.07, 12, 10]} />
                <meshStandardMaterial color={pal.hairLight} roughness={0.84} />
              </mesh>
              {[-1, 1].map((s) => (
                <mesh key={s} position={[s * 0.104, 0.022, 0.012]} scale={[0.42, 0.95, 1.08]} castShadow>
                  <sphereGeometry args={[0.092, 12, 10]} />
                  <meshStandardMaterial color={pal.hairShade} roughness={0.86} />
                </mesh>
              ))}
              <mesh position={[0, -0.045, -0.1]} scale={[0.95, 0.62, 0.5]}>
                <sphereGeometry args={[0.09, 12, 10]} />
                <meshStandardMaterial color={pal.hairShade} roughness={0.86} />
              </mesh>
            </>
          )}
        </group>

        {/* --------------------------------------------------------- arms */}
        {([-1, 1] as const).map((s) => (
          <group
            key={s}
            ref={s < 0 ? armL : armR}
            position={[s * 0.238, 1.375, 0]}
            rotation={[0, 0, s * 0.09]}
          >
            {/* deltoid / sleeve cap */}
            <mesh castShadow>
              <sphereGeometry args={[0.072, 14, 10]} />
              <meshStandardMaterial color={pal.sleeves} roughness={0.76} />
            </mesh>
            {/* upper arm */}
            <mesh position={[0, -0.165, 0]} castShadow>
              <capsuleGeometry args={[0.054, 0.2, 5, 12]} />
              <meshStandardMaterial color={pal.sleeves} roughness={0.76} />
            </mesh>
            <group ref={s < 0 ? elbowL : elbowR} position={[0, -0.305, 0]}>
              {/* rolled cuff */}
              <mesh position={[0, 0.0, 0]}>
                <torusGeometry args={[0.052, 0.016, 8, 14]} />
                <meshStandardMaterial color={pal.cuffs} roughness={0.78} />
              </mesh>
              {/* forearm sleeve to mid-forearm */}
              <mesh position={[0, -0.105, 0]} castShadow>
                <capsuleGeometry args={[0.046, 0.14, 5, 12]} />
                <meshStandardMaterial color={isGirl ? SKIN : pal.sleeves} roughness={isGirl ? 0.78 : 0.76} />
              </mesh>
              {isGirl && (
                <mesh position={[0, 0.015, 0]} rotation={[0, 0, 0]}>
                  <torusGeometry args={[0.05, 0.018, 8, 14]} />
                  <meshStandardMaterial color={pal.cuffs} roughness={0.74} />
                </mesh>
              )}
              {/* hand: palm + thumb */}
              <mesh position={[0, -0.255, 0.006]} scale={[0.88, 1.12, 0.72]} castShadow>
                <sphereGeometry args={[0.048, 12, 10]} />
                <meshStandardMaterial color={SKIN} roughness={0.78} />
              </mesh>
              <mesh position={[s * -0.028, -0.24, 0.026]} rotation={[0.25, 0, s * -0.5]} scale={[0.7, 0.95, 0.7]}>
                <sphereGeometry args={[0.026, 8, 8]} />
                <meshStandardMaterial color={SKIN} roughness={0.8} />
              </mesh>
            </group>
          </group>
        ))}

        {/* --------------------------------------------------------- legs */}
        {([-1, 1] as const).map((s) => (
          <group key={s} ref={s < 0 ? legL : legR} position={[s * 0.096, 0.9, 0]}>
            {/* thigh */}
            <mesh position={[0, -0.2, 0]} castShadow>
              <capsuleGeometry args={[0.082, 0.24, 5, 14]} />
              <meshStandardMaterial color={isGirl ? pal.pants : pal.pants} roughness={0.85} />
            </mesh>
            <group ref={s < 0 ? kneeL : kneeR} position={[0, -0.43, 0]}>
              {/* knee + shin */}
              <mesh castShadow>
                <sphereGeometry args={[0.071, 12, 10]} />
                <meshStandardMaterial color={pal.pants} roughness={0.85} />
              </mesh>
              <mesh position={[0, -0.19, 0]} castShadow>
                <capsuleGeometry args={[0.06, 0.27, 5, 14]} />
                <meshStandardMaterial color={isGirl ? pal.pants : pal.pants} roughness={0.85} />
              </mesh>
              {/* rolled trouser cuff / sock */}
              <mesh position={[0, -0.345, 0]} rotation={[0, 0, 0]}>
                <cylinderGeometry args={[0.064, 0.06, 0.04, 12]} />
                <meshStandardMaterial color={isGirl ? pal.shoes : pal.pantsShade} roughness={0.82} />
              </mesh>
              {/* sneaker: upper, toe cap, sole, laces */}
              <group position={[0, -0.4, 0.012]}>
                <mesh position={[0, 0.012, 0.045]} castShadow>
                  <boxGeometry args={[0.14, 0.095, 0.25]} />
                  <meshStandardMaterial color={pal.shoes} roughness={0.58} />
                </mesh>
                <mesh position={[0, -0.002, 0.176]} scale={[1.05, 0.72, 0.62]}>
                  <sphereGeometry args={[0.07, 12, 10]} />
                  <meshStandardMaterial color={pal.shoes} roughness={0.56} />
                </mesh>
                <mesh position={[0, 0.062, 0.04]} scale={[0.86, 0.5, 0.85]}>
                  <sphereGeometry args={[0.07, 12, 10]} />
                  <meshStandardMaterial color={pal.shoes} roughness={0.58} />
                </mesh>
                <mesh position={[0, -0.056, 0.04]}>
                  <boxGeometry args={[0.152, 0.03, 0.285]} />
                  <meshStandardMaterial color={pal.sole} roughness={0.72} />
                </mesh>
                <mesh position={[0, 0.05, 0.075]}>
                  <boxGeometry args={[0.064, 0.012, 0.095]} />
                  <meshStandardMaterial color={pal.laces} roughness={0.65} />
                </mesh>
                {[0.055, 0.09, 0.125].map((z) => (
                  <mesh key={z} position={[0, 0.068, z]} rotation={[0.35, 0, 0]}>
                    <boxGeometry args={[0.058, 0.009, 0.012]} />
                    <meshStandardMaterial color={pal.laces} roughness={0.65} />
                  </mesh>
                ))}
              </group>
            </group>
          </group>
        ))}
      </group>
    </group>
  );
}
