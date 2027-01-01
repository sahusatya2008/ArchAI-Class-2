import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useStudio } from '../store/studio';
import { Icon } from '../ui/Icon';
import {
  FEATURE_CATALOG,
  QUALITY_LABELS,
  ROOM_CATALOG,
  SOILS,
  STYLES,
  TEMPLATES,
  type SoilInfo,
} from '../data/catalog';
import type { SoilKey, TemplateItem } from '../types';
import { setDragPayload } from '../lib/dnd';
import { fmtM2, fmtMoney, fmtNum } from '../lib/format';
import AssetPalette from './AssetPalette';

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

function PanelTitle({ icon, title, right }: { icon: string; title: string; right?: ReactNode }) {
  return (
    <div className="panel-head">
      <div className="panel-head-title">
        <Icon name={icon} size={14} />
        {title}
      </div>
      {right}
    </div>
  );
}

function TemplateCard({ tmpl, compact = false }: { tmpl: TemplateItem; compact?: boolean }) {
  const applyTemplate = useStudio((s) => s.applyTemplate);
  const planBusy = useStudio((s) => s.planBusy);
  const currentId = useStudio((s) => s.state.design.templateId);
  const isCurrent = currentId === tmpl.id;
  return (
    <div
      className={`tmpl-card ${isCurrent ? 'current' : ''}`}
      style={{ ['--tmpl-accent' as string]: tmpl.accent }}
      draggable
      onDragStart={(e) => setDragPayload(e, { kind: 'template', id: tmpl.id })}
    >
      <div className="tmpl-top">
        <div className="tmpl-name">
          <span className="tmpl-dot" style={{ background: tmpl.accent }} />
          {tmpl.name}
        </div>
        {isCurrent && <span className="badge badge-warn">Current</span>}
      </div>
      <div className="tmpl-tagline">{tmpl.tagline}</div>
      <div className="tmpl-meta">
        {tmpl.buildingType === 'commercial' ? (
          <span className="chip">Commercial</span>
        ) : (
          <span className="chip">{tmpl.bedrooms} bed · {tmpl.bathrooms} bath</span>
        )}
        <span className="chip">{tmpl.floors} floor{tmpl.floors > 1 ? 's' : ''}</span>
        <span className="chip">{STYLES[tmpl.style]?.label ?? tmpl.style}</span>
        {!compact && <span className="chip">{QUALITY_LABELS[tmpl.quality]}</span>}
        {!compact && <span className="chip">~{fmtMoney(tmpl.budgetHint)}</span>}
      </div>
      <div className="tmpl-actions">
        <button
          className="btn btn-primary btn-sm btn-block"
          disabled={planBusy}
          onClick={() => void applyTemplate(tmpl.id)}
        >
          <Icon name={planBusy ? 'loader' : 'sparkles'} size={13} className={planBusy ? 'spin' : ''} />
          Apply to my plot
        </button>
      </div>
    </div>
  );
}

