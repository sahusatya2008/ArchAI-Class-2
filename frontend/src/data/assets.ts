// Local 3D asset library — furniture, fixtures, decor and outdoor objects.
// Every asset is rendered procedurally from width × depth × height, so any
// placed instance can be resized and restyled live in the 3D scene.

import type { AssetCatalogItem, AssetCategory } from '../types';

export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  living: 'Living & dining',
  bedroom: 'Bedroom',
  kitchen: 'Kitchen',
  bath: 'Bathroom',
  office: 'Office',
  decor: 'Decor & lighting',
  outdoor: 'Outdoor & garden',
};

export const ASSET_CATALOG: Record<string, AssetCatalogItem> = {
  // ---------------------------------------------------------------- living
  sofa: { label: 'Sofa', category: 'living', indoor: true, w: 2.2, d: 0.95, h: 0.86, color: '#6f7d8c', icon: 'sofa' },
  armchair: { label: 'Armchair', category: 'living', indoor: true, w: 0.95, d: 0.9, h: 0.9, color: '#9a6f52', icon: 'armchair' },
  coffee_table: { label: 'Coffee Table', category: 'living', indoor: true, w: 1.1, d: 0.62, h: 0.42, color: '#9b7653', icon: 'table' },
  tv_unit: { label: 'TV & Media Unit', category: 'living', indoor: true, w: 1.8, d: 0.45, h: 1.3, color: '#3c444d', icon: 'monitor' },
  bookshelf: { label: 'Bookshelf', category: 'living', indoor: true, w: 1.2, d: 0.36, h: 2.0, color: '#7a5c42', icon: 'book' },
  dining_table: { label: 'Dining Table', category: 'living', indoor: true, w: 1.8, d: 0.95, h: 0.76, color: '#8a5f3c', icon: 'utensils' },
  dining_chair: { label: 'Dining Chair', category: 'living', indoor: true, w: 0.48, d: 0.52, h: 0.96, color: '#7a6a5a', icon: 'armchair' },

  // --------------------------------------------------------------- bedroom
  bed: { label: 'Double Bed', category: 'bedroom', indoor: true, w: 1.8, d: 2.1, h: 0.72, color: '#7f93ab', icon: 'bed' },
  nightstand: { label: 'Nightstand', category: 'bedroom', indoor: true, w: 0.5, d: 0.45, h: 0.56, color: '#7d6248', icon: 'table' },
  wardrobe: { label: 'Wardrobe', category: 'bedroom', indoor: true, w: 1.8, d: 0.6, h: 2.2, color: '#7c5b3d', icon: 'doorClosed' },

  // --------------------------------------------------------------- kitchen
  kitchen_island: { label: 'Kitchen Island', category: 'kitchen', indoor: true, w: 2.0, d: 0.9, h: 0.94, color: '#d9d3c7', icon: 'chef' },
  fridge: { label: 'Refrigerator', category: 'kitchen', indoor: true, w: 0.82, d: 0.76, h: 1.92, color: '#c9ced4', icon: 'fridge' },
  stove: { label: 'Range & Oven', category: 'kitchen', indoor: true, w: 0.78, d: 0.66, h: 0.94, color: '#4d5560', icon: 'pot' },

  // ------------------------------------------------------------------ bath
  bathtub: { label: 'Bathtub', category: 'bath', indoor: true, w: 1.7, d: 0.82, h: 0.62, color: '#e8edf0', icon: 'bath' },
  shower: { label: 'Shower Enclosure', category: 'bath', indoor: true, w: 0.95, d: 0.95, h: 2.1, color: '#9bc7df', icon: 'shower' },
  toilet: { label: 'Toilet', category: 'bath', indoor: true, w: 0.46, d: 0.7, h: 0.82, color: '#eef2f5', icon: 'droplets' },
  basin: { label: 'Vanity Basin', category: 'bath', indoor: true, w: 0.85, d: 0.5, h: 0.88, color: '#dfe5ea', icon: 'bath' },
  washer: { label: 'Washing Machine', category: 'bath', indoor: true, w: 0.65, d: 0.66, h: 0.92, color: '#cbd5e1', icon: 'washer' },

  // ---------------------------------------------------------------- office
  desk: { label: 'Study Desk', category: 'office', indoor: true, w: 1.5, d: 0.7, h: 0.78, color: '#8a6b4a', icon: 'monitor' },
  office_chair: { label: 'Office Chair', category: 'office', indoor: true, w: 0.62, d: 0.62, h: 1.08, color: '#2f3944', icon: 'armchair' },

  // ----------------------------------------------------------------- decor
  rug: { label: 'Area Rug', category: 'decor', indoor: true, w: 2.4, d: 1.7, h: 0.04, color: '#b45f4d', icon: 'grid' },
  floor_lamp: { label: 'Floor Lamp', category: 'decor', indoor: true, w: 0.46, d: 0.46, h: 1.68, color: '#e8c07a', icon: 'lampFloor' },
  plant: { label: 'Potted Plant', category: 'decor', indoor: true, w: 0.58, d: 0.58, h: 1.38, color: '#4f9a5c', icon: 'flower' },
  painting: { label: 'Framed Artwork', category: 'decor', indoor: true, w: 1.2, d: 0.09, h: 0.86, color: '#c98a4a', icon: 'picture' },
  mirror: { label: 'Wall Mirror', category: 'decor', indoor: true, w: 0.82, d: 0.09, h: 1.72, color: '#b9d7e8', icon: 'gallery' },

  // ------------------------------------------- expanded interior collection
  sectional_sofa: { label: 'Corner Sofa', category: 'living', indoor: true, w: 2.9, d: 2.0, h: 0.86, color: '#64758a', icon: 'sofa' },
  recliner: { label: 'Recliner Chair', category: 'living', indoor: true, w: 0.92, d: 0.98, h: 1.02, color: '#9a6048', icon: 'armchair' },
  sideboard: { label: 'Sideboard', category: 'living', indoor: true, w: 1.6, d: 0.46, h: 0.82, color: '#7d5a3b', icon: 'table' },
  console_table: { label: 'Console Table', category: 'living', indoor: true, w: 1.2, d: 0.38, h: 0.8, color: '#8a6a4a', icon: 'table' },
  ottoman: { label: 'Ottoman', category: 'living', indoor: true, w: 0.86, d: 0.66, h: 0.44, color: '#b0705a', icon: 'sofa' },
  fireplace: { label: 'Fireplace', category: 'living', indoor: true, w: 1.5, d: 0.38, h: 1.2, color: '#c9c2b8', icon: 'flame' },
  display_cabinet: { label: 'Display Cabinet', category: 'living', indoor: true, w: 1.0, d: 0.42, h: 1.9, color: '#6f5139', icon: 'book' },
  dining_bench: { label: 'Dining Bench', category: 'living', indoor: true, w: 1.5, d: 0.42, h: 0.48, color: '#8a6242', icon: 'table' },

  bar_stool: { label: 'Bar Stool', category: 'kitchen', indoor: true, w: 0.42, d: 0.42, h: 0.98, color: '#4c525c', icon: 'armchair' },
  kitchen_cabinet: { label: 'Base Cabinet', category: 'kitchen', indoor: true, w: 1.2, d: 0.62, h: 0.9, color: '#d9d3c7', icon: 'doorClosed' },
  microwave: { label: 'Countertop Microwave', category: 'kitchen', indoor: true, w: 0.56, d: 0.42, h: 0.34, color: '#4b545f', icon: 'pot' },
  coffee_machine: { label: 'Espresso Machine', category: 'kitchen', indoor: true, w: 0.36, d: 0.4, h: 0.42, color: '#3b424c', icon: 'pot' },

  kids_bed: { label: 'Kids Bed', category: 'bedroom', indoor: true, w: 1.05, d: 1.95, h: 0.68, color: '#5b9bd5', icon: 'bed' },
  bunk_bed: { label: 'Bunk Bed', category: 'bedroom', indoor: true, w: 1.1, d: 2.0, h: 1.72, color: '#8b6a4c', icon: 'bed' },
  dresser: { label: 'Chest of Drawers', category: 'bedroom', indoor: true, w: 1.1, d: 0.5, h: 0.88, color: '#86603f', icon: 'table' },

  vanity: { label: 'Makeup Vanity', category: 'bath', indoor: true, w: 0.95, d: 0.48, h: 1.5, color: '#d8e0e6', icon: 'bath' },
  towel_rail: { label: 'Heated Towel Rail', category: 'bath', indoor: true, w: 0.6, d: 0.12, h: 1.1, color: '#bfc9d2', icon: 'droplets' },

  desk_lamp: { label: 'Desk Lamp', category: 'office', indoor: true, w: 0.24, d: 0.24, h: 0.48, color: '#e7bf78', icon: 'lampFloor' },
  filing_cabinet: { label: 'Filing Cabinet', category: 'office', indoor: true, w: 0.48, d: 0.6, h: 1.05, color: '#8c98a5', icon: 'box' },

  bean_bag: { label: 'Bean Bag', category: 'decor', indoor: true, w: 0.86, d: 0.86, h: 0.72, color: '#d97b5a', icon: 'sofa' },
  pouf: { label: 'Woven Pouf', category: 'decor', indoor: true, w: 0.52, d: 0.52, h: 0.4, color: '#c9a36b', icon: 'sofa' },
  tall_plant: { label: 'Tall Areca Palm', category: 'decor', indoor: true, w: 0.72, d: 0.72, h: 1.95, color: '#4c9a5c', icon: 'flower' },

  // --------------------------------------------------------------- outdoor
  car: { label: 'Car', category: 'outdoor', indoor: false, w: 1.9, d: 4.4, h: 1.5, color: '#b0413e', icon: 'car' },
  tree: { label: 'Shade Tree', category: 'outdoor', indoor: false, w: 2.6, d: 2.6, h: 5.0, color: '#3f8a4b', icon: 'tree' },
  bench: { label: 'Garden Bench', category: 'outdoor', indoor: false, w: 1.6, d: 0.56, h: 0.86, color: '#8a6b4a', icon: 'table' },
  patio_set: { label: 'Patio Table Set', category: 'outdoor', indoor: false, w: 2.2, d: 2.2, h: 0.95, color: '#9c7a54', icon: 'utensils' },
  umbrella: { label: 'Patio Umbrella', category: 'outdoor', indoor: false, w: 2.6, d: 2.6, h: 2.55, color: '#e07a5f', icon: 'umbrella' },
  lounger: { label: 'Sun Lounger', category: 'outdoor', indoor: false, w: 0.76, d: 1.95, h: 0.46, color: '#3d7ea6', icon: 'sun' },
  bbq: { label: 'BBQ Grill', category: 'outdoor', indoor: false, w: 1.2, d: 0.66, h: 1.05, color: '#424952', icon: 'flame' },
  outdoor_lamp: { label: 'Garden Lamp Post', category: 'outdoor', indoor: false, w: 0.4, d: 0.4, h: 2.6, color: '#ffd27a', icon: 'lightbulb' },
  fountain: { label: 'Water Fountain', category: 'outdoor', indoor: false, w: 2.0, d: 2.0, h: 1.25, color: '#9db9c9', icon: 'waves' },
  planter: { label: 'Planter Box', category: 'outdoor', indoor: false, w: 1.1, d: 0.6, h: 0.78, color: '#8a6b4a', icon: 'sprout' },
  fire_pit: { label: 'Stone Fire Pit', category: 'outdoor', indoor: false, w: 1.3, d: 1.3, h: 0.48, color: '#8f8c86', icon: 'flame' },
  garden_swing: { label: 'Garden Swing', category: 'outdoor', indoor: false, w: 1.9, d: 1.25, h: 2.05, color: '#7d5a3b', icon: 'sofa' },
};

export const ASSET_KEYS = Object.keys(ASSET_CATALOG);

export const INTERIOR_CATEGORIES: AssetCategory[] = ['living', 'bedroom', 'kitchen', 'bath', 'office', 'decor'];
export const OUTDOOR_CATEGORIES: AssetCategory[] = ['outdoor'];

export function assetLabel(key: string): string {
  return ASSET_CATALOG[key]?.label ?? key;
}

export function assetTint(key: string, override?: string): string {
  return override || ASSET_CATALOG[key]?.color || '#8a94a3';
}
