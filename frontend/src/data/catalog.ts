import type { FeatureCatalogItem, Palette, RoomCatalogItem, SoilKey, TemplateItem } from '../types';

export const ROOM_CATALOG: Record<string, RoomCatalogItem> = {
  living: { label: 'Living Room', w: 5.4, h: 4.2, area: 23, color: '#f6a94a', kind: 'residential', icon: 'sofa' },
  bedroom: { label: 'Bedroom', w: 4.2, h: 3.4, area: 14, color: '#6ea8fe', kind: 'residential', icon: 'bed' },
  kitchen: { label: 'Kitchen', w: 3.8, h: 3.0, area: 11.5, color: '#ef6f6c', kind: 'residential', icon: 'chef' },
  bathroom: { label: 'Bathroom', w: 2.6, h: 2.2, area: 5.5, color: '#4cc9f0', kind: 'shared', icon: 'bath' },
  dining: { label: 'Dining', w: 4.0, h: 3.0, area: 12, color: '#8bd17c', kind: 'residential', icon: 'utensils' },
  study: { label: 'Study / Office', w: 3.4, h: 3.0, area: 10, color: '#b48ef7', kind: 'shared', icon: 'book' },
  garage: { label: 'Garage', w: 5.6, h: 3.0, area: 16.5, color: '#94a3b8', kind: 'shared', icon: 'car' },
  hall: { label: 'Hall / Entry', w: 2.6, h: 2.6, area: 6.5, color: '#f7c948', kind: 'shared', icon: 'door' },
  stairs: { label: 'Staircase', w: 2.4, h: 3.2, area: 7.5, color: '#a8a29e', kind: 'shared', icon: 'stairs' },
  storage: { label: 'Storage', w: 2.2, h: 2.0, area: 4.5, color: '#c4a484', kind: 'shared', icon: 'box' },
  laundry: { label: 'Laundry', w: 2.4, h: 2.0, area: 4.8, color: '#67c7b5', kind: 'residential', icon: 'washer' },
  balcony: { label: 'Balcony / Terrace', w: 3.8, h: 2.0, area: 8, color: '#d4e157', kind: 'shared', icon: 'balcony' },
  office: { label: 'Open Office', w: 7.0, h: 5.5, area: 38, color: '#5fa8f5', kind: 'commercial', icon: 'monitor' },
  conference: { label: 'Meeting Room', w: 5.0, h: 4.0, area: 20, color: '#8b7cf6', kind: 'commercial', icon: 'users' },
  reception: { label: 'Reception', w: 4.0, h: 3.4, area: 14, color: '#f2b84b', kind: 'commercial', icon: 'concierge' },
  shop: { label: 'Retail Floor', w: 8.0, h: 6.0, area: 48, color: '#e56b6f', kind: 'commercial', icon: 'store' },
};

export const FEATURE_CATALOG: Record<string, FeatureCatalogItem> = {
  pool: { label: 'Swimming Pool', w: 5.4, h: 3.0, vertical: 0.25, color: '#38bdf8', icon: 'waves', cost: 24000 },
  garden: { label: 'Garden', w: 4.2, h: 3.2, vertical: 0.7, color: '#4ade80', icon: 'sprout', cost: 3800 },
  patio: { label: 'Patio / Deck', w: 4.0, h: 3.0, vertical: 0.14, color: '#e0b07a', icon: 'sun', cost: 4200 },
  parking: { label: 'Parking', w: 2.9, h: 5.2, vertical: 0.05, color: '#94a3b8', icon: 'car', cost: 3200 },
  driveway: { label: 'Driveway', w: 3.0, h: 4.4, vertical: 0.05, color: '#a8a29e', icon: 'drive', cost: 2800 },
  trees: { label: 'Tree Grove', w: 3.0, h: 3.0, vertical: 4.6, color: '#22c55e', icon: 'trees', cost: 2600 },
  water_tank: { label: 'Rainwater Tank', w: 1.8, h: 1.8, vertical: 2.15, color: '#60a5fa', icon: 'droplets', cost: 1800 },
};