function TemplatesPanel({ compact = false }: { compact?: boolean }) {
  return (
    <div className="panel-scroll">
      <div className="callout" style={{ marginBottom: 10 }}>
        <Icon name="wand" size={14} />
        <span>Templates regenerate the layout, facade and features on your current plot. Drag a card onto the plan or 3D view.</span>
      </div>
      {TEMPLATES.map((t) => (
        <TemplateCard key={t.id} tmpl={t} compact={compact} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Land rail
// ---------------------------------------------------------------------------

const PLOT_PRESETS: { label: string; w: number; h: number; note: string }[] = [
  { label: 'Standard', w: 30, h: 20, note: '600 m²' },
  { label: 'Compact', w: 20, h: 16, note: '320 m²' },
  { label: 'Large', w: 36, h: 26, note: '936 m²' },
  { label: 'Wide', w: 40, h: 22, note: '880 m²' },
];

function LandRail() {
  const landTool = useStudio((s) => s.landTool);
  const setLandTool = useStudio((s) => s.setLandTool);
  const land = useStudio((s) => s.state.land);
  const updateLand = useStudio((s) => s.updateLand);
  const updateLandPoints = useStudio((s) => s.updateLandPoints);
  const resetLand = useStudio((s) => s.resetLand);
  const selection = useStudio((s) => s.selection);

  const applyPreset = (w: number, h: number) => {
    updateLandPoints([
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ]);
    useStudio.getState().select(null);
  };

  return (
    <>
      <PanelTitle icon="ruler" title="Plot editor" />
      <div className="panel-scroll">
        <div className="panel-section">
          <div className="section-title">Drawing tools</div>
          <div className="segmented" style={{ marginBottom: 8 }}>
            <button className={`seg-btn ${landTool === 'edit' ? 'active amber' : ''}`} onClick={() => setLandTool('edit')}>
              <Icon name="move" size={13} /> Edit
            </button>
            <button className={`seg-btn ${landTool === 'draw' ? 'active amber' : ''}`} onClick={() => setLandTool('draw')}>
              <Icon name="pen" size={13} /> Draw
            </button>
            <button className={`seg-btn ${landTool === 'rectangle' ? 'active amber' : ''}`} onClick={() => setLandTool('rectangle')}>
              <Icon name="square" size={13} /> Rect
            </button>
          </div>
          <div className="muted" style={{ fontSize: 11.5, lineHeight: 1.5 }}>
            {landTool === 'edit' && 'Drag the handles to reshape the boundary. Click an edge dot to add a vertex; double-click a vertex to remove it.'}
            {landTool === 'draw' && 'Click to place boundary corners one by one, then press Finish (or Enter) to close the plot.'}
            {landTool === 'rectangle' && 'Drag on the canvas to draw a rectangular plot, or pick a preset below.'}
          </div>
        </div>

        <div className="panel-section">
          <div className="section-title">Quick presets</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {PLOT_PRESETS.map((p) => (
              <button
                key={p.label}
                className="card-soft"
                style={{ textAlign: 'left', cursor: 'pointer', padding: '8px 9px' }}
                onClick={() => applyPreset(p.w, p.h)}
              >
                <div style={{ fontWeight: 700, fontSize: 12 }}>{p.label}</div>
                <div className="muted" style={{ fontSize: 10.5 }}>
                  {p.w} × {p.h} m · {p.note}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="panel-section">
          <div className="section-title">Soil at the site</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {(Object.keys(SOILS) as SoilKey[]).map((key) => {
              const info: SoilInfo = SOILS[key];
              const active = land.soil === key;
              return (
                <button
                  key={key}
                  className="card-soft"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    padding: '7px 8px',
                    borderColor: active ? 'rgba(246,169,74,0.55)' : undefined,
                    background: active ? 'rgba(246,169,74,0.1)' : undefined,
                  }}
                  onClick={() => updateLand({ soil: key })}
                  title={info.note}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: info.color }} />
                    <span style={{ fontWeight: 600, fontSize: 11.5 }}>{info.label}</span>
                  </div>
                  <div className="muted" style={{ fontSize: 10, marginTop: 2 }}>
                    {info.bearing} kPa
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="panel-section">
          <div className="section-title">Plot summary</div>
          <div className="card-soft">
            <div className="kv"><span className="k">Area</span><span className="v mono">{fmtM2(land.area)}</span></div>
            <div className="kv"><span className="k">Perimeter</span><span className="v mono">{fmtNum(land.perimeter, 1)} m</span></div>
            <div className="kv"><span className="k">Extents</span><span className="v mono">{land.width} × {land.height} m</span></div>
            <div className="kv"><span className="k">Vertices</span><span className="v mono">{land.points.length}</span></div>
            <div className="kv">
              <span className="k">Selected</span>
              <span className="v">{selection?.kind === 'vertex' ? `Vertex ${selection.index + 1}` : '—'}</span>
            </div>
          </div>
        </div>

        <div className="panel-section">
          <div className="section-title">Building envelope</div>
          <div className="card-soft">
            <div className="kv"><span className="k">Setback</span><span className="v mono">{land.setback} m</span></div>
            <div className="kv"><span className="k">Max coverage</span><span className="v mono">{Math.round(land.maxCoverage * 100)}%</span></div>
            <div className="kv"><span className="k">Max storeys</span><span className="v mono">{land.maxFloors}</span></div>
            <div className="kv"><span className="k">FAR limit</span><span className="v mono">{land.far}</span></div>
            <div className="kv"><span className="k">Max height</span><span className="v mono">{land.maxHeight} m</span></div>
          </div>
          <div className="muted" style={{ fontSize: 11, marginTop: 8 }}>
            Fine-tune every value in the inspector on the right.
          </div>
        </div>

        <button className="btn btn-ghost btn-block" onClick={resetLand}>
          <Icon name="refresh" size={14} /> Reset to 30 × 20 m rectangle
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Plan rail: rooms / features / templates
// ---------------------------------------------------------------------------

type PaletteTab = 'rooms' | 'features' | 'assets' | 'templates';

function PlanRail() {
  const [tab, setTab] = useState<PaletteTab>('rooms');
  const [query, setQuery] = useState('');
  const addRoom = useStudio((s) => s.addRoom);
  const addFeature = useStudio((s) => s.addFeature);
  const featureTypes = useStudio((s) => s.state.design.features.map((f) => f.type));
  const planTool = useStudio((s) => s.planTool);
  const setPlanTool = useStudio((s) => s.setPlanTool);

  const roomGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const entries = Object.entries(ROOM_CATALOG).filter(
      ([, v]) => !q || v.label.toLowerCase().includes(q),
    );
    const kindLabel: Record<string, string> = {
      residential: 'Residential rooms',
      commercial: 'Commercial spaces',
      shared: 'Circulation & service',
    };
    const groups: { kind: string; label: string; items: [string, (typeof ROOM_CATALOG)[string]][] }[] = [];
    for (const kind of ['residential', 'shared', 'commercial']) {
      const items = entries.filter(([, v]) => v.kind === kind);
      if (items.length) groups.push({ kind, label: kindLabel[kind], items });
    }
    return groups;
  }, [query]);

  return (
    <>
      <PanelTitle icon="layers" title="Library" />
      <div className="palette-tabs four">
        <div className="segmented" style={{ width: '100%' }}>
          <button className={`seg-btn ${tab === 'rooms' ? 'active amber' : ''}`} onClick={() => setTab('rooms')}>
            Rooms
          </button>
          <button className={`seg-btn ${tab === 'features' ? 'active amber' : ''}`} onClick={() => setTab('features')}>
            Features
          </button>
          <button className={`seg-btn ${tab === 'assets' ? 'active amber' : ''}`} onClick={() => setTab('assets')}>
            Assets
          </button>
          <button className={`seg-btn ${tab === 'templates' ? 'active amber' : ''}`} onClick={() => setTab('templates')}>
            Templates
          </button>
        </div>
      </div>

      {tab === 'templates' ? (
        <TemplatesPanel />
      ) : tab === 'assets' ? (
        <AssetPalette scope="all" />
      ) : tab === 'rooms' ? (
        <>
          <div className="palette-search">
            <input
              className="input input-sm"
              placeholder="Search rooms…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="panel-scroll" style={{ paddingTop: 10 }}>
            <div className="callout" style={{ marginBottom: 10 }}>
              <Icon name="info" size={14} />
              <span>Drag a room onto the floor plan to place it, or click to add it automatically.</span>
            </div>
            {planTool === 'draw-room' && (
              <div className="callout warn" style={{ marginBottom: 10 }}>
                <Icon name="pen" size={14} />
                <span>Custom room tool active — drag a rectangle on the plan to draw your own room.</span>
              </div>
            )}
            {roomGroups.map((g) => (
              <div key={g.kind}>
                <div className="palette-group-title">{g.label}</div>
                <div className="palette-list">
                  {g.items.map(([key, spec]) => (
                    <div
                      key={key}
                      className="palette-item"
                      draggable
                      onDragStart={(e) => setDragPayload(e, { kind: 'room', type: key })}
                      onClick={() => {
                        addRoom(key);
                        setPlanTool('select');
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addRoom(key);
                      }}
                    >
                      <span className="palette-icon" style={{ background: `${spec.color}22`, color: spec.color }}>
                        <Icon name={spec.icon} size={16} />
                      </span>
                      <span className="grow">
                        <span className="palette-item-label" style={{ display: 'block' }}>{spec.label}</span>
                        <span className="palette-item-meta">{spec.w.toFixed(1)} × {spec.h.toFixed(1)} m · {spec.area} m²</span>
                      </span>
                      <span className="palette-item-side">
                        <Icon name="plus" size={14} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="panel-scroll" style={{ paddingTop: 10 }}>
          <div className="callout" style={{ marginBottom: 10 }}>
            <Icon name="info" size={14} />
            <span>Site features sit outside the building. Drag one onto the plot, or click to place it in the best free spot.</span>
          </div>
          <div className="palette-group-title">Outdoor & services</div>
          <div className="palette-list">
            {Object.entries(FEATURE_CATALOG).map(([key, spec]) => {
              const exists = featureTypes.includes(key);
              return (
                <div
                  key={key}
                  className={`palette-item ${exists ? 'disabled' : ''}`}
                  draggable={!exists}
                  onDragStart={(e) => setDragPayload(e, { kind: 'feature', type: key })}
                  onClick={() => {
                    if (!exists) addFeature(key);
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <span className="palette-icon" style={{ background: `${spec.color}22`, color: spec.color }}>
                    <Icon name={spec.icon} size={16} />
                  </span>
                  <span className="grow">
                    <span className="palette-item-label" style={{ display: 'block' }}>{spec.label}</span>
                    <span className="palette-item-meta">{spec.w.toFixed(1)} × {spec.h.toFixed(1)} m · {fmtMoney(spec.cost)}</span>
                  </span>
                  <span className="palette-item-side">
                    {exists ? <Icon name="check" size={14} /> : <Icon name="plus" size={14} />}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="callout" style={{ marginTop: 12 }}>
            <Icon name="sun" size={14} />
            <span>
              Rooftop solar is a roof option — toggle it in the inspector or ask ArchAI to “add solar panels”.
            </span>
          </div>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// 3D studio rail
// ---------------------------------------------------------------------------

function StudioRail() {
  const [tab, setTab] = useState<'templates' | 'assets' | 'styles'>('templates');
  const design = useStudio((s) => s.state.design);
  const regenerate = useStudio((s) => s.regenerate);
  const planBusy = useStudio((s) => s.planBusy);
  const shuffleLayout = useStudio((s) => s.shuffleLayout);

  return (
    <>
      <PanelTitle icon="box" title="3D studio" />
      <div className="palette-tabs">
        <div className="segmented" style={{ width: '100%' }}>
          <button className={`seg-btn ${tab === 'templates' ? 'active amber' : ''}`} onClick={() => setTab('templates')}>
            Templates
          </button>
          <button className={`seg-btn ${tab === 'assets' ? 'active amber' : ''}`} onClick={() => setTab('assets')}>
            Assets
          </button>
          <button
            className={`seg-btn ${tab === 'styles' ? 'active amber' : ''}`}
            onClick={() => setTab('styles')}
            title="Facade styles"
          >
            Styles
          </button>
        </div>
      </div>
      {tab === 'templates' ? (
        <TemplatesPanel compact />
      ) : tab === 'assets' ? (
        <AssetPalette scope="all" />
      ) : (
        <div className="panel-scroll">
          <div className="callout" style={{ marginBottom: 10 }}>
            <Icon name="lightbulb" size={14} />
            <span>Changing the style rebuilds the facade, roof form and material palette while keeping your plot and programme.</span>
          </div>
          {Object.entries(STYLES).map(([key, st]) => {
            const active = design.style === key;
            return (
              <button
                key={key}
                className="card-soft"
                disabled={planBusy}
                onClick={() => void regenerate({ style: key }, { toast: `Facade style set to ${st.label}.` })}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  marginBottom: 8,
                  cursor: 'pointer',
                  borderColor: active ? 'rgba(246,169,74,0.55)' : undefined,
                  background: active ? 'rgba(246,169,74,0.09)' : undefined,
                }}
              >
                <div className="row-between">
                  <span style={{ fontWeight: 700, fontSize: 12.5 }}>{st.label}</span>
                  {active && <span className="badge badge-warn">Active</span>}
                </div>
                <div className="muted" style={{ fontSize: 11, margin: '3px 0 7px', lineHeight: 1.4 }}>{st.description}</div>
                <div className="swatch-row">
                  {[st.palette.wall, st.palette.wallAccent, st.palette.roof, st.palette.glass, st.palette.door, st.palette.floor].map((c) => (
                    <span key={c} className="swatch" style={{ background: c }} />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      )}
      <div style={{ padding: '10px 12px', borderTop: '1px solid var(--line)', display: 'flex', gap: 6, flexShrink: 0 }}>
        <button className="btn btn-sm btn-block" disabled={planBusy} onClick={() => void shuffleLayout()}>
          <Icon name="refresh" size={13} /> Shuffle layout
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Interior rail: rooms on the active floor + interior assets
// ---------------------------------------------------------------------------

function InteriorRail() {
  const [tab, setTab] = useState<'rooms' | 'assets'>('rooms');
  const state = useStudio((s) => s.state);
  const activeFloor = useStudio((s) => s.activeFloor);
  const ui = useStudio((s) => s.ui);
  const selection = useStudio((s) => s.selection);
  const enterRoom = useStudio((s) => s.enterRoom);
  const openInterior = useStudio((s) => s.openInterior);
  const select = useStudio((s) => s.select);
  const setUI = useStudio((s) => s.setUI);
  const setPlanTool = useStudio((s) => s.setPlanTool);

  const floors = state.design.floors;
  const floorIdx = Math.max(0, Math.min(floors.length - 1, activeFloor));
  const floor = floors[floorIdx];
  const rooms = floor?.rooms ?? [];
  const isMap = ui.interiorView === 'map';
  const focusedId = isMap && selection?.kind === 'room' ? selection.id : ui.interiorRoomId;

  const pickRoom = (id: string) => {
    if (isMap) {
      select({ kind: 'room', id, floor: floorIdx });
      setUI({ interiorRoomId: id });
    } else {
      enterRoom(id, floorIdx);
    }
  };

  return (
    <>
      <PanelTitle icon="sofa" title="Interior" />
      <div className="palette-tabs">
        <div className="segmented" style={{ width: '100%' }}>
          <button className={`seg-btn ${tab === 'rooms' ? 'active amber' : ''}`} onClick={() => setTab('rooms')}>
            Rooms
          </button>
          <button className={`seg-btn ${tab === 'assets' ? 'active amber' : ''}`} onClick={() => setTab('assets')}>
            Furniture &amp; decor
          </button>
        </div>
      </div>

      {tab === 'assets' ? (
        <AssetPalette scope="interior" />
      ) : (
        <>
          <div className="panel-scroll">
            <div className="callout" style={{ marginBottom: 10 }}>
              <Icon name={isMap ? 'drafting' : 'sofa'} size={14} />
              <span>
                {isMap
                  ? 'Edit or draw rooms on the map — every change appears live in Interior 3D. Double-click a room to open it in 3D, or switch to Interior 3D for the whole floor.'
                  : 'Whole-floor overview + avatar walkthrough. Pick a room to walk inside, then use WASD / arrows to move, Shift to run, Q / E or drag to turn the view, Space to jump and the on-screen pad. The 3D person follows the way you look.'}
              </span>
            </div>

            <div className="interior-rail-floor">
              <span className="interior-rail-floor-name">
                <Icon name="layers" size={13} /> {floor?.name ?? 'Floor'}
              </span>
              <span className="badge">{rooms.length} room{rooms.length === 1 ? '' : 's'}</span>
            </div>

            {rooms.length === 0 ? (
              <div className="empty">
                <Icon name="sofa" size={22} />
                <div>No rooms on this floor yet. Switch to the interior map and draw one with the Draw room tool.</div>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    openInterior('map');
                    useStudio.getState().setPlanTool('draw-room');
                  }}
                >
                  <Icon name="pen" size={13} /> Draw a room
                </button>
              </div>
            ) : (
              <div className="interior-room-list">
                {rooms.map((r) => {
                  const spec = ROOM_CATALOG[r.type];
                  const color = spec?.color ?? '#94a3b8';
                  const active = r.id === focusedId;
                  return (
                    <button
                      key={r.id}
                      className={`interior-room-item${active ? ' active' : ''}`}
                      onClick={() => pickRoom(r.id)}
                      title={isMap ? `Select ${r.name} on the map` : `Enter ${r.name} in 3D`}
                    >
                      <span className="interior-room-item-icon" style={{ background: `${color}24`, color }}>
                        <Icon name={spec?.icon ?? 'square'} size={15} />
                      </span>
                      <span className="grow">
                        <span className="interior-room-item-name">{r.name}</span>
                        <span className="interior-room-item-sub">
                          {spec?.label ?? r.type} · {r.width.toFixed(1)} × {r.height.toFixed(1)} m · {fmtM2(r.width * r.height, 1)}
                        </span>
                      </span>
                      <span className="interior-room-item-side">
                        <Icon name={isMap ? 'crosshair' : 'arrowRight'} size={14} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {isMap ? (
            <div className="interior-rail-foot">
              <button className="btn btn-sm btn-primary btn-block" onClick={() => setPlanTool('draw-room')}>
                <Icon name="pen" size={13} /> Draw a new room
              </button>
            </div>
          ) : (
            <div className="interior-rail-foot">
              <button className="btn btn-sm btn-ghost btn-block" onClick={() => openInterior('map')}>
                <Icon name="map" size={13} /> Open interior map
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Simulate rail: scenarios
// ---------------------------------------------------------------------------

function SimulateRail() {
  const simulation = useStudio((s) => s.simulation);
  const applyScenario = useStudio((s) => s.applyScenario);
  const scenarioBusy = useStudio((s) => s.scenarioBusy);
  const runSimulation = useStudio((s) => s.runSimulation);
  const simLoading = useStudio((s) => s.simLoading);
  const scenarios = simulation?.scenarios ?? [];

  return (
    <>
      <PanelTitle
        icon="listChecks"
        title="What can be done"
        right={
          <button className="icon-btn" onClick={() => void runSimulation()} title="Re-run simulation" disabled={simLoading}>
            <Icon name="refresh" size={14} className={simLoading ? 'spin' : ''} />
          </button>
        }
      />
      <div className="panel-scroll">
        {simulation?.zoning && !simulation.zoning.allPass && (
          <div className="callout bad" style={{ marginBottom: 10 }}>
            <Icon name="alert" size={14} />
            <span>
              {simulation.zoning.total - simulation.zoning.passed} zoning check
              {simulation.zoning.total - simulation.zoning.passed > 1 ? 's' : ''} failing — review the report below.
            </span>
          </div>
        )}
        {scenarios.length === 0 && (
          <div className="empty">
            <Icon name="badge" size={22} />
            <div>No further scenarios available for this design right now.</div>
          </div>
        )}
        {scenarios.map((sc) => (
          <div key={sc.id} className={`scenario-card ${sc.feasible ? '' : 'infeasible'}`}>
            <div className="scenario-head">
              <span className="scenario-icon">
                <Icon name={sc.icon} size={15} />
              </span>
              <div className="grow">
                <div className="scenario-title">{sc.title}</div>
                <div className="scenario-tagline">{sc.tagline}</div>
              </div>
            </div>
            <div className="scenario-impacts">
              {sc.impacts.map((im) => (
                <div key={im.label} className="scenario-impact">
                  <span className="il">{im.label}</span>
                  <span className="iv">{im.value}</span>
                </div>
              ))}
            </div>
            {sc.feasible ? (
              <button
                className="btn btn-primary btn-sm btn-block"
                disabled={scenarioBusy !== null}
                onClick={() => void applyScenario(sc.action)}
              >
                <Icon name={scenarioBusy === sc.action ? 'loader' : 'plus'} size={13} className={scenarioBusy === sc.action ? 'spin' : ''} />
                Apply scenario
              </button>
            ) : (
              <div className="callout warn">
                <Icon name="alert" size={13} />
                <span>{sc.reason ?? 'Not feasible with the current plot limits.'}</span>
              </div>
            )}
          </div>
        ))}
        <div className="callout" style={{ marginTop: 4 }}>
          <Icon name="brain" size={14} />
          <span>Applying a scenario updates your design and re-runs the simulation. Ask ArchAI “what happens if…” to preview impacts first.</span>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export default function LeftRail() {
  const mode = useStudio((s) => s.mode);
  if (mode === 'ai') return null;
  return (
    <aside className="left-rail">
      {mode === 'land' && <LandRail />}
      {mode === 'plan' && <PlanRail />}
      {mode === 'studio' && <StudioRail />}
      {mode === 'interior' && <InteriorRail />}
      {mode === 'simulate' && <SimulateRail />}
    </aside>
  );
}
