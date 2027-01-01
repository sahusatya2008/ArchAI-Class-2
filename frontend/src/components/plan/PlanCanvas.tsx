import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { useStudio } from '../../store/studio';
import { Icon } from '../../ui/Icon';
import {
  FEATURE_CATALOG,
  FEATURE_LABEL,
  FEATURE_TYPE_COLOR,
  ROOM_CATALOG,
  ROOM_TYPE_COLOR,
} from '../../data/catalog';
import type { Feature, Pt, Room, SceneObject } from '../../types';
import { ASSET_CATALOG, assetLabel, assetTint } from '../../data/assets';
import { bbox, clamp, fmtM2, polygonArea, rectsOverlap } from '../../lib/format';
import { hasDragPayload, readDragPayload } from '../../lib/dnd';
import { buildNavGraph } from '../../lib/nav';

interface VB {
  x: number;
  y: number;
  w: number;
  h: number;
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

function pxPerWorld(svg: SVGSVGElement, vb: VB): number {
  const rect = svg.getBoundingClientRect();
  return Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
}

function fitLabel(text: string, maxWidth: number, fontSize: number): string {
  const maxChars = Math.floor(maxWidth / (fontSize * 0.6));
  if (maxChars <= 1) return '';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

type DragState =
  | { kind: 'room-move'; floor: number; id: string; start: Pt; origX: number; origY: number }
  | { kind: 'room-resize'; floor: number; id: string; start: Pt; origW: number; origH: number }
  | { kind: 'feature-move'; id: string; start: Pt; origX: number; origY: number }
  | { kind: 'object-move'; id: string; start: Pt; origX: number; origY: number }
  | { kind: 'object-resize'; id: string; start: Pt; origW: number; origD: number }
  | { kind: 'draw'; start: Pt }
  | { kind: 'pan'; clientX: number; clientY: number; ox: number; oy: number; scale: number }
  | null;

export default function PlanCanvas({ context = 'plan' }: { context?: 'plan' | 'interior' }) {
  const state = useStudio((s) => s.state);
  const activeFloor = useStudio((s) => s.activeFloor);
  const selection = useStudio((s) => s.selection);
  const planTool = useStudio((s) => s.planTool);
  const setPlanTool = useStudio((s) => s.setPlanTool);
  const select = useStudio((s) => s.select);
  const setMode = useStudio((s) => s.setMode);
  const showPaths = useStudio((s) => s.ui.showPaths);
  const setActiveFloor = useStudio((s) => s.setActiveFloor);
  const setUI = useStudio((s) => s.setUI);
  const openInterior = useStudio((s) => s.openInterior);
  const addRoom = useStudio((s) => s.addRoom);
  const updateRoom = useStudio((s) => s.updateRoom);
  const removeRoom = useStudio((s) => s.removeRoom);
  const addFeature = useStudio((s) => s.addFeature);
  const updateFeature = useStudio((s) => s.updateFeature);
  const removeFeature = useStudio((s) => s.removeFeature);
  const addObject = useStudio((s) => s.addObject);
  const updateObject = useStudio((s) => s.updateObject);
  const removeObject = useStudio((s) => s.removeObject);
  const applyTemplate = useStudio((s) => s.applyTemplate);
  const applyScenario = useStudio((s) => s.applyScenario);
  const scenarioBusy = useStudio((s) => s.scenarioBusy);
  const planBusy = useStudio((s) => s.planBusy);
  const toast = useStudio((s) => s.toast);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [view, setView] = useState({ zoom: 1, ox: 0, oy: 0 });
  const [drag, setDrag] = useState<DragState>(null);
  const [draftRect, setDraftRect] = useState<{ a: Pt; b: Pt } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [drawType, setDrawType] = useState('living');

  const { land, design } = state;
  const floorIdx = clamp(activeFloor, 0, Math.max(0, design.floors.length - 1));
  const floor = design.floors[floorIdx];
  const fp = design.footprint;
  const pts = land.points;

  // Navigation preview: doorway portals, room-to-room links and the entry route.
  const navGraph = useMemo(
    () => buildNavGraph(floor?.rooms ?? [], fp, land.roadSide),
    [floor, fp, land.roadSide],
  );
  const navPathSegments = useMemo(() => {
    const centers = new Map<string, { x: number; y: number }>();
    for (const r of floor?.rooms ?? []) centers.set(r.id, { x: r.x + r.width / 2, y: r.y + r.height / 2 });
    const segs: { x1: number; y1: number; x2: number; y2: number; entry: boolean }[] = [];
    for (const p of navGraph.portals) {
      const mx = p.axis === 'vertical' ? p.pos : p.center;
      const my = p.axis === 'vertical' ? p.center : p.pos;
      const ca = centers.get(p.a);
      const cb = centers.get(p.b);
      if (ca) segs.push({ x1: ca.x, y1: ca.y, x2: mx, y2: my, entry: false });
      if (cb) segs.push({ x1: cb.x, y1: cb.y, x2: mx, y2: my, entry: false });
    }
    const e = navGraph.entry;
    if (e) {
      const c = centers.get(e.roomId);
      if (c) {
        const ex = e.side === 'north' || e.side === 'south' ? e.center : e.pos;
        const ey = e.side === 'north' || e.side === 'south' ? e.pos : e.center;
        segs.push({ x1: ex, y1: ey, x2: c.x, y2: c.y, entry: true });
      }
    }
    return segs;
  }, [navGraph, floor]);

  const b = useMemo(() => bbox(pts), [pts]);
  const extent = Math.max(b.x1 - b.x0, b.y1 - b.y0, 10);
  const fs = extent * 0.022;
  const pad = Math.max(4, extent * 0.13);
  const base = useMemo(
    () => ({
      x: b.x0 - pad,
      y: b.y0 - pad,
      w: b.x1 - b.x0 + pad * 2,
      h: b.y1 - b.y0 + pad * 2,
    }),
    [b.x0, b.y0, b.x1, b.y1, pad],
  );
  const baseCx = base.x + base.w / 2;
  const baseCy = base.y + base.h / 2;
  const vb: VB = {
    x: baseCx + view.ox - base.w / view.zoom / 2,
    y: baseCy + view.oy - base.h / view.zoom / 2,
    w: base.w / view.zoom,
    h: base.h / view.zoom,
  };

  const toWorld = (clientX: number, clientY: number): Pt | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    return clientToWorld(svg, clientX, clientY, vb);
  };
  const round2 = (v: number) => Math.round(v * 100) / 100;

  // Reset panning when the plot changes size drastically
  useEffect(() => {
    setView({ zoom: 1, ox: 0, oy: 0 });
  }, [land.width, land.height]);

  // -------------------------------------------------------------------------
  // Wheel zoom (non-passive native listener)
  // -------------------------------------------------------------------------
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const scale = Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
      const offX = (rect.width - vb.w * scale) / 2;
      const offY = (rect.height - vb.h * scale) / 2;
      const px = e.clientX - rect.left - offX;
      const py = e.clientY - rect.top - offY;
      const fx = px / (vb.w * scale);
      const fy = py / (vb.h * scale);
      const wpt = { x: vb.x + fx * vb.w, y: vb.y + fy * vb.h };
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const newZoom = clamp(view.zoom * factor, 0.45, 7);
      const newW = base.w / newZoom;
      const newH = base.h / newZoom;
      const newOx = wpt.x - baseCx + newW * (0.5 - fx);
      const newOy = wpt.y - baseCy + newH * (0.5 - fy);
      setView({ zoom: newZoom, ox: newOx, oy: newOy });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [vb.x, vb.y, vb.w, vb.h, view.zoom, base.w, base.h, baseCx, baseCy]);

