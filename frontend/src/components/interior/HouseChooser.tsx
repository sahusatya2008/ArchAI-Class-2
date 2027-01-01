// Modal shown whenever the user clicks the house in the 3D viewport.
// Offers two destinations: the property/interior map or the room-by-room
// Interior 3D workspace.

import { useEffect } from 'react';
import { useStudio } from '../../store/studio';
import { Icon } from '../../ui/Icon';
import { ROOM_TYPE_COLOR } from '../../data/catalog';
import type { Floor, StudioData } from '../../types';

function countRooms(floors: Floor[]): number {
  return floors.reduce((n, f) => n + f.rooms.length, 0);
}

function MapPreview({ state }: { state: StudioData }) {
  const fp = state.design.footprint;
  const rooms = state.design.floors[0]?.rooms ?? [];
  const pad = Math.max(fp.width, fp.height) * 0.12;
  const maxDim = Math.max(fp.width, fp.height, 1);
  const vb = `${fp.x - pad} ${fp.y - pad} ${fp.width + pad * 2} ${fp.height + pad * 2}`;
  return (
    <svg viewBox={vb} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Property and floor plan preview">
      <defs>
        <pattern id="chooserGrid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M 1 0 L 0 0 0 1" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth={maxDim * 0.008} />
        </pattern>
      </defs>
      <rect x={fp.x - pad} y={fp.y - pad} width={fp.width + pad * 2} height={fp.height + pad * 2} fill="rgba(10,18,27,0.9)" />
      <rect x={fp.x - pad} y={fp.y - pad} width={fp.width + pad * 2} height={fp.height + pad * 2} fill="url(#chooserGrid)" />
      {/* miniature site features */}
      {state.design.features.slice(0, 4).map((f) => (
        <rect
          key={f.id}
          x={f.x}
          y={f.y}
          width={f.width}
          height={f.height}
          rx={maxDim * 0.03}
          fill="rgba(76,201,240,0.12)"
          stroke="rgba(125,211,252,0.55)"
          strokeWidth={maxDim * 0.012}
        />
      ))}
      <rect
        x={fp.x}
        y={fp.y}
        width={fp.width}
        height={fp.height}
        fill="rgba(15,24,35,0.82)"
        stroke="rgba(232,238,247,0.8)"
        strokeWidth={maxDim * 0.028}
      />
      {rooms.map((r) => {
        const c = ROOM_TYPE_COLOR(r.type);
        return (
          <g key={r.id}>
            <rect
              x={r.x}
              y={r.y}
              width={r.width}
              height={r.height}
              rx={maxDim * 0.02}
              fill={`${c}55`}
              stroke={c}
              strokeWidth={maxDim * 0.018}
            />
            {r.width > fp.width * 0.2 && r.height > fp.height * 0.16 && (
              <circle cx={r.x + r.width / 2} cy={r.y + r.height / 2} r={Math.min(r.width, r.height) * 0.11} fill={`${c}`} opacity={0.75} />
            )}
          </g>
        );
      })}
      {/* furniture dots */}
      {state.design.objects
        .filter((o) => o.floor === 0)
        .slice(0, 12)
        .map((o) => (
          <rect
            key={o.id}
            x={o.x}
            y={o.y}
            width={o.width}
            height={o.depth}
            rx={maxDim * 0.015}
            fill="#ffbe62"
            opacity={0.8}
          />
        ))}
      {state.design.objects
        .filter((o) => o.floor === null)
        .slice(0, 10)
        .map((o) => (
          <rect
            key={o.id}
            x={o.x}
            y={o.y}
            width={o.width}
            height={o.depth}
            rx={maxDim * 0.015}
            fill="#6fd3f2"
            opacity={0.7}
          />
        ))}
    </svg>
  );
}

