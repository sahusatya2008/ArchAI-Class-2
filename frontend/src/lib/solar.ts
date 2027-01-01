// Local solar geometry (mirror of backend formula) used for the live 3D sun.

export interface SunVector {
  altitude: number; // degrees
  azimuth: number; // degrees from north, clockwise
  east: number;
  up: number;
  south: number; // scene z component (south = +z)
}

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

export const MONTH_DAYS = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthToDay(month: number): number {
  const idx = Math.max(0, Math.min(11, Math.floor(month) - 1));
  return MONTH_DAYS[idx];
}

export function sunVector(latitude: number, dayOfYear: number, hour: number): SunVector {
  const lat = Math.max(-66, Math.min(66, latitude)) * RAD;
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hour - 12) / 24);
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const ha = 15 * (hour - 12) * RAD;
  const upRaw = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
  const up = Math.max(-1, Math.min(1, upRaw));
  const altitude = Math.asin(up) * DEG;
  const east = -Math.cos(decl) * Math.sin(ha);
  const north = Math.cos(lat) * Math.sin(decl) - Math.sin(lat) * Math.cos(decl) * Math.cos(ha);
  const azimuth = (Math.atan2(east, north) * DEG + 360) % 360;
  const vec = { east, up, south: -north };
  const mag = Math.sqrt(vec.east * vec.east + vec.up * vec.up + vec.south * vec.south) || 1;
  return { altitude, azimuth, east: vec.east / mag, up: vec.up / mag, south: vec.south / mag };
}

export function dayLength(latitude: number, dayOfYear: number): { sunrise: number; sunset: number } {
  const lat = Math.max(-66, Math.min(66, latitude)) * RAD;
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat) * Math.sin(decl)) / (Math.cos(lat) * Math.cos(decl) || 1e-9);
  if (cosH <= -1) return { sunrise: 0, sunset: 24 };
  if (cosH >= 1) return { sunrise: 6, sunset: 18 };
  const h = Math.acos(cosH) * DEG / 15;
  return { sunrise: 12 - h, sunset: 12 + h };
}

// Cardinal direction the sun sits in at a given azimuth.
export function azimuthLabel(az: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(((az % 360) / 45)) % 8];
}

// Warmth factor 0..1 for sky/sun colour blending.
export function sunlightStrength(latitude: number, dayOfYear: number, hour: number): number {
  const s = sunVector(latitude, dayOfYear, hour);
  return Math.max(0, Math.min(1, s.up / 0.45));
}
