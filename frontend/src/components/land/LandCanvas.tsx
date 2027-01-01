import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { useStudio } from '../../store/studio';
import { Icon } from '../../ui/Icon';
import { SOILS, SIDE_LABELS } from '../../data/catalog';
import type { Pt } from '../../types';
import { bbox, fmtM2, polygonArea } from '../../lib/format';

interface VB {
  x: number;
  y: number;
  w: number;
  h: number;
}

function clientToWorld(svg: SVGSVGElement, clientX: number, clientY: number, vb: VB): Pt {
  const rect = svg.getBoundingClientRect();
  const scale = Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
  const offX = (rect.width - vb.w * scale) / 2;
  const offY = (rect.height - vb.h * scale) / 2;
  return {
    x: vb.x + (clientX - rect.left - offX) / scale,
    y: vb.y + (clientY - rect.top - offY) / scale,
  };
}

function insetPolygon(pts: Pt[], d: number): Pt[] {
  const n = pts.length;
  if (n < 3 || d <= 0) return pts;
  const cx = pts.reduce((s, p) => s + p.x, 0) / n;
  const cy = pts.reduce((s, p) => s + p.y, 0) / n;
  const lines: { px: number; py: number; dx: number; dy: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    let nx = -dy;
    let ny = dx;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (nx * (cx - mx) + ny * (cy - my) < 0) {
      nx = -nx;
      ny = -ny;
    }
    lines.push({ px: a.x + nx * d, py: a.y + ny * d, dx, dy });
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i - 1 + n) % n];
    const l2 = lines[i];
    const det = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(det) < 1e-6) {
      out.push({ x: l2.px, y: l2.py });
      continue;
    }
    const t = ((l2.px - l1.px) * l2.dy - (l2.py - l1.py) * l2.dx) / det;
    out.push({ x: l1.px + l1.dx * t, y: l1.py + l1.dy * t });
  }
  return out;
}