function RoomPreview() {
  return (
    <svg viewBox="0 0 200 120" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Furnished room preview">
      <defs>
        <linearGradient id="chooserWall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9e4da" />
          <stop offset="1" stopColor="#b9b2a5" />
        </linearGradient>
        <linearGradient id="chooserFloor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#bd8d5d" />
          <stop offset="1" stopColor="#855b38" />
        </linearGradient>
        <linearGradient id="chooserSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fcdf2" />
          <stop offset="1" stopColor="#e9f7ff" />
        </linearGradient>
      </defs>
      <rect width="200" height="120" fill="#0c141d" />
      <rect x="16" y="8" width="168" height="88" rx="3" fill="url(#chooserWall)" />
      {/* window with sky */}
      <rect x="118" y="20" width="52" height="44" rx="2" fill="url(#chooserSky)" stroke="#5f6b78" strokeWidth="3" />
      <line x1="144" y1="20" x2="144" y2="64" stroke="#5f6b78" strokeWidth="2" />
      <line x1="118" y1="42" x2="170" y2="42" stroke="#5f6b78" strokeWidth="2" />
      <rect x="112" y="63" width="64" height="4" rx="1.5" fill="#7d8a97" />
      {/* floor */}
      <polygon points="16,88 184,88 200,120 0,120" fill="url(#chooserFloor)" />
      {/* plank seams */}
      {[34, 68, 102, 136, 170].map((x) => (
        <line key={x} x1={x} y1="88" x2={x - 4} y2="120" stroke="rgba(60,36,18,0.28)" strokeWidth="1.2" />
      ))}
      {/* rug */}
      <polygon points="56,98 148,98 160,116 44,116" fill="#b45f4d" opacity="0.9" />
      <polygon points="64,101 140,101 148,113 56,113" fill="none" stroke="#f0d6ad" strokeWidth="1.4" opacity="0.7" />
      {/* sofa */}
      <rect x="38" y="60" width="74" height="28" rx="6" fill="#526174" />
      <rect x="42" y="54" width="66" height="17" rx="5" fill="#6d7d90" />
      <rect x="38" y="70" width="74" height="19" rx="5" fill="#5e6e81" />
      <rect x="46" y="63" width="26" height="10" rx="3.5" fill="#e9e3d8" />
      <rect x="78" y="63" width="26" height="10" rx="3.5" fill="#d9c6a5" />
      <rect x="38" y="84" width="6" height="6" rx="1.5" fill="#2d3742" />
      <rect x="106" y="84" width="6" height="6" rx="1.5" fill="#2d3742" />
      {/* coffee table */}
      <rect x="62" y="98" width="32" height="6" rx="2" fill="#3d2c1e" opacity="0.7" />
      {/* plant */}
      <rect x="148" y="78" width="15" height="12" rx="2.5" fill="#a66b4a" />
      <ellipse cx="155" cy="68" rx="11" ry="13" fill="#4f9a5c" />
      <ellipse cx="149" cy="72" rx="8" ry="8" fill="#3f8250" />
      <ellipse cx="162" cy="74" rx="7" ry="7" fill="#62ab6a" />
      {/* floor lamp */}
      <line x1="30" y1="88" x2="30" y2="56" stroke="#3a434d" strokeWidth="2" />
      <ellipse cx="30" cy="88" rx="6" ry="1.8" fill="#2b333c" />
      <polygon points="21,56 39,56 35,43 25,43" fill="#ffd48a" />
      <ellipse cx="30" cy="43" rx="5" ry="1.6" fill="#ffe9bf" />
      {/* ceiling downlights */}
      <ellipse cx="74" cy="10" rx="9" ry="1.8" fill="#ffe4ad" opacity="0.9" />
      <ellipse cx="94" cy="10" rx="9" ry="1.8" fill="#ffe4ad" opacity="0.9" />
      <ellipse cx="114" cy="10" rx="9" ry="1.8" fill="#ffe4ad" opacity="0.9" />
    </svg>
  );
}

export default function HouseChooser() {
  const ui = useStudio((s) => s.ui);
  const state = useStudio((s) => s.state);
  const setUI = useStudio((s) => s.setUI);
  const openInterior = useStudio((s) => s.openInterior);

  useEffect(() => {
    if (!ui.houseChooser) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setUI({ houseChooser: false });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ui.houseChooser, setUI]);

  if (!ui.houseChooser) return null;

  const design = state.design;
  const rooms = countRooms(design.floors);
  const floors = design.floors.length;
  const close = () => setUI({ houseChooser: false });

  return (
    <div
      className="chooser-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="house-chooser" role="dialog" aria-modal="true" aria-label="Choose interior view">
        <div className="chooser-head">
          <div className="chooser-head-left">
            <span className="insp-icon" style={{ background: 'rgba(246,169,74,0.16)', color: '#f6a94a' }}>
              <Icon name="building" size={19} />
            </span>
            <div>
              <div className="chooser-title">Explore {design.name}</div>
              <div className="chooser-sub">
                {rooms} room{rooms === 1 ? '' : 's'} · {floors} floor{floors === 1 ? '' : 's'} · choose how you want to design the interior
              </div>
            </div>
          </div>
          <button className="icon-btn" onClick={close} aria-label="Close" title="Close (Esc)">
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="chooser-grid">
          <button type="button" className="chooser-card" data-chooser="map" onClick={() => openInterior('map')}>
            <div className="chooser-art chooser-art-map">
              <MapPreview state={state} />
            </div>
            <div className="chooser-card-body">
              <div className="chooser-card-tag">
                <Icon name="map" size={13} /> Interior map view
              </div>
              <div className="chooser-card-title">Whole property & floor plans</div>
              <div className="chooser-card-desc">
                See the entire lot with the house open. Draw and edit rooms, rearrange walls and drop furniture straight onto the plan.
              </div>
              <div className="chooser-card-points">
                <span><Icon name="check" size={12} /> Draw, move & resize rooms</span>
                <span><Icon name="check" size={12} /> Full property + every floor</span>
                <span><Icon name="check" size={12} /> Furniture footprints update live</span>
              </div>
              <div className="chooser-cta">
                <span>Open interior map</span>
                <Icon name="arrowRight" size={15} />
              </div>
            </div>
          </button>

          <button type="button" className="chooser-card cyan" data-chooser="3d" onClick={() => openInterior('3d')}>
            <div className="chooser-art">
              <RoomPreview />
            </div>
            <div className="chooser-card-body">
              <div className="chooser-card-tag">
                <Icon name="sofa" size={13} /> Interior 3D view
              </div>
              <div className="chooser-card-title">Step inside, room by room</div>
              <div className="chooser-card-desc">
                Move through the house in real 3D and design each space with furniture, lighting and decor.
              </div>
              <div className="chooser-card-points">
                <span><Icon name="check" size={12} /> Move room to room</span>
                <span><Icon name="check" size={12} /> 35 furniture, decor & outdoor assets</span>
                <span><Icon name="check" size={12} /> Drag, resize & restyle in 3D</span>
              </div>
              <div className="chooser-cta">
                <span>Enter interior 3D</span>
                <Icon name="arrowRight" size={15} />
              </div>
            </div>
          </button>
        </div>

        <div className="chooser-foot">
          <span className="chooser-tip">
            <Icon name="info" size={13} /> Click any room, object or the house itself at any time to edit it.
          </span>
          <button className="btn btn-sm btn-ghost" onClick={close}>
            Keep editing outside
          </button>
        </div>
      </div>
    </div>
  );
}
