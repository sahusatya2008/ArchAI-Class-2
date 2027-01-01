// Local ArchAI command engine — edit commands, follow-ups, calculations and
// state questions. Runs entirely in the browser before the backend prompt path.

import type {
  Feature,
  Floor,
  PromptResponse,
  Room,
  SceneObject,
  StudioData,
  UnderstoodItem,
} from '../types';
import type { StudioStore } from '../store/studio';
import { useStudio } from '../store/studio';
import { ASSET_CATALOG } from '../data/assets';
import {
  FEATURE_LABEL,
  QUALITY_LABELS,
  ROOM_CATALOG,
  SOILS,
  STYLES,
} from '../data/catalog';
import { fmtM, fmtM2, fmtMoney, fmtNum, fmtPct } from './format';
import { clamp } from './format';
import { FURNISH_LABELS, FURNISH_SETS, ROOM_SYNONYMS } from './knowledge';
import {
  allRooms,
  designName,
  findAssetsInText,
  findColor,
  findPlacedAssets,
  findRooms,
  findStyle,
  fmtDim,
  hasPhrase,
  info,
  fail,
  listNames,
  norm,
  ok,
  placedAssetLabel,
  roomArea,
  roomRefLabel,
  roomUnderPoint as roomAt,
  selectionForObject,
  selectionForRoom,
  sideFromText,
  type CopilotOutcome,
  type CopilotResult,
  type RoomHit,
  type StoreGetter,
} from './copilot-shared';
import { tryMath } from './copilot-math';
import { answerQuestion, helpAnswer } from './copilot-qa';

// ---------------------------------------------------------------------------
// Pending follow-up state (survives across turns)
// ---------------------------------------------------------------------------
type ChoiceOption = { label: string; run: (st: StudioStore) => CopilotResult | Promise<CopilotResult> };
type Pending =
  | { kind: 'scenario'; action: string; label: string }
  | { kind: 'confirm'; prompt: string; run: (st: StudioStore) => CopilotResult | Promise<CopilotResult> }
  | { kind: 'choose'; prompt: string; options: ChoiceOption[] };

let pending: Pending | null = null;

export function clearCopilotPending(): void {
  pending = null;
}

/** Remember a backend what-if scenario so “yes / do it” applies it next turn. */
export function noteBackendResponse(res: PromptResponse): void {
  if (res.intent === 'what_if') {
    const scen = res.understood?.find((u) => /scenario/i.test(u.label));
    if (scen) {
      const raw = norm(scen.value).replace(/\s+/g, '_');
      const action = /^(?:add|remove)_/.test(raw) ? raw : `add_${raw}`;
      pending = { kind: 'scenario', action, label: norm(scen.value).replace(/^add_/, '').replace(/_/g, ' ') };
      return;
    }
  }
  pending = null;
}

/** Fresh store snapshot after a mutating action (handlers hold the pre-action snapshot). */
function liveStore(): StudioStore {
  return useStudio.getState();
}

/** Proxy that always reads the freshest store state, so replies after an action are accurate. */
function liveProxy(st: StudioStore): StudioStore {
  return new Proxy(st, {
    get(_target, prop) {
      const cur = liveStore() as unknown as Record<string | symbol, unknown>;
      const val = cur[prop];
      return typeof val === 'function' ? (val as (...a: unknown[]) => unknown).bind(cur) : val;
    },
  });
}

const YES_RE = /^(?:yes|yeah|yep|yup|sure|ok|okay|do it|apply it|apply|go ahead|proceed|please do|go for it|add it|install it|confirm|definitely|of course|sounds good|let's do it|lets do it|yes please|do that)\b/i;
const NO_RE = /^(?:no|nope|nah|cancel|stop|don'?t|do not|not now|never ?mind|skip|later|no thanks|not really|leave it)\b/i;

async function handlePending(st: StudioStore, _raw: string, low: string): Promise<CopilotResult | null> {
  const p = pending;
  if (!p) return null;
  const clean = low.replace(/[.!?]+$/g, '').trim();

  if (p.kind === 'scenario') {
    if (YES_RE.test(clean)) {
      pending = null;
      const before = st.state;
      await st.applyScenario(p.action);
      const changed = st.state !== before;
      const sim = st.simulation;
      const lastToast = st.toasts[st.toasts.length - 1]?.text;
      if (changed) {
        return ok(
          `Done — applied “${p.label}”.${lastToast ? ` ${lastToast}` : ''}${sim ? ` Overall score is now ${sim.scores.overall}/100 and the estimate is ${fmtMoney(sim.cost.total, sim.cost.currency)}.` : ''}`,
          { understood: [{ label: 'Scenario', value: p.label }, { label: 'Applied', value: 'Yes' }], suggestions: ['What should I improve first?', 'Describe my design', 'Am I within zoning?'] },
        );
      }
      return fail(`I could not apply “add ${p.label}” — ${lastToast ?? 'it is not feasible with the current design and site limits'}.`, { suggestions: ['What should I improve first?', 'Am I within zoning?'] });
    }
    if (NO_RE.test(clean)) {
      pending = null;
      return info('No problem — nothing changed. Ask me another what-if or tell me what to edit.', { suggestions: ['What should I improve first?', 'Show me my design summary'] });
    }
    pending = null; // fall through to treat as a fresh command
    return null;
  }

  if (p.kind === 'confirm') {
    if (YES_RE.test(clean)) {
      pending = null;
      return await p.run(st);
    }
    if (NO_RE.test(clean)) {
      pending = null;
      return info('Cancelled — your design is unchanged.');
    }
    pending = null;
    return null;
  }

  // choose
  let idx: number | null = null;
  const numMatch = clean.match(/^(?:option\s+|number\s+|#)?(\d+)$/);
  if (numMatch) idx = Number(numMatch[1]) - 1;
  if (idx === null) {
    const ord: Record<string, number> = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3, fifth: 4, '5th': 4 };
    for (const [w, n] of Object.entries(ord)) if (clean === w || clean === `${w} one`) idx = n;
  }
  if (idx === null) {
    const hit = p.options.findIndex((o) => {
      const l = norm(o.label);
      return clean === l || clean.includes(l) || l.includes(clean) || hasPhrase(clean, l.split('(')[0].trim());
    });
    if (hit >= 0) idx = hit;
  }
  if (idx !== null && idx >= 0 && idx < p.options.length) {
    pending = null;
    return await p.options[idx].run(st);
  }
  // Not a valid choice: if it looks like a new command, drop the pending prompt.
  if (looksLikeCommand(low)) {
    pending = null;
    return null;
  }
  return info(`${p.prompt}\n${p.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}\nReply with a number or the name.`, { intent: 'advise' });
}

// ---------------------------------------------------------------------------
// Small parsers
// ---------------------------------------------------------------------------
const CMD_VERBS = [
  'add', 'remove', 'delete', 'make', 'set', 'change', 'switch', 'turn', 'move', 'resize', 'rotate', 'rename', 'recolour', 'recolor',
  'paint', 'place', 'put', 'furnish', 'decorate', 'clear', 'empty', 'increase', 'decrease', 'reduce', 'enlarge', 'shrink', 'grow',
  'open', 'go', 'show', 'use', 'toggle', 'enable', 'disable', 'undo', 'redo', 'save', 'reset', 'restore', 'draw', 'create', 'build',
  'duplicate', 'copy', 'clone', 'select', 'focus', 'walk', 'enter', 'teleport', 'start', 'apply', 'install', 'orient', 'face', 'raise',
  'lower', 'scale', 'expand', 'resize', 'give', 'list', 'describe', 'calculate', 'compute', 'convert', 'what', 'how', 'is', 'are',
  'can', 'which', 'where', 'tell', 'suggest', 'help', 'yes', 'do',
];

function looksLikeCommand(low: string): boolean {
  const first = low.replace(/^(?:please|now|and|then|also|ok|okay)\s+/i, '').split(/\s+/)[0] ?? '';
  return CMD_VERBS.includes(first);
}

/** Break "do X then do Y; and Z" into independent commands. */
function splitCompound(raw: string): string[] {
  const semis = raw.split(/\s*;\s*/).flatMap((s) => s.split(/\s+\bthen\b\s+/i));
  const parts: string[] = [];
  for (const s of semis) {
    // Split on " and " only when the right side starts with a command verb
    const pieces = s.split(/\s+\band\b\s+/i);
    let acc = pieces[0];
    for (let i = 1; i < pieces.length; i++) {
      const right = pieces[i].trim();
      if (right && looksLikeCommand(norm(right))) {
        parts.push(acc.trim());
        acc = right;
      } else {
        acc += ` and ${right}`;
      }
    }
    parts.push(acc.trim());
  }
  return parts.filter(Boolean);
}

function parseAmount(s: string): number | null {
  const m = s.replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)\s*([km])?\b/i);
  if (!m) return null;
  let v = Number(m[1]);
  if (!Number.isFinite(v)) return null;
  if (m[2]?.toLowerCase() === 'k') v *= 1000;
  if (m[2]?.toLowerCase() === 'm') v *= 1_000_000;
  return v;
}

function parseDims(text: string): { w: number; h: number; unit: 'm' | 'ft' } | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(ft|feet|foot|m|meters?|metres?)?\s*(?:x|by|\*)\s*(\d+(?:\.\d+)?)\s*(ft|feet|foot|m|meters?|metres?)?/i);
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[3]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  const unitRaw = (m[4] ?? m[2] ?? 'm').toLowerCase();
  const unit: 'm' | 'ft' = /ft|feet|foot/.test(unitRaw) ? 'ft' : 'm';
  return { w, h, unit };
}

function toMetres(v: number, unit: 'm' | 'ft'): number {
  return Math.round(v * (unit === 'ft' ? 0.3048 : 1) * 100) / 100;
}

const FLOOR_NAMES = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor', 'Fifth Floor', 'Sixth Floor', 'Seventh Floor'];

function floorNameFor(index: number): string {
  return FLOOR_NAMES[index] ?? `Floor ${index + 1}`;
}

/** "ground floor", "first floor", "second", "top", "upstairs" → index (if resolvable). */
function parseFloorRef(text: string): number | null {
  const t = norm(text);
  if (/\bground\s*floor\b|\bdownstairs\b|\bfirst\s+floor\b/.test(t) && !/\bsecond\b/.test(t)) {
    // "first floor" is ambiguous between US ground and UK 1st; default to index 0 when saying ground, else index 1 below
  }
  if (/\bground\s*floor\b|\bground\b|\bdownstairs\b/.test(t)) return 0;
  if (/\bsecond\s*floor\b|\b2nd\s*floor\b|\bthird\s+level\b/.test(t)) return 2;
  if (/\bthird\s*floor\b|\b3rd\s*floor\b/.test(t)) return 3;
  if (/\bfourth\s*floor\b|\b4th\s*floor\b/.test(t)) return 4;
  if (/\bfirst\s*floor\b|\b1st\s*floor\b|\bupstairs\b|\bupper\s+floor\b/.test(t)) return 1;
  if (/\btop\s+floor\b|\bhighest\s+floor\b|\blast\s+floor\b/.test(t)) return -1;
  return null;
}

function resolveFloorIndex(st: StudioStore, text: string): number | null {
  const parsed = parseFloorRef(text);
  if (parsed === null) return st.activeFloor;
  if (parsed === -1) return Math.max(0, st.state.design.floors.length - 1);
  return parsed;
}

function summarizeState(st: StudioStore): string {
  const sim = st.simulation;
  if (!sim) return '';
  return `Overall score ${sim.scores.overall}/100 · estimated cost ${fmtMoney(sim.cost.total, sim.cost.currency)}.`;
}

// ---------------------------------------------------------------------------
// Pending prompts for ambiguity
// ---------------------------------------------------------------------------
function askChoice<T>(prompt: string, items: T[], label: (item: T) => string, run: (item: T) => CopilotResult | Promise<CopilotResult>): CopilotResult {
  pending = { kind: 'choose', prompt, options: items.map((item) => ({ label: label(item), run: () => run(item) })) };
  return info(`${prompt}\n${items.map((it, i) => `${i + 1}. ${label(it)}`).join('\n')}\nReply with a number or name.`, {
    intent: 'advise',
    understood: [{ label: 'Clarify', value: `${items.length} matches` }],
  });
}

function withRoom(st: StudioStore, ref: string, verb: string, run: (hit: RoomHit) => CopilotResult | Promise<CopilotResult>, opts: { floor?: number } = {}): CopilotResult | null {
  const hits = roomRefHits(st, ref, opts);
  if (hits.length === 0) return null;
  if (hits.length === 1) return run(hits[0]) as CopilotResult;
  return askChoice(`${hits.length} rooms match “${ref.trim()}” — which one should I ${verb}?`, hits, roomRefLabel, run);
}

function roomLocationLabel(st: StudioStore, obj: SceneObject): string {
  if (obj.floor === null) return 'outdoors';
  const fl = st.state.design.floors[obj.floor];
  const room = fl ? roomAt(st, obj.floor, obj.x + obj.width / 2, obj.y + obj.depth / 2) : null;
  return `${room?.name ?? 'open space'}, ${fl?.name ?? `floor ${obj.floor + 1}`}`;
}

function withObject(st: StudioStore, raw: string, verb: string, run: (obj: SceneObject) => CopilotResult | Promise<CopilotResult>): CopilotResult | null {
  const runOn = (o: SceneObject) => {
    if (verb !== 'select' && st.state.design.objects.some((x) => x.id === o.id)) {
      if (o.floor !== null && st.activeFloor !== o.floor) st.setActiveFloor(o.floor);
      st.select(selectionForObject(o));
    }
    return run(o);
  };
  const matches = findPlacedAssets(st, raw);
  if (matches.length === 0) {
    const sel = st.selection;
    if (/\b(?:it|this|that|selected|selection)\b/.test(norm(raw)) && sel?.kind === 'object') {
      const cur = st.state.design.objects.find((o) => o.id === sel.id);
      if (cur) return runOn(cur) as CopilotResult;
    }
    return null;
  }
  if (matches.length === 1) return runOn(matches[0]) as CopilotResult;
  return askChoice(`${matches.length} placed items match — which one should I ${verb}?`, matches, (o) => `${placedAssetLabel(o)} (${roomLocationLabel(st, o)})`, runOn);
}

// ---------------------------------------------------------------------------
// Basic conversation & workspace actions
// ---------------------------------------------------------------------------
const GREETING_RE = /^(?:hi+|hey+|hello+|yo|hola|namaste|good (?:morning|afternoon|evening)|greetings)\b[\s,!.]*$/i;
const THANKS_RE = /^(?:thanks|thank you|thx|cheers|great|awesome|perfect|nice|cool|done|ok|okay)\b[\s,!.]*$/i;

function handleBasic(st: StudioStore, _raw: string, low: string): CopilotResult | null {
  if (GREETING_RE.test(low)) {
    return info(`Hello! I'm ArchAI, your local design copilot. ${summarizeState(st)}\nWhat would you like to do — edit the house, place furniture, calculate something, or ask about the design?`, {
      intent: 'help',
      suggestions: ['Describe my design', 'Furnish the living room', 'What should I improve first?'],
    });
  }
  if (THANKS_RE.test(low)) {
    return info('You are welcome! Anything else you want to change or check?', { intent: 'help', suggestions: ['Describe my design', 'What should I improve first?', 'Show me around the house'] });
  }
  if (/^(?:help|help me|commands|what can you do|how can you help|who are you|what are you|what do you understand)\b/.test(low)) {
    return helpAnswer(st);
  }
  if (/\b(?:undo|go back|revert)\b/.test(low) && /\b(?:last|change|edit|that|step|action|undo)\b|\bundo\b/.test(low) && !/\bstyle|colour|color\b/.test(low)) {
    if (st.past.length === 0) return fail('There is nothing to undo.');
    st.undo();
    return ok('Undone — restored the previous design state.', { understood: [{ label: 'Action', value: 'Undo' }], suggestions: ['Redo', 'Describe my design'] });
  }
  if (/^(?:redo|redo that|redo the last change|repeat the change)\b/.test(low)) {
    if (st.future.length === 0) return fail('There is nothing to redo.');
    st.redo();
    return ok('Redone — re-applied the change.', { understood: [{ label: 'Action', value: 'Redo' }] });
  }
  if (/\b(?:save|store)\b/.test(low) && /\b(?:design|project|home|house|property|it|this|work|changes|progress)\b|\bsave\b/.test(low) && !/\bsave (?:as|to)\b/.test(low)) {
    st.saveProperty();
    return ok(`Saved “${st.properties.find((p) => p.id === st.activePropertyId)?.name ?? designName(st.state)}” to My Homes & Properties (stored locally in this browser).`, { understood: [{ label: 'Action', value: 'Save property' }], suggestions: ['Open My Homes', 'Describe my design'] });
  }
  if (/^(?:upload|import)\b/.test(low)) {
    return info('Use the upload icon in the top bar to import a previously exported project JSON — everything stays on this machine.', { intent: 'help' });
  }
  return null;
}

