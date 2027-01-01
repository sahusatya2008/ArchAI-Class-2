import type React from 'react';

export type DragPayload =
  | { kind: 'room'; type: string }
  | { kind: 'feature'; type: string }
  | { kind: 'template'; id: string }
  | { kind: 'asset'; asset: string };

export const DND_MIME = 'application/x-archai';

export function setDragPayload(e: React.DragEvent, payload: DragPayload): void {
  e.dataTransfer.setData(DND_MIME, JSON.stringify(payload));
  e.dataTransfer.setData('text/plain', JSON.stringify(payload));
  e.dataTransfer.effectAllowed = 'copy';
}

export function hasDragPayload(e: React.DragEvent): boolean {
  const types = Array.from(e.dataTransfer.types || []);
  return types.includes(DND_MIME) || types.includes('text/plain');
}

export function readDragPayload(e: React.DragEvent): DragPayload | null {
  try {
    const raw = e.dataTransfer.getData(DND_MIME) || e.dataTransfer.getData('text/plain');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DragPayload;
    if (parsed && (parsed.kind === 'room' || parsed.kind === 'feature' || parsed.kind === 'template' || parsed.kind === 'asset')) return parsed;
    return null;
  } catch {
    return null;
  }
}
