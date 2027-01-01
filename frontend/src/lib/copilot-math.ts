// Safe offline math, geometry and unit-conversion engine for the copilot.

import { fmtNum } from './format';

function cleanNumber(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs !== 0 && abs < 0.0001) return n.toExponential(4);
  if (Number.isInteger(n)) return fmtNum(n, 0);
  return Number(n.toFixed(4)).toLocaleString('en-US', { maximumFractionDigits: 4 });
}

// ---------------------------------------------------------------------------
// Recursive-descent expression evaluator
// ---------------------------------------------------------------------------
type Tok = { t: 'num'; v: number } | { t: 'op'; v: string } | { t: 'id'; v: string } | { t: 'lp' } | { t: 'rp' } | { t: 'comma' };

function tokenize(src: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9.,]/.test(src[j])) j++;
      const raw = src.slice(i, j).replace(/,/g, '');
      const v = Number(raw);
      if (!Number.isFinite(v)) return null;
      out.push({ t: 'num', v });
      i = j;
      continue;
    }
    if (/[a-z_]/i.test(ch)) {
      let j = i;
      while (j < src.length && /[a-z_0-9]/i.test(src[j])) j++;
      out.push({ t: 'id', v: src.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    if ('+-*/^%'.includes(ch)) {
      out.push({ t: 'op', v: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      out.push({ t: 'lp' });
      i++;
      continue;
    }
    if (ch === ')') {
      out.push({ t: 'rp' });
      i++;
      continue;
    }
    if (ch === ',') {
      out.push({ t: 'comma' });
      i++;
      continue;
    }
    return null;
  }
  return out;
}

const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  sin: (x) => Math.sin((x * Math.PI) / 180),
  cos: (x) => Math.cos((x * Math.PI) / 180),
  tan: (x) => Math.tan((x * Math.PI) / 180),
  asin: (x) => (Math.asin(x) * 180) / Math.PI,
  acos: (x) => (Math.acos(x) * 180) / Math.PI,
  atan: (x) => (Math.atan(x) * 180) / Math.PI,
  log: Math.log10,
  log10: Math.log10,
  ln: Math.log,
  exp: Math.exp,
  pow: Math.pow,
  min: Math.min,
  max: Math.max,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

interface EvalResult {
  value: number;
}

export function evalExpression(src: string): number | null {
  const toks = tokenize(src);
  if (!toks || toks.length === 0) return null;
  let pos = 0;
  const peek = () => toks[pos];
  const eat = () => toks[pos++];

  function parseExpr(): EvalResult {
    let left = parseTerm();
    while (true) {
      const t = peek();
      if (t && t.t === 'op' && (t.v === '+' || t.v === '-')) {
        eat();
        const right = parseTerm();
        left = { value: t.v === '+' ? left.value + right.value : left.value - right.value };
      } else break;
    }
    return left;
  }
  function parseTerm(): EvalResult {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (t && t.t === 'op' && (t.v === '*' || t.v === '/' || t.v === '%')) {
        eat();
        const right = parseUnary();
        if (t.v === '/') {
          if (right.value === 0) throw new Error('Division by zero');
          left = { value: left.value / right.value };
        } else if (t.v === '%') {
          left = { value: left.value % right.value };
        } else left = { value: left.value * right.value };
      } else break;
    }
    return left;
  }
  function parseUnary(): EvalResult {
    const t = peek();
    if (t && t.t === 'op' && (t.v === '-' || t.v === '+')) {
      eat();
      const u = parseUnary();
      return { value: t.v === '-' ? -u.value : u.value };
    }
    return parsePower();
  }
  function parsePower(): EvalResult {
    const base = parsePrimary();
    const t = peek();
    if (t && t.t === 'op' && t.v === '^') {
      eat();
      const exp = parseUnary();
      return { value: Math.pow(base.value, exp.value) };
    }
    return base;
  }
  function parsePrimary(): EvalResult {
    const t = peek();
    if (!t) throw new Error('Unexpected end');
    if (t.t === 'num') {
      eat();
      return { value: t.v };
    }
    if (t.t === 'lp') {
      eat();
      const e = parseExpr();
      const close = peek();
      if (!close || close.t !== 'rp') throw new Error('Missing )');
      eat();
      return e;
    }
    if (t.t === 'id') {
      eat();
      if (t.v in CONSTS) return { value: CONSTS[t.v] };
      if (t.v in FUNCS) {
        const open = peek();
        if (!open || open.t !== 'lp') throw new Error('Missing (');
        eat();
        const args: number[] = [];
        if (peek()?.t !== 'rp') {
          args.push(parseExpr().value);
          while (peek()?.t === 'comma') {
            eat();
            args.push(parseExpr().value);
          }
        }
        const close = peek();
        if (!close || close.t !== 'rp') throw new Error('Missing )');
        eat();
        return { value: FUNCS[t.v](...args) };
      }
      throw new Error(`Unknown word ${t.v}`);
    }
    throw new Error('Unexpected token');
  }

  try {
    const r = parseExpr();
    if (pos !== toks.length) return null;
    return Number.isFinite(r.value) ? r.value : null;
  } catch {
    return null;
  }
}

const WORD_NUMS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18',
  nineteen: '19', twenty: '20', thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80',
  ninety: '90', hundred: '100', thousand: '1000', million: '1000000',
};

function wordsToDigits(s: string): string {
  return s
    .split(/\s+/)
    .map((w) => WORD_NUMS[w] ?? w)
    .join(' ');
}

// ---------------------------------------------------------------------------
// Unit conversion
// ---------------------------------------------------------------------------
interface UnitDef {
  names: string[];
  dim: 'length' | 'area' | 'volume' | 'mass' | 'time' | 'speed' | 'data' | 'temp';
  factor: number; // to base unit
  label: string;
}

const UNITS: UnitDef[] = [
  // length (m)
  { names: ['km', 'kilometer', 'kilometers', 'kilometre', 'kilometres'], dim: 'length', factor: 1000, label: 'km' },
  { names: ['m', 'meter', 'meters', 'metre', 'metres'], dim: 'length', factor: 1, label: 'm' },
  { names: ['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres'], dim: 'length', factor: 0.01, label: 'cm' },
  { names: ['mm', 'millimeter', 'millimeters', 'millimetre', 'millimetres'], dim: 'length', factor: 0.001, label: 'mm' },
  { names: ['ft', 'foot', 'feet'], dim: 'length', factor: 0.3048, label: 'ft' },
  { names: ['in', 'inch', 'inches'], dim: 'length', factor: 0.0254, label: 'in' },
  { names: ['yd', 'yard', 'yards'], dim: 'length', factor: 0.9144, label: 'yd' },
  { names: ['mi', 'mile', 'miles'], dim: 'length', factor: 1609.344, label: 'mi' },
  // area (m2)
  { names: ['km2', 'sq km', 'square kilometer', 'square kilometers', 'square kilometre', 'square kilometres'], dim: 'area', factor: 1e6, label: 'km²' },
  { names: ['m2', 'sq m', 'sqm', 'square meter', 'square meters', 'square metre', 'square metres'], dim: 'area', factor: 1, label: 'm²' },
  { names: ['cm2', 'sq cm', 'square centimeter', 'square centimeters'], dim: 'area', factor: 1e-4, label: 'cm²' },
  { names: ['ft2', 'sq ft', 'sqft', 'square foot', 'square feet'], dim: 'area', factor: 0.09290304, label: 'ft²' },
  { names: ['in2', 'sq in', 'square inch', 'square inches'], dim: 'area', factor: 0.00064516, label: 'in²' },
  { names: ['yd2', 'sq yd', 'square yard', 'square yards'], dim: 'area', factor: 0.83612736, label: 'yd²' },
  { names: ['acre', 'acres'], dim: 'area', factor: 4046.8564224, label: 'acres' },
  { names: ['hectare', 'hectares', 'ha'], dim: 'area', factor: 10000, label: 'ha' },
  // volume (L)
  { names: ['m3', 'cubic meter', 'cubic meters', 'cubic metre', 'cubic metres'], dim: 'volume', factor: 1000, label: 'm³' },
  { names: ['l', 'liter', 'liters', 'litre', 'litres'], dim: 'volume', factor: 1, label: 'L' },
  { names: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'], dim: 'volume', factor: 0.001, label: 'mL' },
  { names: ['gal', 'gallon', 'gallons'], dim: 'volume', factor: 3.785411784, label: 'gal' },
  { names: ['ft3', 'cubic foot', 'cubic feet'], dim: 'volume', factor: 28.316846592, label: 'ft³' },
  { names: ['cup', 'cups'], dim: 'volume', factor: 0.2365882365, label: 'cups' },
  // mass (kg)
  { names: ['t', 'ton', 'tons', 'tonne', 'tonnes'], dim: 'mass', factor: 1000, label: 't' },
  { names: ['kg', 'kilogram', 'kilograms'], dim: 'mass', factor: 1, label: 'kg' },
  { names: ['g', 'gram', 'grams'], dim: 'mass', factor: 0.001, label: 'g' },
  { names: ['lb', 'lbs', 'pound', 'pounds'], dim: 'mass', factor: 0.45359237, label: 'lb' },
  { names: ['oz', 'ounce', 'ounces'], dim: 'mass', factor: 0.028349523125, label: 'oz' },
  // time (s)
  { names: ['s', 'sec', 'second', 'seconds'], dim: 'time', factor: 1, label: 's' },
  { names: ['min', 'minute', 'minutes'], dim: 'time', factor: 60, label: 'min' },
  { names: ['h', 'hr', 'hrs', 'hour', 'hours'], dim: 'time', factor: 3600, label: 'h' },
  { names: ['day', 'days'], dim: 'time', factor: 86400, label: 'days' },
  { names: ['week', 'weeks'], dim: 'time', factor: 604800, label: 'weeks' },
  { names: ['year', 'years'], dim: 'time', factor: 31557600, label: 'years' },
  // speed (m/s)
  { names: ['kmh', 'kph', 'km/h'], dim: 'speed', factor: 1 / 3.6, label: 'km/h' },
  { names: ['mph', 'mi/h'], dim: 'speed', factor: 0.44704, label: 'mph' },
  { names: ['m/s', 'ms'], dim: 'speed', factor: 1, label: 'm/s' },
  // data (MB)
  { names: ['gb'], dim: 'data', factor: 1024, label: 'GB' },
  { names: ['mb'], dim: 'data', factor: 1, label: 'MB' },
  { names: ['kb'], dim: 'data', factor: 1 / 1024, label: 'KB' },
];

const UNIT_LOOKUP: { phrase: string; unit: UnitDef }[] = UNITS.flatMap((u) => u.names.map((n) => ({ phrase: n, unit: u }))).sort(
  (a, b) => b.phrase.length - a.phrase.length,
);

function unitsAtEnd(src: string): { phrase: string; unit: UnitDef } | null {
  const s = ` ${src.trim().toLowerCase()} `;
  for (const entry of UNIT_LOOKUP) {
    if (s.endsWith(` ${entry.phrase} `)) return entry;
    if (s.endsWith(` ${entry.phrase}.`)) return entry;
  }
  return null;
}

function convertTemperature(value: number, from: string, to: string): number | null {
  const f = from.toLowerCase();
  const t = to.toLowerCase();
  const isC = ['c', 'celsius', 'centigrade'].includes(f);
  const isF = ['f', 'fahrenheit'].includes(f);
  const isK = ['k', 'kelvin'].includes(f);
  const tc = ['c', 'celsius', 'centigrade'].includes(t);
  const tf = ['f', 'fahrenheit'].includes(t);
  const tk = ['k', 'kelvin'].includes(t);
  let c: number;
  if (isC) c = value;
  else if (isF) c = ((value - 32) * 5) / 9;
  else if (isK) c = value - 273.15;
  else return null;
  if (tc) return c;
  if (tf) return (c * 9) / 5 + 32;
  if (tk) return c + 273.15;
  return null;
}

function tryConversion(text: string): string | null {
  const t = text.toLowerCase().replace(/,/g, '').replace(/\u00b0/g, ' ').replace(/\s+/g, ' ').trim();
  // 12 m to ft / 120 sq ft in sq m / convert 1200 sqft into m2
  const m = t.match(
    /(?:convert\s+|change\s+|how many\s+)?(-?\d+(?:\.\d+)?)\s*(?:deg\s*)?([a-z][a-z0-9/ ]*?)\s+(?:to|in|into|as)\s+([a-z][a-z0-9/ ]*?)\s*[?.!]?$/,
  );
  if (!m) return null;
  const value = Number(m[1]);
  const fromRaw = m[2].trim();
  const toRaw = m[3].trim();
  // temperature
  const tempNames = ['c', 'celsius', 'centigrade', 'f', 'fahrenheit', 'k', 'kelvin'];
  const fromTemp = tempNames.find((x) => fromRaw === x || fromRaw === `degrees ${x}` || fromRaw === `deg ${x}`);
  const toTemp = tempNames.find((x) => toRaw === x || toRaw === `degrees ${x}` || toRaw === `deg ${x}`);
  if (fromTemp && toTemp) {
    const v = convertTemperature(value, fromTemp, toTemp);
    if (v === null) return null;
    return `${cleanNumber(value)}°${fromTemp.toUpperCase()} = ${cleanNumber(v)}°${toTemp.toUpperCase()}`;
  }
  const from = unitsAtEnd(fromRaw);
  const to = unitsAtEnd(toRaw);
  if (!from || !to) return null;
  if (from.unit.dim !== to.unit.dim) return null;
  const v = (value * from.unit.factor) / to.unit.factor;
  return `${cleanNumber(value)} ${from.unit.label} = ${cleanNumber(v)} ${to.unit.label}\n(1 ${from.unit.label} = ${cleanNumber(from.unit.factor / to.unit.factor)} ${to.unit.label})`;
}

// ---------------------------------------------------------------------------
// Geometry / construction math
// ---------------------------------------------------------------------------
function dims(s: string): number[] {
  // "12 x 10 x 3" or "12 by 10" or "12m × 10m"
  const clean = s.toLowerCase().replace(/,/g, '').replace(/(\d)\s*(?:m|ft|feet|meters?|metres?)\b/g, '$1');
  const m = clean.match(/(\d+(?:\.\d+)?)\s*(?:x|by|\*)\s*(\d+(?:\.\d+)?)(?:\s*(?:x|by|\*)\s*(\d+(?:\.\d+)?))?/);
  if (!m) return [];
  return [Number(m[1]), Number(m[2]), ...(m[3] ? [Number(m[3])] : [])];
}

function tryGeometry(raw: string): string | null {
  const t = raw.toLowerCase().replace(/,/g, '').replace(/\u00d7/g, 'x').replace(/\s+/g, ' ').trim();
  const isAsk = /\b(area|volume|perimeter|circumference|surface|capacity|tiles?|bricks?|boxes|how many (?:sq|square|cubic|tiles?|bricks?|boxes)|cost|price|total)\b/.test(t);
  if (!isAsk) return null;

  // cost = area × rate  ("cost of 1200 sq ft at $150 per sq ft")
  const cost = t.match(/(\d+(?:\.\d+)?)\s*(sq\.?\s*ft|sqft|square feet|square foot|m2|sq\.?\s*m|sqm|square meters?|square metres?)\s*(?:at|@|x|times)\s*\$?\s*(\d+(?:\.\d+)?)/);
  if (cost) {
    const area = Number(cost[1]);
    const rate = Number(cost[3]);
    return `${cleanNumber(area)} × ${cleanNumber(rate)} per unit = ${cleanNumber(area * rate)}`;
  }

  // circle
  const circle = /\b(circle|circular|round)\b/.test(t);
  if (circle) {
    const rM = t.match(/\bradius(?:\s+of|\s+is|=)?\s*(\d+(?:\.\d+)?)/);
    const dM = t.match(/\bdiameter(?:\s+of|\s+is|=)?\s*(\d+(?:\.\d+)?)/);
    const r = rM ? Number(rM[1]) : dM ? Number(dM[1]) / 2 : null;
    if (r) {
      const lines: string[] = [];
      if (/\barea\b/.test(t)) lines.push(`Area of circle = π × r² = ${cleanNumber(Math.PI * r * r)} m²`);
      if (/\bcircumference\b|\bperimeter\b/.test(t)) lines.push(`Circumference = 2πr = ${cleanNumber(2 * Math.PI * r)} m`);
      if (/\bvolume\b/.test(t)) {
        const hM = t.match(/\b(?:height|depth|length)\s*(?:of|is|=)?\s*(\d+(?:\.\d+)?)/);
        if (hM) lines.push(`Volume of cylinder = πr²h = ${cleanNumber(Math.PI * r * r * Number(hM[1]))} m³`);
      }
      if (lines.length) return lines.join('\n');
    }
  }

  // triangle
  if (/\btriangle\b/.test(t)) {
    const m = t.match(/(?:base\s*)?(\d+(?:\.\d+)?)\s*(?:and|with|,|x|\*)?\s*(?:height\s*)?(\d+(?:\.\d+)?)/);
    if (m && /\barea\b/.test(t)) return `Area of triangle = ½ × base × height = ${cleanNumber(0.5 * Number(m[1]) * Number(m[2]))} m²`;
  }

  // flooring / tiles estimate: e.g. "how many tiles for a 12x10 room if the tile is 0.6x0.6"
  if (/\b(?:tiles?|bricks?|pavers?|boxes)\b/.test(t) && /\b(?:how many|needed|need|required|count|number of)\b/.test(t)) {
    const pairRe = /(\d+(?:\.\d+)?)\s*(mm|cm|ft|in|m)?\s*(?:x|\*|by)\s*(\d+(?:\.\d+)?)\s*(mm|cm|ft|in|m)?/g;
    const pairs: { a: number; b: number; unit: string; index: number; end: number; raw: string }[] = [];
    let pm: RegExpExecArray | null;
    while ((pm = pairRe.exec(t))) {
      pairs.push({ a: Number(pm[1]), b: Number(pm[3]), unit: (pm[4] ?? pm[2] ?? 'm').trim(), index: pm.index, end: pm.index + pm[0].length, raw: pm[0] });
    }
    const factor = (u: string) => (u === 'mm' ? 0.001 : u === 'cm' ? 0.01 : u === 'ft' ? 0.3048 : u === 'in' ? 0.0254 : 1);
    const beforeOf = (p: { index: number; end: number }, n = 30) => t.slice(Math.max(0, p.index - n), p.index);
    const afterOf = (p: { index: number; end: number }, n = 24) => t.slice(p.end, p.end + n);
    const tileCtx = (p: { index: number; end: number }) =>
      /\b(?:tile|tiles|brick|bricks|paver|pavers|slab|slabs|each|box)\s*(?:is|are|of|size|sized|measuring|:|=)?\s*$/.test(beforeOf(p).slice(-18)) ||
      /^\s*(?:mm|cm|ft|in|m)?\s*(?:tiles?|bricks?|pavers?|slabs?)\b/.test(afterOf(p));
    const roomCtx = (p: { index: number; end: number }) =>
      /^\s*(?:mm|cm|ft|in|m)?\s*(?:room|floor|area|hall|living|kitchen|bedroom|space|patio|wall|surface|ceiling|plot)\b/.test(afterOf(p)) ||
      /\b(?:for|in|of|covering|cover)\s+(?:a\s+|an\s+|the\s+|my\s+)?$/.test(beforeOf(p).slice(-14));
    if (pairs.length >= 1) {
      let tileIdx = pairs.findIndex((p) => tileCtx(p));
      let roomIdx = pairs.findIndex((p, i) => i !== tileIdx && roomCtx(p));
      if (pairs.length >= 2) {
        if (tileIdx < 0 && roomIdx >= 0) tileIdx = pairs.findIndex((_, i) => i !== roomIdx);
        if (roomIdx < 0 && tileIdx >= 0) roomIdx = pairs.findIndex((_, i) => i !== tileIdx);
        if (tileIdx < 0 && roomIdx < 0) {
          const areas = pairs.map((q) => q.a * q.b * factor(q.unit) ** 2);
          tileIdx = areas.indexOf(Math.min(...areas));
          roomIdx = areas.indexOf(Math.max(...areas));
        }
      }
      if (tileIdx >= 0 && roomIdx >= 0 && tileIdx !== roomIdx) {
        const tp = pairs[tileIdx];
        const rp = pairs[roomIdx];
        const tf = factor(tp.unit);
        const rf = factor(rp.unit);
        const roomW = rp.a * rf;
        const roomH = rp.b * rf;
        const tileW = tp.a * tf;
        const tileH = tp.b * tf;
        const area = roomW * roomH;
        const tileArea = tileW * tileH;
        if (tileArea > 0 && area > 0) {
          const exact = area / tileArea;
          const count = Math.ceil(exact);
          const wastage = Math.ceil(exact * 1.1);
          return `Floor area = ${cleanNumber(roomW)} × ${cleanNumber(roomH)} = ${cleanNumber(area)} m²\nTile size = ${cleanNumber(tp.a)} × ${cleanNumber(tp.b)} ${tp.unit} = ${cleanNumber(tileArea)} m²\nTiles needed ≈ ${count} (plus ~10% wastage = ${wastage})`;
        }
      }
    }
  }

  const d = dims(t);
  if (d.length >= 2) {
    const [a, b, c] = d;
    const lines: string[] = [];
    if (/\bvolume\b|\bcapacity\b|cubic/.test(t) && c !== undefined) {
      lines.push(`Volume = ${cleanNumber(a)} × ${cleanNumber(b)} × ${cleanNumber(c)} = ${cleanNumber(a * b * c)} m³ (${cleanNumber(a * b * c * 1000)} litres)`);
    }
    if (/\barea\b|\bsurface\b|square (?:meters?|metres?|feet|foot)|sq\.?\s*(?:m|ft)/.test(t) || /\bfloor\b|\bplot\b|\bflooring\b|\btiles?\b|\bpaint\b/.test(t)) {
      lines.push(`Area = ${cleanNumber(a)} × ${cleanNumber(b)} = ${cleanNumber(a * b)} m²`);
      if (/\bsurface\b/.test(t) && c !== undefined) {
        lines.push(`Surface area of box = 2(ab + bc + ac) = ${cleanNumber(2 * (a * b + b * c + a * c))} m²`);
      }
    }
    if (/\bperimeter\b|\bfencing\b|\bboundary\b|\bwall\b.*\b(around|length|perimeter)\b/.test(t) || (!lines.length && /\bperimeter\b/.test(t))) {
      lines.push(`Perimeter = 2 × (${cleanNumber(a)} + ${cleanNumber(b)}) = ${cleanNumber(2 * (a + b))} m`);
    }
    if (lines.length) return lines.join('\n');
  }

  return null;
}

function tryPercentage(text: string): string | null {
  const t = text.toLowerCase().replace(/,/g, '').replace(/\s+/g, ' ');
  // X% of Y
  const of = t.match(/(-?\d+(?:\.\d+)?)\s*(?:%|percent|per cent)\s+of\s+(-?\d+(?:\.\d+)?)/);
  if (of) {
    const p = Number(of[1]);
    const base = Number(of[2]);
    return `${cleanNumber(p)}% of ${cleanNumber(base)} = ${cleanNumber((p / 100) * base)}`;
  }
  // increase / decrease
  const inc = t.match(/\b(?:increase|add|plus|mark up|raise)\s+(-?\d+(?:\.\d+)?)\s+by\s+(-?\d+(?:\.\d+)?)\s*(?:%|percent)/);
  if (inc) {
    const base = Number(inc[1]);
    const p = Number(inc[2]);
    return `${cleanNumber(base)} increased by ${cleanNumber(p)}% = ${cleanNumber(base * (1 + p / 100))}`;
  }
  const dec = t.match(/\b(?:decrease|reduce|discount|less|minus|lower|cut)\s+(-?\d+(?:\.\d+)?)\s+by\s+(-?\d+(?:\.\d+)?)\s*(?:%|percent)/);
  if (dec) {
    const base = Number(dec[1]);
    const p = Number(dec[2]);
    return `${cleanNumber(base)} reduced by ${cleanNumber(p)}% = ${cleanNumber(base * (1 - p / 100))}`;
  }
  // "what is 200 plus/minus 15%"
  const pm = t.match(/(-?\d+(?:\.\d+)?)\s+(plus|minus|less|add|increase by|decrease by)\s+(-?\d+(?:\.\d+)?)\s*(?:%|percent)/);
  if (pm) {
    const base = Number(pm[1]);
    const p = Number(pm[3]);
    const plus = ['plus', 'add', 'increase by'].includes(pm[2]);
    const res = base * (1 + (plus ? 1 : -1) * (p / 100));
    return `${cleanNumber(base)} ${plus ? 'plus' : 'minus'} ${cleanNumber(p)}% = ${cleanNumber(res)}`;
  }
  // "what percent of Y is X" / "X is what percent of Y"
  const pw1 = t.match(/(-?\d+(?:\.\d+)?)\s+is\s+what\s+(?:%|percent|percentage)\s+of\s+(-?\d+(?:\.\d+)?)/);
  const pw2 = t.match(/what\s+(?:%|percent|percentage)\s+of\s+(-?\d+(?:\.\d+)?)\s+is\s+(-?\d+(?:\.\d+)?)/);
  if (pw1) return `${cleanNumber(Number(pw1[1]))} is ${cleanNumber((Number(pw1[1]) / Number(pw1[2])) * 100)}% of ${cleanNumber(Number(pw1[2]))}`;
  if (pw2) return `${cleanNumber(Number(pw2[2]))} is ${cleanNumber((Number(pw2[2]) / Number(pw2[1])) * 100)}% of ${cleanNumber(Number(pw2[1]))}`;
  // percentage change
  const ch = t.match(/percent(?:age)?\s+(?:change|increase|difference)\s+from\s+(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)/);
  if (ch) {
    const a = Number(ch[1]);
    const b = Number(ch[2]);
    return `Change from ${cleanNumber(a)} to ${cleanNumber(b)} = ${cleanNumber(((b - a) / a) * 100)}%`;
  }
  return null;
}

const MATH_WORDS = /\b(calculate|compute|evaluate|solve|math|what is|what's|whats|how much is|convert|equals?|percent|percentage|area|volume|perimeter|circumference|cost|total|plus|minus|times|divided by|square root|sqrt)\b/i;

function extractExpression(text: string): string | null {
  let t = text.toLowerCase().trim().replace(/[?!]/g, '');
  t = wordsToDigits(t);
  t = t.replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-').replace(/\b(?:times|multiplied by)\b/g, '*').replace(/\bdivided by\b/g, '/').replace(/\bto the power of\b/g, '^').replace(/\bsquared\b/g, '^2').replace(/\bcubed\b/g, '^3');
  // remove lead-in phrases
  t = t
    .replace(/^(?:hey\s+|please\s+)?(?:can you\s+|could you\s+)?(?:calculate|compute|evaluate|solve|what(?:'s| is|s)?|how much is|find|tell me)\s*/i, '')
    .replace(/^(?:the\s+)?(?:value of|answer to|result of)\s*/i, '')
    .replace(/[=]+\s*$/g, '')
    .replace(/\$/g, '')
    .trim();
  // allow digits, operators, parens, dot, comma, spaces and known func/const identifiers
  if (!/^[0-9+\-*/^%().,\s a-z]+$/.test(t)) return null;
  const ids = t.match(/[a-z]+/g) ?? [];
  for (const id of ids) {
    if (!(id in FUNCS) && !(id in CONSTS)) return null;
  }
  if (!/\d/.test(t) && !/[a-z]/i.test(t)) return null;
  // Must contain an operator or function call (otherwise it's not an expression)
  if (!/[+\-*/^%]/.test(t.replace(/^-/, '')) && !/[a-z]+\s*\(/i.test(t)) return null;
  return t;
}

/**
 * Try to solve a numeric question. Returns a formatted answer or null when
 * the text is not arithmetic / geometry / conversions.
 */
export function tryMath(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  const conv = tryConversion(text);
  if (conv) return conv;

  const pct = tryPercentage(text);
  if (pct) return pct;

  const geo = tryGeometry(text);
  if (geo) return geo;

  // plain expression: only when it looks like math
  if (MATH_WORDS.test(text) || /^[\s\d+\-*/^%().]+$/.test(text)) {
    const expr = extractExpression(text);
    if (expr) {
      try {
        const v = evalExpression(expr);
        if (v !== null) {
          const pretty = expr.replace(/\*/g, '×').replace(/\//g, '÷');
          return `${pretty.trim()} = ${cleanNumber(v)}`;
        }
      } catch {
        // fall through
      }
    }
  }
  return null;
}
