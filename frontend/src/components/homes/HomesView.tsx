// My Homes & Properties hub: the starting point for every project.
//
// Combines the current draft summary, a step-by-step workflow guide
// (land → footprint → rooms → 3D house → interior → walkthrough), a
// collapsible from-scratch home wizard, a template gallery and the locally
// saved property collection with plan thumbnails and management actions.

import { useMemo, useState } from 'react';
import { useStudio } from '../../store/studio';
import { Icon } from '../../ui/Icon';
import {
  BUILDING_TYPES,
  FEATURE_TYPE_COLOR,
  QUALITY_LABELS,
  ROOM_TYPE_COLOR,
  SIDE_LABELS,
  SOILS,
  STYLES,
  TEMPLATES,
} from '../../data/catalog';
import { defaultNewHomeSpec, propertyTotals } from '../../lib/properties';
import { clamp, fmtM2, fmtMoney } from '../../lib/format';
import type { NewHomeSpec, PropertyRecord, Side, SoilKey, StudioData } from '../../types';

const PRESETS: { id: string; label: string; desc: string; patch: Partial<NewHomeSpec> }[] = [
  {
    id: 'starter',
    label: 'Starter plot',
    desc: '20 × 15 m · 1 floor',
    patch: {
      propertyName: 'Starter Plot',
      homeName: 'Starter Cottage',
      plotWidth: 20,
      plotDepth: 15,
      footprintWidth: 9,
      footprintDepth: 8,
      floors: 1,
      floorHeight: 3,
      budget: 150000,
      quality: 'economy',
      style: 'scandinavian',
      roof: 'gable',
      buildingType: 'residential_single',
    },
  },
  {
    id: 'family',
    label: 'Family plot',
    desc: '30 × 20 m · 2 floors',
    patch: {
      propertyName: 'Family Plot',
      homeName: 'Family Home',
      plotWidth: 30,
      plotDepth: 20,
      footprintWidth: 14,
      footprintDepth: 10,
      floors: 2,
      floorHeight: 3.1,
      budget: 320000,
      quality: 'standard',
      style: 'modern',
      roof: 'flat',
      buildingType: 'residential_single',
    },
  },
  {
    id: 'luxury',
    label: 'Luxury estate',
    desc: '42 × 30 m · 2 floors',
    patch: {
      propertyName: 'Estate Plot',
      homeName: 'Luxury Villa',
      plotWidth: 42,
      plotDepth: 30,
      footprintWidth: 22,
      footprintDepth: 15,
      floors: 2,
      floorHeight: 3.4,
      budget: 780000,
      quality: 'premium',
      style: 'mediterranean',
      roof: 'gable',
      buildingType: 'residential_single',
    },
  },
];

const WORKFLOW: { id: string; label: string; icon: string; hint: string }[] = [
  { id: 'land', label: 'Land', icon: 'land', hint: 'Plot shape, soil and orientation' },
  { id: 'plan', label: 'Footprint', icon: 'drafting', hint: 'Size and position the building' },
  { id: 'rooms', label: 'Rooms', icon: 'pen', hint: 'Draw every room by hand' },
  { id: 'house', label: '3D House', icon: 'box', hint: 'Facade, roof and storeys in 3D' },
  { id: 'interior', label: 'Interior', icon: 'sofa', hint: 'Whole-floor 3D, paths and assets' },
  { id: 'walkthrough', label: 'Walkthrough', icon: 'drive', hint: 'Explore the house as a boy or girl' },
];