const ptsStr = (pts: Pt[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');

export default function LandCanvas() {
  const land = useStudio((s) => s.state.land);
  const footprint = useStudio((s) => s.state.design.footprint);
  const landTool = useStudio((s) => s.landTool);
  const setLandTool = useStudio((s) => s.setLandTool);
  const updateLandPoints = useStudio((s) => s.updateLandPoints);
  const selection = useStudio((s) => s.selection);
  const select = useStudio((s) => s.select);
  const toast = useStudio((s) => s.toast);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState<Pt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [rectStart, setRectStart] = useState<Pt | null>(null);
  const [rectNow, setRectNow] = useState<Pt | null>(null);

  // reset any in-progress draft when switching tools
  useEffect(() => {
    setDraft([]);
    setRectStart(null);
    setRectNow(null);
    setCursor(null);
  }, [landTool]);

  const pts = land.points;
  const b = useMemo(() => bbox(pts), [pts]);
  const extent = Math.max(b.x1 - b.x0, b.y1 - b.y0, 10);
  const fs = extent * 0.022;
  const pad = Math.max(5, extent * 0.15, fs * 4);
  const vb: VB = useMemo(
    () => ({ x: b.x0 - pad, y: b.y0 - pad, w: b.x1 - b.x0 + pad * 2, h: b.y1 - b.y0 + pad * 2 }),
    [b.x0, b.y0, b.x1, b.y1, pad],
  );

  const toWorld = (e: { clientX: number; clientY: number }): Pt | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    return clientToWorld(svg, e.clientX, e.clientY, vb);
  };

  const round1 = (v: number) => Math.round(v * 10) / 10;
  const snap = (p: Pt): Pt => ({ x: round1(p.x), y: round1(p.y) });

  // --- keyboard handling for draft polygon ---
  useEffect(() => {
    if (landTool !== 'draw') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraft([]);
      } else if (e.key === 'Enter') {
        if (draft.length >= 3) {
          updateLandPoints(draft);
          setDraft([]);
          setLandTool('edit');
          toast('Plot boundary updated from your drawing.', 'success');
        }
      } else if (e.key === 'Backspace' && draft.length > 0) {
        e.preventDefault();
        setDraft((d) => d.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [landTool, draft, updateLandPoints, setLandTool, toast]);

  // -------------------------------------------------------------------------
  // Canvas pointer handlers
  // -------------------------------------------------------------------------
  const onSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const w = toWorld(e);
    if (!w) return;
    if (landTool === 'draw') {
      const p = snap(w);
      if (draft.length >= 3) {
        const first = draft[0];
        const closeDist = Math.hypot(p.x - first.x, p.y - first.y);
        if (closeDist < fs * 0.9) {
          updateLandPoints(draft);
          setDraft([]);
          setLandTool('edit');
          toast('Plot boundary closed from your drawing.', 'success');
          return;
        }
      }
      setDraft((d) => [...d, p]);
    } else if (landTool === 'rectangle') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setRectStart(snap(w));
      setRectNow(snap(w));
    } else {
      select(null);
    }
  };

  const onSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const w = toWorld(e);
    if (!w) return;
    if (landTool === 'draw') {
      setCursor(snap(w));
    } else if (landTool === 'rectangle' && rectStart) {
      setRectNow(snap(w));
    }
  };

  const onSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (landTool === 'rectangle' && rectStart) {
      const w = toWorld(e);
      const end = snap(w ?? rectStart);
      const x0 = Math.min(rectStart.x, end.x);
      const y0 = Math.min(rectStart.y, end.y);
      const rw = Math.abs(end.x - rectStart.x);
      const rh = Math.abs(end.y - rectStart.y);
      setRectStart(null);
      setRectNow(null);
      if (rw >= 3 && rh >= 3) {
        updateLandPoints([
          { x: x0, y: y0 },
          { x: round1(x0 + rw), y: y0 },
          { x: round1(x0 + rw), y: round1(y0 + rh) },
          { x: x0, y: round1(y0 + rh) },
        ]);
        setLandTool('edit');
        toast(`Rectangular plot set to ${rw.toFixed(1)} × ${rh.toFixed(1)} m.`, 'success');
      }
    }
  };

  // --- vertex drag ---
  const onVertexDown = (e: React.PointerEvent<SVGCircleElement>, index: number) => {
    if (landTool !== 'edit') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    useStudio.getState().beginGesture();
    setDragIndex(index);
    select({ kind: 'vertex', index });
  };

  const onVertexMove = (e: React.PointerEvent<SVGCircleElement>) => {
    if (dragIndex === null) return;
    const w = toWorld(e);
    if (!w) return;
    const p = snap(w);
    const next = pts.map((q, i) => (i === dragIndex ? p : q));
    useStudio.getState().beginGesture();
    updateLandPoints(next, { history: false });
  };

  const onVertexUp = (e: React.PointerEvent<SVGCircleElement>, index: number) => {
    if (dragIndex === null) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setDragIndex(null);
    useStudio.getState().endGesture();
    // clicking (no move) should not create a redundant undo entry — gesture diff handles that
    select({ kind: 'vertex', index });
  };

  const insertMidpoint = (edgeIndex: number) => {
    const a = pts[edgeIndex];
    const c = pts[(edgeIndex + 1) % pts.length];
    const mid = { x: round1((a.x + c.x) / 2), y: round1((a.y + c.y) / 2) };
    const next = [...pts.slice(0, edgeIndex + 1), mid, ...pts.slice(edgeIndex + 1)];
    updateLandPoints(next);
    select({ kind: 'vertex', index: edgeIndex + 1 });
  };

  const removeVertex = (index: number) => {
    if (pts.length <= 3) {
      toast('A plot needs at least 3 corners.', 'warn');
      return;
    }
    updateLandPoints(pts.filter((_, i) => i !== index));
    select(null);
  };

  // --- derived drawing geometry ---
  const soil = SOILS[land.soil];
  const setbackPts = useMemo(() => {
    const inset = insetPolygon(pts, land.setback);
    if (inset.length < 3) return null;
    const orig = polygonArea(pts);
    const inner = polygonArea(inset);
    if (inner <= 1 || inner > orig) return null;
    return inset;
  }, [pts, land.setback]);

  const gridStep = extent > 160 ? 20 : extent > 80 ? 10 : extent > 40 ? 5 : 1;
  const gridLines: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
  const gx0 = Math.floor(vb.x / gridStep) * gridStep;
  const gy0 = Math.floor(vb.y / gridStep) * gridStep;
  for (let x = gx0; x <= vb.x + vb.w; x += gridStep) {
    gridLines.push({ x1: x, y1: vb.y, x2: x, y2: vb.y + vb.h, major: Math.abs(x % (gridStep * 5)) < 1e-6 });
  }
  for (let y = gy0; y <= vb.y + vb.h; y += gridStep) {
    gridLines.push({ x1: vb.x, y1: y, x2: vb.x + vb.w, y2: y, major: Math.abs(y % (gridStep * 5)) < 1e-6 });
  }

  const road = land.roadSide;
  const roadW = fs * 1.5;
  const roadGap = fs * 0.6;

  const widthDimY = road === 'north' ? b.y0 - fs * 3.5 : b.y0 - fs * 1.3;
  const heightDimX = road === 'west' ? b.x0 - fs * 3.5 : b.x0 - fs * 1.3;

  const rectPreviewPts: Pt[] | null =
    rectStart && rectNow
      ? [
          { x: Math.min(rectStart.x, rectNow.x), y: Math.min(rectStart.y, rectNow.y) },
          { x: Math.max(rectStart.x, rectNow.x), y: Math.min(rectStart.y, rectNow.y) },
          { x: Math.max(rectStart.x, rectNow.x), y: Math.max(rectStart.y, rectNow.y) },
          { x: Math.min(rectStart.x, rectNow.x), y: Math.max(rectStart.y, rectNow.y) },
        ]
      : null;

  const draftNearClose =
    landTool === 'draw' && draft.length >= 3 && cursor
      ? Math.hypot(cursor.x - draft[0].x, cursor.y - draft[0].y) < fs * 0.9
      : false;

  const cursorClass = landTool === 'edit' ? '' : 'tool-draw';

  const finishDraft = () => {
    if (draft.length >= 3) {
      updateLandPoints(draft);
      setDraft([]);
      setLandTool('edit');
      toast('Plot boundary updated from your drawing.', 'success');
    }
  };

  return (
    <div className="canvas-wrap">
      <svg
        ref={svgRef}
        className={`canvas-svg ${cursorClass}`}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onSvgPointerDown}
        onPointerMove={onSvgPointerMove}
        onPointerUp={onSvgPointerUp}
        onContextMenu={(e) => {
          e.preventDefault();
          if (landTool === 'draw' && draft.length > 0) setDraft((d) => d.slice(0, -1));
        }}
      >
        <defs>
          <pattern id="soilHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="7" stroke={soil.color} strokeOpacity="0.22" strokeWidth="1.6" />
          </pattern>
          <filter id="softGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* grid */}
        {gridLines.map((l, i) => (
          <line
            key={i}
            x1={l.x1}
            y1={l.y1}
            x2={l.x2}
            y2={l.y2}
            stroke={l.major ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.09)'}
            strokeWidth={l.major ? fs * 0.035 : fs * 0.02}
          />
        ))}

        {/* road strip */}
        {road === 'south' && (
          <g>
            <rect x={b.x0} y={b.y1 + roadGap} width={b.x1 - b.x0} height={roadW} rx={roadW * 0.12} fill="rgba(100,116,139,0.18)" stroke="rgba(148,163,184,0.4)" strokeWidth={fs * 0.04} />
            <line x1={b.x0 + 0.4} y1={b.y1 + roadGap + roadW / 2} x2={b.x1 - 0.4} y2={b.y1 + roadGap + roadW / 2} stroke="rgba(226,232,240,0.45)" strokeWidth={fs * 0.07} strokeDasharray={`${fs * 0.7} ${fs * 0.6}`} />
            <text x={(b.x0 + b.x1) / 2} y={b.y1 + roadGap + roadW * 0.36} textAnchor="middle" fontSize={fs * 0.62} fontWeight={700} letterSpacing={fs * 0.1} fill="#a9b8ca">ROAD · {SIDE_LABELS[road].toUpperCase()} SIDE</text>
          </g>
        )}
        {road === 'north' && (
          <g>
            <rect x={b.x0} y={b.y0 - roadGap - roadW} width={b.x1 - b.x0} height={roadW} rx={roadW * 0.12} fill="rgba(100,116,139,0.18)" stroke="rgba(148,163,184,0.4)" strokeWidth={fs * 0.04} />
            <line x1={b.x0 + 0.4} y1={b.y0 - roadGap - roadW / 2} x2={b.x1 - 0.4} y2={b.y0 - roadGap - roadW / 2} stroke="rgba(226,232,240,0.45)" strokeWidth={fs * 0.07} strokeDasharray={`${fs * 0.7} ${fs * 0.6}`} />
            <text x={(b.x0 + b.x1) / 2} y={b.y0 - roadGap - roadW * 0.64} textAnchor="middle" fontSize={fs * 0.62} fontWeight={700} letterSpacing={fs * 0.1} fill="#a9b8ca">ROAD · NORTH SIDE</text>
          </g>
        )}
        {road === 'east' && (
          <g>
            <rect x={b.x1 + roadGap} y={b.y0} width={roadW} height={b.y1 - b.y0} rx={roadW * 0.12} fill="rgba(100,116,139,0.18)" stroke="rgba(148,163,184,0.4)" strokeWidth={fs * 0.04} />
            <line x1={b.x1 + roadGap + roadW / 2} y1={b.y0 + 0.4} x2={b.x1 + roadGap + roadW / 2} y2={b.y1 - 0.4} stroke="rgba(226,232,240,0.45)" strokeWidth={fs * 0.07} strokeDasharray={`${fs * 0.7} ${fs * 0.6}`} />
            <text x={b.x1 + roadGap + roadW * 0.72} y={(b.y0 + b.y1) / 2} textAnchor="middle" fontSize={fs * 0.62} fontWeight={700} fill="#a9b8ca" transform={`rotate(90 ${b.x1 + roadGap + roadW * 0.72} ${(b.y0 + b.y1) / 2})`}>ROAD · EAST SIDE</text>
          </g>
        )}
        {road === 'west' && (
          <g>
            <rect x={b.x0 - roadGap - roadW} y={b.y0} width={roadW} height={b.y1 - b.y0} rx={roadW * 0.12} fill="rgba(100,116,139,0.18)" stroke="rgba(148,163,184,0.4)" strokeWidth={fs * 0.04} />
            <line x1={b.x0 - roadGap - roadW / 2} y1={b.y0 + 0.4} x2={b.x0 - roadGap - roadW / 2} y2={b.y1 - 0.4} stroke="rgba(226,232,240,0.45)" strokeWidth={fs * 0.07} strokeDasharray={`${fs * 0.7} ${fs * 0.6}`} />
            <text x={b.x0 - roadGap - roadW * 0.28} y={(b.y0 + b.y1) / 2} textAnchor="middle" fontSize={fs * 0.62} fontWeight={700} fill="#a9b8ca" transform={`rotate(-90 ${b.x0 - roadGap - roadW * 0.28} ${(b.y0 + b.y1) / 2})`}>ROAD · WEST SIDE</text>
          </g>
        )}

        {/* plot fill + hatch */}
        <polygon points={ptsStr(pts)} fill={soil.color} fillOpacity="0.14" stroke="none" />
        <polygon points={ptsStr(pts)} fill="url(#soilHatch)" stroke="none" />
        <polygon points={ptsStr(pts)} fill="none" stroke="#7dd3fc" strokeWidth={fs * 0.11} strokeLinejoin="round" filter="url(#softGlow)" />

        {/* setback line */}
        {setbackPts && (
          <polygon
            points={ptsStr(setbackPts)}
            fill="none"
            stroke="#f6a94a"
            strokeOpacity="0.75"
            strokeWidth={fs * 0.055}
            strokeDasharray={`${fs * 0.45} ${fs * 0.35}`}
          />
        )}

        {/* building footprint ghost */}
        <g opacity={0.92}>
          <rect
            x={footprint.x}
            y={footprint.y}
            width={footprint.width}
            height={footprint.height}
            rx={fs * 0.12}
            fill="rgba(246,169,74,0.16)"
            stroke="#ffca80"
            strokeWidth={fs * 0.075}
          />
          <text
            x={footprint.x + footprint.width / 2}
            y={footprint.y + footprint.height / 2 - fs * 0.12}
            textAnchor="middle"
            fontSize={fs * 0.72}
            fontWeight={800}
            fill="#ffe4bd"
            stroke="#0c141d"
            strokeWidth={fs * 0.16}
            paintOrder="stroke"
          >
            BUILDING FOOTPRINT
          </text>
          <text
            x={footprint.x + footprint.width / 2}
            y={footprint.y + footprint.height / 2 + fs * 0.82}
            textAnchor="middle"
            fontSize={fs * 0.62}
            fontWeight={600}
            fill="#ffd9a3"
            stroke="#0c141d"
            strokeWidth={fs * 0.14}
            paintOrder="stroke"
          >
            {footprint.width.toFixed(1)} × {footprint.height.toFixed(1)} m · {(footprint.width * footprint.height).toFixed(0)} m²
          </text>
        </g>

        {/* dimensions: width (top) */}
        <g stroke="#7c93ab" strokeWidth={fs * 0.04} fill="none">
          <line x1={b.x0} y1={b.y0} x2={b.x0} y2={widthDimY - fs * 0.25} strokeDasharray={`${fs * 0.15} ${fs * 0.15}`} opacity={0.55} />
          <line x1={b.x1} y1={b.y0} x2={b.x1} y2={widthDimY - fs * 0.25} strokeDasharray={`${fs * 0.15} ${fs * 0.15}`} opacity={0.55} />
          <line x1={b.x0} y1={widthDimY} x2={b.x1} y2={widthDimY} />
          <line x1={b.x0} y1={widthDimY - fs * 0.22} x2={b.x0} y2={widthDimY + fs * 0.22} />
          <line x1={b.x1} y1={widthDimY - fs * 0.22} x2={b.x1} y2={widthDimY + fs * 0.22} />
        </g>
        <text
          x={(b.x0 + b.x1) / 2}
          y={widthDimY - fs * 0.28}
          textAnchor="middle"
          fontSize={fs * 0.72}
          fontWeight={700}
          fill="#d7e4f3"
          fontFamily="ui-monospace, Menlo, monospace"
        >
          {(b.x1 - b.x0).toFixed(1)} m
        </text>

        {/* dimensions: depth (left) */}
        <g stroke="#7c93ab" strokeWidth={fs * 0.04} fill="none">
          <line x1={b.x0} y1={b.y0} x2={heightDimX - fs * 0.25} y2={b.y0} strokeDasharray={`${fs * 0.15} ${fs * 0.15}`} opacity={0.55} />
          <line x1={b.x0} y1={b.y1} x2={heightDimX - fs * 0.25} y2={b.y1} strokeDasharray={`${fs * 0.15} ${fs * 0.15}`} opacity={0.55} />
          <line x1={heightDimX} y1={b.y0} x2={heightDimX} y2={b.y1} />
          <line x1={heightDimX - fs * 0.22} y1={b.y0} x2={heightDimX + fs * 0.22} y2={b.y0} />
          <line x1={heightDimX - fs * 0.22} y1={b.y1} x2={heightDimX + fs * 0.22} y2={b.y1} />
        </g>
        <text
          x={heightDimX - fs * 0.28}
          y={(b.y0 + b.y1) / 2}
          textAnchor="middle"
          fontSize={fs * 0.72}
          fontWeight={700}
          fill="#d7e4f3"
          fontFamily="ui-monospace, Menlo, monospace"
          transform={`rotate(-90 ${heightDimX - fs * 0.28} ${(b.y0 + b.y1) / 2})`}
        >
          {(b.y1 - b.y0).toFixed(1)} m
        </text>

        {/* corner labels (compass cues) */}
        <text x={b.x0 + fs * 0.3} y={b.y0 - fs * 0.3} fontSize={fs * 0.55} fontWeight={700} fill="#8ea0b5">NW</text>
        <text x={b.x1 - fs * 0.9} y={b.y0 - fs * 0.3} fontSize={fs * 0.55} fontWeight={700} fill="#8ea0b5">NE</text>
        <text x={b.x0 + fs * 0.3} y={b.y1 + fs * 0.8} fontSize={fs * 0.55} fontWeight={700} fill="#8ea0b5">SW</text>
        <text x={b.x1 - fs * 0.9} y={b.y1 + fs * 0.8} fontSize={fs * 0.55} fontWeight={700} fill="#8ea0b5">SE</text>

        {/* draft polygon */}
        {landTool === 'draw' && draft.length > 0 && (
          <g>
            <polyline
              points={ptsStr(draftNearClose ? [...draft, draft[0]] : cursor ? [...draft, cursor] : draft)}
              fill={draft.length >= 3 ? 'rgba(125,211,252,0.12)' : 'none'}
              stroke="#7dd3fc"
              strokeWidth={fs * 0.08}
              strokeDasharray={`${fs * 0.4} ${fs * 0.3}`}
              strokeLinejoin="round"
            />
            {draft.map((p, i) => (
              <circle
                key={i}
                cx={p.x}
                cy={p.y}
                r={i === 0 ? fs * 0.34 : fs * 0.24}
                fill={i === 0 ? (draftNearClose ? '#4ade80' : '#f6a94a') : '#0c141d'}
                stroke="#7dd3fc"
                strokeWidth={fs * 0.08}
              />
            ))}
            <text
              x={draft[0].x + fs * 0.55}
              y={draft[0].y - fs * 0.5}
              fontSize={fs * 0.55}
              fontWeight={700}
              fill={draftNearClose ? '#86efac' : '#ffd18d'}
            >
              {draftNearClose ? 'Click to close' : draft.length === 1 ? 'Start' : `${draft.length} pts`}
            </text>
          </g>
        )}

        {/* rectangle preview */}
        {rectPreviewPts && (
          <g>
            <polygon points={ptsStr(rectPreviewPts)} fill="rgba(125,211,252,0.14)" stroke="#7dd3fc" strokeWidth={fs * 0.08} strokeDasharray={`${fs * 0.4} ${fs * 0.3}`} />
            <text
              x={(rectPreviewPts[0].x + rectPreviewPts[2].x) / 2}
              y={(rectPreviewPts[0].y + rectPreviewPts[2].y) / 2}
              textAnchor="middle"
              fontSize={fs * 0.72}
              fontWeight={700}
              fill="#e0f2fe"
              stroke="#0c141d"
              strokeWidth={fs * 0.16}
              paintOrder="stroke"
            >
              {Math.abs(rectPreviewPts[2].x - rectPreviewPts[0].x).toFixed(1)} × {Math.abs(rectPreviewPts[2].y - rectPreviewPts[0].y).toFixed(1)} m
            </text>
          </g>
        )}

        {/* midpoint handles (edit mode) */}
        {landTool === 'edit' &&
          pts.map((p, i) => {
            const q = pts[(i + 1) % pts.length];
            const mx = (p.x + q.x) / 2;
            const my = (p.y + q.y) / 2;
            const dist = Math.hypot(q.x - p.x, q.y - p.y);
            if (dist < fs * 0.4) return null;
            return (
              <g key={`mid-${i}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => insertMidpoint(i)} style={{ cursor: 'copy' }}>
                <circle cx={mx} cy={my} r={fs * 0.2} fill="rgba(12,20,29,0.7)" stroke="rgba(125,211,252,0.65)" strokeWidth={fs * 0.05} strokeDasharray={`${fs * 0.12} ${fs * 0.1}`} />
                <line x1={mx - fs * 0.1} y1={my} x2={mx + fs * 0.1} y2={my} stroke="#7dd3fc" strokeWidth={fs * 0.055} />
                <line x1={mx} y1={my - fs * 0.1} x2={mx} y2={my + fs * 0.1} stroke="#7dd3fc" strokeWidth={fs * 0.055} />
                <title>Insert corner on this edge</title>
              </g>
            );
          })}

        {/* vertex handles (edit mode) */}
        {landTool === 'edit' &&
          pts.map((p, i) => {
            const selected = selection?.kind === 'vertex' && selection.index === i;
            const r = fs * (selected ? 0.42 : 0.33);
            return (
              <g key={`v-${i}`}>
                {selected && (
                  <circle cx={p.x} cy={p.y} r={r * 1.75} fill="rgba(246,169,74,0.18)" stroke="rgba(246,169,74,0.5)" strokeWidth={fs * 0.05} />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r}
                  fill={selected ? '#f6a94a' : '#0c141d'}
                  stroke={selected ? '#fff2dd' : '#7dd3fc'}
                  strokeWidth={fs * 0.09}
                  style={{ cursor: dragIndex === i ? 'grabbing' : 'grab' }}
                  onPointerDown={(e) => onVertexDown(e, i)}
                  onPointerMove={onVertexMove}
                  onPointerUp={(e) => onVertexUp(e, i)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    removeVertex(i);
                  }}
                >
                  <title>{`Corner ${i + 1}: (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) — drag to move, double-click to remove`}</title>
                </circle>
              </g>
            );
          })}
      </svg>

      {/* Toolbar */}
      <div className="canvas-toolbar left">
        <button className={`tool-btn ${landTool === 'edit' ? 'active' : ''}`} onClick={() => setLandTool('edit')}>
          <Icon name="move" size={14} /> Edit corners
        </button>
        <button className={`tool-btn ${landTool === 'draw' ? 'active' : ''}`} onClick={() => setLandTool('draw')}>
          <Icon name="pen" size={14} /> Draw polygon
        </button>
        <button className={`tool-btn ${landTool === 'rectangle' ? 'active' : ''}`} onClick={() => setLandTool('rectangle')}>
          <Icon name="square" size={14} /> Drag rectangle
        </button>
        {landTool === 'draw' && (
          <>
            <span className="toolbar-sep" />
            <button className="tool-btn cyan active" disabled={draft.length < 3} onClick={finishDraft} style={{ opacity: draft.length < 3 ? 0.5 : 1 }}>
              <Icon name="check" size={14} /> Finish ({draft.length})
            </button>
            {draft.length > 0 && (
              <button className="tool-btn" onClick={() => setDraft([])}>
                <Icon name="x" size={14} /> Cancel
              </button>
            )}
          </>
        )}
      </div>

      {/* Info chips */}
      <div className="scene-overlay scene-top-right">
        <div className="scene-title-chip">
          <div>
            <div className="name">{land.name}</div>
            <div className="sub">{fmtM2(land.area)} · {land.perimeter.toFixed(1)} m perimeter · {land.points.length} corners</div>
          </div>
        </div>
      </div>

      {/* North arrow */}
      <div className="scene-overlay" style={{ bottom: 16, right: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, background: 'rgba(12,20,29,0.78)', border: '1px solid var(--line)', borderRadius: 12, padding: '8px 10px' }}>
        <svg width="34" height="40" viewBox="0 0 34 44">
          <polygon points="17,2 25,26 17,21 9,26" fill="#f6a94a" />
          <polygon points="17,2 17,21 9,26" fill="#ffd18d" />
          <text x="17" y="40" textAnchor="middle" fontSize="11" fontWeight="800" fill="#e8eef7">N</text>
        </svg>
      </div>

      {/* legend / hint */}
      <div className="canvas-legend">
        <span className="chip"><span style={{ width: 8, height: 8, borderRadius: 2, background: soil.color }} /> {soil.label} soil</span>
        <span className="chip"><span style={{ width: 12, height: 0, borderTop: '2px dashed #f6a94a' }} /> {land.setback} m setback</span>
        <span className="chip"><span style={{ width: 8, height: 8, borderRadius: 2, background: 'rgba(246,169,74,0.6)' }} /> footprint</span>
      </div>

      <div className="hint-pill">
        {landTool === 'edit' && <><Icon name="move" size={13} /> Drag corners · click + on an edge to add · double-click a corner to remove</>}
        {landTool === 'draw' && <><Icon name="pen" size={13} /> Click to place corners · click the first point or press Enter to close · Esc cancels</>}
        {landTool === 'rectangle' && <><Icon name="square" size={13} /> Drag a rectangle on the grid to set the plot</>}
      </div>

      {/* selected vertex coordinate readout */}
      {landTool === 'edit' && selection?.kind === 'vertex' && pts[selection.index] && (
        <div className="scene-overlay scene-top-left">
          <div className="scene-title-chip">
            <Icon name="crosshair" size={14} />
            <div>
              <div className="name" style={{ fontSize: 12 }}>Corner {selection.index + 1}</div>
              <div className="sub mono">x {pts[selection.index].x.toFixed(1)} · y {pts[selection.index].y.toFixed(1)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