  // -------------------------------------------------------------------------
  // Keyboard: nudge + delete
  // -------------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
      const sel = useStudio.getState().selection;
      if (!sel) return;
      if (sel.kind === 'room') {
        const room = useStudio.getState().state.design.floors[sel.floor]?.rooms.find((r) => r.id === sel.id);
        if (!room) return;
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          removeRoom(sel.floor, sel.id);
          return;
        }
        const step = e.shiftKey ? 0.5 : 0.1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (dx !== 0 || dy !== 0) {
          e.preventDefault();
          updateRoom(sel.floor, sel.id, { x: room.x + dx, y: room.y + dy });
        }
      } else if (sel.kind === 'feature') {
        const feature = useStudio.getState().state.design.features.find((f) => f.id === sel.id);
        if (!feature) return;
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          removeFeature(sel.id);
          return;
        }
        const step = e.shiftKey ? 0.5 : 0.1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (dx !== 0 || dy !== 0) {
          e.preventDefault();
          updateFeature(sel.id, { x: feature.x + dx, y: feature.y + dy });
        }
      } else if (sel.kind === 'object') {
        const obj = useStudio.getState().state.design.objects.find((o) => o.id === sel.id);
        if (!obj) return;
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          removeObject(sel.id);
          return;
        }
        if (e.key === '[' || e.key === ']') {
          e.preventDefault();
          updateObject(sel.id, { rotation: obj.rotation + (e.key === ']' ? 15 : -15) });
          return;
        }
        const step = e.shiftKey ? 0.5 : 0.1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (dx !== 0 || dy !== 0) {
          e.preventDefault();
          updateObject(sel.id, { x: obj.x + dx, y: obj.y + dy });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [updateRoom, removeRoom, updateFeature, removeFeature, updateObject, removeObject]);

  // Esc cancels the custom room drawing tool
  useEffect(() => {
    if (planTool !== 'draw-room') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrag(null);
        setDraftRect(null);
        setPlanTool('select');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [planTool, setPlanTool]);

  // -------------------------------------------------------------------------
  // Pointer handling (svg-level capture)
  // -------------------------------------------------------------------------
  const capture = (e: React.PointerEvent) => {
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const onSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    if (planTool === 'draw-room') {
      capture(e);
      setDrag({ kind: 'draw', start: { x: round2(w.x), y: round2(w.y) } });
      setDraftRect({ a: { x: round2(w.x), y: round2(w.y) }, b: { x: round2(w.x), y: round2(w.y) } });
      return;
    }
    // empty canvas: pan
    capture(e);
    const svg = svgRef.current;
    const scale = svg ? pxPerWorld(svg, vb) : 1;
    setDrag({ kind: 'pan', clientX: e.clientX, clientY: e.clientY, ox: view.ox, oy: view.oy, scale });
  };

  // Double-click a room on the interior map to open it in 3D. The room
  // pointerdown captures the pointer on the <svg>, which retargets the
  // resulting click/dblclick events to the svg — so resolve the room here.
  const onSvgDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (context !== 'interior' || planTool !== 'select') return;
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    const rooms = floor?.rooms ?? [];
    for (let i = rooms.length - 1; i >= 0; i--) {
      const r = rooms[i];
      if (w.x >= r.x && w.x <= r.x + r.width && w.y >= r.y && w.y <= r.y + r.height) {
        openInterior('3d', r.id);
        return;
      }
    }
  };

  const onRoomDown = (e: React.PointerEvent, room: Room) => {
    if (planTool !== 'select') return;
    e.stopPropagation();
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    capture(e);
    select({ kind: 'room', id: room.id, floor: floorIdx });
    if (context === 'interior') setUI({ interiorRoomId: room.id });
    useStudio.getState().beginGesture();
    setDrag({ kind: 'room-move', floor: floorIdx, id: room.id, start: w, origX: room.x, origY: room.y });
  };

  const onObjectDown = (e: React.PointerEvent, obj: SceneObject) => {
    // While drawing rooms, objects must never swallow the gesture — let the
    // pointerdown bubble to the SVG so the draw starts even over furniture.
    if (planTool !== 'select') return;
    e.stopPropagation();
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    capture(e);
    select({ kind: 'object', id: obj.id });
    useStudio.getState().beginGesture();
    setDrag({ kind: 'object-move', id: obj.id, start: w, origX: obj.x, origY: obj.y });
  };

  const onObjectResizeDown = (e: React.PointerEvent, obj: SceneObject) => {
    e.stopPropagation();
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    capture(e);
    select({ kind: 'object', id: obj.id });
    useStudio.getState().beginGesture();
    setDrag({ kind: 'object-resize', id: obj.id, start: w, origW: obj.width, origD: obj.depth });
  };

  const onResizeDown = (e: React.PointerEvent, room: Room) => {
    e.stopPropagation();
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    capture(e);
    useStudio.getState().beginGesture();
    setDrag({ kind: 'room-resize', floor: floorIdx, id: room.id, start: w, origW: room.width, origH: room.height });
  };

  const onFeatureDown = (e: React.PointerEvent, feature: Feature) => {
    if (planTool !== 'select') return;
    e.stopPropagation();
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    capture(e);
    select({ kind: 'feature', id: feature.id });
    useStudio.getState().beginGesture();
    setDrag({ kind: 'feature-move', id: feature.id, start: w, origX: feature.x, origY: feature.y });
  };

  const onSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    if (drag.kind === 'pan') {
      const dx = (e.clientX - drag.clientX) / drag.scale;
      const dy = (e.clientY - drag.clientY) / drag.scale;
      setView((v) => ({ ...v, ox: drag.ox - dx, oy: drag.oy - dy }));
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    if (drag.kind === 'draw') {
      setDraftRect({ a: drag.start, b: { x: round2(w.x), y: round2(w.y) } });
      return;
    }
    const dx = w.x - drag.start.x;
    const dy = w.y - drag.start.y;
    if (drag.kind === 'room-move') {
      updateRoom(drag.floor, drag.id, { x: drag.origX + dx, y: drag.origY + dy }, { history: false });
    } else if (drag.kind === 'room-resize') {
      updateRoom(drag.floor, drag.id, { width: drag.origW + dx, height: drag.origH + dy }, { history: false });
    } else if (drag.kind === 'feature-move') {
      updateFeature(drag.id, { x: drag.origX + dx, y: drag.origY + dy }, { history: false });
    } else if (drag.kind === 'object-move') {
      updateObject(drag.id, { x: drag.origX + dx, y: drag.origY + dy }, { history: false });
    } else if (drag.kind === 'object-resize') {
      updateObject(drag.id, { width: drag.origW + dx, depth: drag.origD + dy }, { history: false });
    }
  };

  const onSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    try {
      svgRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (drag.kind === 'draw') {
      const w = toWorld(e.clientX, e.clientY);
      const end = w ? { x: round2(w.x), y: round2(w.y) } : drag.start;
      const x0 = Math.min(drag.start.x, end.x);
      const y0 = Math.min(drag.start.y, end.y);
      const dw = Math.abs(end.x - drag.start.x);
      const dh = Math.abs(end.y - drag.start.y);
      setDrag(null);
      setDraftRect(null);
      if (dw >= 1.2 && dh >= 1.2) {
        // clamp rectangle to the building footprint so it lands where drawn
        const cx0 = clamp(x0, fp.x, fp.x + fp.width - 0.8);
        const cy0 = clamp(y0, fp.y, fp.y + fp.height - 0.8);
        const cw = Math.min(dw, fp.x + fp.width - cx0);
        const ch = Math.min(dh, fp.y + fp.height - cy0);
        const room = addRoom(drawType, cx0, cy0, cw, ch);
        if (room) {
          setPlanTool('select');
          if (context === 'interior') setUI({ interiorRoomId: room.id });
        }
      } else {
        toast('Drag a larger rectangle to draw a room.', 'info');
      }
      return;
    }
    if (
      drag.kind === 'room-move' ||
      drag.kind === 'room-resize' ||
      drag.kind === 'feature-move' ||
      drag.kind === 'object-move' ||
      drag.kind === 'object-resize'
    ) {
      useStudio.getState().endGesture();
    }
    setDrag(null);
  };

  // -------------------------------------------------------------------------
  // Drag & drop from the library
  // -------------------------------------------------------------------------
  const onDragOver = (e: React.DragEvent) => {
    if (!hasDragPayload(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dragOver) setDragOver(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragOver(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const payload = readDragPayload(e);
    if (!payload) return;
    if (payload.kind === 'template') {
      void applyTemplate(payload.id);
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    if (payload.kind === 'room') {
      const spec = ROOM_CATALOG[payload.type];
      if (!spec) return;
      const x = w ? w.x - spec.w / 2 : undefined;
      const y = w ? w.y - spec.h / 2 : undefined;
      addRoom(payload.type, x, y);
      setPlanTool('select');
      return;
    }
    if (payload.kind === 'feature') {
      const spec = FEATURE_CATALOG[payload.type];
      if (!spec) return;
      const inside = w ? w.x >= b.x0 && w.x <= b.x1 && w.y >= b.y0 && w.y <= b.y1 : false;
      const feature = inside && w ? addFeature(payload.type, w.x - spec.w / 2, w.y - spec.h / 2) : addFeature(payload.type);
      if (feature) setPlanTool('select');
      return;
    }
    if (payload.kind === 'asset') {
      const spec = ASSET_CATALOG[payload.asset];
      if (!spec) return;
      const targetFloor = spec.indoor ? floorIdx : null;
      const x = w ? w.x - spec.w / 2 : undefined;
      const y = w ? w.y - spec.d / 2 : undefined;
      addObject(payload.asset, x, y, { floor: targetFloor });
      setPlanTool('select');
    }
  };

  // -------------------------------------------------------------------------
  // Derived geometry
  // -------------------------------------------------------------------------
  const extentMax = extent;
  const gridStep = extentMax > 160 ? 20 : extentMax > 80 ? 10 : extentMax > 40 ? 5 : 1;
  const gridLines: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
  const gx0 = Math.floor(vb.x / gridStep) * gridStep;
  const gy0 = Math.floor(vb.y / gridStep) * gridStep;
  const gx1 = vb.x + vb.w;
  const gy1 = vb.y + vb.h;
  for (let x = gx0; x <= gx1; x += gridStep) {
    gridLines.push({ x1: x, y1: vb.y, x2: x, y2: gy1, major: Math.abs(x % (gridStep * 5)) < 1e-6 });
  }
  for (let y = gy0; y <= gy1; y += gridStep) {
    gridLines.push({ x1: vb.x, y1: y, x2: gx1, y2: y, major: Math.abs(y % (gridStep * 5)) < 1e-6 });
  }

  const setbackPts = useMemo(() => {
    const inset = insetPolygon(pts, land.setback);
    if (inset.length < 3) return null;
    const orig = polygonArea(pts);
    const inner = polygonArea(inset);
    if (inner <= 1 || inner > orig) return null;
    return inset;
  }, [pts, land.setback]);

  const floorArea = floor ? floor.rooms.reduce((s, r) => s + r.width * r.height, 0) : 0;
  const roomCount = floor?.rooms.length ?? 0;
  const floorAssetCount = design.objects.filter((o) => o.floor === floorIdx).length;

  // overlap flags on active floor (for a subtle warning outline)
  const overlappingIds = useMemo(() => {
    const ids = new Set<string>();
    const rooms = floor?.rooms ?? [];
    for (let i = 0; i < rooms.length; i++) {
      for (let j = i + 1; j < rooms.length; j++) {
        if (rectsOverlap(rooms[i], rooms[j], 0.02)) {
          ids.add(rooms[i].id);
          ids.add(rooms[j].id);
        }
      }
    }
    return ids;
  }, [floor]);

  const draftR =
    draftRect && drag?.kind === 'draw'
      ? {
          x: Math.min(draftRect.a.x, draftRect.b.x),
          y: Math.min(draftRect.a.y, draftRect.b.y),
          w: Math.abs(draftRect.b.x - draftRect.a.x),
          h: Math.abs(draftRect.b.y - draftRect.a.y),
        }
      : null;

  const roomFont = (room: Room) => {
    const baseFont = clamp(Math.min(room.width / 7.5, room.height / 5.6), fs * 0.34, fs * 0.8);
    return baseFont;
  };

  return (
    <div
      className={`canvas-wrap ${context === 'interior' ? 'interior-canvas' : ''} ${dragOver ? 'drop-active' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <svg
        ref={svgRef}
        className={`canvas-svg ${planTool === 'draw-room' ? 'tool-draw' : ''}`}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onSvgPointerDown}
        onPointerMove={onSvgPointerMove}
        onPointerUp={onSvgPointerUp}
        onPointerCancel={onSvgPointerUp}
        onDoubleClick={onSvgDoubleClick}
      >
        <defs>
          <filter id="roomShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0.12" stdDeviation="0.18" floodColor="#000" floodOpacity="0.35" />
          </filter>
        </defs>

        {/* base layer (catches pan gestures) */}
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="transparent" />

        {/* grid */}
        <g pointerEvents="none">
          {gridLines.map((l, i) => (
            <line
              key={i}
              x1={l.x1}
              y1={l.y1}
              x2={l.x2}
              y2={l.y2}
              stroke={l.major ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.075)'}
              strokeWidth={l.major ? fs * 0.035 : fs * 0.02}
            />
          ))}
        </g>

        {/* plot */}
        <g pointerEvents="none">
          <polygon
            points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="rgba(76,201,240,0.05)"
            stroke="rgba(125,211,252,0.65)"
            strokeWidth={fs * 0.1}
            strokeLinejoin="round"
          />
          {setbackPts && (
            <polygon
              points={setbackPts.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="rgba(246,169,74,0.55)"
              strokeWidth={fs * 0.05}
              strokeDasharray={`${fs * 0.45} ${fs * 0.35}`}
            />
          )}
        </g>

        {/* site features (context, draggable) */}
        {design.features.map((f) => {
          const color = FEATURE_TYPE_COLOR(f.type);
          const selected = selection?.kind === 'feature' && selection.id === f.id;
          const size = clamp(Math.min(f.width, f.height) * 0.5, fs * 0.4, fs * 1.2);
          return (
            <g key={f.id} onPointerDown={(e) => onFeatureDown(e, f)} style={{ cursor: planTool === 'select' ? 'grab' : 'default' }}>
              <rect
                x={f.x}
                y={f.y}
                width={f.width}
                height={f.height}
                rx={fs * 0.18}
                fill={`${color}2b`}
                stroke={selected ? '#ffffff' : color}
                strokeWidth={selected ? fs * 0.11 : fs * 0.07}
                strokeDasharray={f.type === 'garden' || f.type === 'trees' ? `${fs * 0.35} ${fs * 0.25}` : undefined}
              />
              <text
                x={f.x + f.width / 2}
                y={f.y + f.height / 2 + size * 0.32}
                textAnchor="middle"
                fontSize={size}
                fill={color}
                fontWeight={700}
                pointerEvents="none"
              >
                {f.type === 'pool' ? '≈' : f.type === 'garden' ? '✿' : f.type === 'trees' ? '♣' : f.type === 'water_tank' ? '◉' : f.type === 'parking' || f.type === 'driveway' ? '▤' : '▦'}
              </text>
              <text
                x={f.x + f.width / 2}
                y={f.y + f.height + fs * 0.7}
                textAnchor="middle"
                fontSize={clamp(size * 0.72, fs * 0.36, fs * 0.56)}
                fill="#b9c7d8"
                fontWeight={600}
                pointerEvents="none"
              >
                {fitLabel(FEATURE_LABEL(f.type), f.width + fs * 1.4, clamp(size * 0.72, fs * 0.36, fs * 0.56))}
              </text>
              <title>{`${FEATURE_LABEL(f.type)} — drag to move`}</title>
            </g>
          );
        })}

        {/* building footprint (click in Select mode to edit the house) */}
        <g
          pointerEvents={planTool === 'select' ? undefined : 'none'}
          onPointerDown={
            planTool === 'select'
              ? (e) => {
                  e.stopPropagation();
                  select({ kind: 'building' });
                }
              : undefined
          }
          style={{ cursor: planTool === 'select' ? 'pointer' : 'default' }}
        >
          <rect
            x={fp.x}
            y={fp.y}
            width={fp.width}
            height={fp.height}
            fill="rgba(15,24,35,0.72)"
            stroke="rgba(232,238,247,0.75)"
            strokeWidth={fs * 0.14}
          />
          <title>Click to select the house · edit roof, walls and storeys</title>
          <rect
            x={fp.x - fs * 0.22}
            y={fp.y - fs * 0.22}
            width={fp.width + fs * 0.44}
            height={fp.height + fs * 0.44}
            fill="none"
            stroke="rgba(246,169,74,0.5)"
            strokeWidth={fs * 0.05}
            strokeDasharray={`${fs * 0.5} ${fs * 0.35}`}
          />
        </g>

        {/* rooms on the active floor */}
        {floor?.rooms.map((room) => {
          const color = ROOM_TYPE_COLOR(room.type);
          const selected = selection?.kind === 'room' && selection.id === room.id && selection.floor === floorIdx;
          const overlap = overlappingIds.has(room.id);
          const fSize = roomFont(room);
          const name = fitLabel(room.name, room.width * 0.86, fSize);
          const subSize = fSize * 0.74;
          const showDims = room.height > fSize * 3.1 && room.width > fSize * 4.2;
          const sub = fitLabel(`${room.width.toFixed(1)} × ${room.height.toFixed(1)} m`, room.width * 0.86, subSize);
          const cx = room.x + room.width / 2;
          const cy = room.y + room.height / 2;
          return (
            <g
              key={room.id}
              onPointerDown={(e) => onRoomDown(e, room)}
              onDoubleClick={
                context === 'interior' && planTool === 'select'
                  ? (e) => {
                      e.stopPropagation();
                      openInterior('3d', room.id);
                    }
                  : undefined
              }
              style={{ cursor: planTool === 'select' ? 'grab' : 'crosshair' }}
            >
              <rect
                x={room.x}
                y={room.y}
                width={room.width}
                height={room.height}
                rx={fs * 0.1}
                fill={overlap ? 'rgba(248,113,113,0.22)' : `${color}${selected ? '4a' : '28'}`}
                stroke={selected ? '#ffffff' : overlap ? '#f87171' : color}
                strokeWidth={selected ? fs * 0.13 : fs * 0.075}
                strokeDasharray={overlap && !selected ? `${fs * 0.3} ${fs * 0.22}` : undefined}
                filter="url(#roomShadow)"
              />
              {/* selected corner brackets */}
              {selected && (
                <g pointerEvents="none" stroke="#ffd18d" strokeWidth={fs * 0.11} fill="none">
                  <path d={`M ${room.x} ${room.y + fs * 0.7} V ${room.y} H ${room.x + fs * 0.7}`} />
                  <path d={`M ${room.x + room.width - fs * 0.7} ${room.y} H ${room.x + room.width} V ${room.y + fs * 0.7}`} />
                  <path d={`M ${room.x} ${room.y + room.height - fs * 0.7} V ${room.y + room.height} H ${room.x + fs * 0.7}`} />
                </g>
              )}
              {name && (
                <text
                  x={cx}
                  y={showDims ? cy - subSize * 0.55 : cy}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={fSize}
                  fontWeight={700}
                  fill={selected ? '#ffffff' : '#eef4fb'}
                  pointerEvents="none"
                  style={{ letterSpacing: '-0.01em' }}
                >
                  {name}
                </text>
              )}
              {showDims && sub && (
                <text
                  x={cx}
                  y={cy + fSize * 0.85}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={subSize}
                  fontWeight={500}
                  fill="rgba(226,236,248,0.72)"
                  pointerEvents="none"
                  fontFamily="ui-monospace, Menlo, monospace"
                >
                  {sub}
                </text>
              )}
              <title>{`${room.name} — ${room.width.toFixed(1)} × ${room.height.toFixed(1)} m · ${(room.width * room.height).toFixed(1)} m²`}</title>

              {/* resize handle */}
              {selected && planTool === 'select' && (
                <g onPointerDown={(e) => onResizeDown(e, room)} style={{ cursor: 'nwse-resize' }}>
                  <rect
                    x={room.x + room.width - fs * 0.42}
                    y={room.y + room.height - fs * 0.42}
                    width={fs * 1.05}
                    height={fs * 1.05}
                    rx={fs * 0.18}
                    fill="#ffd18d"
                    stroke="#1a1206"
                    strokeWidth={fs * 0.07}
                  />
                </g>
              )}
            </g>
          );
        })}

        {/* 3D path preview: doorway portals, room-to-room links and the entry */}
        {showPaths && floor && floor.rooms.length > 0 && (
          <g pointerEvents="none" className="plan-nav-overlay">
            {navPathSegments.map((sg, i) => (
              <line
                key={`np-${i}`}
                x1={sg.x1}
                y1={sg.y1}
                x2={sg.x2}
                y2={sg.y2}
                stroke={sg.entry ? '#38bdf8' : '#ffb347'}
                strokeWidth={fs * (sg.entry ? 0.14 : 0.1)}
                strokeDasharray={`${fs * 0.4} ${fs * 0.28}`}
                strokeLinecap="round"
                opacity={sg.entry ? 0.9 : 0.8}
              />
            ))}
            {navGraph.portals.map((p) => {
              const mx = p.axis === 'vertical' ? p.pos : p.center;
              const my = p.axis === 'vertical' ? p.center : p.pos;
              return (
                <g key={`pt-${p.id}`}>
                  <circle cx={mx} cy={my} r={fs * 0.62} fill="rgba(255,179,71,0.22)" stroke="#ffd18d" strokeWidth={fs * 0.08} />
                  <circle cx={mx} cy={my} r={fs * 0.22} fill="#ffd18d" />
                </g>
              );
            })}
            {navGraph.entry && (() => {
              const ep = navGraph.entry;
              const ex = ep.side === 'north' || ep.side === 'south' ? ep.center : ep.pos;
              const ey = ep.side === 'north' || ep.side === 'south' ? ep.pos : ep.center;
              return (
                <g>
                  <circle cx={ex} cy={ey} r={fs * 0.62} fill="rgba(56,189,248,0.22)" stroke="#8fe6ff" strokeWidth={fs * 0.08} />
                  <circle cx={ex} cy={ey} r={fs * 0.22} fill="#8fe6ff" />
                </g>
              );
            })()}
          </g>
        )}

        {/* placed assets: outdoor on the site, indoor on this floor */}
        {design.objects
          .filter((o) => o.floor === null || o.floor === floorIdx)
          .map((o) => {
            const selected = selection?.kind === 'object' && selection.id === o.id;
            const tint = assetTint(o.asset, o.color);
            const cx = o.x + o.width / 2;
            const cy = o.y + o.depth / 2;
            const label = o.name || assetLabel(o.asset);
            const objFont = clamp(Math.min(o.width, o.depth) * 0.42, fs * 0.28, fs * 0.58);
            const showLabel = o.width > fs * 1.45 && o.depth > fs * 0.85;
            const corner = Math.min(o.width, o.depth) * 0.12;
            return (
              <g
                key={o.id}
                onPointerDown={(e) => onObjectDown(e, o)}
                pointerEvents={planTool === 'select' ? undefined : 'none'}
                style={{ cursor: planTool === 'select' ? 'grab' : 'crosshair' }}
              >
                <g transform={`rotate(${o.rotation} ${cx} ${cy})`}>
                  <rect
                    x={o.x}
                    y={o.y}
                    width={o.width}
                    height={o.depth}
                    rx={corner}
                    fill={`${tint}${selected ? '5c' : '30'}`}
                    stroke={selected ? '#ffd18d' : tint}
                    strokeWidth={selected ? fs * 0.1 : fs * 0.06}
                  />
                  <rect
                    x={o.x + Math.min(o.width, o.depth) * 0.12}
                    y={o.y + Math.min(o.width, o.depth) * 0.12}
                    width={Math.max(0.02, o.width - Math.min(o.width, o.depth) * 0.24)}
                    height={Math.max(0.02, o.depth - Math.min(o.width, o.depth) * 0.24)}
                    rx={corner * 0.6}
                    fill="none"
                    stroke={tint}
                    strokeWidth={fs * 0.035}
                    opacity={0.55}
                  />
                  {/* facing marker */}
                  <line
                    x1={cx}
                    y1={o.y + fs * 0.16}
                    x2={cx}
                    y2={o.y + fs * 0.46}
                    stroke={selected ? '#ffe3b8' : tint}
                    strokeWidth={fs * 0.075}
                    strokeLinecap="round"
                    opacity={0.9}
                  />
                  {showLabel && (
                    <text
                      x={cx}
                      y={cy + fs * 0.08}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={objFont}
                      fontWeight={700}
                      fill="#f1f6fc"
                      pointerEvents="none"
                    >
                      {fitLabel(label, o.width * 0.9, objFont)}
                    </text>
                  )}
                </g>
                {selected && (
                  <>
                    <rect
                      x={o.x - fs * 0.18}
                      y={o.y - fs * 0.18}
                      width={o.width + fs * 0.36}
                      height={o.depth + fs * 0.36}
                      fill="none"
                      stroke="#ffd18d"
                      strokeWidth={fs * 0.06}
                      strokeDasharray={`${fs * 0.3} ${fs * 0.22}`}
                      pointerEvents="none"
                    />
                    {planTool === 'select' && (
                      <g onPointerDown={(e) => onObjectResizeDown(e, o)} style={{ cursor: 'nwse-resize' }}>
                        <circle
                          cx={o.x + o.width}
                          cy={o.y + o.depth}
                          r={fs * 0.42}
                          fill="#ffd18d"
                          stroke="#1a1206"
                          strokeWidth={fs * 0.07}
                        />
                      </g>
                    )}
                  </>
                )}
                <title>{`${label} — drag to move · ${o.width.toFixed(1)} × ${o.depth.toFixed(1)} × ${o.height.toFixed(1)} m${o.floor === null ? ' · outdoor' : ` · ${floor?.name ?? 'floor'}`}`}</title>
              </g>
            );
          })}

        {/* draft rectangle while drawing a custom room */}
        {draftR && (
          <g pointerEvents="none">
            <rect
              x={draftR.x}
              y={draftR.y}
              width={draftR.w}
              height={draftR.h}
              rx={fs * 0.1}
              fill="rgba(246,169,74,0.18)"
              stroke="#ffd18d"
              strokeWidth={fs * 0.1}
              strokeDasharray={`${fs * 0.4} ${fs * 0.3}`}
            />
            <text
              x={draftR.x + draftR.w / 2}
              y={draftR.y + draftR.h / 2}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={fs * 0.65}
              fontWeight={700}
              fill="#ffe6c2"
              stroke="#0c141d"
              strokeWidth={fs * 0.14}
              paintOrder="stroke"
            >
              {draftR.w.toFixed(1)} × {draftR.h.toFixed(1)} m
            </text>
          </g>
        )}

      </svg>

      {/* empty-floor call to action */}
      {floor && floor.rooms.length === 0 && !draftR && planTool !== 'draw-room' && (
        <div className="plan-empty-cta" data-plan-empty>
          <div className="plan-empty-icon">
            <Icon name="drafting" size={22} />
          </div>
          <div className="plan-empty-title">This floor is empty</div>
          <div className="plan-empty-sub">
            Draw rooms inside the footprint, or drag a room / furniture asset from the library. Every room you draw gets a
            doorway path to its neighbours and appears in Interior 3D.
          </div>
          <div className="plan-empty-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={() => setPlanTool('draw-room')}
              title="Drag inside the footprint to draw a room (R)"
            >
              <Icon name="pen" size={13} /> Draw a room
            </button>
            {context === 'interior' && (
              <button className="btn btn-ghost btn-sm" onClick={() => setMode('studio')}>
                <Icon name="box" size={13} /> View house in 3D
              </button>
            )}
          </div>
        </div>
      )}

      {/* Floor tabs (Interior map has its own floor tabs in the workspace bar) */}
      {context === 'plan' && (
      <div className="floor-tabs">
        {design.floors.map((f) => (
          <button
            key={f.level}
            className={`floor-tab ${f.level === floorIdx ? 'active' : ''}`}
            onClick={() => setActiveFloor(f.level)}
          >
            <span className="floor-idx">{f.level === 0 ? 'G' : f.level}</span>
            {f.name}
            <span style={{ opacity: 0.65, fontWeight: 600 }}>· {f.rooms.length}</span>
          </button>
        ))}
        <button
          className="floor-tab"
          title="Add another storey on the same footprint"
          disabled={scenarioBusy !== null || planBusy}
          onClick={() => void applyScenario('add_floor')}
          style={{ justifyContent: 'center' }}
        >
          <Icon name={scenarioBusy === 'add_floor' ? 'loader' : 'plus'} size={14} className={scenarioBusy === 'add_floor' ? 'spin' : ''} />
          Add floor
        </button>
      </div>
      )}

      {/* Toolbar */}
      <div className="canvas-toolbar">
        <button
          className={`tool-btn ${planTool === 'select' ? 'active' : ''}`}
          onClick={() => setPlanTool('select')}
          title="Select, move and resize rooms (V)"
        >
          <Icon name="pointer" size={14} /> Select
        </button>
        <button
          className={`tool-btn ${planTool === 'draw-room' ? 'active cyan' : ''}`}
          onClick={() => setPlanTool(planTool === 'draw-room' ? 'select' : 'draw-room')}
          title="Drag to draw your own room (R)"
        >
          <Icon name="pen" size={14} /> Draw room
        </button>
        {planTool === 'draw-room' && (
          <select
            className="select input-sm"
            style={{ width: 128, height: 28 }}
            value={drawType}
            onChange={(e) => setDrawType(e.target.value)}
            title="Room type for the next drawn room"
          >
            {Object.entries(ROOM_CATALOG).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        )}
        <span className="toolbar-sep" />
        <button className="tool-btn" onClick={() => setView((v) => ({ ...v, zoom: clamp(v.zoom * 0.85, 0.45, 7) }))} title="Zoom out">
          <Icon name="zoomOut" size={15} />
        </button>
        <button className="tool-btn" onClick={() => setView({ zoom: 1, ox: 0, oy: 0 })} title="Fit plot to view">
          <Icon name="maximize" size={14} /> {Math.round(view.zoom * 100)}%
        </button>
        <button className="tool-btn" onClick={() => setView((v) => ({ ...v, zoom: clamp(v.zoom * 1.18, 0.45, 7) }))} title="Zoom in">
          <Icon name="zoomIn" size={15} />
        </button>
        <span className="toolbar-sep" />
        <button
          className={`tool-btn ${showPaths ? 'active cyan' : ''}`}
          data-plan-paths
          onClick={() => setUI({ showPaths: !showPaths })}
          title="Show or hide the 3D doorway paths between rooms and the entry"
        >
          <Icon name="compass" size={14} /> Paths
        </button>
      </div>

      {/* Overlay info */}
      <div className="scene-overlay scene-top-right">
        <div className="scene-title-chip">
          <div>
            <div className="name">
              {context === 'interior' ? `Interior map · ${floor?.name ?? 'Floor'}` : floor?.name ?? 'Floor'}
            </div>
            <div className="sub">
              {roomCount} room{roomCount === 1 ? '' : 's'} · {fmtM2(floorArea, 1)} · footprint {fp.width.toFixed(1)} × {fp.height.toFixed(1)} m ·{' '}
              {floorAssetCount} asset{floorAssetCount === 1 ? '' : 's'}
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="canvas-legend">
        <span className="chip"><span style={{ width: 8, height: 8, borderRadius: 2, background: '#ffffff' }} /> building footprint</span>
        <span className="chip"><span style={{ width: 12, height: 0, borderTop: '2px dashed rgba(246,169,74,0.8)' }} /> {land.setback} m setback</span>
        {showPaths && floor && floor.rooms.length > 0 && (
          <span className="chip"><span style={{ width: 12, height: 0, borderTop: '2px dashed #ffb347' }} /> doorway paths · {navGraph.portals.length}</span>
        )}
        <span className="chip"><Icon name="mousePointer2" size={12} /> drag to pan · scroll to zoom</span>
      </div>

      <div className="hint-pill">
        {planTool === 'draw-room' ? (
          <><Icon name="pen" size={13} /> Drag inside the footprint to draw a {ROOM_CATALOG[drawType]?.label ?? 'room'} · Esc cancels</>
        ) : context === 'interior' ? (
          <><Icon name="info" size={13} /> Draw or edit rooms here · drag furniture to restyle · double-click any room to step inside in 3D</>
        ) : (
          <><Icon name="info" size={13} /> Click any room, furniture, feature or the house to edit it · drag to move · drop assets from the library</>
        )}
      </div>

      {dragOver && (
        <div className="scene-overlay" style={{ inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(8,13,19,0.45)', pointerEvents: 'none' }}>
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Icon name="plus" size={16} /> Drop to place
          </div>
        </div>
      )}
    </div>
  );
}
