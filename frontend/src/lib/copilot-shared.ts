// Shared types and helpers for the local ArchAI copilot command engine.

import type {
  Feature,
  Floor,
  Room,
  SceneObject,
  Selection,
  StudioData,
  UnderstoodItem,
} from '../types';
import type { StudioStore } from '../store/studio';
import { ASSET_CATALOG } from '../data/assets';
import { FEATURE_CATALOG, FEATURE_LABEL } from '../data/catalog';
import {
  ASSET_SYNONYMS,
  COLORS,
  FEATURE_SYNONYMS,
  ROOM_SYNONYMS,
  STYLE_ALIASES,
} from './knowledge';

export interface CopilotResult {
  reply: string;
  intent?: string;
  understood?: UnderstoodItem[];
  suggestions?: string[];
  applied?: boolean;
}

export interface CopilotOutcome extends CopilotResult {
  handled: boolean;
}

export type StoreGetter = () => StudioStore;

/** Lower-case, normalise unicode punctuation and collapse whitespace. */
export function norm(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00d7/g, 'x')
    .replace(/\u00b2/g, '2')
    .replace(/\u00b3/g, '3')
    .replace(/\u00b0/g, ' deg ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function esc(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function hasPhrase(text: string, phrase: string): boolean {
  return new RegExp(`(?:^|[^a-z0-9])${esc(phrase)}(?:$|[^a-z0-9])`, 'i').test(text);
}

/** Parse a positive number from a string (accepts 12.5, 1,200). */
export function num(s: string | undefined | null): number | null {
  if (s === undefined || s === null) return null;
  const clean = String(s).replace(/,/g, '').trim();
  if (!clean) return null;
  const v = Number(clean);
  return Number.isFinite(v) ? v : null;
}

export function fmtDim(v: number, digits = 2): string {
  const r = Number(v.toFixed(digits));
  return `${r}`;
}

export function roomArea(r: Room): number {
  return r.width * r.height;
}

export function floorArea(f: Floor): number {
  return f.rooms.reduce((s, r) => s + r.width * r.height, 0);
}

export function totalFloorArea(state: StudioData): number {
  return state.design.floors.reduce((s, f) => s + floorArea(f), 0);
}

export function designName(state: StudioData): string {
  return state.design.name || state.land.name || 'My Home';
}