// ---------------------------------------------------------------------------
// Workspace, interior walkthrough & view controls
// ---------------------------------------------------------------------------
function handleNavigation(st: StudioStore, raw: string, low: string): CopilotResult | null {
  // Avatar selection
  const avatarM = low.match(/\b(?:use|switch(?: to)?|change(?: to)?|select|pick|choose|make(?: it)?|be|with|control)\b.*\b(boy|girl)\b|\b(boy|girl)\s+avatar\b|\b(?:switch|toggle|change)\s+(?:the\s+)?avatar\b/);
  if (avatarM) {
    const kind: 'boy' | 'girl' = /\bgirl\b/.test(low) ? 'girl' : /\bboy\b/.test(low) ? 'boy' : st.ui.avatar === 'boy' ? 'girl' : 'boy';
    st.setUI({ avatar: kind });
    return ok(`Avatar switched to the ${kind}.${st.mode === 'interior' ? '' : ' Open Interior → Interior 3D → Walkthrough to walk around.'}`, {
      understood: [{ label: 'Avatar', value: kind }],
      suggestions: ['Start walkthrough', 'Use girl avatar', 'Show interior 3D'],
    });
  }
  if (/\b(?:full|solid|complete|real|tall)\s+walls?\b/.test(low) && !/\b(?:short|cut|half)\b/.test(low)) {
    st.setUI({ interiorWalls: 'full' });
    return ok('Interior walls set to full height — a real enclosed house.', { understood: [{ label: 'Walls', value: 'Full height' }] });
  }
  if (/\b(?:cut|cutaway|low|half|short)\s+walls?\b/.test(low)) {
    st.setUI({ interiorWalls: 'cut' });
    return ok('Interior walls set to cutaway height so you can see into every room.', { understood: [{ label: 'Walls', value: 'Cutaway' }] });
  }
  if (/\b(?:walking\s+|walk\s+)?paths?\b/.test(low) && /\b(?:show|hide|turn (?:on|off)|enable|disable|toggle)\b/.test(low)) {
    const on = /\b(?:show|on|enable|toggle)\b/.test(low);
    st.setUI({ showPaths: on });
    return ok(`Walk paths ${on ? 'shown' : 'hidden'}.`, { understood: [{ label: 'Paths', value: on ? 'Shown' : 'Hidden' }] });
  }
  if (/\blabels?\b/.test(low) && /\b(?:show|hide|turn (?:on|off)|enable|disable|toggle)\b/.test(low)) {
    const on = /\b(?:show|on|enable|toggle)\b/.test(low);
    st.setUI({ labels: on });
    return ok(`Room labels ${on ? 'shown' : 'hidden'}.`, { understood: [{ label: 'Labels', value: on ? 'On' : 'Off' }] });
  }
  if (/\bcutaway\b/.test(low) && /\b(?:on|off|enable|disable|turn|toggle)\b/.test(low)) {
    const on = /\b(?:on|enable|toggle)\b/.test(low);
    st.setUI({ cutaway: on });
    return ok(`Cutaway view ${on ? 'enabled' : 'disabled'}.`);
  }
  if (/\bx-?ray\b/.test(low) && /\b(?:on|off|enable|disable|turn|toggle)\b/.test(low)) {
    const on = /\b(?:on|enable|toggle)\b/.test(low);
    st.setUI({ xray: on });
    return ok(`X-ray view ${on ? 'enabled' : 'disabled'}.`);
  }
  if (/\b(?:night|evening|dusk|nighttime)\s*(?:mode|time|light)?\b/.test(low) && /\b(?:night|evening|dusk|nighttime|mode|set|switch|make|go|turn)\b/.test(low)) {
    st.setUI({ time: 21 });
    return ok('Set the scene to evening (21:00) — warm interior lights and a dusk sky.', { understood: [{ label: 'Time', value: '21:00' }] });
  }
  if (/\b(?:daytime|day\s*mode|daylight|morning|midday|noon)\b/.test(low) && /\b(?:mode|set|switch|make|go|time|light)\b/.test(low)) {
    st.setUI({ time: /\bmorning\b/.test(low) ? 8.5 : 12 });
    return ok('Set the scene to daytime — clear sunlight and shadows.', { understood: [{ label: 'Time', value: /\bmorning\b/.test(low) ? '08:30' : '12:00' }] });
  }
  const timeM = low.match(/\b(?:set (?:the )?time to|time to|make it)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (timeM && /\btime\b/.test(low)) {
    let h = Number(timeM[1]);
    const min = timeM[2] ? Number(timeM[2]) / 60 : 0;
    if (timeM[3] === 'pm' && h < 12) h += 12;
    if (timeM[3] === 'am' && h === 12) h = 0;
    h = clamp(h + min, 0, 24);
    st.setUI({ time: h });
    return ok(`Scene time set to ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}.`);
  }

  // Teleport / enter a room inside the interior walkthrough
  const enterRoom = raw.match(/\b(?:teleport(?:\s+me)?\s+to|walk(?:\s+me)?\s+to|go(?:\s+to)?|enter|step\s+into|take\s+me\s+to|move\s+to|show\s+me(?:\s+around)?)\s+(?:the\s+|my\s+)?(.+?)(?:\s+room)?\s*[.!]?$/i);
  if (enterRoom) {
    const target = enterRoom[1].trim();
    if (!/\b(?:plan|studio|land|site|plot|home|homes|simulate|simulation|ai|interior|map|3d|overview|walkthrough|walk\s*mode|outside|exterior|in|inside|house|home|around)\b/.test(norm(target)) || /\b(?:bedroom|kitchen|living|bathroom|office|study|dining|garage|hall|laundry|balcony|terrace|storage|stair)\b/.test(norm(target))) {
      const hits = findRooms(st, target);
      if (hits.length === 1) {
        const h = hits[0];
        st.openInterior('3d', h.room.id);
        st.setUI({ interior3dMode: 'walk' });
        return ok(`Walking into ${h.room.name} on the ${h.floor.name}. Use W/A/S/D or arrow keys to move, drag or Q/E to turn, Shift to run and Space to jump.`, {
          understood: [{ label: 'Room', value: h.room.name }, { label: 'View', value: 'Walkthrough' }],
          suggestions: ['Use girl avatar', 'Furnish this room', 'Show interior 3D overview'],
        });
      }
      if (hits.length > 1) {
        return askChoice(`Which room do you want to walk into?`, hits, roomRefLabel, (h) => {
          st.openInterior('3d', h.room.id);
          st.setUI({ interior3dMode: 'walk' });
          return ok(`Walking into ${h.room.name} on the ${h.floor.name}. Use W/A/S/D to explore.`);
        });
      }
    }
  }

  // Interior walkthrough / overview / map
  const wantsInterior = /\b(?:interior|inside|walkthrough|walk\s+mode|walk\s+around|walk\s+through|walk\s+inside|first[ -]?person|enter the house|go inside|show me around|explore (?:the )?(?:house|home|interior|rooms)|walk(?:ing)?\b)/.test(low);
  if (wantsInterior) {
    const wantsMap = /\b(?:interior\s+map|2d\s+map|floor\s*map|map\s+view|schematic|plan\s+map)\b/.test(low);
    const wantsOverview = /\b(?:overview|dollhouse|doll\s+house|exterior\s+view|whole\s+(?:floor|house)|interior\s+3d(?!.*walk)|3d\s+interior|3d\s+overview)\b/.test(low) && !/\b(?:walk|first[ -]?person|enter)\b/.test(low);
    const wantsWalk = /\b(?:walk|walkthrough|first[ -]?person|explore|enter|inside|go inside|show me around|live)\b/.test(low) && !/\b(?:overview|map|dollhouse)\b/.test(low);
    if (wantsMap) {
      st.openInterior('map');
      return ok('Opened the interior map — click any room to edit it or switch to Interior 3D for the full 3D experience.', { understood: [{ label: 'View', value: 'Interior map' }], suggestions: ['Show interior 3D', 'Furnish the living room'] });
    }
    if (wantsOverview) {
      st.openInterior('3d');
      st.setUI({ interior3dMode: 'overview' });
      return ok('Opened the whole-floor Interior 3D overview — drag to orbit 360°, scroll to zoom and right-drag to pan. Switch to Walkthrough to walk inside with your avatar.', { understood: [{ label: 'View', value: 'Interior 3D overview' }], suggestions: ['Start walkthrough', 'Use girl avatar', 'Open interior map'] });
    }
    st.openInterior('3d');
    st.setUI({ interior3dMode: wantsWalk ? 'walk' : st.ui.interior3dMode });
    if (wantsWalk) {
      return ok(`Started the walkthrough with the ${st.ui.avatar} avatar. Move with W/A/S/D or arrows, turn with Q/E or by dragging, Shift to run, Space to jump — walk through doorways to explore every room.`, { understood: [{ label: 'View', value: 'Walkthrough' }, { label: 'Avatar', value: st.ui.avatar }], suggestions: ['Use girl avatar', 'Walk to the kitchen', 'Show interior 3D overview'] });
    }
    return ok('Opened Interior 3D. Try “start walkthrough” to explore on foot with the avatar.', { understood: [{ label: 'View', value: 'Interior 3D' }], suggestions: ['Start walkthrough', 'Use girl avatar', 'Show interior 3D overview'] });
  }

  // Workspaces / modes
  const nav = /\b(?:open|go(?: to)?|switch(?: to)?|show(?: me)?|take me to|view|display|launch|let'?s go to|navigate to)\b/.test(low);
  if (nav) {
    if (/\b(?:my )?homes?(?: hub| gallery)?\b|\bproperties\b|\bhome gallery\b|\btemplates? gallery\b/.test(low) && /\b(?:open|go|switch|show|view|take|display)\b/.test(low)) {
      st.setMode('homes');
      return ok('Opened Homes & Properties — pick a template, build a home from scratch or draw your own 3D house.', { understood: [{ label: 'Workspace', value: 'Homes' }], suggestions: ['Build a home from scratch', 'Open 3D studio', 'Open plan'] });
    }
    if (/\b(?:land|site|plot)(?: editor| workspace| planner| plan| view)?\b/.test(low) && !/\bhow (?:big|large)\b/.test(low)) {
      st.setMode('land');
      return ok('Opened Land & Site — edit the plot boundary, soil, climate, budget and zoning limits.', { understood: [{ label: 'Workspace', value: 'Land & Site' }], suggestions: ['Set the plot to 40x30', 'Describe my design'] });
    }
    if (/\bfloor ?plan\b|\bplan(?: workspace| editor| view| mode)?\b|\bdraw(?:ing)?\b|\bdraw rooms?\b/.test(low)) {
      st.setMode('plan');
      const draw = /\b(?:draw|drawing|start drawing|draw rooms?|new room)\b/.test(low);
      st.setPlanTool(draw ? 'draw-room' : 'select');
      return ok(draw ? 'Opened Plan with the Draw Room tool active — click-drag inside the footprint to draw rooms, or click a room type in the library.' : 'Opened the Plan workspace — draw, move and resize rooms; every change updates the 3D model and interior map.', { understood: [{ label: 'Workspace', value: 'Plan' }, ...(draw ? [{ label: 'Tool', value: 'Draw Room' }] : [])], suggestions: ['Add a living room', 'Furnish the living room', 'Open 3D studio'] });
    }
    if (/\b(?:3d\s*studio|3d\s*(?:view|model|workspace|mode)?|studio(?: workspace)?|exterior(?: view)?|outside view|massing view)\b/.test(low)) {
      st.setMode('studio');
      return ok('Opened 3D Studio — drag to orbit, scroll to zoom and click any surface to select it. Edits in Plan stay in sync here.', { understood: [{ label: 'Workspace', value: '3D Studio' }], suggestions: ['Switch the style to Scandinavian', 'Make the house 16x11', 'Describe my design'] });
    }
    if (/\b(?:simulat(?:e|ion|ions)|performance|analysis|scores?|dashboard|metrics)\b/.test(low)) {
      st.setMode('simulate');
      return ok('Opened Simulate — live scores for energy, comfort, structure, zoning, daylight, ventilation, solar, water and cost.', { understood: [{ label: 'Workspace', value: 'Simulate' }], suggestions: ['What should I improve first?', 'What is my energy score?', 'Am I within budget?'] });
    }
    if (/\b(?:archai|ai(?:\s+(?:chat|mode|workspace|studio|assistant|copilot))?|chat|assistant|copilot)\b/.test(low)) {
      st.setMode('ai');
      return ok('You are already talking to ArchAI — the local design copilot.', { understood: [{ label: 'Workspace', value: 'ArchAI' }] });
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Style, quality, home name, roof, solar
// ---------------------------------------------------------------------------
function handleDesignSettings(st: StudioStore, raw: string, low: string): CopilotResult | null {
  // Home / project name
  const namePatterns = [
    /\b(?:rename|call|name)\s+(?:the\s+|my\s+|our\s+)?(?:house|home|project|design|property|villa)\s+(?:to|as)?\s*["“']?([^"”'\n]+?)["”']?\s*[.!]?$/i,
    /\b(?:set|change)\s+(?:the\s+|my\s+|our\s+)?(?:house|home|project|design|property)\s+(?:name\s+)?(?:to|as)\s*["“']?([^"”'\n]+?)["”']?\s*[.!]?$/i,
    /\brename\s+(?:it|this)\s+to\s*["“']?([^"”'\n]+?)["”']?\s*[.!]?$/i,
  ];
  for (const re of namePatterns) {
    const m = raw.match(re);
    if (m) {
      const name = m[1].replace(/^["'“”]+|["'“”.!]+$/g, '').trim();
      if (!name) continue;
      // "rename it to X" with a selected object/room belongs to that element, not the home.
      if(/^\s*rename\s+(?:it|this)\b/i.test(raw) && st.selection && (st.selection.kind === 'object' || st.selection.kind === 'room')) continue;
      if (/\bto\s+(?:the\s+)?(?:modern|scandinavian|mediterranean|minimal|traditional|industrial|futuristic)\b/i.test(raw) && !/\b(?:house|home|project|design|property)\b/i.test(m[0])) break;
      const next: StudioData = { ...st.state, design: { ...st.state.design, name } };
      st.applyState(next, { toast: `Home renamed to “${name}”.`, simulate: false });
      return ok(`Renamed the home to “${name}”.`, { understood: [{ label: 'Home name', value: name }], suggestions: ['Describe my design', 'Save', 'Rename the plot to Riverside Plot'] });
    }
  }
  const plotName = raw.match(/\brename\s+(?:the\s+|my\s+)?(?:plot|land|site)\s+to\s*["“']?([^"”'\n]+?)["”']?\s*[.!]?$/i);
  if (plotName) {
    const name = plotName[1].replace(/^["'“”]+|["'“”.!]+$/g, '').trim();
    st.updateLand({ name });
    return ok(`Renamed the plot to “${name}”.`, { understood: [{ label: 'Plot name', value: name }] });
  }

  // Style
  const styleWord = /\b(?:style|theme|facade|façade|look)\b/.test(low) || /\b(?:make (?:it|this|the (?:house|home|building))|switch (?:it )?to|go (?:with|for)|change (?:it )?to)\b/.test(low);
  const styleKey = findStyle(low);
  if (styleKey && styleWord) {
    const entry = STYLES[styleKey];
    if (!entry) return null;
    if (st.state.design.style === styleKey) {
      return info(`The home already uses the ${entry.label} style — ${entry.description}`, { intent: 'advise', understood: [{ label: 'Style', value: entry.label }], suggestions: ['Switch the style to Mediterranean', 'Describe my design'] });
    }
    const old = STYLES[st.state.design.style]?.label ?? st.state.design.style;
    st.updateStyle(styleKey);
    return ok(`Switched the facade style from ${old} to ${entry.label} — layout kept intact. ${entry.description} Roof changed to ${entry.roof === 'gable' ? 'gable' : 'flat'}.`, {
      understood: [{ label: 'Style', value: entry.label }, { label: 'Roof', value: entry.roof === 'gable' ? 'Gable' : 'Flat' }],
      suggestions: ['Set the roof pitch to 35 degrees', 'Describe my design', 'Show me the 3D studio'],
    });
  }
  if (/\b(?:style|theme)\b/.test(low) && /\b(?:change|switch|set|make|use|try|another)\b/.test(low) && !/\broof\b/.test(low)) {
    return fail(`I couldn't match that style. Available styles: ${Object.values(STYLES).map((s) => s.label).join(', ')}.`, { suggestions: ['Switch the style to Scandinavian', 'Switch the style to Mediterranean'] });
  }

  // Quality
  const qualM = low.match(/\b(economy|standard|premium)\b/);
  if (qualM && /\b(?:quality|finish(?:es)?|spec(?:ification)?|grade|materials?|budget|build)\b/.test(low) && /\b(?:set|switch|change|make|use|go|to|upgrade|downgrade|choose|pick)\b/.test(low)) {
    const q = qualM[1] as 'economy' | 'standard' | 'premium';
    if (st.state.design.quality === q) return info(`Finish quality is already ${QUALITY_LABELS[q]}.`, { intent: 'advise' });
    const next: StudioData = { ...st.state, design: { ...st.state.design, quality: q } };
    st.applyState(next, { toast: `Finish quality set to ${QUALITY_LABELS[q]}.`, simulate: true });
    return ok(`Finish quality set to ${QUALITY_LABELS[q]} — simulation costs and material specs updated (${fmtMoney(st.simulation?.cost.total ?? 0, st.simulation?.cost.currency ?? 'USD')} estimated).`, { understood: [{ label: 'Quality', value: QUALITY_LABELS[q] }], suggestions: ['Am I within budget?', 'Describe my design'] });
  }

  // Solar
  if (/\bsolar\b|\bphotovoltaic|\bpv panels?\b/.test(low) && !/\bwhat if\b/.test(low)) {
    const wantsRemove = /\b(?:remove|delete|take off|uninstall|get rid of|disable|drop)\b/.test(low);
    const wantsAdd = /\b(?:add|install|put|place|mount|get|enable|switch to|use|want|include)\b/.test(low) || /\bgo solar\b/.test(low);
    if (wantsRemove) {
      if (!st.state.design.roof.solar) return info('There is no solar installed to remove.', { intent: 'advise' });
      st.updateRoof({ solar: false });
      return ok('Removed rooftop solar from the roof. Energy generation and cost estimates updated.', { understood: [{ label: 'Solar', value: 'Removed' }], suggestions: ['What is my energy score?', 'Add solar panels'] });
    }
    if (wantsAdd && /\b(?:solar panels?|solar|pv|photovoltaic)\b/.test(low)) {
      if (st.state.design.roof.solar) return info(`Rooftop solar is already installed — about ${(st.simulation?.solar.capacityKw ?? 0).toFixed(1)} kW generating ${fmtNum(st.simulation?.solar.annualGenerationKwh ?? 0)} kWh/yr.`, { intent: 'advise', understood: [{ label: 'Solar', value: 'Installed' }] });
      st.updateRoof({ solar: true });
      const sim = st.simulation;
      const pv = sim?.solar ?? null;
      return ok(`Installed rooftop solar — about ${(pv?.capacityKw ?? 0).toFixed(1)} kW, with roughly ${fmtNum(pv?.potentialGenerationKwh ?? 0)} kWh/yr of potential generation. The simulation is refreshing with the new bill savings and payback.`, {
        understood: [{ label: 'Solar', value: 'Installed' }, { label: 'Capacity', value: `${(pv?.capacityKw ?? 0).toFixed(1)} kW` }],
        suggestions: ['What is my energy score?', 'Add a rainwater tank', 'What should I improve first?'],
      });
    }
  }

  // Roof type
  const roofVerb = /\b(?:make|set|change|switch|use|give|put|want|prefer|should (?:it|the roof) be|roof to|with a|flat roof|gable roof|pitched roof|gabled roof|pitched roof|sloped roof)\b/.test(low);
  if (roofVerb && /\broof\b|\bgable\b|\bpitched\b|\bgabled\b|\bflat roof\b/.test(low) && !/\bwhat if\b/.test(low)) {
    const flat = /\bflat\s+roof\b|\broof\s+(?:to\s+)?flat\b|\bmake (?:the )?roof flat\b/.test(low);
    const gable = /\bgable\b|\bpitched\b|\bgabled\b|\bsloped roof\b/.test(low);
    if (flat || gable) {
      const type: 'flat' | 'gable' = flat ? 'flat' : 'gable';
      if (st.state.design.roof.type === type) return info(`The roof is already ${type === 'gable' ? 'gable/pitched' : 'flat'}.`, { intent: 'advise' });
      st.updateRoof({ type });
      return ok(`Changed the roof to a ${type === 'gable' ? 'gable (pitched)' : 'flat'} roof.`, { understood: [{ label: 'Roof', value: type === 'gable' ? 'Gable' : 'Flat' }], suggestions: ['Set the roof pitch to 35 degrees', 'Set the roof overhang to 0.6 m', 'Describe my design'] });
    }
  }
  const pitchM = low.match(/\b(?:roof\s+)?(?:pitch|slope|angle)\b[^0-9]{0,20}(\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?|°)?/) ?? low.match(/\b(?:make|set|change)\s+(?:the\s+)?roof\s+(?:pitch\s+)?(?:to\s+)?(\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?|°)?/);
  if (pitchM && /\broof\b|\bpitch\b/.test(low) && !/\boverhang\b/.test(low)) {
    const pitch = clamp(Number(pitchM[1]), 10, 55);
    if (st.state.design.roof.type !== 'gable' && pitch > 0) {
      st.updateRoof({ type: 'gable', pitch });
      return ok(`Set the roof pitch to ${pitch}° (and switched to a gable roof so the pitch is visible).`, { understood: [{ label: 'Roof pitch', value: `${pitch}°` }] });
    }
    st.updateRoof({ pitch });
    return ok(`Roof pitch set to ${pitch}°.`, { understood: [{ label: 'Roof pitch', value: `${pitch}°` }], suggestions: ['Change the roof to flat', 'Set the roof overhang to 0.6 m'] });
  }
  const overM = low.match(/\boverhang\b[^0-9]{0,20}(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?)?/) ?? low.match(/\b(?:make|set|change)\s+(?:the\s+)?(?:roof\s+)?overhang\s+(?:to\s+)?(\d+(?:\.\d+)?)/);
  if (overM && /\boverhang\b|\beaves?\b/.test(low)) {
    const ov = clamp(Number(overM[1]), 0.15, 1.4);
    st.updateRoof({ overhang: ov });
    return ok(`Roof overhang set to ${ov} m.`, { understood: [{ label: 'Overhang', value: `${ov} m` }] });
  }
  return null;
}

// ---------------------------------------------------------------------------
// Land & site limits
// ---------------------------------------------------------------------------
const SOIL_ALIASES: Record<string, string> = {
  sand: 'sand', sandy: 'sand', clay: 'clay', clayey: 'clay', gravel: 'gravel', gravelly: 'gravel', silt: 'silt', silty: 'silt',
  rock: 'rocky', rocky: 'rocky', loam: 'loam', loamy: 'loam', peat: 'peat', organic: 'peat', mixed: 'mixed',
};

function ensureHouseFitsPlot(st: StudioStore): void {
  const fp = st.state.design.footprint;
  const land = st.state.land;
  const b = land.points.reduce((acc, p) => ({ x0: Math.min(acc.x0, p.x), y0: Math.min(acc.y0, p.y), x1: Math.max(acc.x1, p.x), y1: Math.max(acc.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const maxW = Math.max(3, b.x1 - b.x0 - 2);
  const maxD = Math.max(3, b.y1 - b.y0 - 2);
  if (fp.x < b.x0 || fp.y < b.y0 || fp.x + fp.width > b.x1 || fp.y + fp.height > b.y1) {
    const width = Math.min(fp.width, maxW);
    const height = Math.min(fp.height, maxD);
    const x = clamp(fp.x, b.x0 + 1, Math.max(b.x0 + 1, b.x1 - width - 1));
    const y = clamp(fp.y, b.y0 + 1, Math.max(b.y0 + 1, b.y1 - height - 1));
    st.updateFootprint({ width, height, x, y });
  }
}

function setPlotRect(st: StudioStore, w: number, h: number): CopilotResult {
  const rw = Math.round(clamp(w, 6, 500) * 100) / 100;
  const rh = Math.round(clamp(h, 6, 500) * 100) / 100;
  st.updateLandPoints([{ x: 0, y: 0 }, { x: rw, y: 0 }, { x: rw, y: rh }, { x: 0, y: rh }]);
  ensureHouseFitsPlot(st);
  const land = liveStore().state.land;
  return ok(`Resized the plot to ${fmtDim(land.width)} × ${fmtDim(land.height)} m = ${fmtM2(land.area)} (perimeter ${fmtM(land.perimeter)}). Limits, zoning and simulation recalculated.`, {
    understood: [{ label: 'Plot', value: `${fmtDim(rw)} × ${fmtDim(rh)} m` }, { label: 'Area', value: fmtM2(land.area) }],
    suggestions: ['Make the house 16x11', 'Am I within zoning?', 'Show zoning limits'],
  });
}

function handleLand(st: StudioStore, raw: string, low: string): CopilotResult | null {
  const { land } = st.state;

  if (/\breset\s+(?:the\s+)?(?:plot|land|site)\b/.test(low)) {
    st.resetLand();
    return ok('Reset the plot boundary to a 30 × 20 m rectangle while keeping your site settings. Buildings were kept if they fit.', { understood: [{ label: 'Plot', value: 'Reset 30 × 20 m' }] });
  }

  const hasPlotWord = /\b(?:plot|land|site|lot)\b/.test(low);
  const dims = parseDims(raw);
  if (hasPlotWord && dims && !/\b(?:house|home|building|footprint|room|pool|garden|patio|floor)\b/.test(low.replace(/\b(?:plot|land|site)\b/g, ''))) {
    return setPlotRect(st, toMetres(dims.w, dims.unit), toMetres(dims.h, dims.unit));
  }
  if (hasPlotWord && /\b(?:width|wide)\b/.test(low) && /\b\d/.test(low) && /\b(?:set|make|change|resize|increase|decrease|reduce)\b/.test(low) && !/\b(?:house|home|building)\b/.test(low)) {
    const wM = low.match(/(?:to\s+)?(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?|ft|feet)?\s*(?:wide|width)/);
    const n = wM ? Number(wM[1]) : parseAmount(low) ?? 0;
    if (n > 0) return setPlotRect(st, /ft|feet/.test(low) ? n * 0.3048 : n, land.height);
  }
  if (hasPlotWord && /\b(?:depth|deep|long|length)\b/.test(low) && /\b\d/.test(low) && /\b(?:set|make|change|resize|increase|decrease|reduce)\b/.test(low) && !/\b(?:house|home|building)\b/.test(low)) {
    const dM = low.match(/(?:to\s+)?(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?|ft|feet)?\s*(?:deep|long|length)/);
    const n = dM ? Number(dM[1]) : parseAmount(low) ?? 0;
    if (n > 0) return setPlotRect(st, land.width, /ft|feet/.test(low) ? n * 0.3048 : n);
  }
  if (hasPlotWord && /\b(?:area|size)\b/.test(low) && /\b(?:set|make|change|resize)\b/.test(low)) {
    const nM = low.match(/(\d+(?:\.\d+)?)\s*(?:m2|sq\.?\s*m|square\s*met(?:er|re)s?|sq\.?\s*ft|square\s*feet|ft2|sqft)/) ?? low.match(/(?:area|size)\s*(?:to|=)?\s*(\d+(?:\.\d+)?)/);
    if (nM) {
      let area = Number(nM[1]);
      if (/sq\.?\s*ft|square\s*feet|ft2|sqft/.test(nM[0])) area *= 0.092903;
      const ratio = land.height > 0 ? land.width / land.height : 1.5;
      const w = Math.sqrt(area * ratio);
      const h = area / w;
      return setPlotRect(st, w, h);
    }
  }

  // Budget
  if (/\b(?:budget|spend(?:ing)?\s+limit|cost\s+limit)\b/.test(low)) {
    const pct = low.match(/\b(?:increase|raise|reduce|cut|decrease|lower)\b.*?\b(\d+(?:\.\d+)?)\s*%/);
    let val: number | null = null;
    if (pct) {
      const p = Number(pct[1]) / 100;
      val = /\b(?:reduce|cut|decrease|lower)\b/.test(low) ? land.budget * (1 - p) : land.budget * (1 + p);
    } else {
      const after = low.replace(/^.*?\b(?:budget|limit)\b/, '');
      val = parseAmount(after);
      if (val === null) val = parseAmount(low);
    }
    if (val !== null && val >= 1000) {
      const clean = Math.round(val / 100) * 100;
      st.updateLand({ budget: clean });
      const sim = st.simulation;
      const within = sim ? sim.cost.total <= clean : true;
      return ok(`Budget set to ${fmtMoney(clean, land.currency)}. Current estimate is ${fmtMoney(sim?.cost.total ?? 0, land.currency)} — ${within ? 'within budget' : `${fmtMoney((sim?.cost.total ?? 0) - clean, land.currency)} over`}.`, {
        understood: [{ label: 'Budget', value: fmtMoney(clean, land.currency) }],
        suggestions: ['Am I within budget?', 'Change the quality to economy', 'What should I improve first?'],
      });
    }
  }

  // Soil
  if (/\b(?:soil|ground type|ground condition)\b/.test(low) || (/\b(?:set|change|switch|make|use)\b/.test(low) && /\b(?:soil|sandy|clayey|rocky|loamy)\b/.test(low))) {
    const m = low.match(/\b(?:soil|ground)(?:\s+type)?\s*(?:to|is|as|=|:)?\s*([a-z]+)/) ?? low.match(/\b(sand|sandy|clay|clayey|gravel|gravelly|silt|silty|rock|rocky|loam|loamy|peat|organic|mixed)\b/);
    const word = m?.[1] ?? '';
    const key = SOIL_ALIASES[word];
    if (key && SOILS[key as keyof typeof SOILS]) {
      if (land.soil === key) return info(`The soil is already ${SOILS[key as keyof typeof SOILS].label}.`, { intent: 'advise' });
      st.updateLand({ soil: key as typeof land.soil });
      const s = SOILS[key as keyof typeof SOILS];
      const sim = st.simulation;
      return ok(`Site soil changed to ${s.label} (${s.bearing} kPa bearing capacity). ${sim?.soil.foundation.label ?? 'Foundation'} is now recommended as the foundation.`, {
        understood: [{ label: 'Soil', value: s.label }, { label: 'Bearing', value: `${s.bearing} kPa` }],
        suggestions: ['What foundation do I need?', 'Describe my design', 'What should I improve first?'],
      });
    }
    if (/\b(?:soil|ground)\b/.test(low) && /\b(?:to|change|set|switch|make|use)\b/.test(low)) {
      return fail(`I don't know that soil type. Choose from: ${Object.values(SOILS).map((s) => s.label).join(', ')}.`);
    }
  }

  // Latitude
  if (/\blatitude\b/.test(low) && /\d/.test(low)) {
    const m = low.match(/latitude\s*(?:to|is|at|=|:)?\s*(-?\d+(?:\.\d+)?)/) ?? low.match(/(-?\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?\s*)?(?:north|south)/);
    if (m) {
      let lat = Number(m[1]);
      if (/\bsouth\b/.test(low)) lat = -Math.abs(lat);
      else if (/\bnorth\b/.test(low)) lat = Math.abs(lat);
      st.updateLand({ latitude: lat });
      return ok(`Latitude set to ${lat}°${lat >= 0 ? 'N' : 'S'} — sun path, solar output and daylight simulation updated.`, { understood: [{ label: 'Latitude', value: `${lat}°` }], suggestions: ['What is my solar potential?', 'Describe my design'] });
    }
  }

  // Rainfall
  if (/\b(?:rainfall|rain)\b/.test(low) && /\d/.test(low) && /\b(?:set|change|make|update|to|increase|decrease|reduce)\b/.test(low)) {
    const m = low.match(/(?:rainfall|rain)\b[^0-9]{0,20}(\d+(?:\.\d+)?)(?:\s*mm)?/) ?? low.match(/(\d+(?:\.\d+)?)\s*mm/);
    if (m) {
      const mm = clamp(Number(m[1]), 50, 5000);
      st.updateLand({ rainfallMm: mm });
      return ok(`Annual rainfall set to ${fmtNum(mm)} mm — rainwater harvesting potential updated to about ${fmtNum(st.simulation?.water.harvestLitersYear ?? 0)} L/yr.`, { understood: [{ label: 'Rainfall', value: `${fmtNum(mm)} mm/yr` }], suggestions: ['Add a rainwater tank', 'What is my rainwater potential?'] });
    }
  }

  // Road side
  if (/\broad\b/.test(low) && /\b(?:on|side|to|at|facing|from)\b/.test(low)) {
    const side = sideFromText(low.replace(/^.*?\broad\b/, ''));
    if (side) {
      st.updateLand({ roadSide: side });
      return ok(`Road side set to ${side}. Access, entry and parking orientation updated.`, { understood: [{ label: 'Road side', value: side }], suggestions: ['Face the house south', 'Describe my design'] });
    }
  }

  // Orientation
  if (/\b(?:orient(?:ation|ate)?|facing|face(?:s|d)?|front(?:ing)?|point(?:ed)?)\b/.test(low) && /\b(?:north|south|east|west)\b/.test(low)) {
    const side = sideFromText(low);
    if (side) {
      st.updateLand({ orientation: side });
      const sim = st.simulation;
      return ok(`House orientation set to face ${side}. ${sim ? `Sunniest façade: ${sim.solar.sunniestFacade}.` : 'Solar and daylight simulation updated.'}`, { understood: [{ label: 'Orientation', value: side }], suggestions: ['Add solar panels', 'What is my solar potential?', 'Describe my design'] });
    }
  }

  // Setback
  const sbM = low.match(/\bsetbacks?\b(?:\s+(?:to|of|is|at|=|:))?\s*(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?|ft|feet)?/);
  if (sbM) {
    const v = clamp(Number(sbM[1]) * (/ft|feet/.test(sbM[0]) ? 0.3048 : 1), 0, 15);
    st.updateLand({ setback: v });
    return ok(`Front/side setback set to ${fmtM(v)}.`, { understood: [{ label: 'Setback', value: fmtM(v) }], suggestions: ['Am I within zoning?', 'Show zoning limits'] });
  }

  // Max coverage
  const covM = low.match(/\b(?:max(?:imum)?\s+)?(?:ground\s+|plot\s+|building\s+)?coverage\b(?:\s+(?:limit|to|of|is|at|=|:))?\s*(\d+(?:\.\d+)?)\s*(%|percent)?/);
  if (covM && /\b(?:set|change|make|increase|decrease|reduce|raise|lower|limit|to)\b/.test(low)) {
    let v = Number(covM[1]);
    if (covM[2] || v > 1) v = v / 100;
    v = clamp(v, 0.1, 0.95);
    st.updateLand({ maxCoverage: v });
    return ok(`Maximum ground coverage set to ${fmtPct(v * 100)} (${fmtM2(land.area * v)} max footprint).`, { understood: [{ label: 'Max coverage', value: fmtPct(v * 100) }], suggestions: ['Am I within zoning?', 'Make the house fit zoning'] });
  }

  // FAR
  const farM = low.match(/\b(?:far|floor\s+area\s+ratio|fsi|floor\s+space\s+index)\b(?:\s+(?:limit|to|of|is|at|=|:))?\s*(\d+(?:\.\d+)?)/);
  if (farM && /\b(?:set|change|make|increase|decrease|reduce|raise|lower|limit|to)\b/.test(low)) {
    const v = clamp(Number(farM[1]), 0.2, 10);
    st.updateLand({ far: v });
    return ok(`Floor Area Ratio limit set to ${v} — up to ${fmtM2(land.area * v)} total built-up area is allowed on this plot.`, { understood: [{ label: 'FAR', value: String(v) }], suggestions: ['Am I within zoning?', 'What is FAR?', 'Make the house fit zoning'] });
  }

  // Maximum floors
  const mfM = low.match(/\b(?:max(?:imum)?\s+(?:floors?|storeys?|stories?|levels?)|(?:floors?|storeys?|stories?|levels?)\s+(?:limit|cap)|allow(?:ed)?\s+up\s+to|up\s+to)\b[^0-9]{0,20}(\d+)\b/) ?? low.match(/\b(?:raise|increase|set|change|lower|decrease)\s+(?:the\s+)?(?:max(?:imum)?\s+)?(?:floors?|storeys?|stories?|levels?)\s*(?:limit|cap)?\s*(?:to|=)?\s*(\d+)/);
  if (mfM) {
    const v = Math.max(1, Math.round(Number(mfM[1])));
    st.updateLand({ maxFloors: v });
    return ok(`Maximum allowed storeys set to ${v}.`, { understood: [{ label: 'Max floors', value: String(v) }], suggestions: ['Add a floor', 'Am I within zoning?'] });
  }

  // Maximum height
  const mhM = low.match(/\b(?:max(?:imum)?\s+(?:building\s+)?height|height\s+(?:limit|cap)|allow(?:ed)?\s+up\s+to)\b[^0-9]{0,20}(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?|ft|feet)?/) ?? low.match(/\b(?:raise|increase|set|change|lower|decrease)\s+(?:the\s+)?(?:max(?:imum)?\s+)?height\s*(?:limit)?\s*(?:to|=)?\s*(\d+(?:\.\d+)?)/);
  if (mhM) {
    const rawV = Number(mhM[1]);
    const v = clamp(/ft|feet/.test(mhM[0]) ? rawV * 0.3048 : rawV, 3, 80);
    st.updateLand({ maxHeight: Math.round(v * 10) / 10 });
    return ok(`Maximum building height set to ${fmtM(Math.round(v * 10) / 10)}.`, { understood: [{ label: 'Max height', value: fmtM(Math.round(v * 10) / 10) }], suggestions: ['Am I within zoning?', 'Describe my design'] });
  }
  return null;
}

// ---------------------------------------------------------------------------
// House footprint resizing
// ---------------------------------------------------------------------------
function resizeFootprintCentered(st: StudioStore, newW: number, newH: number): void {
  const fp = st.state.design.footprint;
  const cx = fp.x + fp.width / 2;
  const cy = fp.y + fp.height / 2;
  st.updateFootprint({ width: newW, height: newH, x: Math.round((cx - newW / 2) * 100) / 100, y: Math.round((cy - newH / 2) * 100) / 100 });
}

function handleHouseSize(st: StudioStore, raw: string, low: string): CopilotResult | null {
  const hasHouse = /\b(?:house|home|building|footprint|structure|villa|design|it|this)\b/.test(low);
  const verb = /\b(?:make|set|resize|change|scale|shrink|grow|increase|decrease|expand|reduce|enlarge|update|double|halve|fit|bigger|smaller|larger)\b/.test(low);
  if (!hasHouse || !verb) return null;
  // Pronoun commands ("resize it to 5x4") target the current selection when it is a room or feature.
  const explicitHouse = /\b(?:house|home|building|footprint|structure|villa|design)\b/.test(low);
  if (!explicitHouse && st.selection && (st.selection.kind === 'room' || st.selection.kind === 'feature')) return null;

  // Fit / reduce to zoning
  if (/\b(?:fit|zoning|compliant|compliance|limits?)\b/.test(low) && /\b(?:reduce|shrink|make|fit|resize|fix)\b/.test(low) && !/\b(?:roof|style)\b/.test(low)) {
    const { land, design } = st.state;
    const fp = design.footprint;
    const curArea = fp.width * fp.height;
    const allowed = Math.min(land.area * land.maxCoverage, (land.area * land.far) / Math.max(1, design.floors.length));
    if (curArea <= allowed + 0.01) {
      const sim = st.simulation;
      const failed = sim?.zoning.checks.filter((c) => !c.pass) ?? [];
      if (!failed.length) return info('The house already fits the zoning coverage and FAR limits — no shrinking needed.', { intent: 'advise' });
      return info(`The footprint already fits coverage and FAR. Remaining failed checks: ${failed.map((f) => f.label).join(', ')} — try removing a floor or lowering floor heights.`, { intent: 'advise', suggestions: ['Remove the top floor', 'Set the ceiling height to 2.8 m'] });
    }
    const scale = Math.sqrt(allowed / curArea) * 0.985;
    resizeFootprintCentered(st, fp.width * scale, fp.height * scale);
    const nfp = liveStore().state.design.footprint;
    return ok(`Shrunk the house to fit zoning — new footprint ${fmtDim(nfp.width)} × ${fmtDim(nfp.height)} m (${fmtM2(nfp.width * nfp.height)}), scaled around its centre. Rooms and indoor furniture scaled with it.`, {
      understood: [{ label: 'New footprint', value: `${fmtDim(nfp.width)} × ${fmtDim(nfp.height)} m` }],
      suggestions: ['Am I within zoning?', 'Describe my design'],
    });
  }

  // Percentage or relative scaling
  const pct = low.match(/\b(?:by\s+)?(\d+(?:\.\d+)?)\s*(?:%|percent)\b/);
  const scaleWord = /\b(?:bigger|larger|smaller|scale|grow|shrink|expand|reduce|increase|decrease|enlarge|double|halve)\b/.test(low);
  if (scaleWord && !/\b(?:roof|room|kitchen|bedroom|sofa|bed|pool|garden|table|living|bathroom|office)\b/.test(low)) {
    let factor: number | null = null;
    if (/\bdouble\b/.test(low)) factor = 2;
    else if (/\bhalve\b/.test(low)) factor = 0.5;
    else if (pct) {
      const p = Number(pct[1]) / 100;
      factor = /\b(?:smaller|shrink|reduce|decrease|downsize|less)\b/.test(low) ? 1 - p : 1 + p;
    } else if (/\b(?:bigger|larger|grow|expand|increase|enlarge)\b/.test(low)) factor = 1.1;
    else if (/\b(?:smaller|shrink|reduce|decrease)\b/.test(low)) factor = 0.9;
    if (factor !== null && Math.abs(factor - 1) > 0.001) {
      const fp = st.state.design.footprint;
      const nw = clamp(fp.width * factor, 3, 400);
      const nh = clamp(fp.height * factor, 3, 400);
      resizeFootprintCentered(st, nw, nh);
      const sfp = liveStore().state.design.footprint;
      return ok(`${factor > 1 ? 'Enlarged' : 'Reduced'} the house by ${Math.round(Math.abs(factor - 1) * 100)}% around its centre — footprint is now ${fmtDim(sfp.width)} × ${fmtDim(sfp.height)} m (${fmtM2(sfp.width * sfp.height)}). Rooms, furniture and built area updated together.`, {
        understood: [{ label: 'Footprint', value: `${fmtDim(sfp.width)} × ${fmtDim(sfp.height)} m` }, { label: 'Scale', value: `${Math.round(factor * 100)}%` }],
        suggestions: ['Describe my design', 'Am I within zoning?', 'Make the house fit zoning'],
      });
    }
  }

  // Explicit W × D
  const dims = parseDims(raw);
  if (dims) {
    const before = st.state.design.footprint;
    const nw = toMetres(dims.w, dims.unit);
    const nh = toMetres(dims.h, dims.unit);
    if (Math.abs(nw - before.width) < 0.01 && Math.abs(nh - before.height) < 0.01) {
      return info(`The house is already ${fmtDim(before.width)} × ${fmtDim(before.height)} m.`, { intent: 'advise' });
    }
    resizeFootprintCentered(st, nw, nh);
    const after = liveStore().state;
    const fp = after.design.footprint;
    return ok(`Resized the house to ${fmtDim(fp.width)} × ${fmtDim(fp.height)} m (${fmtM2(fp.width * fp.height)} footprint, ${fmtM2(fp.width * fp.height * after.design.floors.length)} built-up across ${after.design.floors.length} floor${after.design.floors.length === 1 ? '' : 's'}). All rooms and indoor furniture scaled and the 3D model, plan and interior map are in sync.`, {
      understood: [{ label: 'Footprint', value: `${fmtDim(fp.width)} × ${fmtDim(fp.height)} m` }, { label: 'Area', value: fmtM2(fp.width * fp.height) }],
      suggestions: ['Describe my design', 'Furnish the living room', 'Am I within zoning?'],
    });
  }

  // Single dimension: width or depth
  const wM = low.match(/(?:width|wide)\b[^0-9]{0,12}(\d+(?:\.\d+)?)/) ?? low.match(/(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?|ft|feet)?\s*wide\b/);
  if (wM && !/\b(?:room|kitchen|bedroom|living|sofa|bed|pool|table|window|door)\b/.test(low)) {
    const n = Number(wM[1]) * (/ft|feet/.test(low) ? 0.3048 : 1);
    const fp = st.state.design.footprint;
    resizeFootprintCentered(st, n, fp.height);
    const wfp = liveStore().state.design.footprint;
    return ok(`House width set to ${fmtDim(wfp.width)} m — footprint is now ${fmtDim(wfp.width)} × ${fmtDim(wfp.height)} m.`, { understood: [{ label: 'Width', value: fmtM(wfp.width) }], suggestions: ['Describe my design', 'Am I within zoning?'] });
  }
  const dM = low.match(/(?:depth|deep|length|long)\b[^0-9]{0,12}(\d+(?:\.\d+)?)/) ?? low.match(/(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?|ft|feet)?\s*(?:deep|long)\b/);
  if (dM && !/\b(?:room|kitchen|bedroom|living|sofa|bed|pool|table|counter)\b/.test(low)) {
    const n = Number(dM[1]) * (/ft|feet/.test(low) ? 0.3048 : 1);
    const fp = st.state.design.footprint;
    resizeFootprintCentered(st, fp.width, n);
    const dfp = liveStore().state.design.footprint;
    return ok(`House depth set to ${fmtDim(dfp.height)} m — footprint is now ${fmtDim(dfp.width)} × ${fmtDim(dfp.height)} m.`, { understood: [{ label: 'Depth', value: fmtM(dfp.height) }], suggestions: ['Describe my design', 'Am I within zoning?'] });
  }
  return null;
}

// ---------------------------------------------------------------------------
// Floors: add / remove / count / height
// ---------------------------------------------------------------------------
const COUNT_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

function newFloor(index: number, height: number, stairs: Room[]): Floor {
  return {
    level: index,
    name: floorNameFor(index),
    height,
    rooms: stairs.map((r) => ({ ...r, id: `r-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`, name: r.name || 'Staircase' })),
  };
}

function floorHeightResult(st: StudioStore, indices: number[], h: number): CopilotResult {
  const floors = st.state.design.floors.map((f, i) => (indices.includes(i) ? { ...f, height: h } : f));
  st.applyState({ ...st.state, design: { ...st.state.design, floors } }, { toast: `Floor height set to ${fmtM(h, 2)}.`, simulate: true });
  const names = indices.map((i) => st.state.design.floors[i]?.name ?? `Floor ${i + 1}`);
  return ok(`${names.join(' & ')} ceiling height set to ${fmtM(h, 2)}. The 3D walls, interior walkthrough and energy simulation updated.`, {
    understood: [{ label: 'Floor height', value: fmtM(h, 2) }],
    suggestions: ['Describe my design', 'Am I within zoning?', 'Add a floor'],
  });
}

function handleFloors(st: StudioStore, _raw: string, low: string): CopilotResult | null {
  const { design } = st.state;
  const nFloors = design.floors.length;

  // Floor height
  const heightCue = /\b(?:ceiling|floor|storey|story)\s*height\b|\b(?:raise|lower|increase|decrease|set|make|change)\b.*\b(?:ceiling|floor height|storey height)\b|\b(?:floor|ceiling)\s+(?:to\s+)?\d+(?:\.\d+)?\s*(?:m|ft|feet)\b/.test(low);
  if (heightCue && /\b(?:height|high|ceiling|tall)\b/.test(low) && !/\bmax(?:imum)?\s+(?:building\s+)?height\b/.test(low) && !/\b(?:roof|wall|door|counter)\b/.test(low)) {
    const hm = low.match(/(\d+(?:\.\d+)?)\s*(ft|feet|foot|m|meters?|metres?)?/g);
    // pick the first number that isn't an ordinal floor number ("first floor" has no digit)
    let val: number | null = null;
    if (hm) {
      for (const tok of hm) {
        const m = tok.match(/(\d+(?:\.\d+)?)\s*(ft|feet|foot|m|meters?|metres?)?/);
        if (!m) continue;
        const v = Number(m[1]) * (/ft|feet|foot/.test(m[2] ?? '') ? 0.3048 : 1);
        if (v >= 2 && v <= 8) {
          val = v;
          break;
        }
      }
    }
    if (val !== null) {
      const h = Math.round(clamp(val, 2.3, 7) * 100) / 100;
      if (/\b(?:all|every|whole)\s*(?:the\s*)?(?:floors?|storeys?|house|home)\b/.test(low)) {
        return floorHeightResult(st, design.floors.map((_, i) => i), h);
      }
      const idx = resolveFloorIndex(st, low);
      if (idx === null || idx < 0 || idx >= nFloors) return fail(`There is no such floor — the home has ${nFloors} floor${nFloors === 1 ? '' : 's'}.`);
      return floorHeightResult(st, [idx], h);
    }
  }

  // Set floor count: "make it 3 floors", "set the house to 2 storeys"
  const countM = low.match(/\b(?:make|set|have|change|give|build|want|need|convert\s+(?:it|the\s+(?:house|home|building))\s+to)\b[^.]*?\b(\d+|one|two|three|four|five|six|seven|eight)\s*(?:floors?|storeys?|stories?|levels?)\b/);
  if (countM && /\b(?:make|set|have|change|give|want|need|convert|storeys?|stories?|levels?|floors?)\b/.test(low) && !/\b(?:add|remove|delete|per floor|each floor|on the|ground|first|second|third)\b/.test(low.replace(countM[0], ''))) {
    const rawN = countM[1];
    const target = Math.max(1, Math.min(8, /\d/.test(rawN) ? Number(rawN) : COUNT_WORDS[rawN] ?? 1));
    if (target === nFloors) return info(`The home already has ${nFloors} floor${nFloors === 1 ? '' : 's'}.`, { intent: 'advise' });
    if (target > nFloors) {
      const add = target - nFloors;
      const extra: Floor[] = [];
      let prev = design.floors[nFloors - 1];
      for (let i = 0; i < add; i++) {
        const idx = nFloors + i;
        const stairs = (prev?.rooms ?? []).filter((r) => r.type === 'stairs');
        const fl = newFloor(idx, prev?.height ?? 3, stairs);
        extra.push(fl);
        prev = fl;
      }
      const floors = [...design.floors, ...extra];
      st.applyState({ ...st.state, design: { ...design, floors } }, { toast: `${target} floors configured.`, simulate: true, select: null });
      st.setActiveFloor(target - 1);
      const warn = target > st.state.land.maxFloors ? ` Note: the zoning limit is ${st.state.land.maxFloors} storeys — say “raise the floor limit to ${target}” to comply.` : '';
      return ok(`The home now has ${target} floors — added ${add} new floor${add === 1 ? '' : 's'} above (${extra.map((e) => e.name).join(', ')}), each with a staircase connected to the floor below. Add rooms with “add a bedroom to the ${extra[0].name.toLowerCase().replace(' floor', ' floor')}” or “furnish the ${extra[0].name.toLowerCase()}”.${warn}`, {
        understood: [{ label: 'Floors', value: String(target) }],
        suggestions: [`Add a bedroom to the ${extra[0].name}`, `Furnish the ${extra[0].name}`, 'Describe my design'],
      });
    }
    // fewer floors → remove from top
    const removed = design.floors.slice(target);
    const removedRooms = removed.reduce((s, f) => s + f.rooms.length, 0);
    const floors = design.floors.slice(0, target);
    st.applyState({ ...st.state, design: { ...design, floors } }, { toast: `Removed ${removed.length} floor${removed.length === 1 ? '' : 's'}.`, simulate: true, select: null });
    if (st.activeFloor >= target) st.setActiveFloor(target - 1);
    return ok(`Reduced the home to ${target} floor${target === 1 ? '' : 's'} — removed ${removed.map((f) => f.name).join(', ')}${removedRooms ? ` (${removedRooms} rooms removed, including any furniture on them)` : ''}.`, {
      understood: [{ label: 'Floors', value: String(target) }],
      suggestions: ['Describe my design', 'Add a floor', 'Am I within zoning?'],
    });
  }

  // Remove a floor
  const removeFloorM = low.match(/\b(?:remove|delete|drop|get rid of|take off|demolish)\b[^.]*?\b(?:floor|storey|story|level)\b/);
  if (removeFloorM && !/\b(?:room|wall|ceiling)\b/.test(removeFloorM[0])) {
    if (nFloors <= 1) return fail('The home has only one floor — add another first or remove individual rooms instead.');
    let idx = resolveFloorIndex(st, removeFloorM[0]);
    if (idx === null || idx === st.activeFloor && !/\b(?:ground|first|second|third|top|last|upper|lower|basement)\b/.test(removeFloorM[0])) idx = nFloors - 1;
    if (idx >= nFloors) return fail(`There is no such floor — the home has ${nFloors} floors (${design.floors.map((f) => f.name).join(', ')}).`);
    const target = design.floors[idx];
    if (idx === 0 && nFloors > 1 && /\bground\b/.test(removeFloorM[0])) {
      // allow removing any floor, shift names
    }
    const floors = design.floors.filter((_, i) => i !== idx).map((f, i) => ({ ...f, level: i, name: floorNameFor(i) }));
    st.applyState({ ...st.state, design: { ...design, floors } }, { toast: `${target.name} removed.`, simulate: true, select: null });
    if (st.activeFloor >= floors.length) st.setActiveFloor(floors.length - 1);
    return ok(`Removed ${target.name} (${target.rooms.length} room${target.rooms.length === 1 ? '' : 's'}). The home now has ${floors.length} floor${floors.length === 1 ? '' : 's'}: ${floors.map((f) => f.name).join(', ')}.`, {
      understood: [{ label: 'Removed', value: target.name }],
      suggestions: ['Add a floor', 'Describe my design', 'Undo'],
    });
  }

  // Add floor(s)
  const addFloorM = low.match(/\b(?:add|build|create|put|construct|make|install)\b[^.]*?\b(?:floor|storey|story|level)\b/);
  if (
    addFloorM &&
    !/\b(?:height|high|ceiling|room|rooms|bedroom|bedrooms|bathroom|kitchen|living|dining|study|office|garage|hall|laundry|stairs|balcony|nursery|lounge|wall|window|door|tile|tiles|wood|laminate|solar|pool|garden)\b/.test(addFloorM[0]) &&
    !/\b(?:to|on|in|onto)\s+(?:the\s+|my\s+)?(?:ground|first|second|third|top|upper|lower)?\s*floor\b/.test(low)
  ) {
    let count = 1;
    const numBefore = addFloorM[0].match(/\b(\d+|one|two|three|four|five|six)\s+(?:new\s+|more\s+|extra\s+)?(?:floors?|storeys?|stories?|levels?)\b/);
    if (numBefore) count = /\d/.test(numBefore[1]) ? Number(numBefore[1]) : COUNT_WORDS[numBefore[1]] ?? 1;
    count = Math.max(1, Math.min(6, count));
    const extra: Floor[] = [];
    let prev = design.floors[nFloors - 1];
    for (let i = 0; i < count; i++) {
      const idx = nFloors + i;
      const stairs = (prev?.rooms ?? []).filter((r) => r.type === 'stairs');
      const fl = newFloor(idx, prev?.height ?? 3, stairs);
      extra.push(fl);
      prev = fl;
    }
    const floors = [...design.floors, ...extra];
    st.applyState({ ...st.state, design: { ...design, floors } }, { toast: `Added ${extra.map((e) => e.name).join(', ')}.`, simulate: true, select: null });
    st.setActiveFloor(floors.length - 1);
    const firstNew = extra[0];
    const warn = floors.length > st.state.land.maxFloors ? ` Heads up: that is ${floors.length} storeys vs a zoning limit of ${st.state.land.maxFloors} — say “raise the floor limit to ${floors.length}” to stay compliant.` : '';
    return ok(`Added ${extra.length === 1 ? firstNew.name : `${extra.length} floors (${extra.map((e) => e.name).join(', ')})`} with a staircase connected to the floor below. The home now has ${floors.length} floors and ${fmtM2(floors.length * design.footprint.width * design.footprint.height)} built-up area.${warn}`, {
      understood: [{ label: 'Floor added', value: firstNew.name }, { label: 'Floors', value: String(floors.length) }],
      suggestions: [`Add a bedroom to the ${firstNew.name}`, `Furnish the ${firstNew.name}`, 'Describe my design'],
    });
  }
  return null;
}

// ---------------------------------------------------------------------------
// Room parsing helpers
// ---------------------------------------------------------------------------
interface RoomMention {
  type: string;
  phrase: string;
  index: number;
  count: number;
  customName?: string;
}

const ROOM_PHRASE_MAP: { phrase: string; type: string; customName?: string }[] = (() => {
  const list: { phrase: string; type: string; customName?: string }[] = [];
  for (const syn of ROOM_SYNONYMS) for (const p of syn.phrases) list.push({ phrase: p, type: syn.type });
  for (const [type, item] of Object.entries(ROOM_CATALOG)) {
    const label = item.label.toLowerCase();
    list.push({ phrase: label, type });
    const base = label.split(' / ')[0];
    if (base !== label) list.push({ phrase: base, type });
    list.push({ phrase: type.replace(/_/g, ' '), type });
  }
  // plural variants
  for (const extra of ['bedrooms', 'bathrooms', 'washrooms', 'kitchens', 'garages', 'hallways', 'halls', 'balconies', 'terraces', 'staircases', 'offices', 'studies', 'dining rooms', 'living rooms', 'storage rooms', 'laundry rooms', 'meeting rooms', 'conference rooms', 'shops']) {
    const hit = [...list].sort((a, b) => b.phrase.length - a.phrase.length).find((x) => extra.startsWith(x.phrase) || x.phrase.startsWith(extra));
    if (hit) list.push({ phrase: extra, type: hit.type });
  }
  // family / kids rooms map to bedroom with a custom name
  for (const k of ['kids room', "kids' room", 'kids bedroom', 'child room', "children's room", 'nursery', 'nursery room', 'guest room', 'guest bedroom', 'master suite', 'master bedroom', 'primary bedroom']) {
    list.push({ phrase: k, type: 'bedroom', customName: k === 'guest room' || k === 'guest bedroom' ? 'Guest Bedroom' : k === 'master suite' ? 'Master Suite' : k === 'master bedroom' || k === 'primary bedroom' ? 'Master Bedroom' : k.includes('nursery') ? 'Nursery' : 'Kids Room' });
  }
  list.push({ phrase: 'room', type: 'living' });
  list.push({ phrase: 'rooms', type: 'living' });
  // de-dupe by phrase (first wins) and sort longest first
  const seen = new Set<string>();
  return list
    .filter((x) => {
      if (seen.has(x.phrase)) return false;
      seen.add(x.phrase);
      return true;
    })
    .sort((a, b) => b.phrase.length - a.phrase.length);
})();

const ROOM_PHRASE_LOOKUP = new Map(ROOM_PHRASE_MAP.map((x) => [x.phrase, x]));
const ROOM_PHRASE_RE = new RegExp(
  `\\b(?:${ROOM_PHRASE_MAP.map((x) => x.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
  'gi',
);

function extractRoomMentions(text: string): RoomMention[] {
  const out: RoomMention[] = [];
  const seen = new Set<string>();
  ROOM_PHRASE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ROOM_PHRASE_RE.exec(text))) {
    const phrase = norm(m[0]);
    const info = ROOM_PHRASE_LOOKUP.get(phrase);
    if (!info) continue;
    // Avoid classifying a generic "room" occurrence that's part of a phrase already seen
    const key = info.type === 'living' && (phrase === 'room' || phrase === 'rooms') ? `generic-${m.index}` : info.type;
    if (seen.has(info.type) && !key.startsWith('generic-')) continue;
    if (seen.has(key)) continue;
    // look back for a count / qualifier
    const prefix = text.slice(Math.max(0, m.index - 26), m.index);
    const cm = prefix.match(/\b(\d+|one|two|three|four|five|six|another|a|an|pair of|single|double)\s+(?:more\s+|new\s+|extra\s+|small\s+|large\s+|big\s+|second\s+|third\s+|guest\s+)?$/i);
    let count = 1;
    if (cm) {
      const w = cm[1].toLowerCase();
      count = w === 'pair of' ? 2 : /\d/.test(w) ? Number(w) : COUNT_WORDS[w] ?? 1;
    }
    // "two bedrooms" plural with count=2; "another bedroom" count=1
    const customName = info.customName ?? (phrase === 'nursery' ? 'Nursery' : undefined);
    seen.add(info.type);
    seen.add(key);
    out.push({ type: info.type, phrase, index: m.index, count: Math.max(1, Math.min(8, count)), customName });
  }
  return out;
}

function newRoomIntent(text: string, low: string): boolean {
  if (/^(?:add|create|draw|place|put|make|build|include|insert|new)\b/.test(low)) return true;
  return /\b(?:add|create|draw|place|put|build|include)\s+(?:me\s+)?(?:a|an|one|two|three|\d+|another|new|more|extra|kids?|guest|master|small|large)\b/.test(low) && extractRoomMentions(text).length > 0;
}

function handleRooms(st: StudioStore, raw: string, low: string): CopilotResult | null {
  const { design } = st.state;

  // ---- Add room(s) ----
  const mentions = extractRoomMentions(raw);
  if (mentions.length > 0 && newRoomIntent(raw, low)) {
    // Skip if this is an asset/furniture command rather than a room creation
    const assets = findAssetsInText(raw);
    if (assets.length > 0 && /\b(?:add|place|put|set|drop)\b/.test(low) && /\b(?:to|in|into|inside|on|near)\b/.test(low)) {
      // e.g. "add a sofa to the living room" → let the asset command handle it
      const firstAssetIdx = Math.min(...assets.map((k) => low.indexOf(norm(ASSET_CATALOG[k].label.split(' ')[0]))));
      if (mentions[0].index > firstAssetIdx) return null;
    }
    // "add a pool" etc. have no room mentions (pool not a room) so fine
    const targetFloor = resolveFloorIndex(st, raw);
    const desiredFloor = targetFloor === null ? st.activeFloor : targetFloor;
    // Parse custom room name ("called X" / "named X")
    const nameM = raw.match(/\b(?:called|named)\s+["“']?([^"”'\n,.]+?)["”']?\s*(?:[,.!]|$)/i);
    let customName = nameM?.[1]?.trim();
    if (/\b(?:on|to)\s+(?:the\s+)?(?:ground|first|second|third|top|upper)?\s*floor\b/i.test(customName ?? '')) customName = undefined;

    // Extend floors if the requested floor does not exist yet
    if (desiredFloor >= design.floors.length) {
      const extraNeeded = desiredFloor + 1 - design.floors.length;
      if (desiredFloor > 6) return fail('Homes here support up to 7 floors — that floor number is too high.');
      const extra: Floor[] = [];
      let prev = design.floors[design.floors.length - 1];
      for (let i = 0; i < extraNeeded; i++) {
        const idx = design.floors.length + i;
        const stairs = (prev?.rooms ?? []).filter((r) => r.type === 'stairs');
        const fl = newFloor(idx, prev?.height ?? 3, stairs);
        extra.push(fl);
        prev = fl;
      }
      st.applyState({ ...st.state, design: { ...design, floors: [...design.floors, ...extra] } }, { history: true, simulate: false, select: null });
    }
    st.setActiveFloor(desiredFloor);

    const dims = parseDims(raw);
    const reqW = dims ? toMetres(dims.w, dims.unit) : undefined;
    const reqH = dims ? toMetres(dims.h, dims.unit) : undefined;
    const added: Room[] = [];
    const typeCounts: Record<string, number> = {};
    for (const men of mentions) {
      const count = men.count;
      for (let i = 0; i < count; i++) {
        typeCounts[men.type] = (typeCounts[men.type] ?? 0) + 1;
        const room = st.addRoom(men.type, undefined, undefined, reqW, reqH);
        if (!room) continue;
        const patch: Partial<Room> = {};
        if (customName && added.length === 0) patch.name = customName;
        else if (men.customName) patch.name = typeCounts[men.type] > 1 ? `${men.customName} ${typeCounts[men.type]}` : men.customName;
        else if (count > 1 || mentions.filter((m) => m.type === men.type).length > 1) {
          const same = allRooms(st).filter((h) => h.room.type === men.type).length;
          patch.name = `${ROOM_CATALOG[men.type]?.label.split(' / ')[0] ?? men.type} ${same}`;
        }
        if (Object.keys(patch).length) st.updateRoom(desiredFloor, room.id, patch, { history: false });
        added.push({ ...room, ...patch });
      }
    }
    if (!added.length) return fail('I could not add a room — make sure the floor exists and try again.');
    const floor = st.state.design.floors[desiredFloor];
    const totalArea = added.reduce((s, r) => s + r.width * r.height, 0);
    const names = added.map((r) => r.name);
    const detail = added.map((r) => `${r.name} (${fmtDim(r.width)}×${fmtDim(r.height)} m · ${fmtM2(roomArea(r))})`).join(', ');
    return ok(
      `Added ${added.length === 1 ? `${names[0]} — ${detail}` : `${added.length} rooms on the ${floor.name}: ${detail}`}. Total ${fmtM2(totalArea)} added; the plan, 3D model and interior map are in sync.` +
        (desiredFloor > 0 ? ` Tip: add a staircase and connect rooms with doors so avatars can walk between them.` : ''),
      {
        understood: [{ label: 'Added', value: names.join(', ') }, { label: 'Floor', value: floor.name }],
        suggestions: [`Furnish ${names[0]}`, `Resize ${names[0]} to 5x4`, 'Walk through the house'],
      },
    );
  }

  // ---- Remove all rooms ----
  if (/\b(?:remove|delete|clear|wipe|erase)\s+(?:all|every)\s+(?:the\s+)?rooms?\b|\bclear (?:the )?rooms\b/.test(low)) {
    const count = allRooms(st).length;
    if (!count) return info('There are no rooms to remove.', { intent: 'advise' });
    pending = {
      kind: 'confirm',
      prompt: `This will remove all ${count} rooms across ${design.floors.length} floor(s); placed furniture stays but loses its room. Continue?`,
      run: (s) => {
        const floors = s.state.design.floors.map((f) => ({ ...f, rooms: [] }));
        s.applyState({ ...s.state, design: { ...s.state.design, floors } }, { toast: 'All rooms cleared.', select: null, simulate: true });
        return ok('Cleared every room — the footprint is now an empty shell ready to redraw in Plan.', { understood: [{ label: 'Rooms removed', value: String(count) }], suggestions: ['Add a living room', 'Furnish the living room', 'Undo'] });
      },
    };
    return info(`This will remove all ${count} rooms${count ? ` (${listNames(allRooms(st).map((h) => ({ name: h.room.name })), 6)})` : ''}. Are you sure? Reply “yes” to continue or “no” to cancel.`, { intent: 'advise', understood: [{ label: 'Confirmation', value: 'Remove all rooms?' }] });
  }

  // ---- Remove a room ----
  const remM = raw.match(/\b(?:remove|delete|get rid of|erase|drop|take out|eliminate)\b\s+(.*)$/i);
  if (remM && /\b(?:room|bedroom|bathroom|kitchen|living|lounge|dining|study|office|garage|hall|entry|foyer|stairs|staircase|storage|laundry|utility|balcony|terrace|conference|meeting|reception|shop|retail|nursery)\b/i.test(remM[1]) && !/\b(?:furniture|asset|object|pool|garden|patio|parking|driveway|solar|tank|tree|plant|sofa|bed|table|chair)\b/i.test(remM[1])) {
    const ref = remM[1]
      .replace(/\s+(?:from|off)\s+(?:the\s+|my\s+|our\s+)?(?:plan|design|house|home|floor|layout|building|model).*$/i, '')
      .replace(/\b(?:please|now|completely|permanently|for me)\b/gi, ' ')
      .trim()
      .replace(/[.!?]+$/, '');
    if (ref && !/\b(?:all|everything)\b/i.test(ref)) {
      const res = withRoom(st, ref, 'remove', (hit) => {
        st.removeRoom(hit.floorIdx, hit.room.id);
        return ok(`Removed ${hit.room.name} from the ${hit.floor.name}.${hit.room.type === 'stairs' ? ' Note: removing stairs may disconnect floors for the walkthrough.' : ''}`, {
          understood: [{ label: 'Removed', value: hit.room.name }],
          suggestions: ['Add a room', 'Describe my design', 'Undo'],
        });
      });
      if (res) return res;
      return fail(`I couldn't find a room called “${ref}”. Rooms in the design: ${listNames(allRooms(st).map((h) => ({ name: h.room.name })), 10) || 'none yet'}.`, { suggestions: ['Show rooms', 'Add a room'] });
    }
  }

  // ---- Rename a room ----
  const renM = raw.match(/\b(?:rename|call|name)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+(?:to|as)\s+["“']?(.+?)["”']?\s*[.!]?$/i) ?? raw.match(/\bcall\s+(?:the\s+|my\s+|our\s+)?([^,.!?]+?)\s+["“']([^"”']+)["”']\s*[.!]?$/i);
  if (renM && !/\b(?:house|home|project|design|property|villa|plot|land|site)\b/i.test(renM[1])) {
    const ref = renM[1].trim();
    const newName = renM[2].replace(/^["'“”]+|["'“”.!]+$/g, '').trim();
    if (newName && findRooms(st, ref).length > 0) {
      return withRoom(st, ref, 'rename', (hit) => {
        const old = hit.room.name;
        st.updateRoom(hit.floorIdx, hit.room.id, { name: newName });
        return ok(`Renamed ${old} to “${newName}” on the ${hit.floor.name}. Plan, 3D labels and the interior map updated.`, {
          understood: [{ label: 'Room', value: `${old} → ${newName}` }],
          suggestions: [`Furnish ${newName}`, `Resize ${newName} to 5x4`, 'Describe my design'],
        });
      });
    }
  }

  // ---- Change room type ----
  const convM = raw.match(/\b(?:convert|turn|change|transform)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+(?:in)?to\s+(?:a\s+|an\s+)?(.+?)\s*[.!]?$/i);
  if (convM && findRooms(st, convM[1]).length > 0) {
    const newMentions = extractRoomMentions(convM[2]);
    if (newMentions.length > 0) {
      const newType = newMentions[0].type;
      return withRoom(st, convM[1], 'convert', (hit) => {
        const oldName = hit.room.name;
        const base = newMentions[0].customName ?? ROOM_CATALOG[newType].label.split(' / ')[0];
        const sameCount = allRooms(st).filter((h) => h.room.type === newType && h.room.id !== hit.room.id).length;
        const name = sameCount > 0 ? `${base} ${sameCount + 1}` : base;
        st.updateRoom(hit.floorIdx, hit.room.id, { type: newType, name });
        return ok(`Converted ${oldName} into ${name} (${ROOM_CATALOG[newType].label}) on the ${hit.floor.name}. The room colour, icon and map updated.`, {
          understood: [{ label: 'Room type', value: ROOM_CATALOG[newType].label }],
          suggestions: [`Furnish ${name}`, `Resize ${name} to 5x4`],
        });
      });
    }
  }

  // ---- Resize a room ----
  const resizeVerb = raw.match(/\b(?:resize|make|set|change|grow|shrink|expand|enlarge|reduce|increase|decrease|scale)\b/i);
  const dims = parseDims(raw);
  const pctM = low.match(/\bby\s+(\d+(?:\.\d+)?)\s*(?:%|percent)\b/) ?? low.match(/\b(\d+(?:\.\d+)?)\s*(?:%|percent)\s+(?:bigger|smaller|larger)\b/);
  const relWord = low.match(/\b(bigger|smaller|larger|wider|longer|deeper|shorter|narrower)\b/);
  const singleM = low.match(/\b(\d+(?:\.\d+)?)\s*(ft|feet|foot|m|meters?|metres?)?\s*(wide|long|deep|shorter|narrower|taller|tall)\b/);
  if (resizeVerb && (dims || pctM || relWord || singleM)) {
    const verbEnd = (resizeVerb.index ?? 0) + resizeVerb[0].length;
    let tail = raw.slice(verbEnd).trim();
    let newW: number | null = dims ? toMetres(dims.w, dims.unit) : null;
    let newH: number | null = dims ? toMetres(dims.h, dims.unit) : null;
    let factor: number | null = null;
    if (!dims) {
      if (pctM) {
        const p = Number(pctM[1]) / 100;
        factor = /\b(?:smaller|shrink|reduce|decrease|narrower|shorter)\b/.test(low) ? 1 - p : 1 + p;
      } else if (relWord) {
        factor = /\b(?:bigger|larger|longer|deeper|wider)\b/.test(relWord[1]) ? 1.1 : 0.9;
      }
    }
    // extract room ref from tail
    let cut = tail.length;
    const toIdx = tail.toLowerCase().search(/\s+to\s+\d|\s+to\s+[a-z]+\s+size/i);
    if (toIdx >= 0 && dims) cut = Math.min(cut, toIdx);
    const dimsInTail = parseDims(tail);
    if (dimsInTail) {
      const dm = tail.match(/\d+(?:\.\d+)?\s*(?:ft|feet|foot|m|meters?|metres?)?\s*(?:x|by|\*)\s*\d+(?:\.\d+)?/i);
      if (dm && dm.index !== undefined) cut = Math.min(cut, dm.index);
    }
    for (const pat of [/\bby\s+\d+(?:\.\d+)?\s*(?:%|percent)\b/i, /\b(bigger|smaller|larger|wider|longer|deeper|shorter|narrower)\b/i, /\b\d+(?:\.\d+)?\s*(?:ft|feet|foot|m|meters?|metres?)?\s*(?:wide|long|deep|tall)\b/i, /\bsize\b/i]) {
      const pm = tail.match(pat);
      if (pm && pm.index !== undefined) cut = Math.min(cut, pm.index);
    }
    let ref = tail.slice(0, cut).replace(/\b(?:to|the)\s*$/i, '').trim();
    ref = ref.replace(/^the\s+/i, '').replace(/\b(?:room\s+)?size\s*$/i, '').trim();
    const hits = roomRefHits(st, ref);
    if (hits.length > 0) {
      const applyResize = (hit: RoomHit): CopilotResult => {
        const old = hit.room;
        const oldArea = roomArea(old);
        let w = old.width;
        let h = old.height;
        if (newW !== null && newH !== null) {
          w = newW;
          h = newH;
        } else if (factor !== null) {
          w = old.width * factor;
          h = old.height * factor;
        } else if (singleM) {
          const v = Number(singleM[1]) * (/ft|feet|foot/.test(singleM[2] ?? '') ? 0.3048 : 1);
          const kind = singleM[3];
          if (/wide|narrow/.test(kind)) w = v;
          else h = v;
        }
        const fp = st.state.design.footprint;
        const clampedW = clamp(w, 0.8, fp.width);
        const clampedH = clamp(h, 0.8, fp.height);
        st.updateRoom(hit.floorIdx, hit.room.id, { width: clampedW, height: clampedH });
        const after = findRoomById(st, hit.room.id)?.room ?? old;
        const adjusted = Math.abs(clampedW - w) > 0.02 || Math.abs(clampedH - h) > 0.02;
        newW = w;
        newH = h;
        return ok(
          `Resized ${old.name} from ${fmtDim(old.width)} × ${fmtDim(old.height)} m (${fmtM2(oldArea)}) to ${fmtDim(after.width)} × ${fmtDim(after.height)} m (${fmtM2(roomArea(after))}) on the ${hit.floor.name}.${adjusted ? ' It was limited by the building footprint.' : ''} Plan, 3D model and interior map updated.`,
          {
            understood: [{ label: 'Room', value: old.name }, { label: 'Size', value: `${fmtDim(after.width)} × ${fmtDim(after.height)} m` }, { label: 'Area', value: fmtM2(roomArea(after)) }],
            suggestions: [`Move ${old.name} 1 m right`, `Furnish ${old.name}`, 'Describe my design'],
          },
        );
      };
      if (hits.length === 1) return applyResize(hits[0]);
      return askChoice(`Which room should I resize?`, hits, roomRefLabel, applyResize);
    }
    if (/\bresize\b/.test(low)) return fail(`I couldn't find that room. Rooms: ${listNames(allRooms(st).map((h) => ({ name: h.room.name })), 10) || 'none yet'}.`);
  }

  // ---- Move a room ----
  const moveVerb = raw.match(/\b(?:move|shift|nudge|slide|push)\b/i);
  if (moveVerb) {
    const tail = raw.slice((moveVerb.index ?? 0) + moveVerb[0].length).trim();
    const absM = tail.match(/^(?:the\s+|my\s+)?(.+?)\s+to\s+(?:x\s*[=:]?\s*)?(-?\d+(?:\.\d+)?)\s*(?:m|meters?|metres?)?\s*[, ]\s*(?:y\s*[=:]?\s*)?(-?\d+(?:\.\d+)?)/i);
    let ref = '';
    let dx = 0;
    let dy = 0;
    let abs: { x: number; y: number } | null = null;
    if (absM) {
      ref = absM[1];
      abs = { x: Number(absM[2]), y: Number(absM[3]) };
    } else {
      const dirM = tail.match(/^(?:the\s+|my\s+)?(.+?)\s+(?:by\s+)?(\d+(?:\.\d+)?)?\s*(m|meters?|metres?|ft|feet)?\s*(?:to the\s+)?(left|right|up|down|north|south|east|west|forward|back|backward)\b/i) ?? tail.match(/^(?:the\s+|my\s+)?(.+?)\s+(left|right|up|down|north|south|east|west)\s+(?:by\s+)?(\d+(?:\.\d+)?)?\s*(m|meters?|metres?|ft|feet)?/i);
      if (dirM) {
        ref = dirM[1];
        let dir: string;
        let dist: number;
        if (/^(?:left|right|up|down|north|south|east|west)$/i.test(dirM[2] ?? '')) {
          dir = dirM[2].toLowerCase();
          dist = Number(dirM[3] ?? 1) * (/ft|feet/.test(dirM[4] ?? '') ? 0.3048 : 1);
        } else {
          dist = Number(dirM[2] ?? 1) * (/ft|feet/.test(dirM[3] ?? '') ? 0.3048 : 1);
          dir = (dirM[4] ?? '').toLowerCase();
        }
        if (/right|east/.test(dir)) dx = dist;
        else if (/left|west/.test(dir)) dx = -dist;
        else if (/up|north|forward/.test(dir)) dy = -dist;
        else dy = dist;
        const cleanRef = ref.replace(/\b(?:by|the)\s*$/i, '').trim();
        if (roomRefHits(st, cleanRef).length > 0) {
          return withRoom(st, cleanRef, 'move', (hit) => {
            const nx = abs ? abs.x : hit.room.x + dx;
            const ny = abs ? abs.y : hit.room.y + dy;
            st.updateRoom(hit.floorIdx, hit.room.id, { x: nx, y: ny });
            const after = findRoomById(st, hit.room.id)?.room ?? hit.room;
            const clamped = Math.abs(after.x - nx) > 0.05 || Math.abs(after.y - ny) > 0.05;
            return ok(`Moved ${hit.room.name} to x ${fmtDim(after.x)} m, y ${fmtDim(after.y)} m${clamped ? ' (limited by the footprint edge)' : ''} on the ${hit.floor.name}.`, {
              understood: [{ label: 'Room', value: hit.room.name }, { label: 'Position', value: `${fmtDim(after.x)}, ${fmtDim(after.y)}` }],
              suggestions: [`Resize ${hit.room.name} to 5x4`, 'Furnish it', 'Describe my design'],
            });
          });
        }
      }
    }
    if (abs && ref) {
      ref = ref.replace(/\bto\s*$/i, '').trim();
      if (roomRefHits(st, ref).length > 0) {
        return withRoom(st, ref, 'move', (hit) => {
          st.updateRoom(hit.floorIdx, hit.room.id, { x: abs!.x, y: abs!.y });
          const after = findRoomById(st, hit.room.id)?.room ?? hit.room;
          return ok(`Moved ${hit.room.name} to x ${fmtDim(after.x)} m, y ${fmtDim(after.y)} m on the ${hit.floor.name}.`, {
            understood: [{ label: 'Room', value: hit.room.name }, { label: 'Position', value: `${fmtDim(after.x)}, ${fmtDim(after.y)}` }],
          });
        });
      }
    }
  }

  // ---- Duplicate a room ----
  const dupM = raw.match(/\b(?:duplicate|copy|clone)\b\s+(?:the\s+|my\s+|our\s+)?(.+?)\s*[.!]?$/i);
  if (dupM && !/\b(?:house|home|design|project|property|style|layout|floor)\b/i.test(dupM[1])) {
    const ref = dupM[1].trim();
    if (findRooms(st, ref).length > 0) {
      return withRoom(st, ref, 'duplicate', (hit) => {
        st.duplicateRoom(hit.floorIdx, hit.room.id);
        const copy = allRooms(st).find((h) => h.room.name.endsWith('copy') && h.floorIdx === hit.floorIdx);
        return ok(`Duplicated ${hit.room.name} — created ${copy?.room.name ?? `${hit.room.name} copy`} on the ${hit.floor.name}, offset slightly from the original.`, {
          understood: [{ label: 'Duplicated', value: hit.room.name }],
          suggestions: [`Rename ${copy?.room.name ?? 'the copy'} to Bedroom 5`, `Resize ${copy?.room.name ?? 'the copy'} to 4x3.5`, 'Furnish it'],
        });
      });
    }
  }

  // ---- Select / focus a room ----
  const selM = raw.match(/^(?:please\s+)?(?:select|focus(?:\s+in)?(?:\s+on)?|highlight|choose|zoom(?:\s+in)?(?:\s+to|\s+on)?)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s*[.!]?$/i);
  if (selM) {
    const ref = selM[1];
    if (findRooms(st, ref).length > 0) {
      return withRoom(st, ref, 'select', (hit) => {
        st.setActiveFloor(hit.floorIdx);
        st.select(selectionForRoom(hit));
        return info(`Selected ${hit.room.name} on the ${hit.floor.name} — ${fmtDim(hit.room.width)} × ${fmtDim(hit.room.height)} m = ${fmtM2(roomArea(hit.room))}. The Inspector on the right shows all its properties.`, {
          intent: 'advise',
          applied: false,
          understood: [{ label: 'Selected', value: hit.room.name }],
          suggestions: [`Resize ${hit.room.name} to 5x4`, `Furnish ${hit.room.name}`, `Rename ${hit.room.name} to Master Suite`],
        });
      });
    }
  }
  return null;
}

function roomRefHits(st: StudioStore, ref: string, opts: { floor?: number } = {}): RoomHit[] {
  if (/^(?:it|this|that|this room|that room|the room|selected|selection|selected room)$/i.test(ref.trim())) {
    if (st.selection?.kind === 'room') {
      const hit = findRoomById(st, st.selection.id);
      if (hit) return [hit];
    }
  }
  return findRooms(st, ref, opts);
}

// local tiny lookup (avoids importing store internals)
function findRoomById(st: StudioStore, id: string): RoomHit | null {
  for (let fi = 0; fi < st.state.design.floors.length; fi++) {
    const floor = st.state.design.floors[fi];
    const room = floor.rooms.find((r) => r.id === id);
    if (room) return { floorIdx: fi, floor, room };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Site features
// ---------------------------------------------------------------------------
const FEATURE_RES: { type: string; re: RegExp }[] = [
  { type: 'pool', re: /\b(?:swimming\s+pool|pool)\b/gi },
  { type: 'garden', re: /\b(?:back\s+garden|front\s+garden|garden|backyard|back\s+yard|front\s+yard|yard)\b/gi },
  { type: 'patio', re: /\b(?:patio|deck|decking|porch)\b/gi },
  { type: 'parking', re: /\b(?:parking(?:\s+(?:space|spot|lot|area|bay))?|car\s*park)\b/gi },
  { type: 'driveway', re: /\b(?:driveway|drive\s+way)\b/gi },
  { type: 'trees', re: /\b(?:trees|tree\s+grove|orchard)\b/gi },
  { type: 'water_tank', re: /\b(?:rainwater\s+tank|rain\s+water\s+tank|water\s+storage\s+tank|water\s+tank|rain\s+barrel|water\s+butt)\b/gi },
];

function extractFeatureMentions(text: string): { type: string; index: number }[] {
  const out: { type: string; index: number }[] = [];
  for (const f of FEATURE_RES) {
    f.re.lastIndex = 0;
    const m = f.re.exec(text);
    if (m) out.push({ type: f.type, index: m.index });
  }
  out.sort((a, b) => a.index - b.index);
  return out;
}

function featureSummary(f: Feature): string {
  return `${FEATURE_LABEL(f.type)} (${fmtDim(f.width)}×${fmtDim(f.height)} m)`;
}

function handleFeatures(st: StudioStore, raw: string, low: string): CopilotResult | null {
  const mentions = extractFeatureMentions(raw);

  // ---- Add features ----
  if (mentions.length > 0 && /\b(?:add|install|include|place|put|create|build|get|want|need|give|set\s+up)\b/.test(low) && !/\b(?:remove|delete|resize|make .* (?:bigger|smaller)|move)\b/.test(low)) {
    const dims = parseDims(raw);
    const added: Feature[] = [];
    const existing: Feature[] = [];
    const failed: string[] = [];
    for (const men of mentions) {
      const cur = st.state.design.features.find((f) => f.type === men.type);
      if (cur) {
        existing.push(cur);
        continue;
      }
      const before = st.state.design.features.length;
      const f = st.addFeature(men.type);
      if (f) {
        let feature = st.state.design.features.find((x) => x.id === f.id) ?? f;
        if (dims && mentions.length === 1) {
          st.updateFeature(feature.id, { width: toMetres(dims.w, dims.unit), height: toMetres(dims.h, dims.unit) }, { history: false });
          feature = st.state.design.features.find((x) => x.id === f.id) ?? feature;
        }
        added.push(feature);
      } else if (st.state.design.features.length === before) {
        failed.push(FEATURE_LABEL(men.type));
      }
    }
    // Handle "a tree" falling through as trees feature only if no asset matched
    if (added.length) {
      const names = added.map((f) => featureSummary(f));
      return ok(`Added ${names.join(' and ')} to the site plan. The 3D property, land view and simulation updated.${existing.length ? ` ${existing.map((f) => FEATURE_LABEL(f.type)).join(', ')} already existed and was kept.` : ''}`, {
        understood: added.map((f) => ({ label: 'Added', value: FEATURE_LABEL(f.type) })),
        suggestions: [`Resize the ${FEATURE_LABEL(added[0].type).toLowerCase()}`, 'Add solar panels', 'What should I improve first?'],
      });
    }
    if (existing.length && !failed.length) {
      return info(`${existing.map((f) => featureSummary(f)).join(' and ')} ${existing.length === 1 ? 'is' : 'are'} already on the plan — nothing to add.${failed.length ? ` Could not place: ${failed.join(', ')}.` : ''}`, { intent: 'advise', suggestions: [`Resize the ${FEATURE_LABEL(existing[0].type).toLowerCase()}`, 'Remove it', 'Describe my design'] });
    }
    if (failed.length) return fail(`There is no open space left on the plot for ${failed.join(' or ')} — enlarge the plot (“set the plot to 40x30”) or remove another feature first.`, { suggestions: ['Set the plot to 40x30', 'Show features'] });
    return null;
  }

  // ---- Remove features ----
  const remM = raw.match(/\b(?:remove|delete|get rid of|take out|drop|erase|demolish|clear)\b/i);
  if (remM && mentions.length > 0 && !/\b(?:add|what if|keep)\b/.test(low)) {
    const removed: string[] = [];
    const missing: string[] = [];
    for (const men of mentions) {
      const f = st.state.design.features.find((x) => x.type === men.type);
      if (!f) {
        missing.push(FEATURE_LABEL(men.type));
        continue;
      }
      st.removeFeature(f.id);
      removed.push(FEATURE_LABEL(men.type));
    }
    if (removed.length) return ok(`Removed ${removed.join(' and ')} from the site plan. The 3D property and simulation updated.${missing.length ? ` (No ${missing.join(', ')} was on the plan.)` : ''}`, { understood: removed.map((r) => ({ label: 'Removed', value: r })), suggestions: ['What should I improve first?', 'Show site features', 'Undo'] });
    if (/\.\s*$/.test('')) return null;
    return fail(`There is no ${missing.join(' or ')} on the site plan to remove.`, { suggestions: ['Show site features', 'Add a pool'] });
  }

  // ---- Resize / scale a feature ----
  const resizeM = raw.match(/\b(?:resize|enlarge|shrink|expand|grow|reduce|increase|decrease|scale|make|set|change)\b/i);
  if (resizeM && mentions.length > 0) {
    const f = st.state.design.features.find((x) => x.type === mentions[0].type);
    if (!f) return fail(`There is no ${FEATURE_LABEL(mentions[0].type).toLowerCase()} on the plan yet — say “add a ${FEATURE_LABEL(mentions[0].type).toLowerCase()}” first.`, { suggestions: [`Add a ${FEATURE_LABEL(mentions[0].type).toLowerCase()}`, 'Show site features'] });
    const dims = parseDims(raw);
    const pctM = low.match(/\bby\s+(\d+(?:\.\d+)?)\s*(?:%|percent)\b/);
    const rel = low.match(/\b(bigger|larger|smaller|wider|longer|shorter)\b/);
    let w = f.width;
    let h = f.height;
    if (dims) {
      w = toMetres(dims.w, dims.unit);
      h = toMetres(dims.h, dims.unit);
    } else if (pctM || rel) {
      let factor = 1;
      if (/\b(?:smaller|shrink|reduce|decrease|shorter)\b/.test(low)) factor = pctM ? 1 - Number(pctM[1]) / 100 : 0.85;
      else factor = pctM ? 1 + Number(pctM[1]) / 100 : 1.15;
      w = f.width * factor;
      h = f.height * factor;
    } else {
      return null;
    }
    st.updateFeature(f.id, { width: w, height: h });
    const after = st.state.design.features.find((x) => x.id === f.id) ?? f;
    return ok(`Resized ${FEATURE_LABEL(f.type)} to ${fmtDim(after.width)} × ${fmtDim(after.height)} m (${fmtM2(after.width * after.height)}). Site plan and 3D property updated.`, {
      understood: [{ label: 'Feature', value: FEATURE_LABEL(f.type) }, { label: 'Size', value: `${fmtDim(after.width)} × ${fmtDim(after.height)} m` }],
      suggestions: [`Move the ${FEATURE_LABEL(f.type).toLowerCase()} 1 m left`, 'Describe my design'],
    });
  }

  // ---- Move a feature ----
  const moveM = raw.match(/\b(?:move|shift|nudge|slide|push)\b/i);
  if (moveM && mentions.length > 0) {
    const f = st.state.design.features.find((x) => x.type === mentions[0].type);
    if (!f) return null;
    const tail = raw.slice((moveM.index ?? 0) + moveM[0].length).trim();
    let nx = f.x;
    let ny = f.y;
    const abs = tail.match(/\bto\s+(?:x\s*[=:]?\s*)?(-?\d+(?:\.\d+)?)\s*(?:m|meters?|metres?)?\s*[, ]\s*(?:y\s*[=:]?\s*)?(-?\d+(?:\.\d+)?)/i);
    if (abs) {
      nx = Number(abs[1]);
      ny = Number(abs[2]);
    } else {
      const dirM = tail.match(/(?:by\s+)?(\d+(?:\.\d+)?)?\s*(m|meters?|metres?|ft|feet)?\s*(?:to the\s+)?(left|right|up|down|north|south|east|west|forward|back|backward)\b/i);
      if (!dirM) return null;
      const dist = Number(dirM[1] ?? 1) * (/ft|feet/.test(dirM[2] ?? '') ? 0.3048 : 1);
      const dir = dirM[3].toLowerCase();
      if (/right|east/.test(dir)) nx += dist;
      else if (/left|west/.test(dir)) nx -= dist;
      else if (/up|north|forward/.test(dir)) ny -= dist;
      else ny += dist;
    }
    st.updateFeature(f.id, { x: nx, y: ny });
    const after = st.state.design.features.find((x) => x.id === f.id) ?? f;
    return ok(`Moved ${FEATURE_LABEL(f.type)} to x ${fmtDim(after.x)} m, y ${fmtDim(after.y)} m on the site plan.`, {
      understood: [{ label: 'Feature', value: FEATURE_LABEL(f.type) }, { label: 'Position', value: `${fmtDim(after.x)}, ${fmtDim(after.y)}` }],
      suggestions: ['Describe my design', 'Show site features'],
    });
  }
  return null;
}

// ---------------------------------------------------------------------------
// Furnishing rooms with complete sets
// ---------------------------------------------------------------------------
function explicitAssetsIn(text: string): string[] {
  const keys = findAssetsInText(text);
  // avoid treating feature words as furniture
  return keys.filter((k) => !(k === 'tree' && /\btrees\b/.test(text)) && !(k === 'bench' && /\bbench\b/.test(text) && false));
}

function handleFurnish(st: StudioStore, raw: string, low: string): CopilotResult | null {
  if (/^(?:how|what|which|suggest|ideas?|tips?|recommend|any)\b/.test(low)) return null;
  const trigger = /\b(?:furnish|decorate|refurnish)\b/.test(low) || (/\b(?:add|place|put|get|need|want|fill|kit\s*out)\b/.test(low) && /\bfurniture\b/.test(low)) || (/\b(?:furniture|decor)\s+(?:to|in|into|for)\b/.test(low) && /\b(?:add|place|put)\b/.test(low));
  if (!trigger) return null;

  const all = /\b(?:every|all)\s+(?:the\s+)?rooms?\b|\b(?:whole|entire)\s+(?:house|home|building)\b|\beverywhere\b|\ball\s+floors?\b|\bwhole\s+place\b/.test(low);
  const assetsExplicit = explicitAssetsIn(raw);

  const furnitureForRoom = (type: string, hasObjects: boolean): string[] => {
    if (hasObjects) return [];
    const set = FURNISH_SETS[type];
    if (set) return set;
    return ['plant', 'rug', 'floor_lamp', 'armchair'];
  };

  if (all) {
    let count = 0;
    let roomsDone = 0;
    let capped = false;
    const skipped: string[] = [];
    const hitsAll = allRooms(st);
    if (!hitsAll.length) return fail('There are no rooms to furnish yet — add some rooms first.', { suggestions: ['Add a living room', 'Add a bedroom', 'Open plan'] });
    for (const h of hitsAll) {
      if (count >= 64) {
        capped = true;
        break;
      }
      const existing = st.state.design.objects.filter((o) => o.floor === h.floorIdx && (() => {
        const cx = o.x + o.width / 2;
        const cy = o.y + o.depth / 2;
        return cx >= h.room.x && cx <= h.room.x + h.room.width && cy >= h.room.y && cy <= h.room.y + h.room.height;
      })()).length;
      const set = furnitureForRoom(h.room.type, existing > 0);
      if (!set.length) {
        skipped.push(h.room.name);
        continue;
      }
      let addedHere = 0;
      for (const key of set) {
        if (count >= 64) {
          capped = true;
          break;
        }
        const o = st.addObject(key, undefined, undefined, { floor: h.floorIdx, roomId: h.room.id });
        if (o) {
          count++;
          addedHere++;
        }
      }
      if (addedHere) roomsDone++;
    }
    if (!count) return info(`Every room is already furnished (${skipped.length} furnished rooms skipped). Say “clear the living room” before refurnishing a room.`, { intent: 'advise', suggestions: ['Clear the living room', 'Show interior 3D', 'Start walkthrough'] });
    return ok(`Furnished ${roomsDone} room${roomsDone === 1 ? '' : 's'} across the house — placed ${count} pieces of furniture with automatic layout and collision avoidance.${capped ? ' (Stopped at 64 new pieces to keep the scene smooth.)' : ''}${skipped.length ? ` Skipped already-furnished: ${skipped.slice(0, 6).join(', ')}${skipped.length > 6 ? '…' : ''}.` : ''}`, {
      understood: [{ label: 'Furnished', value: `${roomsDone} rooms` }, { label: 'Assets placed', value: String(count) }],
      suggestions: ['Show interior 3D overview', 'Walk through the house', 'Use girl avatar'],
    });
  }

  // Resolve one target room
  let targetText = '';
  const afterFurnish = raw.match(/\b(?:furnish|decorate|refurnish)\s+(.+)$/i);
  const afterFurniture = raw.match(/\b(?:furniture|decor|room)\s+(?:to|in|into|for)\s+(.+)$/i);
  const afterFill = raw.match(/\bfill\s+(.+?)\s+with\b/i);
  targetText = (afterFill?.[1] ?? afterFurnish?.[1] ?? afterFurniture?.[1] ?? '').trim();
  targetText = targetText
    .replace(/\s+(?:with|using|please|now|too|also|as well)\b.*$/i, '')
    .replace(/[.!?]+$/, '')
    .replace(/^(?:the|my|our)\s+/i, '')
    .trim();

  let hits: RoomHit[] = [];
  if (/\b(?:it|this room|current room|selected room)\b/.test(low) && !targetText.replace(/\b(?:it|this room|current room|selected room)\b/g, '').trim()) {
    const sel = st.selection;
    if (sel?.kind === 'room') {
      const h = findRoomById(st, sel.id);
      if (h) hits = [h];
    }
    if (!hits.length) {
      const current = st.ui.interiorRoomId ? findRoomById(st, st.ui.interiorRoomId) : null;
      if (current) hits = [current];
    }
  } else {
    if (!targetText) {
      // default: selected room, interior room, or living room on active floor
      const sel = st.selection;
      if (sel?.kind === 'room') {
        const h = findRoomById(st, sel.id);
        if (h) hits = [h];
      }
      if (!hits.length) {
        const fl = st.state.design.floors[st.activeFloor];
        const living = fl?.rooms.find((r) => r.type === 'living');
        if (living) hits = [{ floorIdx: st.activeFloor, floor: fl, room: living }];
      }
      if (!hits.length) {
        const allHits = allRooms(st).filter((h) => FURNISH_SETS[h.room.type]);
        if (allHits.length === 1) hits = allHits;
      }
    } else {
      hits = findRooms(st, targetText);
      if (!hits.length) {
        // Maybe the trailing text includes asset names ("furnish the living room with a sofa")
        const cleaned = targetText.replace(/\b(?:with|using)\b.*$/i, '').trim();
        hits = findRooms(st, cleaned);
      }
    }
  }
  if (!hits.length) {
    if (targetText) return fail(`I couldn't find a room called “${targetText}”. Rooms: ${listNames(allRooms(st).map((h) => ({ name: h.room.name })), 10) || 'none yet'}.`, { suggestions: ['Furnish the living room', 'Show rooms', 'Furnish every room'] });
    return fail('I couldn’t tell which room to furnish — say “furnish the living room” or “furnish every room”.', { suggestions: ['Furnish the living room', 'Furnish every room'] });
  }

  const doFurnish = (hit: RoomHit): CopilotResult => {
    const { room, floorIdx } = hit;
    const existingObjs = st.state.design.objects.filter((o) => o.floor === floorIdx && (() => {
      const cx = o.x + o.width / 2;
      const cy = o.y + o.depth / 2;
      return cx >= room.x && cx <= room.x + room.width && cy >= room.y && cy <= room.y + room.height;
    })());
    const set = assetsExplicit.length ? assetsExplicit : FURNISH_SETS[room.type] ?? ['plant', 'rug', 'floor_lamp', 'armchair'];
    const placed: string[] = [];
    for (const key of set) {
      const o = st.addObject(key, undefined, undefined, { floor: floorIdx, roomId: room.id });
      if (o) placed.push(ASSET_CATALOG[key]?.label ?? key);
    }
    if (!placed.length) return fail(`I couldn’t place any furniture in ${room.name} — the room may be too small or the asset is unavailable.`);
    const usedSet = !assetsExplicit.length;
    return ok(
      `Furnished ${room.name} (${fmtDim(room.width)} × ${fmtDim(room.height)} m) with ${placed.length} piece${placed.length === 1 ? '' : 's'}: ${placed.join(', ')}.` +
        (usedSet ? ` A complete set (${FURNISH_LABELS[room.type] ?? 'furniture'}) was laid out with automatic placement.` : '') +
        (existingObjs.length ? ` There ${existingObjs.length === 1 ? 'was' : 'were'} already ${existingObjs.length} item${existingObjs.length === 1 ? '' : 's'} in this room.` : ''),
      {
        understood: [{ label: 'Room', value: room.name }, { label: 'Placed', value: `${placed.length} items` }],
        suggestions: [`Walk into ${room.name}`, `Add a plant to ${room.name}`, 'Make the sofa teal', 'Show interior 3D'],
      },
    );
  };

  if (hits.length === 1) return doFurnish(hits[0]);
  return askChoice(`Which room should I furnish?`, hits, roomRefLabel, doFurnish);
}

// ---------------------------------------------------------------------------
// Placed assets: add, recolour, rotate, move, resize, rename, duplicate, remove, clear
// ---------------------------------------------------------------------------
const ASSET_ROOM_AFFINITY: Record<string, string[]> = {
  bed: ['bedroom'], kids_bed: ['bedroom'], bunk_bed: ['bedroom'], nightstand: ['bedroom'], wardrobe: ['bedroom'], dresser: ['bedroom'], vanity: ['bedroom', 'bathroom'],
  fridge: ['kitchen'], stove: ['kitchen'], microwave: ['kitchen'], coffee_machine: ['kitchen'], kitchen_island: ['kitchen'], bar_stool: ['kitchen', 'dining'], kitchen_cabinet: ['kitchen', 'laundry'],
  bathtub: ['bathroom'], shower: ['bathroom'], toilet: ['bathroom'], basin: ['bathroom'], towel_rail: ['bathroom'], washer: ['laundry', 'bathroom'],
  sofa: ['living'], sectional_sofa: ['living'], armchair: ['living', 'bedroom'], recliner: ['living'], coffee_table: ['living'], tv_unit: ['living'], fireplace: ['living'], sideboard: ['dining', 'living'], ottoman: ['living'], console_table: ['hall', 'living', 'reception'], bookshelf: ['study', 'living', 'office'], display_cabinet: ['living', 'dining', 'reception', 'shop'],
  dining_table: ['dining', 'conference', 'kitchen'], dining_chair: ['dining', 'conference', 'kitchen'], dining_bench: ['dining'], 
  desk: ['study', 'office', 'bedroom'], office_chair: ['study', 'office', 'bedroom'], desk_lamp: ['study', 'office', 'bedroom'], filing_cabinet: ['study', 'office', 'storage'],
  rug: ['living', 'bedroom', 'dining', 'hall', 'study'], floor_lamp: ['living', 'bedroom', 'study'], plant: ['living', 'hall', 'study', 'bedroom'], tall_plant: ['living', 'bedroom', 'hall', 'reception'], painting: ['living', 'bedroom', 'hall', 'dining', 'reception'], mirror: ['bathroom', 'bedroom', 'hall', 'living'], bean_bag: ['bedroom', 'living'], pouf: ['living', 'bedroom'],
  car: [], bench: ['hall', 'balcony'], patio_set: ['balcony'], umbrella: ['balcony'], lounger: ['balcony'], bbq: ['balcony'], outdoor_lamp: ['balcony', 'garden'], fountain: ['garden'], planter: ['balcony'], fire_pit: ['balcony', 'garden'], garden_swing: ['balcony', 'garden'], tree: ['garden'], 
};

const OUTDOOR_TARGET_RE = /\b(?:outside|outdoors|outdoor|garden|backyard|back yard|front yard|yard|patio|deck|lawn|plot|land|site|poolside|pool side|pool area|pool|driveway|courtyard|roof terrace)\b/;

function extractPlacementTarget(st: StudioStore, low: string): { text: string; roomish: boolean } | null {
  const prepRe = /\b(?:to|into|inside|in|on|onto|at|near|by|for)\s+/g;
  const positions: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = prepRe.exec(low))) positions.push(m.index);
  for (let i = positions.length - 1; i >= 0; i--) {
    let tail = low.slice(positions[i]).replace(/^(?:to|into|inside|in|on|onto|at|near|by|for)\s+/, '');
    tail = tail.replace(/\s+(?:please|now|too|as well|also)\b.*$/i, '').replace(/[.!?]+$/g, '').trim();
    tail = tail.replace(/^(?:the|my|our)\s+/i, '').trim();
    if (!tail) continue;
    // Try purpose-clause trimmed prefixes
    const variants = [tail, tail.replace(/\s+(?:to|so|because|with|and|for)\s+.*$/i, '').trim()].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
    for (const v of variants) {
      const hits = findRooms(st, v);
      const mentions = extractRoomMentions(v);
      if (hits.length > 0 || mentions.length > 0) return { text: hits.length ? v : mentions[0].phrase, roomish: true };
    }
    if (OUTDOOR_TARGET_RE.test(tail)) return { text: tail, roomish: true };
  }
  return null;
}

function handleAssets(st: StudioStore, raw: string, low: string): CopilotResult | null {
  const objsAll = st.state.design.objects;
  let assetKeys = findAssetsInText(raw);
  // "add a tree" is an outdoor tree asset; "add trees" is the tree-grove feature
  if (assetKeys.includes('tree') && /\btrees\b/.test(low) && !/\ba tree\b/.test(low)) assetKeys = assetKeys.filter((k) => k !== 'tree');

  // Clear a specific room: "clear the living room", "empty bedroom 2", "remove all furniture from the living room"
  const clearRoomM = raw.match(/\b(?:clear|empty|remove all (?:furniture|assets?|objects?|items?)|take (?:everything|all furniture) out(?: of)?)\s+(?:from\s+|in\s+|out of\s+)?(?:the\s+|my\s+|our\s+)?(.+?)\s*[.!]?$/i);
  if (clearRoomM && /\b(?:clear|empty|remove all|take)\b/.test(low)) {
    const ref = clearRoomM[1].replace(/\b(?:room's|rooms?)\s+(?:furniture|assets?|objects?|items?)\b/i, '').replace(/\b(?:furniture|assets?|objects?|items?)\b/gi, '').replace(/\b(?:in|from|of)\s*$/i, '').trim();
    if (ref && findRooms(st, ref).length > 0) {
      const clearInRoom = (hit: RoomHit): CopilotResult => {
        const inside = st.state.design.objects.filter((o) => {
          if (o.floor !== hit.floorIdx) return false;
          const cx = o.x + o.width / 2;
          const cy = o.y + o.depth / 2;
          return cx >= hit.room.x - 0.2 && cx <= hit.room.x + hit.room.width + 0.2 && cy >= hit.room.y - 0.2 && cy <= hit.room.y + hit.room.height + 0.2;
        });
        if (!inside.length) return info(`${hit.room.name} is already empty.`, { intent: 'advise', suggestions: [`Furnish ${hit.room.name}`, `Add a plant to ${hit.room.name}`] });
        const ids = new Set(inside.map((o) => o.id));
        const next: StudioData = { ...st.state, design: { ...st.state.design, objects: st.state.design.objects.filter((o) => !ids.has(o.id)) } };
        st.applyState(next, { select: null, toast: `Cleared ${inside.length} items from ${hit.room.name}.`, simulate: false });
        return ok(`Cleared ${inside.length} item${inside.length === 1 ? '' : 's'} from ${hit.room.name} (${hit.floor.name}). The room is empty again — say “furnish ${hit.room.name}” to restyle it.`, {
          understood: [{ label: 'Room', value: hit.room.name }, { label: 'Removed', value: `${inside.length} items` }],
          suggestions: [`Furnish ${hit.room.name}`, 'Undo', 'Show interior map'],
        });
      };
      const hits = findRooms(st, ref);
      if (hits.length === 1) return clearInRoom(hits[0]);
      return askChoice('Which room should I clear?', hits, roomRefLabel, clearInRoom);
    }
  }

  // ---- Clear / remove all ----
  if (/\b(?:clear|empty|remove all|delete all|get rid of all|take out all|wipe)\b/.test(low) && !/\b(?:room|rooms|feature|features|house|home|chat|history)\b/.test(low.replace(/\b(?:room's|rooms?)\s+(?:furniture|assets|objects|items)\b/g, ''))) {
    const outdoorOnly = /\b(?:outdoor|outside|garden|yard|plot|patio)\b/.test(low) && /\b(?:assets?|objects?|items?|furniture)\b/.test(low);
    const indoorOnly = /\b(?:indoor|inside)\b/.test(low) && !/\beverything\b/.test(low);
    const targets = objsAll.filter((o) => (outdoorOnly ? o.floor === null : indoorOnly ? o.floor !== null : true));
    if (!targets.length) return info('There are no placed assets to remove.', { intent: 'advise' });
    const next: StudioData = { ...st.state, design: { ...st.state.design, objects: objsAll.filter((o) => !targets.some((t) => t.id === o.id)) } };
    st.applyState(next, { select: null, toast: `Removed ${targets.length} placed asset${targets.length === 1 ? '' : 's'}.`, simulate: false });
    return ok(`Removed ${targets.length} placed asset${targets.length === 1 ? '' : 's'}${outdoorOnly ? ' from the outdoor area' : indoorOnly ? ' from indoors' : ''}. Say “undo” if you want them back.`, {
      understood: [{ label: 'Cleared', value: `${targets.length} assets` }],
      suggestions: ['Furnish the living room', 'Furnish every room', 'Undo'],
    });
  }

  // ---- Rename a placed asset ----
  const renameM = raw.match(/\b(?:rename|call|name)\b\s*(.*)$/i);
  if (renameM) {
    const rest = renameM[1].trim();
    let refPart = '';
    let newName = '';
    const toM = rest.match(/^(.+?)\s+(?:to|as)\s+["“']?(.+?)["”']?\s*[.!]?$/i);
    const roleM = rest.match(/^(?:it|this|that)\s+["“']?(.+?)["”']?\s*[.!]?$/i);
    if (toM) {
      refPart = toM[1];
      newName = toM[2];
    } else if (roleM) {
      refPart = 'it';
      newName = roleM[1];
    } else {
      const nameM = rest.match(/^(.+?)\s+["“']?([^"”']+?)["”']?\s*[.!]?$/i);
      if (nameM) {
        refPart = nameM[1];
        newName = nameM[2];
      }
    }
    newName = newName.replace(/^["'“”]+|["'“”.!]+$/g, '').trim();
    if (newName && refPart) {
      // pronoun → selected object
      if (/^(?:it|this|that|selected|the selection)$/i.test(refPart.trim()) && st.selection?.kind === 'object') {
        const cur = objsAll.find((o) => o.id === (st.selection as { kind: 'object'; id: string }).id);
        if (cur) {
          st.updateObject(cur.id, { name: newName });
          return ok(`Renamed ${placedAssetLabel(cur)} to “${newName}”.`, { understood: [{ label: 'Object', value: newName }], suggestions: [`Recolour ${newName} teal`, `Rotate ${newName} 90 degrees`] });
        }
      }
      // "Rename the study to Studio" targets a room, not an object whose name merely contains "study".
      const refIsRoom = findRooms(st, refPart).length > 0 && findAssetsInText(refPart).length === 0;
      const matches = refIsRoom ? [] : findPlacedAssets(st, refPart);
      if (matches.length > 0) {
        return withObject(st, refPart, 'rename', (o) => {
          const old = placedAssetLabel(o);
          st.updateObject(o.id, { name: newName });
          return ok(`Renamed ${old} to “${newName}”.`, { understood: [{ label: 'Object', value: `${old} → ${newName}` }], suggestions: [`Recolour ${newName} teal`, `Move ${newName} 1 m left`, `Resize ${newName}`] });
        });
      }
    }
  }

  // ---- Add assets ----
  const addVerb = /\b(?:add|place|put|drop|install|bring|hang|mount|set\s+up|want|need|get)\b/.test(low);
  if (addVerb && assetKeys.length > 0 && !/\b(?:remove|delete|resize|rotate|move|shift|recolou?r|paint|make)\b/.test(low.replace(/\b(?:make|put)\s+(?:a|an|the|my|some|two|three|\d+)\b/g, ''))) {
    // generation requests are handled by the backend
    if (/\b(?:design|generate)\b/.test(low) || /\bbuild\b/.test(low)) return null;
    const countAll = assetKeys.length === 1 ? (() => {
      const cM = low.match(/\b(?:add|place|put|drop|install|get|want|need|bring|give(?:\s+me)?)\s+(?:me\s+)?(two|three|four|five|2|3|4|5|pair(?:\s+of)?|a\s+pair(?:\s+of)?|a\s+couple(?:\s+of)?)\b/);
      if (!cM) return 1;
      const w = cM[1];
      if (/^pair|couple/.test(w)) return 2;
      if (/\d/.test(w)) return Number(w);
      return COUNT_WORDS[w] ?? 1;
    })() : 1;
    const color = findColor(raw);
    const nameMatch = raw.match(/\b(?:named|called)\s+["“']?([^"”'\n,.!]+?)["”']?(?=\s+(?:to|in|into|inside|on|at|by|near|for)\b|[,.!]|$)/i);
    const customName = nameMatch?.[1]?.trim();
    const target = extractPlacementTarget(st, low);

    const placeAll = (targetRoom: RoomHit | null, outdoor: boolean): CopilotResult => {
      const placed: SceneObject[] = [];
      const resolved: string[] = [];
      for (const key of assetKeys) {
        const spec = ASSET_CATALOG[key];
        if (!spec) continue;
        const repeats = assetKeys.length === 1 ? countAll : 1;
        for (let i = 0; i < repeats; i++) {
          let opts: { floor?: number | null; roomId?: string };
          if (targetRoom) opts = { floor: targetRoom.floorIdx, roomId: targetRoom.room.id };
          else if (outdoor || !spec.indoor) opts = { floor: null };
          else {
            // pick a suitable default room by affinity
            const prefs = ASSET_ROOM_AFFINITY[key] ?? [];
            const all = allRooms(st);
            let chosen: RoomHit | null = null;
            for (const pref of prefs) {
              chosen = all.find((h) => h.floorIdx === st.activeFloor && h.room.type === pref) ?? null;
              if (chosen) break;
            }
            if (!chosen) chosen = all.find((h) => prefs.includes(h.room.type)) ?? null;
            if (!chosen) {
              const fl = st.state.design.floors[st.activeFloor];
              const room = fl?.rooms.slice().sort((a, b) => roomArea(b) - roomArea(a))[0];
              if (room) chosen = { floorIdx: st.activeFloor, floor: fl, room };
            }
            opts = chosen ? { floor: chosen.floorIdx, roomId: chosen.room.id } : { floor: st.activeFloor };
          }
          const o = st.addObject(key, undefined, undefined, opts);
          if (o) {
            placed.push(o);
            if (!resolved.includes(spec.label)) resolved.push(spec.label);
          }
        }
      }
      if (!placed.length) return fail('I could not place that asset — the room may be too small or the design has no room yet.', { suggestions: ['Add a room', 'Furnish the living room'] });
      // apply optional colour / name / rotation
      if (color) for (const o of placed) st.updateObject(o.id, { color: color.hex }, { history: false });
      if (customName) st.updateObject(placed[0].id, { name: customName }, { history: false });
      const first = placed[0];
      const room = first.floor !== null ? roomAt(st, first.floor, first.x + first.width / 2, first.y + first.depth / 2) : null;
      const fl = first.floor !== null ? st.state.design.floors[first.floor] : null;
      const targetLabel = targetRoom ? `${targetRoom.room.name} (${targetRoom.floor.name})` : first.floor === null ? `outdoors on ${st.state.land.name}` : room ? `${room.name} (${fl?.name ?? 'building'})` : `${fl?.name ?? 'the building'}`;
      const scope = placed.length === 1 ? placedAssetLabel({ ...first, ...(customName ? { name: customName } : {}), ...(color ? { color: color.hex } : {}) }) : `${placed.length} items (${resolved.join(', ')})`;
      return ok(`Placed ${scope} in ${targetLabel}.${color ? ` Colour set to ${color.name} (${color.hex}).` : ''}${customName ? ` Named “${customName}”.` : ''} Click it in 3D or the interior map to edit every property.`, {
        understood: [{ label: 'Asset', value: resolved.join(', ') }, { label: 'Location', value: targetLabel }],
        suggestions: [`Make it teal`, `Rotate it 90 degrees`, `Furnish ${room?.name ?? targetRoom?.room.name ?? 'the room'}`],
      });
    };

    if (target) {
      if (/\b(?:balcony|terrace)\b/.test(target.text)) {
        const roomHits = findRooms(st, target.text);
        if (roomHits.length === 1) return placeAll(roomHits[0], false);
        if (roomHits.length > 1) return askChoice('Which room should I place it in?', roomHits, roomRefLabel, (h) => placeAll(h, false));
      }
      if (OUTDOOR_TARGET_RE.test(target.text)) {
        // an existing balcony/terrace room can still be matched if the phrase includes it
        const hits = findRooms(st, target.text);
        if (hits.length === 1 && !/\b(?:garden|yard|patio|lawn|plot|outside|outdoors|pool|driveway|courtyard|deck)\b/.test(target.text)) return placeAll(hits[0], false);
        if (hits.length > 1 && !/\b(?:garden|yard|patio|lawn|plot|outside|outdoors|pool|driveway|courtyard|deck)\b/.test(target.text)) return askChoice('Which room should I place it in?', hits, roomRefLabel, (h) => placeAll(h, false));
        if (/\b(?:garden|yard|patio|lawn|plot|outside|outdoors|pool|driveway|courtyard|deck)\b/.test(target.text) || hits.length === 0) return placeAll(null, true);
        return placeAll(hits[0], false);
      }
      const hits = findRooms(st, target.text);
      if (hits.length === 1) return placeAll(hits[0], false);
      if (hits.length > 1) return askChoice(`Which room should I place the ${ASSET_CATALOG[assetKeys[0]].label.toLowerCase()} in?`, hits, roomRefLabel, (h) => placeAll(h, false));
      return fail(`I couldn't find a room called “${target.text}”. Rooms: ${listNames(allRooms(st).map((h) => ({ name: h.room.name })), 10) || 'none yet'}.`, { suggestions: ['Show rooms', 'Add a room', `Place it outdoors`] });
    }
    return placeAll(null, false);
  }

  // ---- Recolour an asset ----
  const color = findColor(raw);
  if (color && /\b(?:recolou?r|paint|colour|color|make|turn|change|set)\b/.test(low) && !/\b(?:style|theme|roof|house|home|building|wall|walls|facade|floor)\b/.test(low.replace(/\b(?:floor lamp|wall mirror|wall art|floor)\b/g, ''))) {
    const escapedColor = color.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stripped = raw.replace(new RegExp(escapedColor, 'gi'), ' ');
    const matches = findPlacedAssets(st, stripped);
    const selPronoun = /\b(?:it|this|that|selected|selection)\b/.test(low) && st.selection?.kind === 'object';
    if (matches.length > 0 || selPronoun) {
      return withObject(st, stripped, 'recolour', (o) => {
        const label = placedAssetLabel(o);
        st.updateObject(o.id, { color: color.hex });
        return ok(`Recoloured ${label} to ${color.name} (${color.hex}). The 3D model and interior view updated.`, {
          understood: [{ label: 'Object', value: label }, { label: 'Colour', value: `${color.name} ${color.hex}` }],
          suggestions: ['Rotate it 90 degrees', 'Make it 20% bigger', 'Describe my design'],
        });
      });
    }
    if (/\b(?:sofa|bed|chair|table|lamp|plant|rug|cabinet|desk|tv|mirror|painting|art|fridge|stove|tub|shower|toilet|basin)\b/.test(low)) {
      return fail(`I couldn't find a placed ${low.replace(/^.*?\b(?:the|my|a|an)\b/, '').split(/\s+/).slice(0, 2).join(' ')} to recolour — add it first or check the name.`, { suggestions: ['Show placed assets', 'Furnish the living room'] });
    }
    return null;
  }

  // ---- Move an asset ----
  const moveM = raw.match(/\b(?:move|shift|nudge|slide|push|drag)\b/i);
  if (moveM) {
    const tail = raw.slice((moveM.index ?? 0) + moveM[0].length).trim();
    const refText = raw; // asset key is found anywhere
    const matches = findPlacedAssets(st, refText);
    const selPronoun = /\b(?:it|this|that|selected|selection)\b/.test(low) && st.selection?.kind === 'object';
    if (matches.length > 0 || selPronoun) {
      let abs: { x: number; y: number } | null = null;
      let dx = 0;
      let dy = 0;
      const absM = tail.match(/\bto\s+(?:x\s*[=:]?\s*)?(-?\d+(?:\.\d+)?)\s*(?:m|meters?|metres?)?\s*[, ]\s*(?:y\s*[=:]?\s*)?(-?\d+(?:\.\d+)?)/i);
      if (absM) abs = { x: Number(absM[1]), y: Number(absM[2]) };
      else {
        const dirM = tail.match(/(?:by\s+)?(\d+(?:\.\d+)?)?\s*(m|meters?|metres?|ft|feet)?\s*(?:to the\s+)?(left|right|up|down|north|south|east|west|forward|back|backward)\b/i);
        if (!dirM) return null;
        const dist = dirM[1] ? Number(dirM[1]) * (/ft|feet/.test(dirM[2] ?? '') ? 0.3048 : 1) : 1;
        const dir = dirM[3].toLowerCase();
        if (/right|east/.test(dir)) dx = dist;
        else if (/left|west/.test(dir)) dx = -dist;
        else if (/up|north|forward/.test(dir)) dy = -dist;
        else dy = dist;
      }
      return withObject(st, refText, 'move', (o) => {
        const nx = abs ? abs.x : o.x + dx;
        const ny = abs ? abs.y : o.y + dy;
        const label = placedAssetLabel(o);
        st.updateObject(o.id, { x: nx, y: ny });
        const after = st.state.design.objects.find((x) => x.id === o.id) ?? o;
        const clamped = Math.abs(after.x - nx) > 0.05 || Math.abs(after.y - ny) > 0.05;
        return ok(`Moved ${label} to x ${fmtDim(after.x)} m, y ${fmtDim(after.y)} m${clamped ? ' (limited by the room/building boundary)' : ''}.`, {
          understood: [{ label: 'Object', value: label }, { label: 'Position', value: `${fmtDim(after.x)}, ${fmtDim(after.y)}` }],
          suggestions: ['Rotate it 90 degrees', 'Make it bigger', 'Describe my design'],
        });
      });
    }
  }

  // ---- Rotate an asset ----
  if (/\b(?:rotate|spin|turn)\b/.test(low)) {
    const matches = findPlacedAssets(st, raw);
    if (matches.length > 0 || (/\b(?:it|this|that)\b/.test(low) && st.selection?.kind === 'object')) {
      const absM = low.match(/\b(?:set\s+)?(?:rotation|angle|orientation)\b[^0-9-]{0,12}(-?\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?|°)?/);
      const numM = low.match(/(-?\d+(?:\.\d+)?)\s*(?:deg(?:rees?)?|°)/) ?? low.match(/\b(?:by\s+)?(-?\d+(?:\.\d+)?)\b/);
      let amount = absM ? Number(absM[1]) : numM ? Number(numM[1]) : 90;
      if (/\b(?:anti-?clockwise|counter-?clockwise|left)\b/.test(low) && amount > 0) amount = -amount;
      return withObject(st, raw, 'rotate', (o) => {
        const label = placedAssetLabel(o);
        const nextRot = absM ? ((amount % 360) + 360) % 360 : (((o.rotation + amount) % 360) + 360) % 360;
        st.updateObject(o.id, { rotation: nextRot });
        return ok(`Rotated ${label} ${absM ? `to ${Math.round(nextRot)}°` : `by ${amount > 0 ? '+' : ''}${Math.round(amount)}°`} — now facing ${Math.round(nextRot)}°.`, {
          understood: [{ label: 'Object', value: label }, { label: 'Rotation', value: `${Math.round(nextRot)}°` }],
          suggestions: ['Move it 1 m left', 'Make it teal', 'Describe my design'],
        });
      });
    }
  }

  // ---- Resize an asset ----
  if (/\b(?:resize|scale|enlarge|shrink|stretch|make|set|change|grow|reduce|increase|bigger|larger|smaller|taller|wider|longer|deeper|higher)\b/.test(low)) {
    const dims = parseDims(raw);
    const pctM = low.match(/\bby\s+(\d+(?:\.\d+)?)\s*(?:%|percent)\b/) ?? low.match(/\b(\d+(?:\.\d+)?)\s*(?:%|percent)\s+(?:bigger|smaller|larger|taller|wider)\b/);
    const singleM = low.match(/\b(\d+(?:\.\d+)?)\s*(ft|feet|foot|m|meters?|metres?)?\s*(wide|long|deep|tall|high)\b/);
    const relM = low.match(/\b(bigger|larger|smaller|taller|wider|longer|deeper|higher|shorter|lower|narrower)\b/);
    if (dims || pctM || singleM || relM) {
      const matches = findPlacedAssets(st, raw);
      if (matches.length === 0 && !(/\b(?:it|this|that)\b/.test(low) && st.selection?.kind === 'object')) return null;
      return withObject(st, raw, 'resize', (o) => {
        const label = placedAssetLabel(o);
        let w = o.width;
        let d = o.depth;
        let h = o.height;
        if (dims) {
          w = toMetres(dims.w, dims.unit);
          d = toMetres(dims.h, dims.unit);
        } else if (pctM) {
          const p = Number(pctM[1]) / 100;
          const f = /\b(?:smaller|shrink|reduce|decrease|shorter|lower|narrower)\b/.test(low) ? 1 - p : 1 + p;
          w *= f;
          d *= f;
          h *= f;
        } else if (singleM) {
          const v = Number(singleM[1]) * (/ft|feet|foot/.test(singleM[2] ?? '') ? 0.3048 : 1);
          const kind = singleM[3];
          if (kind === 'wide') w = v;
          else if (kind === 'long' || kind === 'deep') d = v;
          else h = v;
        } else if (relM) {
          const rel = relM[1];
          if (rel === 'bigger' || rel === 'larger') {
            w *= 1.15; d *= 1.15; h *= 1.1;
          } else if (rel === 'smaller') {
            w *= 0.85; d *= 0.85; h *= 0.9;
          } else if (rel === 'taller' || rel === 'higher') h *= 1.2;
          else if (rel === 'wider') w *= 1.2;
          else if (rel === 'longer' || rel === 'deeper') d *= 1.2;
          else if (rel === 'shorter' || rel === 'lower') h *= 0.8;
          else if (rel === 'narrower') w *= 0.8;
        }
        st.updateObject(o.id, { width: w, depth: d, height: h });
        const after = st.state.design.objects.find((x) => x.id === o.id) ?? o;
        return ok(`Resized ${label} to ${fmtDim(after.width)} × ${fmtDim(after.depth)} × ${fmtDim(after.height)} m (W × D × H).`, {
          understood: [{ label: 'Object', value: label }, { label: 'Size', value: `${fmtDim(after.width)}×${fmtDim(after.depth)}×${fmtDim(after.height)} m` }],
          suggestions: ['Rotate it 90 degrees', 'Move it 1 m left', 'Describe my design'],
        });
      });
    }
  }

  // ---- Duplicate an asset ----
  const dupM = raw.match(/\b(?:duplicate|copy|clone)\b\s+(.*)$/i);
  if (dupM) {
    const ref = dupM[1].replace(/\b(?:again|please)\b/gi, '').trim();
    const matches = findPlacedAssets(st, ref);
    const selPronoun = /^(?:it|this|that|selected|selection)$/i.test(ref.trim()) && st.selection?.kind === 'object';
    if (matches.length > 0 || selPronoun) {
      return withObject(st, ref, 'duplicate', (o) => {
        const label = placedAssetLabel(o);
        st.duplicateObject(o.id);
        return ok(`Duplicated ${label} — the copy sits just beside the original and is selected.`, { understood: [{ label: 'Duplicated', value: label }], suggestions: ['Move it 1 m right', 'Recolour it teal', 'Rotate it 90 degrees'] });
      });
    }
  }

  // ---- Select an asset ----
  const selM = raw.match(/^(?:please\s+)?(?:select|focus(?:\s+on)?|highlight|pick)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s*[.!]?$/i);
  if (selM) {
    const matches = findPlacedAssets(st, selM[1]);
    if (matches.length > 0) {
      return withObject(st, selM[1], 'select', (o) => {
        if (o.floor !== null) st.setActiveFloor(o.floor);
        st.select(selectionForObject(o));
        return info(`Selected ${placedAssetLabel(o)} — ${roomLocationLabel(st, o)}, ${fmtDim(o.width)} × ${fmtDim(o.depth)} × ${fmtDim(o.height)} m, rotated ${Math.round(o.rotation)}°${o.color ? `, colour ${o.color}` : ''}.`, {
          intent: 'advise',
          applied: false,
          understood: [{ label: 'Selected', value: placedAssetLabel(o) }],
          suggestions: ['Move it 1 m right', 'Rotate it 90 degrees', 'Make it teal', 'Resize it to 2.5x1'],
        });
      });
    }
    return fail(`I couldn't find “${selM[1].trim()}” among the placed assets. ${objsAll.length ? 'Say “show placed assets” to see what is in the house.' : 'The interior is empty — try “furnish every room” first.'}`, {
      suggestions: ['Show placed assets', 'Furnish the living room', 'Furnish every room'],
    });
  }

  // ---- Remove an asset ----
  const remM = raw.match(/\b(?:remove|delete|get rid of|take out|take away|discard|throw away|erase)\b/i);
  if (remM && !/\b(?:what if|room|feature)\b/.test(low)) {
    const matches = findPlacedAssets(st, raw);
    const selPronoun = /\b(?:it|this|that|selected|selection)\b/.test(low) && st.selection?.kind === 'object';
    if (matches.length > 0 || selPronoun) {
      return withObject(st, raw, 'remove', (o) => {
        const label = placedAssetLabel(o);
        st.removeObject(o.id);
        return ok(`Removed ${label} from ${roomLocationLabel(st, o)}.`, { understood: [{ label: 'Removed', value: label }], suggestions: ['Furnish the living room', 'Undo', 'Show interior 3D'] });
      });
    }
    if (assetKeys.length > 0) {
      const labels = assetKeys.map((k) => ASSET_CATALOG[k].label.toLowerCase()).join(' or ');
      return fail(`There is no ${labels} placed in the design yet.`, { suggestions: [`Add a ${labels}`, 'Show placed assets', 'Describe my design'] });
    }
  }
  return null;
}


// ---------------------------------------------------------------------------
// Question detection & dispatch
// ---------------------------------------------------------------------------
const QUESTION_START_RE = /^(?:what|which|where|when|why|who|how|is|are|was|were|do|does|did|should|would|will|can|could|may|might|has|have|had)\b/;

function isQuestionLike(low: string): boolean {
  if (/^(?:can|could|would|will)\s+you\b/.test(low)) return false;
  if (/^(?:tell me about|explain|define)\b/.test(low)) return true;
  return QUESTION_START_RE.test(low);
}

/** Generous generative briefs ("design/build a 4-bedroom villa…") go to the backend design engine. */
function isGenerationBrief(low: string): boolean {
  if (/\b(?:home|house)\s+(?:office|theatre|theater|gym|cinema|bar|library|studio|garden|workout|yoga)\b/.test(low)) return false;
  if (/\b(?:second|third|another|new|extra|upper|ground|first)\s+(?:floor|storey|story|level)\b/.test(low)) return false;
  const verb = /\b(?:design|generate|build|create|plan|draft|make\s+me|give\s+me|i\s+want|i\s+need)\b/.test(low);
  const noun = /\b(?:house|home|villa|bungalow|apartment|duplex|mansion|cottage|farmhouse|townhouse|residence|building)\b/.test(low);
  if (!verb || !noun) return false;
  // "make the house 16x11" / "build a home from scratch" are edits / UI flows, not generative briefs
  if (/^(?:make|set|resize|change|scale|shrink|grow|increase|decrease|expand|reduce|enlarge|update|double|halve|fit)\b/.test(low)) return false;
  if (/\b(?:from scratch|draw|drawing|3d house|with wizard)\b/.test(low) && !/\b(?:bedroom|bedrooms|bath|storey|floor|sq|plot|pool|solar|garden)\b/.test(low)) return false;
  // explicit high-signal brief features
  return (
    /\b(?:\d+|one|two|three|four|five|six)[- ]?(?:bed(?:room)?s?|bath(?:room)?s?)\b/.test(low) ||
    /\b(?:modern|scandinavian|mediterranean|minimal(?:ist)?|traditional|industrial|futuristic|contemporary|classic|rustic|coastal|tropical|colonial|victorian|farmhouse|craftsman|mid-?century)\b/.test(low) ||
    /\b(?:plot|land|site|sq\.?\s*ft|square\s+feet|m2|sqm|budget|storey|stories|floors?|pool|solar|garden|garage|carport|terrace|balcony|rooftop)\b/.test(low) ||
    /^(?:design|generate|build|create|plan|draft)\b/.test(low)
  );
}

async function dispatchSingle(st: StudioStore, raw: string): Promise<CopilotResult | null> {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const low = norm(trimmed);

  // Backend-owned intents: what-if scenarios and generative design briefs.
  if (/\bwhat if\b|\bwhat happens if\b|\bshould i (?:add|install|get|put)\b|\bwould it (?:help|be worth)\b/.test(low)) return null;
  if (isGenerationBrief(low)) return null;

  // Calculation engine first (never mutates the design).
  const math = tryMath(trimmed);
  if (math) {
    return info(math, {
      understood: [{ label: 'Calculation', value: 'Solved locally' }],
      suggestions: ['15% of 240', 'Area of 12x10', '1200 sq ft to m2', 'Describe my design'],
    });
  }

  const basic = handleBasic(st, trimmed, low);
  if (basic) return basic;

  // Edit + navigation handlers. Questions are reserved for the QA router below.
  if (!isQuestionLike(low)) {
    const nav = handleNavigation(st, trimmed, low);
    if (nav) return nav;
    const settings = handleDesignSettings(st, trimmed, low);
    if (settings) return settings;
    const furnish = handleFurnish(st, trimmed, low);
    if (furnish) return furnish;
    const assets = handleAssets(st, trimmed, low);
    if (assets) return assets;
    const land = handleLand(st, trimmed, low);
    if (land) return land;
    const size = handleHouseSize(st, trimmed, low);
    if (size) return size;
    const floors = handleFloors(st, trimmed, low);
    if (floors) return floors;
    const features = handleFeatures(st, trimmed, low);
    if (features) return features;
    const rooms = handleRooms(st, trimmed, low);
    if (rooms) return rooms;
  }

  const qa = answerQuestion(st, trimmed);
  if (qa) return qa;
  return null;
}

// ---------------------------------------------------------------------------
// Outcome assembly & entrypoint
// ---------------------------------------------------------------------------
function defaultSuggestions(st: StudioStore): string[] {
  const { design } = st.state;
  const hasRooms = allRooms(st).length > 0;
  const hasObjects = design.objects.length > 0;
  if (!hasRooms) return ['Add a living room', 'Add a bedroom', 'Design a 3-bedroom modern house'];
  if (!hasObjects) return ['Furnish the living room', 'Furnish every room', 'Show interior 3D'];
  if (!design.roof.solar) return ['Add solar panels', 'What should I improve first?', 'Am I within zoning?'];
  return ['What should I improve first?', 'Describe my design', 'Furnish every room'];
}

function finalize(st: StudioStore, res: CopilotResult): CopilotOutcome {
  return {
    handled: true,
    reply: res.reply,
    intent: res.intent ?? (res.applied ? 'modify' : 'advise'),
    understood: res.understood ?? [],
    suggestions: res.suggestions ?? defaultSuggestions(st),
    applied: Boolean(res.applied),
  };
}

/**
 * Run one user message through the local copilot. Pending follow-ups are
 * consumed first; compound commands ("do X then do Y") run in order.
 * Returns `{ handled: false }` when the backend prompt engine should answer.
 */
export async function runCopilot(text: string, get: StoreGetter): Promise<CopilotOutcome> {
  const raw = (text || '').trim();
  if (!raw) return { handled: false, reply: '' };

  const parts = splitCompound(raw);
  const results: CopilotResult[] = [];
  let unhandledPart: string | null = null;
  const live = liveProxy(get());

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    let res: CopilotResult | null = null;
    if (i === 0 && pending) {
      res = await handlePending(live, part, norm(part));
    }
    if (!res) {
      res = await dispatchSingle(live, part);
    }
    if (!res) {
      unhandledPart = part;
      if (results.length === 0) return { handled: false, reply: '' };
      break;
    }
    results.push(res);
    // Stop chaining when a handler needs clarification or confirmation.
    if (pending && res.intent !== 'modify') break;
    if (res.intent === 'help' && parts.length > 1) break;
  }

  if (!results.length) return { handled: false, reply: '' };
  if (results.length === 1 && !unhandledPart) return finalize(get(), results[0]);

  const st = get();
  const applied = results.some((r) => r.applied);
  const intent = applied ? 'modify' : results.some((r) => r.intent === 'help') ? 'help' : 'advise';

  const seenUnderstood = new Set<string>();
  const understood: UnderstoodItem[] = [];
  for (const r of results) {
    for (const u of r.understood ?? []) {
      const key = `${u.label}::${u.value}`;
      if (seenUnderstood.has(key)) continue;
      seenUnderstood.add(key);
      understood.push(u);
    }
  }

  let reply = results.map((r) => r.reply).join('\n\n');
  if (unhandledPart) {
    reply += `\n\n(I couldn't process “${unhandledPart}” — try rephrasing that part.)`;
  }

  const lastSuggestions = [...results].reverse().find((r) => r.suggestions?.length)?.suggestions;
  return {
    handled: true,
    reply,
    intent,
    understood: understood.slice(0, 8),
    suggestions: lastSuggestions ?? defaultSuggestions(st),
    applied,
  };
}