function fmtWhen(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} h ago`;
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}

// ---------------------------------------------------------------------------
// Plan thumbnail for a saved property
// ---------------------------------------------------------------------------

function MiniPlanPreview({ state }: { state: StudioData }) {
  const { land, design } = state;
  const pts = land.points;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(0, ...xs);
  const y0 = Math.min(0, ...ys);
  const x1 = Math.max(...xs, 1);
  const y1 = Math.max(...ys, 1);
  const span = Math.max(x1 - x0, y1 - y0, 10);
  const pad = span * 0.07;
  const unit = span / 100;
  const fp = design.footprint;
  const previewFloor = design.floors.find((f) => f.rooms.length > 0) ?? null;
  const rooms = previewFloor?.rooms ?? [];
  const soil = SOILS[land.soil]?.color ?? '#a68e6d';
  return (
    <svg
      className="homes-preview-svg"
      viewBox={`${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <polygon
        points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
        fill={`${soil}26`}
        stroke="rgba(125,211,252,0.6)"
        strokeWidth={unit * 1.1}
        strokeLinejoin="round"
      />
      {design.features.map((f) => (
        <rect
          key={f.id}
          x={f.x}
          y={f.y}
          width={f.width}
          height={f.height}
          rx={unit * 1.2}
          fill={`${FEATURE_TYPE_COLOR(f.type)}38`}
          stroke={FEATURE_TYPE_COLOR(f.type)}
          strokeWidth={unit * 0.6}
          opacity={0.85}
        />
      ))}
      <rect
        x={fp.x}
        y={fp.y}
        width={fp.width}
        height={fp.height}
        fill="rgba(15,24,35,0.78)"
        stroke="rgba(232,238,247,0.78)"
        strokeWidth={unit * 1.1}
      />
      {rooms.map((r) => (
        <rect
          key={r.id}
          x={r.x}
          y={r.y}
          width={r.width}
          height={r.height}
          fill={`${ROOM_TYPE_COLOR(r.type)}52`}
          stroke={ROOM_TYPE_COLOR(r.type)}
          strokeWidth={unit * 0.7}
        />
      ))}
      {rooms.length === 0 && (
        <text
          x={fp.x + fp.width / 2}
          y={fp.y + fp.height / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={span * 0.09}
          fontWeight={700}
          fill="rgba(142,160,181,0.95)"
        >
          Empty plan
        </text>
      )}
      {previewFloor && previewFloor.level > 0 && (
        <text x={x0 + pad * 0.4} y={y0 + pad * 1.4} fontSize={span * 0.085} fontWeight={700} fill="#9fb4cc">
          {previewFloor.name}
        </text>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Property card
// ---------------------------------------------------------------------------

function PropertyCard({
  rec,
  active,
  dirty,
  confirmDelete,
  onAskDelete,
  onCancelDelete,
}: {
  rec: PropertyRecord;
  active: boolean;
  dirty: boolean;
  confirmDelete: boolean;
  onAskDelete: () => void;
  onCancelDelete: () => void;
}) {
  const openProperty = useStudio((s) => s.openProperty);
  const deleteProperty = useStudio((s) => s.deleteProperty);
  const duplicateProperty = useStudio((s) => s.duplicateProperty);
  const openInterior = useStudio((s) => s.openInterior);
  const setMode = useStudio((s) => s.setMode);

  const totals = useMemo(() => propertyTotals(rec.state), [rec.state]);

  const openIn = (target: 'plan' | 'studio' | 'interior') => {
    openProperty(rec.id);
    if (target === 'plan') setMode('plan');
    else if (target === 'studio') setMode('studio');
    else openInterior('3d');
  };

  return (
    <article className={`homes-prop${active ? ' active' : ''}`} data-property-id={rec.id} data-property-name={rec.name}>
      <div className="homes-preview">
        <MiniPlanPreview state={rec.state} />
        {active && (
          <span className="homes-active-badge">
            <Icon name="check" size={11} /> Active
          </span>
        )}
        <span className="homes-preview-style">{STYLES[rec.state.design.style]?.label ?? rec.state.design.style}</span>
      </div>
      <div className="homes-prop-body">
        <div className="homes-prop-head">
          <div className="homes-prop-titles">
            <div className="homes-prop-name">{rec.name}</div>
            <div className="homes-prop-sub">
              {rec.state.design.name} · updated {fmtWhen(rec.updatedAt)}
            </div>
          </div>
          {active && dirty && <span className="homes-unsaved-chip">Unsaved edits</span>}
        </div>
        <div className="homes-prop-stats">
          <span>
            <Icon name="layers" size={12} /> {totals.floors} floor{totals.floors === 1 ? '' : 's'}
          </span>
          <span>
            <Icon name="door" size={12} /> {totals.rooms} room{totals.rooms === 1 ? '' : 's'}
          </span>
          <span>
            <Icon name="sofa" size={12} /> {totals.objects} asset{totals.objects === 1 ? '' : 's'}
          </span>
          <span>
            <Icon name="ruler" size={12} /> {fmtM2(totals.builtArea)}
          </span>
        </div>
        <div className="homes-prop-actions">
          <button
            className="btn btn-primary btn-sm"
            data-property-action="open"
            onClick={() => openIn('plan')}
            title="Open this property on the floor plan"
          >
            <Icon name="drafting" size={13} /> Open plan
          </button>
          <button
            className="btn btn-sm"
            data-property-action="3d"
            onClick={() => openIn('studio')}
            title="Open this property in the exterior 3D studio"
          >
            <Icon name="box" size={13} /> 3D house
          </button>
          <button
            className="btn btn-sm"
            data-property-action="interior"
            onClick={() => openIn('interior')}
            title="Open whole-floor Interior 3D"
          >
            <Icon name="sofa" size={13} /> Interior
          </button>
          <span className="grow" />
          <button
            className="icon-btn"
            data-property-action="duplicate"
            onClick={() => duplicateProperty(rec.id)}
            title={`Duplicate ${rec.name}`}
          >
            <Icon name="copy" size={14} />
          </button>
          <button
            className="icon-btn danger"
            data-property-action="delete"
            onClick={onAskDelete}
            title={`Delete ${rec.name}`}
          >
            <Icon name="trash" size={14} />
          </button>
        </div>
        {confirmDelete && (
          <div className="homes-confirm" data-property-confirm>
            <span>
              Delete <b>“{rec.name}”</b> from this device? This cannot be undone.
            </span>
            <div className="homes-confirm-actions">
              <button
                className="btn btn-danger btn-sm"
                data-property-action="confirm-delete"
                onClick={() => deleteProperty(rec.id)}
              >
                <Icon name="trash" size={13} /> Delete
              </button>
              <button className="btn btn-ghost btn-sm" data-property-action="cancel-delete" onClick={onCancelDelete}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Main hub
// ---------------------------------------------------------------------------

export default function HomesView() {
  const state = useStudio((s) => s.state);
  const properties = useStudio((s) => s.properties);
  const activePropertyId = useStudio((s) => s.activePropertyId);
  const planBusy = useStudio((s) => s.planBusy);
  const saveProperty = useStudio((s) => s.saveProperty);
  const createHomeFromScratch = useStudio((s) => s.createHomeFromScratch);
  const createHomeFromTemplate = useStudio((s) => s.createHomeFromTemplate);

  const [wizardOpen, setWizardOpen] = useState(true);
  const [spec, setSpec] = useState<NewHomeSpec>(() => defaultNewHomeSpec());
  const [busyTemplate, setBusyTemplate] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeProp = useMemo(
    () => properties.find((p) => p.id === activePropertyId) ?? null,
    [properties, activePropertyId],
  );
  const activeJson = useMemo(() => (activeProp ? JSON.stringify(activeProp.state) : null), [activeProp]);
  const currentJson = useMemo(() => JSON.stringify(state), [state]);
  const hasUnsaved = activeProp ? activeJson !== currentJson : true;

  const totals = useMemo(() => propertyTotals(state), [state]);
  const libraryTotals = useMemo(() => {
    let rooms = 0;
    let built = 0;
    for (const p of properties) {
      const t = propertyTotals(p.state);
      rooms += t.rooms;
      built += t.builtArea;
    }
    return { rooms, built };
  }, [properties]);

  // Live wizard summary (mirrors the clamping in createBlankHomeState).
  const pw = clamp(spec.plotWidth || 30, 10, 240);
  const pd = clamp(spec.plotDepth || 20, 10, 240);
  const fpW = clamp(spec.footprintWidth || 14, 4, Math.max(4, pw - 2));
  const fpD = clamp(spec.footprintDepth || 10, 4, Math.max(4, pd - 2));
  const floorCount = Math.round(clamp(spec.floors || 1, 1, 4));
  const floorHeight = clamp(spec.floorHeight || 3.1, 2.5, 5.5);
  const budget = clamp(spec.budget || 300000, 10000, 100000000);
  const plotArea = pw * pd;
  const fpArea = fpW * fpD;
  const coverage = plotArea > 0 ? (fpArea / plotArea) * 100 : 0;
  const grossArea = fpArea * floorCount;
  const footprintClamped =
    Math.abs(fpW - (Number(spec.footprintWidth) || 0)) > 0.011 ||
    Math.abs(fpD - (Number(spec.footprintDepth) || 0)) > 0.011;
  const styleInfo = STYLES[spec.style] ?? STYLES.modern;
  const soilInfo = SOILS[spec.soil] ?? SOILS.loam;

  const patch = (p: Partial<NewHomeSpec>) => setSpec((s) => ({ ...s, ...p }));

  const jumpToStep = (id: string) => {
    const st = useStudio.getState();
    if (id === 'land') st.setMode('land');
    else if (id === 'plan') {
      st.setMode('plan');
      st.setPlanTool('select');
    } else if (id === 'rooms') {
      st.setMode('plan');
      st.setPlanTool('draw-room');
    } else if (id === 'house') st.setMode('studio');
    else if (id === 'interior') st.openInterior('3d');
    else {
      st.openInterior('3d');
      st.setUI({ interior3dMode: 'walk' });
    }
  };

  const handleTemplate = async (id: string) => {
    if (planBusy) return;
    setBusyTemplate(id);
    try {
      await createHomeFromTemplate(id);
    } finally {
      setBusyTemplate(null);
    }
  };

  const handleCreate = () => {
    createHomeFromScratch(spec);
  };

  // Explicit "draw a 3D house" entry: create the blank plot immediately using
  // the current wizard values (defaults are valid) and land in Plan with the
  // room-drawing tool armed. The drawn rooms drive the live 3D house.
  const handleQuickDraw = () => {
    createHomeFromScratch(spec);
  };

  const openWizard = () => {
    setWizardOpen(true);
    window.setTimeout(() => {
      document.querySelector('[data-homes-wizard]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  };

  return (
    <div className="homes-view" data-homes-view>
      <div className="homes-scroll">
        {/* hero ------------------------------------------------------------ */}
        <header className="homes-hero">
          <div className="homes-hero-main">
            <div className="homes-eyebrow">
              <Icon name="home" size={13} /> Local home studio · 100% on this device
            </div>
            <h1 className="homes-title">My Homes &amp; Properties</h1>
            <p className="homes-lead">
              Start from an empty plot or a template, shape the land, draw every room by hand, build the 3D house, furnish
              each floor and walk through it with your own 3D character. Everything is saved locally — no accounts, no cloud.
            </p>
            <div className="homes-hero-actions">
              <button
                className="btn btn-primary homes-save-btn"
                data-homes-save
                onClick={() => saveProperty()}
                title={activeProp ? `Save the current draft into “${activeProp.name}”` : 'Save the current draft as a new property'}
              >
                <Icon name="save" size={15} />
                {activeProp ? 'Save current draft' : 'Save as new property'}
                {hasUnsaved ? (
                  <span className="homes-unsaved-pill" data-homes-unsaved="true">
                    Unsaved
                  </span>
                ) : (
                  <span className="homes-saved-pill" data-homes-unsaved="false">
                    <Icon name="check" size={11} /> Saved
                  </span>
                )}
              </button>
              <button
                className="btn"
                onClick={() => {
                  setWizardOpen(true);
                  window.setTimeout(() => {
                    document.querySelector('[data-homes-wizard]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 0);
                }}
              >
                <Icon name="plus" size={15} /> New home from scratch
              </button>
              <button className="btn btn-ghost" onClick={() => jumpToStep('interior')} title="Open whole-floor Interior 3D">
                <Icon name="sofa" size={15} /> Interior 3D
              </button>
            </div>
            <div className="homes-hero-stats">
              <div className="homes-stat">
                <span className="homes-stat-value">{properties.length}</span>
                <span className="homes-stat-label">saved propert{properties.length === 1 ? 'y' : 'ies'}</span>
              </div>
              <div className="homes-stat">
                <span className="homes-stat-value">{libraryTotals.rooms}</span>
                <span className="homes-stat-label">rooms drawn</span>
              </div>
              <div className="homes-stat">
                <span className="homes-stat-value">{fmtM2(libraryTotals.built, 0)}</span>
                <span className="homes-stat-label">built floor area</span>
              </div>
              <div className="homes-stat">
                <span className="homes-stat-value">{TEMPLATES.length}</span>
                <span className="homes-stat-label">starter templates</span>
              </div>
            </div>
          </div>

          <aside className="homes-current" data-homes-current>
            <div className="homes-current-head">
              <span className="homes-current-label">Current draft</span>
              {hasUnsaved ? (
                <span className="homes-unsaved-chip">
                  <Icon name="alert" size={11} /> Unsaved changes
                </span>
              ) : (
                <span className="homes-saved-chip">
                  <Icon name="check" size={11} /> All changes saved
                </span>
              )}
            </div>
            <div className="homes-current-name">{state.design.name}</div>
            <div className="homes-current-sub">
              {activeProp ? (
                <>
                  Linked to <b>{activeProp.name}</b>
                </>
              ) : (
                'Not linked to a saved property yet'
              )}
            </div>
            <div className="homes-current-grid">
              <div>
                <b>{totals.rooms}</b>
                <span>rooms</span>
              </div>
              <div>
                <b>{totals.floors}</b>
                <span>floors</span>
              </div>
              <div>
                <b>{totals.objects}</b>
                <span>assets</span>
              </div>
              <div>
                <b>{totals.features}</b>
                <span>features</span>
              </div>
            </div>
            <div className="homes-current-foot">
              <span>
                <Icon name="ruler" size={12} /> {fmtM2(totals.builtArea)} building · {fmtM2(state.land.area)} plot
              </span>
              <span>
                <Icon name="dollar" size={12} /> {fmtMoney(state.land.budget, state.land.currency)} budget
              </span>
            </div>
          </aside>
        </header>

        {/* workflow -------------------------------------------------------- */}
        <section className="homes-workflow" data-homes-workflow aria-label="Design workflow">
          {WORKFLOW.map((step, i) => (
            <button
              key={step.id}
              className="homes-step"
              data-workflow={step.id}
              onClick={() => jumpToStep(step.id)}
              title={step.hint}
            >
              <span className="homes-step-num">{i + 1}</span>
              <span className="homes-step-icon">
                <Icon name={step.icon} size={16} />
              </span>
              <span className="homes-step-text">
                <span className="homes-step-label">{step.label}</span>
                <span className="homes-step-hint">{step.hint}</span>
              </span>
            </button>
          ))}
        </section>

        {/* draw-your-own 3D house CTA -------------------------------------- */}
        <section className="homes-draw3d" data-homes-draw3d aria-label="Draw your own 3D house">
          <div className="homes-draw3d-copy">
            <span className="homes-draw3d-eyebrow">
              <Icon name="pen" size={13} /> Draw-to-3D house studio
            </span>
            <h2 className="homes-draw3d-title">Draw a 3D house from a blank plot</h2>
            <p className="homes-draw3d-lead">
              No imported floor plan needed. Sketch your land and footprint, draw rooms wall by wall in the 2D plan, and
              ArchAI builds the full 3D house around them — walls, doors, windows, roof, storeys and furniture. Then walk
              through every room as a boy or girl avatar.
            </p>
            <ol className="homes-draw3d-steps">
              <li>
                <span className="homes-draw3d-step-num">1</span>
                <span>
                  <b>Draw rooms</b> inside the footprint with the room tool
                </span>
              </li>
              <li>
                <span className="homes-draw3d-step-num">2</span>
                <span>
                  <b>Watch the 3D house rise</b> — facade, roof and floors stay in sync
                </span>
              </li>
              <li>
                <span className="homes-draw3d-step-num">3</span>
                <span>
                  <b>Furnish &amp; walk</b> through the interior in first/third person
                </span>
              </li>
            </ol>
            <div className="homes-draw3d-actions">
              <button type="button" className="btn btn-primary" data-draw3d-start onClick={handleQuickDraw}>
                <Icon name="pen" size={15} /> Start drawing a 3D house
              </button>
              <button type="button" className="btn" data-draw3d-custom onClick={openWizard}>
                <Icon name="ruler" size={15} /> Set plot &amp; size first
              </button>
              <button type="button" className="btn btn-ghost" data-draw3d-studio onClick={() => jumpToStep('house')}>
                <Icon name="box" size={15} /> Open 3D studio
              </button>
            </div>
            <div className="homes-draw3d-note">
              <Icon name="shieldCheck" size={12} /> Everything runs locally — your drawing is saved automatically in this
              browser.
            </div>
          </div>

          <div className="homes-draw3d-art" aria-hidden="true">
            <svg viewBox="0 0 460 250" role="img" aria-label="A 2D room sketch transforms into a 3D house">
              <defs>
                <linearGradient id="d3dPlanFill" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#16324a" />
                  <stop offset="1" stopColor="#0d1c2b" />
                </linearGradient>
                <linearGradient id="d3dHouseFace" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#274b68" />
                  <stop offset="1" stopColor="#16304a" />
                </linearGradient>
                <linearGradient id="d3dRoof" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#f6a94a" />
                  <stop offset="1" stopColor="#c9762a" />
                </linearGradient>
                <marker id="d3dArrow" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
                  <path d="M0,0 L9,4.5 L0,9 z" fill="#7dd3fc" />
                </marker>
              </defs>

              {/* 2D plan card */}
              <g className="d3d-plan-card">
                <rect x="14" y="34" width="176" height="150" rx="12" fill="url(#d3dPlanFill)" stroke="#2c5373" strokeWidth="1.4" />
                <text x="30" y="58" fontSize="10" fontWeight="700" fill="#8fe0fb" letterSpacing="1.4">
                  2D PLAN · DRAW ROOMS
                </text>
                <g stroke="#7dd3fc" strokeWidth="2" fill="rgba(125,211,252,0.07)">
                  <rect x="32" y="72" width="70" height="48" rx="2" />
                  <rect x="102" y="72" width="70" height="30" rx="2" />
                  <rect x="102" y="102" width="70" height="18" rx="2" />
                  <rect x="32" y="120" width="44" height="46" rx="2" />
                  <rect x="76" y="120" width="48" height="46" rx="2" />
                  <rect x="124" y="120" width="48" height="46" rx="2" />
                </g>
                <g stroke="#f6a94a" strokeWidth="2.4" fill="none" strokeLinecap="round">
                  <path d="M40 84 h22 M40 84 v14" />
                </g>
                <circle cx="150" cy="150" r="13" fill="rgba(246,169,74,0.16)" stroke="#f6a94a" strokeWidth="1.6" />
                <path d="M145 150 l4 4 l7 -8" fill="none" stroke="#ffd08f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </g>

              {/* transform arrow */}
              <g className="d3d-arrow">
                <line x1="202" y1="112" x2="252" y2="112" stroke="#7dd3fc" strokeWidth="2.4" strokeDasharray="6 6" markerEnd="url(#d3dArrow)" />
                <text x="227" y="98" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#9fc9df" letterSpacing="1">
                  BUILD
                </text>
              </g>

              {/* 3D house */}
              <g className="d3d-house">
                {/* ground shadow */}
                <ellipse cx="352" cy="206" rx="92" ry="16" fill="rgba(0,0,0,0.35)" />
                {/* side face */}
                <path d="M300 118 L352 92 L352 196 L300 222 Z" fill="#1b3a57" stroke="#3d6b8f" strokeWidth="1.3" />
                {/* front face */}
                <path d="M352 92 L420 122 L420 222 L352 196 Z" fill="url(#d3dHouseFace)" stroke="#4a7ea3" strokeWidth="1.3" />
                {/* roof side */}
                <path d="M292 120 L352 74 L352 92 L300 118 Z" fill="#a85f22" />
                {/* roof front */}
                <path d="M352 74 L428 108 L420 122 L352 92 Z" fill="url(#d3dRoof)" stroke="#e08a3c" strokeWidth="1.2" />
                {/* door */}
                <path d="M372 168 L390 175 L390 214 L372 207 Z" fill="#5c3a22" stroke="#8a5a31" strokeWidth="1" />
                {/* windows front */}
                <g fill="#9fd3e8" stroke="#d7f1ff" strokeWidth="1.1">
                  <path d="M360 128 L378 135 L378 153 L360 146 Z" />
                  <path d="M392 141 L410 148 L410 166 L392 159 Z" />
                  <path d="M360 160 L370 164 L370 180 L360 176 Z" opacity="0.85" />
                </g>
                <g stroke="#23445f" strokeWidth="1">
                  <line x1="369" y1="131.5" x2="369" y2="149.5" />
                  <line x1="401" y1="144.5" x2="401" y2="162.5" />
                </g>
                {/* side windows */}
                <g fill="#7fb8d4" stroke="#cfeeff" strokeWidth="1">
                  <path d="M312 132 L330 123 L330 141 L312 150 Z" />
                  <path d="M312 162 L330 153 L330 171 L312 180 Z" />
                </g>
                {/* chimney */}
                <path d="M392 84 L402 88 L402 104 L392 100 Z" fill="#7c4a35" />
                {/* base slab */}
                <path d="M296 222 L352 196 L424 222 L368 246 Z" fill="#22384d" stroke="#3d6b8f" strokeWidth="1.2" />
              </g>

              {/* floating chips */}
              <g className="d3d-chip d3d-chip-1">
                <rect x="250" y="26" width="92" height="24" rx="12" fill="rgba(15,28,42,0.92)" stroke="rgba(125,211,252,0.4)" />
                <circle cx="264" cy="38" r="3.4" fill="#4ade80" />
                <text x="273" y="41.5" fontSize="9.5" fontWeight="700" fill="#cfeeff">walls · doors · roof</text>
              </g>
              <g className="d3d-chip d3d-chip-2">
                <rect x="252" y="214" width="118" height="24" rx="12" fill="rgba(15,28,42,0.92)" stroke="rgba(246,169,74,0.45)" />
                <circle cx="266" cy="226" r="3.4" fill="#f6a94a" />
                <text x="275" y="229.5" fontSize="9.5" fontWeight="700" fill="#ffe3bd">furnish · walk through</text>
              </g>
            </svg>
          </div>
        </section>

        {/* new home wizard -------------------------------------------------- */}
        <section className={`homes-card homes-wizard${wizardOpen ? ' open' : ''}`} data-homes-wizard>
          <button
            type="button"
            className="homes-section-head homes-wizard-toggle"
            data-homes-wizard-toggle
            aria-expanded={wizardOpen}
            onClick={() => setWizardOpen((v) => !v)}
          >
            <span className="homes-section-icon">
              <Icon name="drafting" size={17} />
            </span>
            <span className="homes-section-titles">
              <span className="homes-section-title">Build a home from scratch</span>
              <span className="homes-section-sub">
                Set your plot, footprint, storeys and style — then draw every room yourself and take it all the way into 3D.
              </span>
            </span>
            <span className="homes-section-meta">
              <span className="chip">blank plan · 0 rooms</span>
              <Icon name={wizardOpen ? 'arrowUp' : 'arrowDown'} size={16} />
            </span>
          </button>

          {wizardOpen && (
            <div className="homes-wizard-body">
              <div className="homes-presets">
                <span className="homes-presets-label">Quick start</span>
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="homes-preset"
                    data-homes-preset={p.id}
                    onClick={() => patch(p.patch)}
                  >
                    <b>{p.label}</b>
                    <span>{p.desc}</span>
                  </button>
                ))}
                <span className="homes-presets-note">Presets only fill the form — nothing is created until you press Create.</span>
              </div>

              <div className="homes-wizard-grid">
                <div className="homes-form">
                  <div className="homes-form-group">
                    <div className="homes-form-group-title">
                      <Icon name="home" size={14} /> Property &amp; land
                    </div>
                    <div className="homes-form-grid">
                      <label className="homes-field">
                        <span className="homes-field-label">Property name</span>
                        <input
                          className="input"
                          data-homes-field="propertyName"
                          value={spec.propertyName}
                          placeholder="My Property"
                          onChange={(e) => patch({ propertyName: e.target.value })}
                        />
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Home name</span>
                        <input
                          className="input"
                          data-homes-field="homeName"
                          value={spec.homeName}
                          placeholder="My New Home"
                          onChange={(e) => patch({ homeName: e.target.value })}
                        />
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Plot width</span>
                        <span className="homes-input-wrap">
                          <input
                            className="input"
                            type="number"
                            data-homes-field="plotWidth"
                            min={10}
                            max={240}
                            step={1}
                            value={spec.plotWidth}
                            onChange={(e) => patch({ plotWidth: Number(e.target.value) || 0 })}
                          />
                          <span className="unit">m</span>
                        </span>
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Plot depth</span>
                        <span className="homes-input-wrap">
                          <input
                            className="input"
                            type="number"
                            data-homes-field="plotDepth"
                            min={10}
                            max={240}
                            step={1}
                            value={spec.plotDepth}
                            onChange={(e) => patch({ plotDepth: Number(e.target.value) || 0 })}
                          />
                          <span className="unit">m</span>
                        </span>
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Soil</span>
                        <select
                          className="select"
                          data-homes-field="soil"
                          value={spec.soil}
                          onChange={(e) => patch({ soil: e.target.value as SoilKey })}
                        >
                          {Object.entries(SOILS).map(([key, info]) => (
                            <option key={key} value={key}>
                              {info.label} · {info.bearing} kPa
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Road side</span>
                        <select
                          className="select"
                          data-homes-field="roadSide"
                          value={spec.roadSide}
                          onChange={(e) => patch({ roadSide: e.target.value as Side })}
                        >
                          {Object.entries(SIDE_LABELS).map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="homes-form-note">
                      <Icon name="info" size={12} /> {soilInfo.note}
                    </div>
                  </div>

                  <div className="homes-form-group">
                    <div className="homes-form-group-title">
                      <Icon name="building" size={14} /> Footprint &amp; storeys
                    </div>
                    <div className="homes-form-grid">
                      <label className="homes-field">
                        <span className="homes-field-label">Footprint width</span>
                        <span className="homes-input-wrap">
                          <input
                            className="input"
                            type="number"
                            data-homes-field="footprintWidth"
                            min={4}
                            max={Math.max(4, pw - 2)}
                            step={0.5}
                            value={spec.footprintWidth}
                            onChange={(e) => patch({ footprintWidth: Number(e.target.value) || 0 })}
                          />
                          <span className="unit">m</span>
                        </span>
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Footprint depth</span>
                        <span className="homes-input-wrap">
                          <input
                            className="input"
                            type="number"
                            data-homes-field="footprintDepth"
                            min={4}
                            max={Math.max(4, pd - 2)}
                            step={0.5}
                            value={spec.footprintDepth}
                            onChange={(e) => patch({ footprintDepth: Number(e.target.value) || 0 })}
                          />
                          <span className="unit">m</span>
                        </span>
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Floors</span>
                        <span className="homes-input-wrap">
                          <input
                            className="input"
                            type="number"
                            data-homes-field="floors"
                            min={1}
                            max={4}
                            step={1}
                            value={spec.floors}
                            onChange={(e) => patch({ floors: Number(e.target.value) || 1 })}
                          />
                          <span className="unit">levels</span>
                        </span>
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Floor height</span>
                        <span className="homes-input-wrap">
                          <input
                            className="input"
                            type="number"
                            data-homes-field="floorHeight"
                            min={2.5}
                            max={5.5}
                            step={0.1}
                            value={spec.floorHeight}
                            onChange={(e) => patch({ floorHeight: Number(e.target.value) || 3.1 })}
                          />
                          <span className="unit">m</span>
                        </span>
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Building type</span>
                        <select
                          className="select"
                          data-homes-field="buildingType"
                          value={spec.buildingType}
                          onChange={(e) => patch({ buildingType: e.target.value })}
                        >
                          {BUILDING_TYPES.map((bt) => (
                            <option key={bt.id} value={bt.id}>
                              {bt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="homes-field">
                        <span className="homes-field-label">Roof</span>
                        <div className="segmented homes-seg" data-homes-field="roof">
                          <button
                            type="button"
                            className={`seg-btn${spec.roof === 'flat' ? ' active amber' : ''}`}
                            onClick={() => patch({ roof: 'flat' })}
                          >
                            Flat
                          </button>
                          <button
                            type="button"
                            className={`seg-btn${spec.roof === 'gable' ? ' active amber' : ''}`}
                            onClick={() => patch({ roof: 'gable' })}
                          >
                            Gable
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="homes-form-group">
                    <div className="homes-form-group-title">
                      <Icon name="sparkles" size={14} /> Style, quality &amp; budget
                    </div>
                    <div className="homes-form-grid">
                      <label className="homes-field">
                        <span className="homes-field-label">Architectural style</span>
                        <select
                          className="select"
                          data-homes-field="style"
                          value={spec.style}
                          onChange={(e) => patch({ style: e.target.value })}
                        >
                          {Object.entries(STYLES).map(([key, info]) => (
                            <option key={key} value={key}>
                              {info.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="homes-field">
                        <span className="homes-field-label">Budget</span>
                        <span className="homes-input-wrap">
                          <input
                            className="input"
                            type="number"
                            data-homes-field="budget"
                            min={10000}
                            step={5000}
                            value={spec.budget}
                            onChange={(e) => patch({ budget: Number(e.target.value) || 0 })}
                          />
                          <span className="unit">USD</span>
                        </span>
                      </label>
                      <div className="homes-field homes-field-wide">
                        <span className="homes-field-label">Finish quality</span>
                        <div className="segmented homes-seg" data-homes-field="quality">
                          {(['economy', 'standard', 'premium'] as const).map((q) => (
                            <button
                              key={q}
                              type="button"
                              className={`seg-btn${spec.quality === q ? ' active amber' : ''}`}
                              onClick={() => patch({ quality: q })}
                            >
                              {QUALITY_LABELS[q]}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="homes-form-note">
                      <Icon name="info" size={12} /> {styleInfo.label}: {styleInfo.description}
                    </div>
                  </div>
                </div>

                <aside className="homes-summary">
                  <div className="homes-summary-title">Live plan summary</div>
                  <div className="homes-summary-preview">
                    <svg viewBox={`0 0 ${pw} ${pd}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
                      <rect x={0} y={0} width={pw} height={pd} fill={`${soilInfo.color}26`} stroke="rgba(125,211,252,0.65)" strokeWidth={Math.max(pw, pd) / 110} />
                      <rect
                        x={(pw - fpW) / 2}
                        y={(pd - fpD) / 2}
                        width={fpW}
                        height={fpD}
                        fill={styleInfo.palette.wall}
                        fillOpacity={0.86}
                        stroke={styleInfo.palette.frames}
                        strokeWidth={Math.max(pw, pd) / 90}
                      />
                      {(spec.roof === 'gable' ? [[0.5, 0]] : []).map(([fx, fy], i) => (
                        <line
                          key={i}
                          x1={(pw - fpW) / 2 + fpW * fx}
                          y1={(pd - fpD) / 2 + fpD * fy}
                          x2={(pw - fpW) / 2 + fpW * (1 - fx)}
                          y2={(pd - fpD) / 2 + fpD * (1 - fy)}
                          stroke={styleInfo.palette.roof}
                          strokeWidth={Math.max(pw, pd) / 90}
                        />
                      ))}
                      <text
                        x={pw / 2}
                        y={(pd - fpD) / 2 + fpD / 2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={Math.max(1.2, Math.min(pw, pd) * 0.085)}
                        fontWeight={700}
                        fill={styleInfo.palette.frames}
                      >
                        {fpW} × {fpD} m
                      </text>
                      <text x={pw * 0.04} y={pd * 0.11} fontSize={Math.max(1.1, Math.min(pw, pd) * 0.07)} fill="#9fc9df" fontWeight={600}>
                        {SIDE_LABELS[spec.roadSide]} road
                      </text>
                    </svg>
                  </div>
                  <dl className="homes-summary-rows">
                    <div>
                      <dt>Plot</dt>
                      <dd>
                        {pw} × {pd} m · {fmtM2(plotArea)}
                      </dd>
                    </div>
                    <div>
                      <dt>Footprint</dt>
                      <dd>
                        {fpW} × {fpD} m · {fmtM2(fpArea)}
                      </dd>
                    </div>
                    <div>
                      <dt>Coverage</dt>
                      <dd>{coverage.toFixed(1)}%</dd>
                    </div>
                    <div>
                      <dt>Storeys</dt>
                      <dd>
                        {floorCount} × {floorHeight.toFixed(1)} m
                      </dd>
                    </div>
                    <div>
                      <dt>Gross floor area</dt>
                      <dd>{fmtM2(grossArea, 1)}</dd>
                    </div>
                    <div>
                      <dt>Style</dt>
                      <dd>
                        {styleInfo.label} · {QUALITY_LABELS[spec.quality]}
                      </dd>
                    </div>
                    <div>
                      <dt>Roof</dt>
                      <dd>{spec.roof === 'gable' ? 'Pitched gable' : 'Flat with parapet'}</dd>
                    </div>
                    <div>
                      <dt>Budget</dt>
                      <dd>{fmtMoney(budget)}</dd>
                    </div>
                  </dl>
                  {footprintClamped && (
                    <div className="homes-summary-warn">
                      <Icon name="alert" size={12} /> Footprint is fitted to stay inside the plot with a 1 m margin.
                    </div>
                  )}
                  <button type="button" className="btn btn-primary btn-block homes-create-btn" data-homes-create onClick={handleCreate}>
                    <Icon name="hammer" size={15} /> Create property &amp; open plan
                  </button>
                  <div className="homes-summary-foot">
                    Creates a fresh property with an empty {floorCount}-storey footprint and takes you straight to the Plan
                    workspace with the Draw room tool ready.
                  </div>
                </aside>
              </div>
            </div>
          )}
        </section>

        {/* templates -------------------------------------------------------- */}
        <section className="homes-section" data-homes-templates>
          <div className="homes-section-bar">
            <div>
              <div className="homes-section-title">Start from a template</div>
              <div className="homes-section-sub">
                Each template creates its own saved property with a complete layout, facade and features — ready to edit in 3D.
              </div>
            </div>
            <span className="chip">{TEMPLATES.length} designs</span>
          </div>
          <div className="homes-template-grid">
            {TEMPLATES.map((t) => {
              const busy = busyTemplate === t.id;
              return (
                <article
                  key={t.id}
                  className="homes-template"
                  data-home-template={t.id}
                  style={{ ['--tmpl-accent' as string]: t.accent }}
                >
                  <div className="homes-template-head">
                    <span className="homes-template-dot" style={{ background: t.accent }} />
                    <div className="homes-template-titles">
                      <div className="homes-template-name">{t.name}</div>
                      <div className="homes-template-style">
                        {STYLES[t.style]?.label ?? t.style} · {QUALITY_LABELS[t.quality]}
                      </div>
                    </div>
                    {t.buildingType === 'commercial' && <span className="chip">Commercial</span>}
                  </div>
                  <div className="homes-template-tagline">{t.tagline}</div>
                  <div className="homes-template-meta">
                    {t.buildingType !== 'commercial' && (
                      <span className="chip">
                        {t.bedrooms} bed · {t.bathrooms} bath
                      </span>
                    )}
                    <span className="chip">
                      {t.floors} floor{t.floors > 1 ? 's' : ''}
                    </span>
                    <span className="chip">~{fmtMoney(t.budgetHint)}</span>
                  </div>
                  <div className="homes-template-features">
                    {t.features.slice(0, 5).map((f) => (
                      <span key={f} className="homes-feature-dot" title={f.replace(/_/g, ' ')}>
                        <span style={{ background: FEATURE_TYPE_COLOR(f) }} />
                        {f.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm btn-block"
                    data-template-create={t.id}
                    disabled={planBusy}
                    onClick={() => void handleTemplate(t.id)}
                  >
                    <Icon
                      name={busy ? 'loader' : 'sparkles'}
                      size={13}
                      className={busy ? 'spin' : undefined}
                    />
                    {busy ? 'Generating home…' : 'Build home from template'}
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        {/* saved properties ------------------------------------------------- */}
        <section className="homes-section" data-homes-properties>
          <div className="homes-section-bar">
            <div>
              <div className="homes-section-title">
                Saved properties <span className="badge">{properties.length}</span>
              </div>
              <div className="homes-section-sub">
                Stored locally on this device. Open a property to edit its plan, jump into the 3D house or continue the
                interior — or save the current draft into the active property.
              </div>
            </div>
          </div>

          {properties.length === 0 ? (
            <div className="homes-empty">
              <div className="homes-empty-icon">
                <Icon name="home" size={24} />
              </div>
              <div className="homes-empty-title">No saved properties yet</div>
              <div className="homes-empty-sub">
                Create a home from scratch above, build one from a template, or press “Save as new property” to store the
                current draft.
              </div>
              <div className="homes-empty-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setWizardOpen(true)}>
                  <Icon name="drafting" size={13} /> Build from scratch
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => document.querySelector('[data-homes-templates]')?.scrollIntoView({ behavior: 'smooth' })}
                >
                  <Icon name="sparkles" size={13} /> Browse templates
                </button>
              </div>
            </div>
          ) : (
            <div className="homes-prop-grid">
              {properties.map((p) => (
                <PropertyCard
                  key={p.id}
                  rec={p}
                  active={p.id === activePropertyId}
                  dirty={p.id === activePropertyId && hasUnsaved}
                  confirmDelete={confirmDeleteId === p.id}
                  onAskDelete={() => setConfirmDeleteId(p.id)}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                />
              ))}
            </div>
          )}
        </section>

        <footer className="homes-footer">
          <Icon name="shieldCheck" size={13} /> ArchAI Studio works fully offline — properties are kept in this browser's
          local storage and exported as JSON from the top bar.
        </footer>
      </div>
    </div>
  );
}
