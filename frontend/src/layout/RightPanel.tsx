import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useStudio } from '../store/studio';
import { Icon } from '../ui/Icon';
import {
  BUILDING_TYPES,
  FEATURE_CATALOG,
  FEATURE_LABEL,
  FEATURE_TYPE_COLOR,
  QUALITY_LABELS,
  ROOM_CATALOG,
  ROOM_TYPE_COLOR,
  SIDE_LABELS,
  SOILS,
  STYLES,
  TEMPLATES,
} from '../data/catalog';
import type { Land, Room, SceneObject, Side, SoilKey } from '../types';
import { ASSET_CATALOG, assetLabel, assetTint } from '../data/assets';
import { clamp, fmtM, fmtM2, fmtMoney, fmtNum, fmtPct } from '../lib/format';

// ---------------------------------------------------------------------------
// Numeric input with live updates + single undo gesture per focus session
// ---------------------------------------------------------------------------

interface NumInputProps {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  placeholder?: string;
}

function formatEditable(v: number): string {
  return String(Math.round(v * 100) / 100);
}

function NumInput({ value, onChange, min, max, step = 0.1, unit, disabled, placeholder }: NumInputProps) {
  const [text, setText] = useState(formatEditable(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(formatEditable(value));
  }, [value, focused]);

  return (
    <div className="input-group">
      <input
        className="input input-sm"
        type="number"
        inputMode="decimal"
        value={text}
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        placeholder={placeholder}
        onFocus={() => {
          setFocused(true);
          useStudio.getState().beginGesture();
        }}
        onBlur={() => {
          setFocused(false);
          const parsed = parseFloat(text);
          if (!Number.isFinite(parsed)) {
            setText(formatEditable(value));
          } else {
            const clamped = clamp(parsed, min ?? -1e12, max ?? 1e12);
            if (clamped !== value) onChange(clamped);
            setText(formatEditable(clamped));
          }
          useStudio.getState().endGesture();
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          const parsed = parseFloat(raw);
          if (Number.isFinite(parsed)) {
            const clamped = clamp(parsed, min ?? -1e12, max ?? 1e12);
            onChange(clamped);
          }
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </div>
  );
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  accent,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
  accent?: 'cyan';
}) {
  const fill = ((value - min) / (max - min)) * 100;
  const [started, setStarted] = useState(false);
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        <span className="value">{display}</span>
      </div>
      <input
        className={`range ${accent ?? ''}`}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--fill' as string]: `${fill}%` }}
        onPointerDown={() => {
          useStudio.getState().beginGesture();
          setStarted(true);
        }}
        onPointerUp={() => {
          if (started) {
            useStudio.getState().endGesture();
            setStarted(false);
          }
        }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Land inspector
// ---------------------------------------------------------------------------

function LandInspector() {
  const land = useStudio((s) => s.state.land);
  const selection = useStudio((s) => s.selection);
  const updateLand = useStudio((s) => s.updateLand);
  const updateLandPoints = useStudio((s) => s.updateLandPoints);
  const select = useStudio((s) => s.select);
  const regenerate = useStudio((s) => s.regenerate);
  const planBusy = useStudio((s) => s.planBusy);
  const toast = useStudio((s) => s.toast);

  const patch = (p: Partial<Land>) => updateLand(p, { history: false });

  const applyRect = (w: number, h: number) => {
    const pts = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
    useStudio.getState().beginGesture();
    updateLandPoints(pts, { history: false });
    useStudio.getState().endGesture();
  };

  const soil = SOILS[land.soil];

  return (
    <div className="panel-scroll">
      {selection?.kind === 'vertex' && land.points[selection.index] && (
        <div className="panel-section">
          <div className="section-title">Selected vertex</div>
          <div className="card">
            <div className="insp-head">
              <span className="insp-icon" style={{ background: 'rgba(246,169,74,0.16)', color: '#f6a94a' }}>
                <Icon name="crosshair" size={18} />
              </span>
              <div>
                <div className="insp-title">Corner {selection.index + 1}</div>
                <div className="insp-sub">Drag on canvas or edit coordinates</div>
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <div className="field-label"><span>X</span></div>
                <NumInput
                  value={land.points[selection.index].x}
                  step={0.5}
                  onChange={(x) => {
                    const pts = land.points.map((p, i) => (i === selection.index ? { ...p, x } : p));
                    updateLandPoints(pts, { history: false });
                  }}
                />
              </div>
              <div className="field">
                <div className="field-label"><span>Y</span></div>
                <NumInput
                  value={land.points[selection.index].y}
                  step={0.5}
                  onChange={(y) => {
                    const pts = land.points.map((p, i) => (i === selection.index ? { ...p, y } : p));
                    updateLandPoints(pts, { history: false });
                  }}
                />
              </div>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button
                className="btn btn-sm btn-danger grow"
                disabled={land.points.length <= 3}
                onClick={() => {
                  const pts = land.points.filter((_, i) => i !== selection.index);
                  updateLandPoints(pts);
                  select(null);
                }}
              >
                <Icon name="trash" size={13} /> Remove corner
              </button>
              <button className="btn btn-sm" onClick={() => select(null)}>Done</button>
            </div>
          </div>
        </div>
      )}

      <div className="panel-section">
        <div className="section-title">Site details</div>
        <div className="card">
          <div className="field">
            <div className="field-label"><span>Site name</span></div>
            <input
              className="input input-sm"
              value={land.name}
              onFocus={() => useStudio.getState().beginGesture()}
              onBlur={() => useStudio.getState().endGesture()}
              onChange={(e) => patch({ name: e.target.value, location: e.target.value })}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <div className="field-label"><span>Soil type</span></div>
              <select className="select input-sm" value={land.soil} onChange={(e) => updateLand({ soil: e.target.value as SoilKey })}>
                {(Object.keys(SOILS) as SoilKey[]).map((k) => (
                  <option key={k} value={k}>{SOILS[k].label} · {SOILS[k].bearing} kPa</option>
                ))}
              </select>
            </div>
            <div className="field">
              <div className="field-label"><span>Road side</span></div>
              <select className="select input-sm" value={land.roadSide} onChange={(e) => updateLand({ roadSide: e.target.value as Side })}>
                {(Object.keys(SIDE_LABELS) as Side[]).map((s) => (
                  <option key={s} value={s}>{SIDE_LABELS[s]}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <div className="field-label"><span>Main orientation</span></div>
              <select className="select input-sm" value={land.orientation} onChange={(e) => updateLand({ orientation: e.target.value as Side })}>
                {(Object.keys(SIDE_LABELS) as Side[]).map((s) => (
                  <option key={s} value={s}>{SIDE_LABELS[s]}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <div className="field-label"><span>Latitude</span></div>
              <NumInput value={land.latitude} min={-66} max={66} step={0.5} unit="°" onChange={(v) => patch({ latitude: v })} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <div className="field-label"><span>Slope</span></div>
              <NumInput value={land.slope} min={0} max={45} step={0.5} unit="°" onChange={(v) => patch({ slope: v })} />
            </div>
            <div className="field">
              <div className="field-label"><span>Rainfall</span></div>
              <NumInput value={land.rainfallMm} min={50} max={5000} step={25} unit="mm/yr" onChange={(v) => patch({ rainfallMm: v })} />
            </div>
          </div>
          <div className="field">
            <div className="field-label">
              <span>Construction budget</span>
              <span className="value">{fmtMoney(land.budget, land.currency)}</span>
            </div>
            <NumInput value={land.budget} min={1000} step={5000} unit={land.currency} onChange={(v) => patch({ budget: v })} />
          </div>
          <div className="callout" style={{ marginTop: 4 }}>
            <Icon name="info" size={13} />
            <span>{soil.label}: {soil.note}</span>
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Plot geometry</div>
        <div className="card">
          <div className="field-row">
            <div className="field">
              <div className="field-label"><span>Width (X)</span></div>
              <NumInput value={land.width} min={4} max={500} step={0.5} unit="m" onChange={(w) => applyRect(w, land.height)} />
            </div>
            <div className="field">
              <div className="field-label"><span>Depth (Y)</span></div>
              <NumInput value={land.height} min={4} max={500} step={0.5} unit="m" onChange={(h) => applyRect(land.width, h)} />
            </div>
          </div>
          <div className="row-between" style={{ marginTop: 6 }}>
            <span className="muted" style={{ fontSize: 11 }}>Area</span>
            <span className="mono" style={{ fontWeight: 700 }}>{fmtM2(land.area)}</span>
          </div>
          <div className="row-between" style={{ marginTop: 4 }}>
            <span className="muted" style={{ fontSize: 11 }}>Perimeter</span>
            <span className="mono" style={{ fontWeight: 700 }}>{fmtNum(land.perimeter, 1)} m</span>
          </div>
          <div className="muted" style={{ fontSize: 10.5, marginTop: 8, lineHeight: 1.4 }}>
            Editing width or depth replaces a custom polygon with a rectangle. Use the Draw tool for irregular plots.
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Zoning limits</div>
        <div className="card">
          <RangeField
            label="Max plot coverage"
            value={land.maxCoverage}
            min={0.1}
            max={0.9}
            step={0.01}
            display={fmtPct(land.maxCoverage * 100)}
            onChange={(v) => patch({ maxCoverage: v })}
          />
          <RangeField
            label="Floor area ratio (FAR)"
            value={land.far}
            min={0.2}
            max={6}
            step={0.05}
            display={land.far.toFixed(2)}
            onChange={(v) => patch({ far: v })}
          />
          <div className="field-row">
            <div className="field">
              <div className="field-label"><span>Setback</span></div>
              <NumInput value={land.setback} min={0} max={15} step={0.5} unit="m" onChange={(v) => patch({ setback: v })} />
            </div>
            <div className="field">
              <div className="field-label"><span>Max storeys</span></div>
              <NumInput value={land.maxFloors} min={1} max={12} step={1} onChange={(v) => patch({ maxFloors: Math.round(v) })} />
            </div>
          </div>
          <div className="field">
            <div className="field-label"><span>Max building height</span></div>
            <NumInput value={land.maxHeight} min={3} max={80} step={0.5} unit="m" onChange={(v) => patch({ maxHeight: v })} />
          </div>
        </div>
      </div>

      <button
        className="btn btn-primary btn-block"
        disabled={planBusy}
        onClick={() => {
          toast('Generating a fresh design for your plot…', 'info');
          void regenerate();
        }}
      >
        <Icon name={planBusy ? 'loader' : 'sparkles'} size={15} className={planBusy ? 'spin' : ''} />
        Generate design on this plot
      </button>
      <div className="muted" style={{ fontSize: 11, textAlign: 'center', marginTop: 8 }}>
        Uses your current style, programme and features.
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scene object inspector — every placed asset is fully editable
// ---------------------------------------------------------------------------

function ObjectInspector({ id }: { id: string }) {
  const obj = useStudio((s) => s.state.design.objects.find((o) => o.id === id));
  const floors = useStudio((s) => s.state.design.floors);
  const updateObject = useStudio((s) => s.updateObject);
  const removeObject = useStudio((s) => s.removeObject);
  const duplicateObject = useStudio((s) => s.duplicateObject);
  const beginGesture = useStudio((s) => s.beginGesture);
  const endGesture = useStudio((s) => s.endGesture);

  if (!obj) {
    return (
      <div className="panel-scroll">
        <div className="empty">This object no longer exists.</div>
      </div>
    );
  }

  const spec = ASSET_CATALOG[obj.asset];
  const tint = assetTint(obj.asset, obj.color);
  const label = obj.name || assetLabel(obj.asset);
  const floorLabel = obj.floor === null ? 'Outdoor · property' : floors[obj.floor]?.name ?? `Floor ${obj.floor + 1}`;
  const patch = (p: Partial<SceneObject>) => updateObject(id, p, { history: false });
  const rotateBy = (deg: number) => updateObject(id, { rotation: obj.rotation + deg });
  const floorValue = obj.floor === null ? 'out' : String(obj.floor);

  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <span className="insp-icon" style={{ background: `${tint}26`, color: tint }}>
          <Icon name={spec?.icon ?? 'cuboid'} size={19} />
        </span>
        <div className="grow">
          <div className="insp-title">{label}</div>
          <div className="insp-sub">
            {spec?.label ?? obj.asset} · {floorLabel}
          </div>
        </div>
        <span className={`badge ${obj.floor === null ? '' : 'badge-warn'}`}>{obj.floor === null ? 'Outdoor' : 'Indoor'}</span>
      </div>

      <div className="panel-section">
        <div className="section-title">Identity</div>
        <div className="field">
          <div className="field-label"><span>Display name</span></div>
          <input
            className="input input-sm"
            placeholder={assetLabel(obj.asset)}
            value={obj.name ?? ''}
            onFocus={beginGesture}
            onBlur={endGesture}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </div>
        <div className="field">
          <div className="field-label"><span>Asset type</span></div>
          <select
            className="select input-sm"
            value={obj.asset}
            onChange={(e) => updateObject(id, { asset: e.target.value })}
          >
            {Object.entries(ASSET_CATALOG).map(([k, v]) => (
              <option key={k} value={k}>{v.label}{v.indoor ? '' : ' · outdoor'}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <div className="field-label"><span>Location</span></div>
          <select
            className="select input-sm"
            value={floorValue}
            onChange={(e) => {
              const v = e.target.value;
              updateObject(id, { floor: v === 'out' ? null : Number(v) });
            }}
          >
            <option value="out">Outdoor · property grounds</option>
            {floors.map((f, fi) => (
              <option key={f.level} value={String(fi)}>Indoor · {f.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Position</div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>X</span></div>
            <NumInput value={obj.x} step={0.1} unit="m" onChange={(v) => patch({ x: v })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Y</span></div>
            <NumInput value={obj.y} step={0.1} unit="m" onChange={(v) => patch({ y: v })} />
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Dimensions</div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>Width</span></div>
            <NumInput value={obj.width} min={0.15} max={60} step={0.05} unit="m" onChange={(v) => patch({ width: v })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Length</span></div>
            <NumInput value={obj.depth} min={0.15} max={60} step={0.05} unit="m" onChange={(v) => patch({ depth: v })} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>Height</span></div>
            <NumInput value={obj.height} min={0.03} max={30} step={0.05} unit="m" onChange={(v) => patch({ height: v })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Rotation</span></div>
            <NumInput
              value={Math.round(obj.rotation)}
              min={0}
              max={360}
              step={5}
              unit="°"
              onChange={(v) => patch({ rotation: v })}
            />
          </div>
        </div>
        <div className="row" style={{ gap: 6, marginTop: 4 }}>
          <button className="btn btn-sm grow" onClick={() => rotateBy(-15)} title="Rotate −15° ( [ )">
            <Icon name="rotate" size={13} /> −15°
          </button>
          <button className="btn btn-sm grow" onClick={() => rotateBy(90)} title="Rotate 90°">
            <Icon name="rotate" size={13} /> 90°
          </button>
          <button className="btn btn-sm grow" onClick={() => rotateBy(15)} title="Rotate +15° ( ] )">
            <Icon name="rotate" size={13} /> +15°
          </button>
        </div>
        <div className="row-between" style={{ marginTop: 8 }}>
          <span className="muted" style={{ fontSize: 11 }}>Footprint</span>
          <span className="mono" style={{ fontWeight: 700 }}>{fmtM2(obj.width * obj.depth, 2)}</span>
        </div>
        <div className="row-between" style={{ marginTop: 4 }}>
          <span className="muted" style={{ fontSize: 11 }}>Volume</span>
          <span className="mono" style={{ fontWeight: 700 }}>{fmtNum(obj.width * obj.depth * obj.height, 2)} m³</span>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Colour</div>
        <div className="color-row">
          <input
            className="color-input"
            type="color"
            value={tint}
            onChange={(e) => patch({ color: e.target.value })}
            aria-label="Object colour"
          />
          <span className="mono color-hex">{tint.toUpperCase()}</span>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => updateObject(id, { color: spec?.color })}
            title="Reset to the asset's default colour"
          >
            Reset
          </button>
        </div>
        <div className="color-presets">
          {['#f6a94a', '#4cc9f0', '#8bd17c', '#ef6f6c', '#b48ef7', '#e2ddd2', '#526174', '#7a5c42'].map((c) => (
            <button
              key={c}
              className={`color-dot${tint.toLowerCase() === c ? ' active' : ''}`}
              style={{ background: c }}
              onClick={() => patch({ color: c })}
              title={`Paint ${c}`}
              aria-label={`Paint ${c}`}
            />
          ))}
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Actions</div>
        <div className="row">
          <button className="btn btn-sm grow" onClick={() => duplicateObject(id)}>
            <Icon name="copy" size={13} /> Duplicate
          </button>
          <button className="btn btn-sm btn-danger grow" onClick={() => removeObject(id)}>
            <Icon name="trash" size={13} /> Delete
          </button>
        </div>
        <div className="muted" style={{ fontSize: 11, marginTop: 8, lineHeight: 1.45 }}>
          Drag the object in the scene or plan to move it. Use arrow keys to nudge, [ and ] to rotate, Delete to remove.
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Whole-house inspector
// ---------------------------------------------------------------------------

function BuildingInspector() {
  const state = useStudio((s) => s.state);
  const openInterior = useStudio((s) => s.openInterior);
  const updateFootprint = useStudio((s) => s.updateFootprint);
  const setFloorHeight = useStudio((s) => s.setFloorHeight);
  const updateRoof = useStudio((s) => s.updateRoof);
  const updateStyle = useStudio((s) => s.updateStyle);

  const { design } = state;
  const fp = design.footprint;
  const st = STYLES[design.style];
  const roomCount = design.floors.reduce((n, f) => n + f.rooms.length, 0);
  const totalHeight = design.floors.reduce((n, f) => n + f.height, 0);
  const fpPatch = (p: Partial<{ x: number; y: number; width: number; height: number }>) =>
    updateFootprint(p, { history: false });

  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <span className="insp-icon" style={{ background: 'rgba(246,169,74,0.16)', color: '#f6a94a' }}>
          <Icon name="building" size={19} />
        </span>
        <div className="grow">
          <div className="insp-title">{design.name}</div>
          <div className="insp-sub">
            Whole house · {design.floors.length} floor{design.floors.length === 1 ? '' : 's'} · {st?.label ?? design.style}
          </div>
        </div>
        <span className="badge badge-warn">House</span>
      </div>

      <div className="panel-section">
        <div className="section-title">Interior views</div>
        <div className="interior-cta-row">
          <button className="interior-cta" data-building-action="map" onClick={() => openInterior('map')}>
            <span className="interior-cta-icon map"><Icon name="map" size={18} /></span>
            <span>
              <b>Interior map</b>
              <small>Whole property + editable floor plans</small>
            </span>
          </button>
          <button className="interior-cta" data-building-action="3d" onClick={() => openInterior('3d')}>
            <span className="interior-cta-icon sofa"><Icon name="sofa" size={18} /></span>
            <span>
              <b>Interior 3D</b>
              <small>Walk room to room &amp; decorate</small>
            </span>
          </button>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Footprint</div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>X</span></div>
            <NumInput value={fp.x} step={0.1} unit="m" onChange={(v) => fpPatch({ x: v })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Y</span></div>
            <NumInput value={fp.y} step={0.1} unit="m" onChange={(v) => fpPatch({ y: v })} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>Width</span></div>
            <NumInput value={fp.width} min={3} max={500} step={0.1} unit="m" onChange={(v) => fpPatch({ width: v })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Length</span></div>
            <NumInput value={fp.height} min={3} max={500} step={0.1} unit="m" onChange={(v) => fpPatch({ height: v })} />
          </div>
        </div>
        <div className="muted" style={{ fontSize: 11, marginTop: 4, lineHeight: 1.45 }}>
          Rooms and indoor objects scale with the footprint. Footprint {fmtM(fp.width)} × {fmtM(fp.height)} = {fmtM2(fp.width * fp.height, 1)}.
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Storey heights</div>
        <div className="card">
          {design.floors.map((f, fi) => (
            <div key={f.level} className="floor-height-row">
              <span className="floor-height-name">
                <span className="floor-idx">{f.level === 0 ? 'G' : f.level}</span>
                {f.name}
              </span>
              <div style={{ width: 128 }}>
                <NumInput
                  value={f.height}
                  min={2.3}
                  max={7}
                  step={0.1}
                  unit="m"
                  onChange={(v) => setFloorHeight(fi, v, { history: false })}
                />
              </div>
            </div>
          ))}
          <div className="muted" style={{ fontSize: 10.5, marginTop: 6, lineHeight: 1.4 }}>
            Total building height {totalHeight.toFixed(2)} m. Changes update the 3D shell and interior ceilings instantly.
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Roof</div>
        <div className="card">
          <div className="segmented" style={{ marginBottom: 10 }}>
            <button
              className={`seg-btn ${design.roof.type === 'flat' ? 'active amber' : ''}`}
              onClick={() => updateRoof({ type: 'flat' })}
              data-roof="flat"
            >
              Flat roof
            </button>
            <button
              className={`seg-btn ${design.roof.type === 'gable' ? 'active amber' : ''}`}
              onClick={() => updateRoof({ type: 'gable' })}
              data-roof="gable"
            >
              Gable roof
            </button>
          </div>
          <RangeField
            label="Pitch"
            value={design.roof.pitch}
            min={10}
            max={55}
            step={1}
            display={`${Math.round(design.roof.pitch)}°`}
            onChange={(v) => updateRoof({ pitch: v }, { history: false })}
          />
          <RangeField
            label="Eave overhang"
            value={design.roof.overhang}
            min={0.15}
            max={1.4}
            step={0.05}
            display={`${design.roof.overhang.toFixed(2)} m`}
            onChange={(v) => updateRoof({ overhang: v }, { history: false })}
          />
          <div className="toggle-row">
            <span className="row" style={{ gap: 7 }}>
              <Icon name="sun" size={14} />
              Rooftop solar array
            </span>
            <button
              className={`toggle ${design.roof.solar ? 'on' : ''}`}
              aria-label="Toggle rooftop solar"
              onClick={() => updateRoof({ solar: !design.roof.solar })}
            />
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Facade &amp; style</div>
        <div className="card">
          <div className="field" style={{ marginBottom: 8 }}>
            <div className="field-label"><span>Facade style</span></div>
            <select className="select input-sm" value={design.style} onChange={(e) => updateStyle(e.target.value)}>
              {Object.entries(STYLES).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>
          {st && <div className="muted" style={{ fontSize: 11, lineHeight: 1.4, marginBottom: 8 }}>{st.description}</div>}
          {st && (
            <div className="swatch-row">
              {[st.palette.wall, st.palette.wallAccent, st.palette.roof, st.palette.glass, st.palette.door, st.palette.floor].map((c) => (
                <span key={c} className="swatch" style={{ background: c }} />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Summary</div>
        <div className="card-soft">
          <div className="kv"><span className="k">Footprint</span><span className="v mono">{fmtM(fp.width)} × {fmtM(fp.height)} m</span></div>
          <div className="kv"><span className="k">Floor area</span><span className="v mono">{fmtM2(fp.width * fp.height * design.floors.length, 0)}</span></div>
          <div className="kv"><span className="k">Total height</span><span className="v mono">{totalHeight.toFixed(2)} m</span></div>
          <div className="kv"><span className="k">Rooms</span><span className="v mono">{roomCount}</span></div>
          <div className="kv"><span className="k">Placed assets</span><span className="v mono">{design.objects.length}</span></div>
          <div className="kv"><span className="k">Roof</span><span className="v">{design.roof.type === 'gable' ? `Gable · ${Math.round(design.roof.pitch)}°` : 'Flat'}</span></div>
        </div>
      </div>

      <div className="callout">
        <Icon name="info" size={13} />
        <span>Click any room floor in cutaway mode to edit that room, or click the house in the 3D studio to choose an interior view.</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Room / feature inspectors
// ---------------------------------------------------------------------------

function RoomInspector({ floorIdx, room }: { floorIdx: number; room: Room }) {
  const updateRoom = useStudio((s) => s.updateRoom);
  const removeRoom = useStudio((s) => s.removeRoom);
  const duplicateRoom = useStudio((s) => s.duplicateRoom);
  const openInterior = useStudio((s) => s.openInterior);
  const floor = useStudio((s) => s.state.design.floors[floorIdx]);
  const spec = ROOM_CATALOG[room.type];
  const color = ROOM_TYPE_COLOR(room.type);
  const area = room.width * room.height;

  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <span className="insp-icon" style={{ background: `${color}22`, color }}>
          <Icon name={spec?.icon ?? 'square'} size={19} />
        </span>
        <div className="grow">
          <div className="insp-title">{room.name}</div>
          <div className="insp-sub">{floor?.name ?? `Floor ${floorIdx + 1}`} · {spec?.label ?? room.type}</div>
        </div>
        <span className="badge badge-warn">{fmtM2(area, 1)}</span>
      </div>

      <div className="panel-section">
        <div className="section-title">Identity</div>
        <div className="field">
          <div className="field-label"><span>Room name</span></div>
          <input
            className="input input-sm"
            value={room.name}
            onFocus={() => useStudio.getState().beginGesture()}
            onBlur={() => useStudio.getState().endGesture()}
            onChange={(e) => updateRoom(floorIdx, room.id, { name: e.target.value }, { history: false })}
          />
        </div>
        <div className="field">
          <div className="field-label"><span>Room type</span></div>
          <select
            className="select input-sm"
            value={room.type}
            onChange={(e) => {
              const type = e.target.value;
              const label = ROOM_CATALOG[type]?.label.split(' / ')[0] ?? type;
              updateRoom(floorIdx, room.id, { type, name: label });
            }}
          >
            {Object.entries(ROOM_CATALOG).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Position & size</div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>X</span></div>
            <NumInput value={room.x} step={0.1} unit="m" onChange={(v) => updateRoom(floorIdx, room.id, { x: v }, { history: false })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Y</span></div>
            <NumInput value={room.y} step={0.1} unit="m" onChange={(v) => updateRoom(floorIdx, room.id, { y: v }, { history: false })} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>Width</span></div>
            <NumInput value={room.width} min={0.8} step={0.1} unit="m" onChange={(v) => updateRoom(floorIdx, room.id, { width: v }, { history: false })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Depth</span></div>
            <NumInput value={room.height} min={0.8} step={0.1} unit="m" onChange={(v) => updateRoom(floorIdx, room.id, { height: v }, { history: false })} />
          </div>
        </div>
        <div className="row-between" style={{ marginTop: 4 }}>
          <span className="muted" style={{ fontSize: 11 }}>Floor area</span>
          <span className="mono" style={{ fontWeight: 700 }}>{fmtM2(area, 1)}</span>
        </div>
        <div className="row-between" style={{ marginTop: 4 }}>
          <span className="muted" style={{ fontSize: 11 }}>Proportion</span>
          <span className="mono" style={{ fontWeight: 700 }}>{(Math.max(room.width / room.height, room.height / room.width)).toFixed(2)} : 1</span>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Interior</div>
        <div className="interior-cta-row">
          <button className="interior-cta" data-room-action="3d" onClick={() => openInterior('3d', room.id)}>
            <span className="interior-cta-icon sofa"><Icon name="sofa" size={18} /></span>
            <span>
              <b>Open in Interior 3D</b>
              <small>Step inside &amp; decorate {room.name}</small>
            </span>
          </button>
          <button className="interior-cta" data-room-action="map" onClick={() => openInterior('map', room.id)}>
            <span className="interior-cta-icon map"><Icon name="map" size={18} /></span>
            <span>
              <b>Edit on interior map</b>
              <small>Whole property + floor plans</small>
            </span>
          </button>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Actions</div>
        <div className="row">
          <button className="btn btn-sm grow" onClick={() => duplicateRoom(floorIdx, room.id)}>
            <Icon name="copy" size={13} /> Duplicate
          </button>
          <button className="btn btn-sm btn-danger grow" onClick={() => removeRoom(floorIdx, room.id)}>
            <Icon name="trash" size={13} /> Delete room
          </button>
        </div>
        <div className="muted" style={{ fontSize: 11, marginTop: 8, lineHeight: 1.45 }}>
          Drag rooms directly on the plan to move them. Drag the corner handle to resize. Arrow keys nudge the selection.
        </div>
      </div>
    </div>
  );
}

function FeatureInspector({ id }: { id: string }) {
  const feature = useStudio((s) => s.state.design.features.find((f) => f.id === id));
  const updateFeature = useStudio((s) => s.updateFeature);
  const removeFeature = useStudio((s) => s.removeFeature);
  if (!feature) {
    return <div className="panel-scroll"><div className="empty">This feature no longer exists.</div></div>;
  }
  const spec = FEATURE_CATALOG[feature.type];
  const color = FEATURE_TYPE_COLOR(feature.type);
  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <span className="insp-icon" style={{ background: `${color}22`, color }}>
          <Icon name={spec?.icon ?? 'square'} size={19} />
        </span>
        <div className="grow">
          <div className="insp-title">{FEATURE_LABEL(feature.type)}</div>
          <div className="insp-sub">Site feature · position, size &amp; height</div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Position & size</div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>X</span></div>
            <NumInput value={feature.x} step={0.1} unit="m" onChange={(v) => updateFeature(id, { x: v }, { history: false })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Y</span></div>
            <NumInput value={feature.y} step={0.1} unit="m" onChange={(v) => updateFeature(id, { y: v }, { history: false })} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>Width</span></div>
            <NumInput value={feature.width} min={0.8} step={0.1} unit="m" onChange={(v) => updateFeature(id, { width: v }, { history: false })} />
          </div>
          <div className="field">
            <div className="field-label"><span>Depth</span></div>
            <NumInput value={feature.height} min={0.8} step={0.1} unit="m" onChange={(v) => updateFeature(id, { height: v }, { history: false })} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <div className="field-label"><span>Height</span></div>
            <NumInput
              value={feature.vertical ?? spec?.vertical ?? 1}
              min={0.02}
              max={40}
              step={0.05}
              unit="m"
              onChange={(v) => updateFeature(id, { vertical: v }, { history: false })}
            />
          </div>
          <div className="field">
            <div className="field-label"><span>Footprint</span></div>
            <div className="static-value">{fmtM2(feature.width * feature.height, 1)}</div>
          </div>
        </div>
      </div>

      <button className="btn btn-sm btn-danger btn-block" onClick={() => removeFeature(id)}>
        <Icon name="trash" size={13} /> Remove feature
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Design overview inspector
// ---------------------------------------------------------------------------

function DesignInspector() {
  const state = useStudio((s) => s.state);
  const simulation = useStudio((s) => s.simulation);
  const activeFloor = useStudio((s) => s.activeFloor);
  const selection = useStudio((s) => s.selection);
  const select = useStudio((s) => s.select);
  const setActiveFloor = useStudio((s) => s.setActiveFloor);
  const regenerate = useStudio((s) => s.regenerate);
  const toggleSolar = useStudio((s) => s.toggleSolar);
  const applyScenario = useStudio((s) => s.applyScenario);
  const scenarioBusy = useStudio((s) => s.scenarioBusy);
  const planBusy = useStudio((s) => s.planBusy);
  const removeFeature = useStudio((s) => s.removeFeature);
  const openInterior = useStudio((s) => s.openInterior);

  const { design, land } = state;
  const floor = design.floors[activeFloor];
  const fpArea = design.footprint.width * design.footprint.height;
  const builtArea = fpArea * design.floors.length;
  const coverage = (fpArea / Math.max(1, land.area)) * 100;
  const tmpl = TEMPLATES.find((t) => t.id === design.templateId);
  const styleLabel = STYLES[design.style]?.label ?? design.style;

  return (
    <div className="panel-scroll">
      <div className="insp-head">
        <span className="insp-icon" style={{ background: 'rgba(246,169,74,0.16)', color: '#f6a94a' }}>
          <Icon name="building" size={19} />
        </span>
        <div className="grow">
          <div className="insp-title">{design.name}</div>
          <div className="insp-sub">
            {tmpl ? `${tmpl.name} · ` : ''}{styleLabel} · {QUALITY_LABELS[design.quality] ?? design.quality}
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="stat-grid">
          <div className="stat">
            <div className="stat-label">Built area</div>
            <div className="stat-value">{fmtNum(builtArea, 0)}<small>m²</small></div>
            <div className="stat-sub">{design.floors.length} floor{design.floors.length > 1 ? 's' : ''} × {fmtNum(fpArea, 0)} m²</div>
          </div>
          <div className="stat">
            <div className="stat-label">Coverage</div>
            <div className="stat-value">{coverage.toFixed(1)}<small>%</small></div>
            <div className="stat-sub">limit {(land.maxCoverage * 100).toFixed(0)}%</div>
          </div>
          <div className="stat">
            <div className="stat-label">Estimated cost</div>
            <div className="stat-value" style={{ fontSize: 14 }}>{fmtMoney(simulation?.cost.total ?? 0, land.currency)}</div>
            <div className="stat-sub">budget {fmtMoney(land.budget, land.currency)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Performance</div>
            <div className="stat-value">{simulation ? simulation.scores.overall.toFixed(0) : '—'}<small>/100</small></div>
            <div className="stat-sub">{simulation ? `${simulation.zoning.passed}/${simulation.zoning.total} zoning checks` : 'simulating…'}</div>
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Interior design</div>
        <div className="interior-cta-row">
          <button className="interior-cta" data-design-action="map" onClick={() => openInterior('map')}>
            <span className="interior-cta-icon map"><Icon name="map" size={18} /></span>
            <span>
              <b>Interior map</b>
              <small>Property + editable floor plans</small>
            </span>
          </button>
          <button className="interior-cta" data-design-action="3d" onClick={() => openInterior('3d')}>
            <span className="interior-cta-icon sofa"><Icon name="sofa" size={18} /></span>
            <span>
              <b>Interior 3D</b>
              <small>Walk in &amp; decorate rooms</small>
            </span>
          </button>
        </div>
        <div className="muted" style={{ fontSize: 11, marginTop: 8, lineHeight: 1.45 }}>
          {design.floors.reduce((n, f) => n + f.rooms.length, 0)} rooms · {design.objects.length} placed asset
          {design.objects.length === 1 ? '' : 's'} across the house and grounds.
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Design controls</div>
        <div className="card">
          <div className="toggle-row">
            <span className="row" style={{ gap: 7 }}>
              <Icon name="sun" size={14} />
              Rooftop solar array
            </span>
            <button
              className={`toggle ${design.roof.solar ? 'on' : ''}`}
              aria-label="Toggle rooftop solar"
              disabled={scenarioBusy !== null}
              onClick={() => void toggleSolar()}
            />
          </div>
          <div className="toggle-row">
            <span className="row" style={{ gap: 7 }}>
              <Icon name="layers" size={14} />
              Storeys
            </span>
            <span className="row" style={{ gap: 6 }}>
              <span className="mono" style={{ fontWeight: 700 }}>{design.floors.length}</span>
              <button
                className="btn btn-sm"
                disabled={scenarioBusy !== null || planBusy}
                onClick={() => void applyScenario('add_floor')}
                title="Add another storey with the same footprint"
              >
                <Icon name={scenarioBusy === 'add_floor' ? 'loader' : 'plus'} size={12} className={scenarioBusy === 'add_floor' ? 'spin' : ''} />
                Floor
              </button>
            </span>
          </div>
          <div className="divider" />
          <div className="field-row">
            <div className="field" style={{ marginBottom: 0 }}>
              <div className="field-label"><span>Facade style</span></div>
              <select
                className="select input-sm"
                value={design.style}
                disabled={planBusy}
                onChange={(e) => void regenerate({ style: e.target.value }, { toast: 'Facade style updated.' })}
              >
                {Object.entries(STYLES).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <div className="field-label"><span>Quality</span></div>
              <select
                className="select input-sm"
                value={design.quality}
                disabled={planBusy}
                onChange={(e) => void regenerate({ quality: e.target.value }, { toast: 'Finish quality updated.' })}
              >
                {Object.entries(QUALITY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field" style={{ marginTop: 10, marginBottom: 0 }}>
            <div className="field-label"><span>Building type</span></div>
            <select
              className="select input-sm"
              value={design.buildingType}
              disabled={planBusy}
              onChange={(e) => void regenerate({ buildingType: e.target.value }, { toast: 'Programme updated.' })}
            >
              {BUILDING_TYPES.map((b) => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">
          <span>Rooms · {floor?.name ?? 'Floor'}</span>
          <span className="count">{floor?.rooms.length ?? 0}</span>
        </div>
        {design.floors.length > 1 && (
          <div className="segmented" style={{ marginBottom: 8 }}>
            {design.floors.map((f) => (
              <button
                key={f.level}
                className={`seg-btn ${activeFloor === f.level ? 'active amber' : ''}`}
                onClick={() => setActiveFloor(f.level)}
              >
                {f.name.replace(' Floor', '')}
              </button>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {floor?.rooms.length === 0 && (
            <div className="empty" style={{ padding: 14 }}>
              No rooms on this floor yet. Switch to Plan mode to draw or drag rooms here.
            </div>
          )}
          {floor?.rooms.map((r) => {
            const active = selection?.kind === 'room' && selection.id === r.id;
            return (
              <button
                key={r.id}
                className={`room-list-item ${active ? 'active' : ''}`}
                onClick={() => select({ kind: 'room', id: r.id, floor: floor.level })}
              >
                <span className="room-dot" style={{ background: ROOM_TYPE_COLOR(r.type) }} />
                <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                <span className="room-area">{fmtNum(r.width * r.height, 0)} m²</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">
          <span>Site features</span>
          <span className="count">{design.features.length + (design.roof.solar ? 1 : 0)}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {design.features.map((f) => {
            const active = selection?.kind === 'feature' && selection.id === f.id;
            return (
              <div key={f.id} className={`room-list-item ${active ? 'active' : ''}`} onClick={() => select({ kind: 'feature', id: f.id })} role="button" tabIndex={0}>
                <span className="room-dot" style={{ background: FEATURE_TYPE_COLOR(f.type) }} />
                <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{FEATURE_LABEL(f.type)}</span>
                <span className="room-area">{fmtNum(f.width, 1)} × {fmtNum(f.height, 1)} m</span>
                <button
                  className="icon-btn"
                  style={{ width: 22, height: 22 }}
                  title="Remove feature"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFeature(f.id);
                  }}
                >
                  <Icon name="x" size={12} />
                </button>
              </div>
            );
          })}
          <div className="room-list-item" style={{ cursor: 'default' }}>
            <span className="room-dot" style={{ background: design.roof.solar ? '#ffd166' : 'rgba(148,163,184,0.3)' }} />
            <span className="grow" style={{ opacity: design.roof.solar ? 1 : 0.55 }}>Rooftop solar</span>
            <span className="room-area">{design.roof.solar ? `${simulation?.solar.capacityKw.toFixed(1) ?? '—'} kW` : 'not installed'}</span>
          </div>
        </div>
      </div>

      <div className="panel-section">
        <div className="section-title">Plot</div>
        <div className="card-soft">
          <div className="kv"><span className="k">Dimensions</span><span className="v mono">{land.width} × {land.height} m</span></div>
          <div className="kv"><span className="k">Area</span><span className="v mono">{fmtM2(land.area)}</span></div>
          <div className="kv"><span className="k">Soil</span><span className="v">{SOILS[land.soil]?.label ?? land.soil}</span></div>
          <div className="kv"><span className="k">Road side</span><span className="v">{SIDE_LABELS[land.roadSide]}</span></div>
          <div className="kv"><span className="k">Facing</span><span className="v">{SIDE_LABELS[land.orientation]}</span></div>
          <div className="kv"><span className="k">Footprint</span><span className="v mono">{fmtM(design.footprint.width)} × {fmtM(design.footprint.height)}</span></div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compact ArchAI chat (right panel tab)
// ---------------------------------------------------------------------------

const QUICK_PROMPTS = [
  'What can be done to improve this?',
  'Add solar panels',
  'What happens if I add a floor?',
  'What happens if I add a pool?',
];

function MiniChat() {
  const messages = useStudio((s) => s.messages);
  const aiBusy = useStudio((s) => s.aiBusy);
  const sendPrompt = useStudio((s) => s.sendPrompt);
  const setMode = useStudio((s) => s.setMode);
  const resetChat = useStudio((s) => s.resetChat);
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, aiBusy]);

  const submit = (value?: string) => {
    const prompt = (value ?? text).trim();
    if (!prompt || aiBusy) return;
    setText('');
    void sendPrompt(prompt);
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');

  return (
    <div className="mini-chat">
      <div className="mini-chat-scroll">
        {messages.length === 0 && (
          <>
            <div className="callout">
              <Icon name="brain" size={14} />
              <span>ArchAI runs entirely on your machine — describe a building or ask what happens if you change something.</span>
            </div>
            <div className="suggestions">
              {QUICK_PROMPTS.map((q) => (
                <button key={q} className="suggestion-chip" onClick={() => submit(q)}>{q}</button>
              ))}
            </div>
          </>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`mini-bubble ${m.role}`}>
            {m.text}
            {m.role === 'assistant' && m.understood && m.understood.length > 0 && (
              <div className="understood-chips">
                {m.understood.slice(0, 6).map((u, i) => (
                  <span key={i} className="understood-chip"><b>{u.label}</b> {u.value}</span>
                ))}
              </div>
            )}
          </div>
        ))}
        {aiBusy && (
          <div className="typing">
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span style={{ marginLeft: 4 }}>Thinking locally…</span>
          </div>
        )}
        {!aiBusy && lastAssistant?.suggestions && lastAssistant.suggestions.length > 0 && (
          <div className="suggestions">
            {lastAssistant.suggestions.slice(0, 4).map((s) => (
              <button key={s} className="suggestion-chip" onClick={() => submit(s)}>{s}</button>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>
      <div className="mini-chat-compose">
        <div className="chat-input-row" style={{ padding: '5px 5px 5px 10px', borderRadius: 12 }}>
          <textarea
            className="chat-input"
            rows={1}
            placeholder="Ask ArchAI…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <button className="chat-send" style={{ width: 32, height: 32, borderRadius: 9 }} disabled={aiBusy || !text.trim()} onClick={() => submit()} aria-label="Send">
            <Icon name="send" size={14} />
          </button>
        </div>
        <div className="row-between" style={{ marginTop: 6 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode('ai')}>
            <Icon name="maximize" size={12} /> Open full ArchAI
          </button>
          {messages.length > 0 && (
            <button className="btn btn-ghost btn-sm" onClick={resetChat}>
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel shell
// ---------------------------------------------------------------------------

export default function RightPanel() {
  const mode = useStudio((s) => s.mode);
  const selection = useStudio((s) => s.selection);
  const rightTab = useStudio((s) => s.ui.rightTab);
  const ui = useStudio((s) => s.ui);
  const activeFloor = useStudio((s) => s.activeFloor);
  const setUI = useStudio((s) => s.setUI);
  const state = useStudio((s) => s.state);

  const room = selection?.kind === 'room' ? state.design.floors[selection.floor]?.rooms.find((r) => r.id === selection.id) : undefined;
  const interiorRoom =
    mode === 'interior'
      ? state.design.floors[activeFloor]?.rooms.find((r) => r.id === ui.interiorRoomId) ??
        state.design.floors[activeFloor]?.rooms[0]
      : undefined;

  let body: ReactNode;
  if (mode === 'land') {
    body = <LandInspector />;
  } else if (selection?.kind === 'room' && room) {
    body = <RoomInspector floorIdx={selection.floor} room={room} />;
  } else if (selection?.kind === 'feature') {
    body = <FeatureInspector id={selection.id} />;
  } else if (selection?.kind === 'object') {
    body = <ObjectInspector id={selection.id} />;
  } else if (selection?.kind === 'building') {
    body = <BuildingInspector />;
  } else if (mode === 'interior' && interiorRoom) {
    body = <RoomInspector floorIdx={activeFloor} room={interiorRoom} />;
  } else if (mode === 'interior') {
    body = <BuildingInspector />;
  } else {
    body = <DesignInspector />;
  }

  if (mode === 'ai') {
    return (
      <aside className="right-panel">
        <div className="right-tabs">
          <div className="right-tab active" style={{ cursor: 'default' }}>
            <Icon name="sliders" size={14} /> Design overview
          </div>
        </div>
        {body}
      </aside>
    );
  }

  return (
    <aside className="right-panel">
      <div className="right-tabs">
        <button
          className={`right-tab ${rightTab === 'inspect' ? 'active' : ''}`}
          onClick={() => setUI({ rightTab: 'inspect' })}
        >
          <Icon name="sliders" size={14} /> Inspector
        </button>
        <button
          className={`right-tab ${rightTab === 'archai' ? 'active' : ''}`}
          onClick={() => setUI({ rightTab: 'archai' })}
        >
          <span className="ai-dot" /> ArchAI
        </button>
      </div>
      {rightTab === 'archai' ? <MiniChat /> : body}
    </aside>
  );
}