export const TEMPLATES: TemplateItem[] = [
  { id: 'modern-villa', name: 'Modern Villa', tagline: 'Sleek two-storey family home with pool and solar roof', buildingType: 'residential_single', bedrooms: 4, bathrooms: 3, floors: 2, style: 'modern', quality: 'premium', features: ['pool', 'patio', 'garden', 'parking', 'driveway', 'solar', 'trees'], accent: '#f6a94a', budgetHint: 420000 },
  { id: 'compact-cottage', name: 'Compact Cottage', tagline: 'Efficient single-storey starter home with garden', buildingType: 'residential_single', bedrooms: 2, bathrooms: 1, floors: 1, style: 'scandinavian', quality: 'standard', features: ['garden', 'patio', 'parking', 'trees'], accent: '#c69c6d', budgetHint: 190000 },
  { id: 'eco-cabin', name: 'Eco Cabin', tagline: 'Off-grid inspired retreat with solar and rainwater harvesting', buildingType: 'residential_single', bedrooms: 2, bathrooms: 1, floors: 1, style: 'minimal', quality: 'standard', features: ['solar', 'garden', 'trees', 'water_tank', 'patio'], accent: '#4cc9f0', budgetHint: 160000 },
  { id: 'family-duplex', name: 'Family Duplex', tagline: 'Spacious four-bedroom home across two floors', buildingType: 'residential_single', bedrooms: 4, bathrooms: 3, floors: 2, style: 'modern', quality: 'standard', features: ['garden', 'parking', 'driveway', 'trees', 'patio'], accent: '#6ea8fe', budgetHint: 300000 },
  { id: 'luxury-estate', name: 'Luxury Estate', tagline: 'Grand five-bedroom estate with pool, terrace and solar', buildingType: 'residential_single', bedrooms: 5, bathrooms: 4, floors: 2, style: 'mediterranean', quality: 'premium', features: ['pool', 'patio', 'garden', 'parking', 'driveway', 'solar', 'trees'], accent: '#b4552e', budgetHint: 580000 },
  { id: 'urban-townhouse', name: 'Urban Townhouse', tagline: 'Compact modern townhouse that maximises a tight plot', buildingType: 'residential_single', bedrooms: 3, bathrooms: 2, floors: 2, style: 'minimal', quality: 'standard', features: ['patio', 'parking', 'trees'], accent: '#e2ddd2', budgetHint: 240000 },
  { id: 'studio-loft', name: 'Studio Loft', tagline: 'Creative commercial studio with open workspace', buildingType: 'commercial', bedrooms: 0, bathrooms: 2, floors: 1, style: 'industrial', quality: 'standard', features: ['parking', 'driveway', 'trees', 'patio'], accent: '#9cc6d6', budgetHint: 260000 },
  { id: 'office-pavilion', name: 'Office Pavilion', tagline: 'Light-filled two-storey commercial office pavilion', buildingType: 'commercial', bedrooms: 0, bathrooms: 3, floors: 2, style: 'modern', quality: 'premium', features: ['parking', 'trees', 'solar', 'patio'], accent: '#5fa8f5', budgetHint: 460000 },
  { id: 'coastal-retreat', name: 'Coastal Retreat', tagline: 'Airy two-storey beach house with wraparound terrace and pool', buildingType: 'residential_single', bedrooms: 3, bathrooms: 2, floors: 2, style: 'modern', quality: 'premium', features: ['pool', 'patio', 'garden', 'parking', 'driveway', 'trees'], accent: '#38bdf8', budgetHint: 395000 },
  { id: 'nordic-farmhouse', name: 'Nordic Farmhouse', tagline: 'Gabled timber family farmhouse with a cosy loft and big garden', buildingType: 'residential_single', bedrooms: 4, bathrooms: 2, floors: 2, style: 'scandinavian', quality: 'standard', features: ['garden', 'patio', 'parking', 'driveway', 'trees', 'solar'], accent: '#a8713f', budgetHint: 335000 },
  { id: 'courtyard-house', name: 'Courtyard House', tagline: 'Single-storey home wrapped around a private shaded courtyard', buildingType: 'residential_single', bedrooms: 3, bathrooms: 2, floors: 1, style: 'mediterranean', quality: 'standard', features: ['patio', 'garden', 'trees', 'parking', 'water_tank'], accent: '#d49a5e', budgetHint: 285000 },
  { id: 'future-loft', name: 'Future Loft', tagline: 'Sculptural smart-home loft with double-height glazing and solar skin', buildingType: 'residential_single', bedrooms: 2, bathrooms: 2, floors: 2, style: 'futuristic', quality: 'premium', features: ['solar', 'parking', 'patio', 'trees', 'water_tank'], accent: '#7dd3fc', budgetHint: 470000 },
];

export interface StyleInfo {
  label: string;
  description: string;
  roof: 'flat' | 'gable';
  palette: Palette;
}