export function listNames(items: { name: string }[], max = 8): string {
  const names = items.map((i) => i.name);
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

export function ok(reply: string, extra: Partial<CopilotResult> = {}): CopilotResult {
  return { reply, intent: 'modify', applied: true, ...extra };
}

export function info(reply: string, extra: Partial<CopilotResult> = {}): CopilotResult {
  return { reply, intent: 'advise', applied: false, ...extra };
}

export function fail(reply: string, extra: Partial<CopilotResult> = {}): CopilotResult {
  return { reply, intent: 'modify', applied: false, ...extra };
}

// ---------------------------------------------------------------------------
// Room matching
// ---------------------------------------------------------------------------
export interface RoomHit {
  floorIdx: number;
  room: Room;
  floor: Floor;
}

export function allRooms(st: StudioStore): RoomHit[] {
  const out: RoomHit[] = [];
  st.state.design.floors.forEach((f, floorIdx) => {
    f.rooms.forEach((room) => out.push({ floorIdx, room, floor: f }));
  });
  return out;
}

function roomMatchesType(type: string, phrase: string): boolean {
  const n = norm(phrase);
  if (type === 'study' && /\b(home office|office)\b/.test(n) && !/\bopen office\b/.test(n)) return true;
  const syn = ROOM_SYNONYMS.find((r) => r.type === type);
  if (!syn) return false;
  return syn.phrases.some((p) => hasPhrase(n, p));
}

/**
 * Resolve a room reference (name, "Bedroom 2", or a room type like "the kitchen").
 * Returns all candidate hits: one means unambiguous, more than one ambiguous.
 */
export function findRooms(st: StudioStore, ref: string, opts: { floor?: number; typeOnly?: boolean } = {}): RoomHit[] {
  const phrase = norm(ref)
    .replace(/\b(the|a|an|my|our|this|that|room|please)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const hits = allRooms(st);
  if (!phrase) return [];
  const scope = opts.floor !== undefined ? hits.filter((h) => h.floorIdx === opts.floor) : hits;

  // 1) exact name
  const exact = scope.filter((h) => norm(h.room.name) === phrase);
  if (exact.length) return exact;
  // 2) name prefix / includes (e.g. "bedroom 1" matches "Bedroom 1")
  const named = scope.filter((h) => hasPhrase(norm(h.room.name), phrase) || norm(h.room.name).includes(phrase));
  if (named.length) return named;
  // 3) type synonyms
  const types = new Set(scope.filter((h) => roomMatchesType(h.room.type, phrase)).map((h) => h.room.id));
  const byType = scope.filter((h) => types.has(h.room.id));
  if (byType.length) return byType;
  // 4) loose contains on name words
  const words = phrase.split(' ').filter((w) => w.length > 2);
  if (words.length) {
    const loose = scope.filter((h) => words.every((w) => norm(h.room.name).includes(w)));
    if (loose.length) return loose;
  }
  return [];
}

export function roomRefLabel(hit: RoomHit): string {
  return `${hit.room.name} (${hit.floor.name})`;
}

export function findRoomById(st: StudioStore, id: string | null): RoomHit | null {
  if (!id) return null;
  return allRooms(st).find((h) => h.room.id === id) ?? null;
}

export function roomUnderPoint(st: StudioStore, floorIdx: number, x: number, y: number): Room | null {
  const fl = st.state.design.floors[floorIdx];
  if (!fl) return null;
  const inside = fl.rooms.filter((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height);
  if (!inside.length) return null;
  inside.sort((a, b) => roomArea(a) - roomArea(b));
  return inside[0];
}

// ---------------------------------------------------------------------------
// Feature matching
// ---------------------------------------------------------------------------
export function findFeature(st: StudioStore, ref: string): Feature | null {
  const phrase = norm(ref)
    .replace(/\b(the|a|an|my|our|please)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!phrase) return null;
  const feats = st.state.design.features;
  const byLabel = feats.filter((f) => {
    const label = norm(FEATURE_LABEL(f.type));
    return label === phrase || hasPhrase(label, phrase) || label.includes(phrase) || phrase.includes(label);
  });
  if (byLabel.length) return byLabel[0];
  const syn = FEATURE_SYNONYMS.find(
    (s) => s.type !== 'trees' && s.type !== 'parking' && s.phrases.some((p) => hasPhrase(phrase, p)),
  );
  if (syn) return feats.find((f) => f.type === syn.type) ?? null;
  return null;
}

/** Feature-type resolver for adding a feature (singular synonyms, avoids "trees" for single tree). */
export function featureTypeFromPhrase(phrase: string): string | null {
  const p = norm(phrase);
  for (const f of Object.keys(FEATURE_CATALOG)) {
    if (hasPhrase(p, f) || hasPhrase(p, norm(FEATURE_CATALOG[f].label))) return f;
  }
  for (const syn of FEATURE_SYNONYMS) {
    if (syn.phrases.some((s) => hasPhrase(p, s))) return syn.type;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Asset resolution
// ---------------------------------------------------------------------------
const ASSET_MATCHERS: { key: string; phrases: string[] }[] = (() => {
  const list: { key: string; phrases: string[] }[] = [];
  for (const key of Object.keys(ASSET_CATALOG)) {
    const label = norm(ASSET_CATALOG[key].label);
    const phrases = new Set<string>([key.replace(/_/g, ' '), label]);
    for (const s of ASSET_SYNONYMS[key] ?? []) phrases.add(norm(s));
    list.push({ key, phrases: [...phrases].sort((a, b) => b.length - a.length) });
  }
  return list;
})();

/** Plural forms of a phrase ("dining chair" → "dining chairs", "bench" → "benches", "lamp" → "lamps"). */
function pluralForms(phrase: string): string[] {
  if (phrase.endsWith('s')) return [phrase];
  if (/(?:ch|sh|x|z)$/.test(phrase)) return [phrase, `${phrase}es`];
  if (/[^aeiou]y$/.test(phrase)) return [phrase, `${phrase.slice(0, -1)}ies`];
  return [phrase, `${phrase}s`];
}

/** Find asset keys mentioned in text, ordered by appearance; longer overlapping phrases win. */
export function findAssetsInText(text: string): string[] {
  const t = norm(text);
  const matches: { key: string; index: number; len: number }[] = [];
  for (const m of ASSET_MATCHERS) {
    let best: { index: number; len: number } | null = null;
    for (const phrase of m.phrases) {
      for (const variant of pluralForms(phrase)) {
        const re = new RegExp(`(?:^|[^a-z0-9])(${esc(variant)})(?=$|[^a-z0-9])`, 'i');
        const hit = re.exec(t);
        if (!hit) continue;
        const matched = hit[1];
        const start = hit.index + hit[0].length - matched.length;
        const candidate = { index: start, len: matched.length };
        if (
          !best ||
          candidate.index < best.index ||
          (candidate.index === best.index && candidate.len > best.len)
        ) {
          best = candidate;
        }
      }
    }
    if (best) matches.push({ key: m.key, ...best });
  }
  // Earlier mentions first; at the same start position the longer phrase wins.
  matches.sort((a, b) => a.index - b.index || b.len - a.len);
  const kept: { key: string; index: number; len: number }[] = [];
  for (const m of matches) {
    if (kept.some((k) => k.key === m.key)) continue;
    const end = m.index + m.len;
    // Drop matches fully contained inside an already-kept longer phrase
    // (e.g. "plant" inside "tall plant", "desk" inside "desk lamp", "cabinet" inside "filing cabinet").
    const shadowed = kept.some((k) => m.index >= k.index && end <= k.index + k.len && k.len > m.len);
    if (shadowed) continue;
    kept.push(m);
  }
  return kept.map((k) => k.key);
}

/** Resolve a free-form asset reference (e.g. "my corner sofa", "that lamp") to placed objects. */
export function findPlacedAssets(st: StudioStore, ref: string): SceneObject[] {
  const phrase = norm(ref).replace(/\b(the|a|an|my|our|this|that|placed|object|asset)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const objs = st.state.design.objects;
  if (!phrase) return [];
  const exactName = objs.filter((o) => o.name && norm(o.name) === phrase);
  if (exactName.length) return exactName;
  const named = objs.filter((o) => o.name && (hasPhrase(norm(o.name), phrase) || norm(o.name).includes(phrase)));
  if (named.length) return named;
  const keys = findAssetsInText(phrase);
  if (keys.length) return objs.filter((o) => keys.includes(o.asset));
  // loose label match
  const labels = objs.filter((o) => {
    const label = norm(ASSET_CATALOG[o.asset]?.label ?? o.asset);
    return hasPhrase(phrase, label) || hasPhrase(label, phrase);
  });
  return labels;
}

export function placedAssetLabel(o: SceneObject): string {
  return o.name || ASSET_CATALOG[o.asset]?.label || o.asset;
}

// ---------------------------------------------------------------------------
// Colour / style parsing
// ---------------------------------------------------------------------------
export function findColor(text: string): { name: string; hex: string } | null {
  const t = norm(text);
  const hex = t.match(/#[0-9a-f]{6}\b/);
  if (hex) return { name: hex[0], hex: hex[0] };
  const names = Object.keys(COLORS).sort((a, b) => b.length - a.length);
  for (const n of names) {
    if (hasPhrase(t, n)) return { name: n, hex: COLORS[n] };
  }
  // "colour it blue" style trailing colours already covered; also handle attached "lightblue"
  return null;
}

export function findStyle(text: string): string | null {
  const t = norm(text);
  const ranked = STYLE_ALIASES.flatMap((entry) => entry.phrases.map((p) => ({ style: entry.style, phrase: p })))
    .sort((a, b) => b.phrase.length - a.phrase.length);
  for (const { style, phrase } of ranked) {
    if (hasPhrase(t, phrase)) return style;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------
export function selectionForRoom(hit: RoomHit): Selection {
  return { kind: 'room', id: hit.room.id, floor: hit.floorIdx };
}

export function selectionForObject(o: SceneObject): Selection {
  return { kind: 'object', id: o.id };
}

export function selectionForFeature(f: Feature): Selection {
  return { kind: 'feature', id: f.id };
}

export function sideFromText(text: string): 'north' | 'south' | 'east' | 'west' | null {
  const t = norm(text);
  if (/\bnorth(?:-?east)?\b/.test(t)) return 'north';
  if (/\bsouth(?:-?east)?\b/.test(t)) return 'south';
  if (/\beast\b/.test(t)) return 'east';
  if (/\bwest\b/.test(t)) return 'west';
  return null;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
