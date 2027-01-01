// Reusable asset library panel: searchable, categorised, draggable 3D assets.
// Used in the Plan rail (all assets), the 3D Studio rail and the Interior rail.

import { useMemo, useState } from 'react';
import { useStudio } from '../store/studio';
import { Icon } from '../ui/Icon';
import {
  ASSET_CATALOG,
  ASSET_CATEGORY_LABELS,
  INTERIOR_CATEGORIES,
  OUTDOOR_CATEGORIES,
} from '../data/assets';
import type { AssetCategory } from '../types';
import { setDragPayload } from '../lib/dnd';

const fmtDim = (n: number) => String(Math.round(n * 100) / 100);

export default function AssetPalette({ scope = 'all' }: { scope?: 'all' | 'interior' | 'outdoor' }) {
  const [query, setQuery] = useState('');
  const addObject = useStudio((s) => s.addObject);

  const categories = useMemo<AssetCategory[]>(() => {
    if (scope === 'interior') return INTERIOR_CATEGORIES;
    if (scope === 'outdoor') return OUTDOOR_CATEGORIES;
    return [...INTERIOR_CATEGORIES, ...OUTDOOR_CATEGORIES];
  }, [scope]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories
      .map((cat) => ({
        cat,
        items: Object.entries(ASSET_CATALOG).filter(([, spec]) => {
          if (spec.category !== cat) return false;
          if (!q) return true;
          return (
            spec.label.toLowerCase().includes(q) ||
            ASSET_CATEGORY_LABELS[cat].toLowerCase().includes(q) ||
            cat.includes(q)
          );
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [categories, query]);

  const total = useMemo(() => {
    const seen = new Set<string>();
    for (const g of groups) for (const [k] of g.items) seen.add(k);
    return seen.size;
  }, [groups]);

  const placeholder =
    scope === 'interior'
      ? 'Search furniture, decor & lighting…'
      : scope === 'outdoor'
        ? 'Search outdoor & garden assets…'
        : 'Search 35 furniture, decor & outdoor assets…';

  return (
    <div className="asset-palette">
      <div className="palette-search">
        <input
          className="input input-sm"
          placeholder={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search assets"
        />
      </div>
      <div className="panel-scroll asset-scroll">
        <div className="callout asset-callout">
          <Icon name="info" size={14} />
          <span>
            Drag an asset into the scene or plan — or click to place it. Every placed object can be moved, resized,
            rotated and recoloured.
          </span>
        </div>
        {groups.length === 0 && (
          <div className="empty">
            <Icon name="boxes" size={22} />
            <div>No assets match “{query.trim()}”.</div>
          </div>
        )}
        {groups.map((g) => (
          <div key={g.cat}>
            <div className="palette-group-title">
              <span>{ASSET_CATEGORY_LABELS[g.cat]}</span>
              <span className="palette-count">{g.items.length}</span>
            </div>
            <div className="palette-list">
              {g.items.map(([key, spec]) => (
                <div
                  key={key}
                  className="palette-item asset-item"
                  data-asset={key}
                  draggable
                  onDragStart={(e) => setDragPayload(e, { kind: 'asset', asset: key })}
                  onClick={() => addObject(key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      addObject(key);
                    }
                  }}
                  title={`${spec.label} — click to place, or drag onto the scene · ${fmtDim(spec.w)} × ${fmtDim(spec.d)} × ${fmtDim(spec.h)} m`}
                >
                  <span className="palette-icon" style={{ background: `${spec.color}26`, color: spec.color }}>
                    <Icon name={spec.icon} size={16} />
                  </span>
                  <span className="grow">
                    <span className="palette-item-label" style={{ display: 'block' }}>
                      {spec.label}
                    </span>
                    <span className="palette-item-meta">
                      {fmtDim(spec.w)} × {fmtDim(spec.d)} × {fmtDim(spec.h)} m
                    </span>
                  </span>
                  <span className="palette-item-side">
                    <Icon name="plus" size={14} />
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
        {groups.length > 0 && (
          <div className="asset-foot-note">
            <Icon name="boxes" size={13} /> {total} asset{total === 1 ? '' : 's'} listed
          </div>
        )}
      </div>
    </div>
  );
}