export const STYLES: Record<string, StyleInfo> = {
  modern: { label: 'Modern', description: 'Clean horizontal lines, large glazing and a flat roof.', roof: 'flat', palette: { wall: '#e7e1d5', wallAccent: '#a07a55', roof: '#34373c', glass: '#9fd3e8', frames: '#23262b', floor: '#d8c3a3', door: '#6b4527', trim: '#f6f2e9', furniture: '#8a7f70' } },
  minimal: { label: 'Minimalist', description: 'Pure white volumes, restrained materials and precise openings.', roof: 'flat', palette: { wall: '#f2f1ed', wallAccent: '#c9c6be', roof: '#4a4d52', glass: '#b7e0ee', frames: '#1f2226', floor: '#e2ddd2', door: '#7d7a74', trim: '#ffffff', furniture: '#9a9488' } },
  scandinavian: { label: 'Scandinavian', description: 'Warm timber, pitched rooflines and light-filled interiors.', roof: 'gable', palette: { wall: '#e9e2d3', wallAccent: '#a8713f', roof: '#3b3f45', glass: '#a8d4e3', frames: '#2c2a28', floor: '#d9b98c', door: '#8a5a31', trim: '#f8f4ec', furniture: '#8f7b63' } },
  mediterranean: { label: 'Mediterranean', description: 'Sun-washed plaster walls, terracotta roof and shaded terraces.', roof: 'gable', palette: { wall: '#f0e2c8', wallAccent: '#d49a5e', roof: '#b4552e', glass: '#9ec8d8', frames: '#4a3526', floor: '#d9a679', door: '#6e3d22', trim: '#fbf5e9', furniture: '#9c7f5c' } },
  industrial: { label: 'Industrial', description: 'Exposed concrete, black steel frames and factory-style glazing.', roof: 'flat', palette: { wall: '#a9a7a2', wallAccent: '#7c4a35', roof: '#2c2f33', glass: '#9cc6d6', frames: '#1a1c1f', floor: '#b8b4aa', door: '#3f3b37', trim: '#d9d6ce', furniture: '#6e6c67' } },
  traditional: { label: 'Traditional', description: 'Classic proportions, warm plaster and a timeless pitched roof.', roof: 'gable', palette: { wall: '#e6d8bf', wallAccent: '#8b5e3c', roof: '#6a4030', glass: '#a8cad6', frames: '#3c2f26', floor: '#c69c6d', door: '#5c3a22', trim: '#f4ecdc', furniture: '#8a7359' } },
  futuristic: { label: 'Futuristic', description: 'Sculptural white shell, oversized glass and smart-home tech.', roof: 'flat', palette: { wall: '#eef1f4', wallAccent: '#5f7f9c', roof: '#2b3138', glass: '#8bd4f2', frames: '#161b21', floor: '#cfd6dd', door: '#3a4a5a', trim: '#ffffff', furniture: '#7c8b99' } },
};

export interface SoilInfo {
  label: string;
  bearing: number;
  drainage: string;
  color: string;
  note: string;
}

export const SOILS: Record<SoilKey, SoilInfo> = {
  sand: { label: 'Sand', bearing: 150, drainage: 'High', color: '#e8d29a', note: 'Fast draining, good bearing when confined.' },
  clay: { label: 'Clay', bearing: 100, drainage: 'Low', color: '#b98c6c', note: 'Expansive — prefers raft or deeper footings.' },
  gravel: { label: 'Gravel', bearing: 250, drainage: 'Very high', color: '#b7b2a3', note: 'Excellent bearing strata for isolated footings.' },
  silt: { label: 'Silt', bearing: 120, drainage: 'Medium', color: '#cbb999', note: 'Water-sensitive; ensure drainage.' },
  rocky: { label: 'Rock', bearing: 400, drainage: 'High', color: '#8f9296', note: 'Very high capacity; excavation is costly.' },
  loam: { label: 'Loam', bearing: 180, drainage: 'Medium', color: '#a68e6d', note: 'Balanced soil for conventional foundations.' },
  peat: { label: 'Peat / Organic', bearing: 60, drainage: 'Low', color: '#5e5243', note: 'Highly compressible — piles required.' },
  mixed: { label: 'Mixed', bearing: 140, drainage: 'Medium', color: '#b5a184', note: 'Variable strata; survey recommended.' },
};

export const SIDE_LABELS: Record<string, string> = {
  north: 'North',
  south: 'South',
  east: 'East',
  west: 'West',
};

export const QUALITY_LABELS: Record<string, string> = {
  economy: 'Economy',
  standard: 'Standard',
  premium: 'Premium',
};

export const BUILDING_TYPES: { id: string; label: string }[] = [
  { id: 'residential_single', label: 'Single-family home' },
  { id: 'residential_multi', label: 'Multi-family' },
  { id: 'commercial', label: 'Commercial / office' },
  { id: 'mixed_use', label: 'Mixed use' },
  { id: 'industrial', label: 'Industrial' },
];

export const ROOM_TYPE_COLOR = (type: string) => ROOM_CATALOG[type]?.color ?? '#94a3b8';
export const FEATURE_TYPE_COLOR = (type: string) => FEATURE_CATALOG[type]?.color ?? '#94a3b8';
export const FEATURE_LABEL = (type: string) => FEATURE_CATALOG[type]?.label ?? type;
