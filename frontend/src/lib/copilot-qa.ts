// State-aware question answering, analytics and architecture knowledge for the copilot.

import type { Simulation } from '../types';
import type { StudioStore } from '../store/studio';
import {
  ASSET_CATALOG,
} from '../data/assets';
import {
  BUILDING_TYPES,
  FEATURE_CATALOG,
  FEATURE_LABEL,
  QUALITY_LABELS,
  ROOM_CATALOG,
  SOILS,
  STYLES,
  TEMPLATES,
} from '../data/catalog';
import {
  fmtKwh,
  fmtM,
  fmtM2,
  fmtMoney,
  fmtNum,
  fmtPct,
} from './format';
import { fallbackSimulation } from './fallback';
import {
  GLOSSARY,
  GUIDES,
  RULES,
  ROOM_FURNISH_TIPS,
} from './knowledge';
import {
  allRooms,
  designName,
  findAssetsInText,
  findRooms,
  findStyle,
  floorArea,
  fmtDim,
  hasPhrase,
  listNames,
  norm,
  placedAssetLabel,
  roomArea,
  roomUnderPoint,
  type CopilotResult,
} from './copilot-shared';

function getSim(st: StudioStore): Simulation {
  return st.simulation ?? fallbackSimulation(st.state);
}

function styleLabel(key: string): string {
  return STYLES[key]?.label ?? key;
}

// ---------------------------------------------------------------------------
// Knowledge base answers
// ---------------------------------------------------------------------------
function glossaryMatch(text: string): { title: string; text: string } | null {
  // longest matching key wins
  const candidates: { key: string; entry: (typeof GLOSSARY)[number] }[] = [];
  for (const entry of GLOSSARY) {
    for (const key of entry.keys) {
      if (hasPhrase(text, key)) candidates.push({ key, entry });
    }
  }
  candidates.sort((a, b) => b.key.length - a.key.length);
  return candidates[0]?.entry ?? null;
}

function differencePair(text: string): CopilotResult | null {
  const m = text.match(/difference between (?:a |an |the )?(.+?) and (?:a |an |the )?(.+?)(?:[?.!]|$)/);
  const alt = text.match(/\bcompare\s+(.+?)\s+(?:and|with|to|vs\.?|versus)\s+(.+?)(?:[?.!]|$)/);
  const raw = m ?? alt;
  if (!raw) return null;
  const pick = (s: string): (typeof GLOSSARY)[number] | null => {
    const clean = s.replace(/\b(?:a|an|the|my|of|in)\b/g, ' ').replace(/\s+/g, ' ').trim();
    let best: { e: (typeof GLOSSARY)[number]; score: number } | null = null;
    for (const e of GLOSSARY) {
      for (const k of e.keys) {
        const kk = norm(k);
        let score = 0;
        if (hasPhrase(clean, kk)) score = kk.length * 2 + 1;
        else if (hasPhrase(kk, clean)) score = clean.length;
        if (score > 0 && (!best || score > best.score)) best = { e, score };
      }
    }
    return best?.e ?? null;
  };
  const a = pick(raw[1]);
  const b = pick(raw[2]);
  if (!a || !b || a.title === b.title) return null;
  return {
    reply: `${a.title} vs ${b.title}\n\n• ${a.title}: ${a.text}\n• ${b.title}: ${b.text}`,
    intent: 'advise',
    understood: [
      { label: 'Topic', value: a.title },
      { label: 'Compared with', value: b.title },
    ],
    suggestions: ['How thick should walls be?', 'What is a raft foundation?', 'Show me the architecture glossary'],
  };
}

function knowledgeAnswer(st: StudioStore, raw: string): CopilotResult | null {
  const text = norm(raw);

  // difference / compare
  const diff = differencePair(text);
  if (diff) return diff;

  // explicit "what is / define / explain ..." → glossary
  const asksDef =
    /\b(what(?:'s| is| are|s)|define|definition of|meaning of|explain|tell me about|what does .* mean)\b/.test(text);
  if (asksDef) {
    const stateRef = /\b(?:my|our|current)\b|\bthis (?:house|home|design|site|plot|property|building|calendar)\b/.test(text);
    const definitionForm = /^(?:what is|what's|whats|what are)\s+(?:a|an)\b|\b(?:define|definition of|meaning of|explain|what does .* mean)\b/.test(text);
    const entry = stateRef && !definitionForm ? null : glossaryMatch(text);
    if (entry) {
      const related = GLOSSARY.filter((g) => g.title !== entry.title && g.text.toLowerCase().split(/\W+/).some((w) => w.length > 5 && entry.text.toLowerCase().includes(w))).slice(0, 2);
      return {
        reply: `${entry.title}\n${entry.text}${related.length ? `\n\nRelated: ${related.map((r) => r.title).join(', ')}.` : ''}`,
        intent: 'advise',
        understood: [{ label: 'Knowledge base', value: entry.title }],
        suggestions: ['What is FAR?', 'How thick should walls be?', 'How do I draw rooms?'],
      };
    }
  }

  // standards / rules
  for (const r of RULES) {
    if (r.test.test(text)) {
      return {
        reply: r.text,
        intent: 'advise',
        understood: [{ label: 'Design standard', value: 'Architectural rule of thumb' }],
        suggestions: ['What is the ideal ceiling height?', 'How big should a bedroom be?', 'What is FAR?'],
      };
    }
  }

  // how-to guides
  if (/^(?:how (?:do|can|should|would) (?:i|you|we|one)|where (?:do|can) i|guide me|help me (?:to )?(?:draw|add|use|walk|create|save|edit))/.test(text)) {
    for (const g of GUIDES) {
      if (g.test.test(text)) {
        return {
          reply: g.text,
          intent: 'advise',
          understood: [{ label: 'Guide', value: 'In-app workflow' }],
          suggestions: ['Furnish the living room', 'Add a room to my plan', 'Walk me through the house'],
        };
      }
    }
  }

  // "what can you do / help"
  if (/^(?:help|what can you do|what are your (?:capabilities|features|commands)|commands|what do you understand|how can you help|who are you|what are you)\b/.test(text) || text === 'help me') {
    return helpAnswer(st);
  }

  return null;
}

export function helpAnswer(st: StudioStore): CopilotResult {
  const sampleRooms = st.state.design.floors[0]?.rooms.slice(0, 2).map((r) => r.name) ?? [];
  return {
    reply:
      'I am ArchAI — your local architectural copilot. Everything runs on this machine.\n\n' +
      'I can:\n' +
      '• Design from a brief — “Design a 3-bedroom modern house on a 30x20 plot with solar and a pool”.\n' +
      '• Edit the live model — rooms, floors, house size, land limits, roof, style, features and furniture.\n' +
      `• Place and style assets — “furnish ${sampleRooms[0] ?? 'the living room'}”, “add a corner sofa and a fireplace to ${sampleRooms[0] ?? 'living room'}”, “make the sofa teal”, “rotate the bed 90°”.\n` +
      '• Calculate — “15% of 240”, “area of 12x10”, “1200 sq ft to m²”, “cost of 1200 sq ft at 150 per sq ft”.\n' +
      '• Answer questions about your design — scores, cost, budget, zoning, solar, water, soil, daylight and ventilation.\n' +
      '• Explain architecture — “what is FAR?”, “difference between raft and pile foundation”, “how thick should walls be?”.\n' +
      '• Follow up on what-if questions — ask “what if I add solar?” and reply “yes” to apply it.\n\n' +
      'You can chain commands too: “set the style to Mediterranean then add a pool then furnish the living room”.',
    intent: 'help',
    applied: false,
    understood: [{ label: 'Mode', value: 'Local command + design engine' }],
    suggestions: ['Describe my design', 'What should I improve first?', 'Furnish the living room'],
  };
}

// ---------------------------------------------------------------------------
// Design state answers
// ---------------------------------------------------------------------------
function describeDesign(st: StudioStore): CopilotResult {
  const { land, design } = st.state;
  const sim = getSim(st);
  const rooms = allRooms(st);
  const fl = design.floors;
  const roomTypes = [...new Set(rooms.map((h) => h.room.type))];
  const features = design.features.map((f) => FEATURE_LABEL(f.type));
  const indoorCount = design.objects.filter((o) => o.floor !== null).length;
  const outdoorCount = design.objects.filter((o) => o.floor === null).length;
  return {
    reply:
      `${designName(st.state)} — ${styleLabel(design.style)} · ${QUALITY_LABELS[design.quality] ?? design.quality} finish · ${(BUILDING_TYPES.find((b) => b.id === design.buildingType) ?? { label: design.buildingType }).label}\n` +
      `• Building: ${fmtDim(design.footprint.width)} × ${fmtDim(design.footprint.height)} m footprint (${fmtM2(design.footprint.width * design.footprint.height)}), ${fl.length} floor${fl.length > 1 ? 's' : ''}, ${fl.map((f) => f.name).join(' + ')}\n` +
      `• Rooms: ${rooms.length} across ${fl.length} floor${fl.length > 1 ? 's' : ''} — ${listNames(rooms.map((h) => ({ name: h.room.name })), 7)}${roomTypes.length ? ` (${roomTypes.length} room types)` : ''}\n` +
      `• Interiors: ${indoorCount} placed asset${indoorCount === 1 ? '' : 's'}${outdoorCount ? ` + ${outdoorCount} outdoor asset${outdoorCount === 1 ? '' : 's'}` : ''}\n` +
      `• Site: ${fmtDim(land.width)} × ${fmtDim(land.height)} m plot = ${fmtM2(sim.massing.footprintAreaM2 ? land.area : land.area)} (${SOILS[land.soil]?.label ?? land.soil} soil), facing ${design.roof.type === 'gable' ? 'gable' : 'flat'} roof${design.roof.solar ? ' with solar' : ''}\n` +
      `• Features: ${features.length ? features.join(', ') : 'none yet'}\n` +
      `• Performance: overall ${sim.scores.overall}/100 · energy ${sim.scores.energy} · comfort ${sim.scores.comfort} · zoning ${sim.scores.zoning}${sim.zoning.allPass ? ' (compliant)' : ' (check limits)'}\n` +
      `• Budget: ${fmtMoney(sim.cost.total, sim.cost.currency)} estimated vs ${fmtMoney(sim.cost.budget, sim.cost.currency)} budget — ${fmtMoney(Math.abs(sim.cost.deltaFromBudget), sim.cost.currency)} ${sim.cost.deltaFromBudget >= 0 ? 'under' : 'over'}.`,
    intent: 'advise',
    applied: false,
    understood: [
      { label: 'Home', value: designName(st.state) },
      { label: 'Style', value: styleLabel(design.style) },
      { label: 'Floors', value: String(fl.length) },
      { label: 'Rooms', value: String(rooms.length) },
    ],
    suggestions: ['What is my energy score?', 'What should I improve first?', 'Furnish the living room'],
  };
}

function scoreAnswer(st: StudioStore, text: string): CopilotResult | null {
  const sim = getSim(st);
  const map: { re: RegExp; key: keyof Simulation['scores']; label: string }[] = [
    { re: /\benergy\b/, key: 'energy', label: 'Energy score' },
    { re: /\bcomfort\b/, key: 'comfort', label: 'Comfort score' },
    { re: /\bstructure|structural\b/, key: 'structure', label: 'Structure score' },
    { re: /\bzoning|complian|code|permit\b/, key: 'zoning', label: 'Zoning score' },
    { re: /\bsustainab|green\b/, key: 'sustainability', label: 'Sustainability score' },
    { re: /\bdaylight|natural light\b/, key: 'daylight', label: 'Daylight score' },
    { re: /\bventilat|airflow\b/, key: 'ventilation', label: 'Ventilation score' },
  ];
  const hit = map.find((m) => m.re.test(text));
  if (!hit || !/\b(score|rating|rate|how (?:good|efficient|healthy|comfortable|sustainable|green|strong))\b/.test(text)) return null;
  const v = sim.scores[hit.key];
  const band = v >= 80 ? 'excellent' : v >= 65 ? 'good' : v >= 50 ? 'fair' : 'needs attention';
  const extra: string[] = [];
  if (hit.key === 'daylight') extra.push(`${sim.daylight.rooms.length} rooms assessed; lowest: ${[...sim.daylight.rooms].sort((a, b) => a.score - b.score).slice(0, 2).map((r) => `${r.name} ${r.score}`).join(', ') || '—'}.`);
  if (hit.key === 'ventilation') extra.push(`${sim.ventilation.crossVentilatedRooms}/${sim.ventilation.totalHabitableRooms} habitable rooms are cross-ventilated.`);
  if (hit.key === 'structure') extra.push(`Soil ${sim.soil.label}: ${sim.soil.foundation.label}, utilisation ${fmtPct(sim.soil.utilizationPct)}, safety factor ${sim.soil.safetyFactor}x.`);
  if (hit.key === 'energy') extra.push(`Demand ${fmtKwh(sim.energy.annualDemandKwh)}/yr, generation ${fmtKwh(sim.energy.annualGenerationKwh)}/yr, net ${fmtKwh(sim.energy.netKwh)}/yr.`);
  return {
    reply: `${hit.label}: ${v}/100 — ${band}.${extra.length ? `\n${extra.join('\n')}` : ''}`,
    intent: 'advise',
    applied: false,
    understood: [{ label: 'Simulation', value: hit.label }],
    suggestions: ['What should I improve first?', 'Am I within budget?', 'What if I add solar?'],
  };
}

function costAnswer(st: StudioStore, text: string): CopilotResult | null {
  if (!/\b(cost|costs|price|budget|expensive|afford|spend|spent|estimate|quote|money|how much (?:will|does|would|is) (?:it|this|my|the (?:house|home|build|project)))\b/.test(text)) return null;
  // avoid stealing unit-price math like "cost of 1200 sq ft at 150"
  if (/\bper\s+(?:sq|square|m2|m²|metre|meter|foot|feet)\b/.test(text) && /\d/.test(text)) return null;
  const sim = getSim(st);
  const c = sim.cost;
  if (/\b(within|over|under|remaining|left|delta|difference)\b/.test(text) && /\bbudget\b/.test(text)) {
    const over = c.deltaFromBudget < 0;
    return {
      reply: `Your estimate is ${fmtMoney(c.total, c.currency)} against a budget of ${fmtMoney(c.budget, c.currency)} — ${over ? `over budget by ${fmtMoney(-c.deltaFromBudget, c.currency)}` : `within budget with ${fmtMoney(c.deltaFromBudget, c.currency)} to spare`}.`,
      intent: 'advise',
      applied: false,
      understood: [{ label: 'Cost', value: fmtMoney(c.total, c.currency) }, { label: 'Budget', value: fmtMoney(c.budget, c.currency) }],
      suggestions: ['Break down my construction cost', 'What should I improve first?', 'Change the quality to economy'],
    };
  }
  const breakdown = c.breakdown.slice(0, 6).map((b) => `• ${b.label}: ${fmtMoney(b.amount, c.currency)} (${fmtPct(b.pct)})`).join('\n');
  return {
    reply:
      `Estimated construction cost: ${fmtMoney(c.total, c.currency)} for ${fmtM2(c.builtAreaM2)} built-up at ${fmtMoney(c.ratePerM2, c.currency)}/m² (${fmtMoney(c.perM2, c.currency)}/m² all-in).\n` +
      `${breakdown}\n` +
      `Budget: ${fmtMoney(c.budget, c.currency)} → ${c.withinBudget ? `${fmtMoney(c.deltaFromBudget, c.currency)} under budget` : `${fmtMoney(-c.deltaFromBudget, c.currency)} over budget`}.`,
    intent: 'advise',
    applied: false,
    understood: [{ label: 'Estimate', value: fmtMoney(c.total, c.currency) }, { label: 'Budget', value: fmtMoney(c.budget, c.currency) }],
    suggestions: ['Am I within budget?', 'Break down my construction cost', 'What should I improve first?'],
  };
}

function zoningAnswer(st: StudioStore, text: string): CopilotResult | null {
  if (!/\b(zoning|compliant|compliance|within (?:the )?limits?|building code|permit|within (?:the )?rules|pass(?:es)? (?:zoning|code)|violat)\b/.test(text)) return null;
  const sim = getSim(st);
  const rows = sim.zoning.checks.map((c) => `${c.pass ? '✓' : '✗'} ${c.label}: ${fmtNum(c.actual, c.actual % 1 ? 2 : 0)}${c.unit === '%' ? '%' : ` ${c.unit}`} (limit ${fmtNum(c.limit, c.limit % 1 ? 2 : 0)}${c.unit === '%' ? '%' : ` ${c.unit}`})`);
  const failed = sim.zoning.checks.filter((c) => !c.pass);
  return {
    reply:
      `${sim.zoning.allPass ? `Yes — your design passes all ${sim.zoning.total} zoning checks.` : `Not yet — ${sim.zoning.passed}/${sim.zoning.total} zoning checks pass.`}\n` +
      rows.join('\n') +
      (failed.length ? `\n\nTo comply: ${failed.map((f) => (f.id === 'coverage' ? 'reduce the footprint or enlarge the plot' : f.id === 'far' ? 'reduce floor area or add fewer floors' : f.id === 'floors' ? 'remove a floor or raise the storey limit' : 'reduce floor heights or raise the height limit')).join('; ')}.` : '\n\nAll setbacks, coverage, FAR, storey and height limits are satisfied.'),
    intent: 'advise',
    applied: false,
    understood: [{ label: 'Zoning', value: `${sim.zoning.passed}/${sim.zoning.total} checks pass` }],
    suggestions: failed.length ? ['What should I improve first?', 'Reduce the house to fit zoning', 'Show zoning limits'] : ['What should I improve first?', 'What is FAR?', 'Show me the cost breakdown'],
  };
}

function solarAnswer(st: StudioStore, text: string): CopilotResult | null {
  if (!/\b(solar|pv|photovoltaic|panels?|kilowatt|kw)\b/.test(text)) return null;
  const sim = getSim(st);
  const s = sim.solar;
  const installed = st.state.design.roof.solar;
  if (/\b(add|install|put|should i|worth|recommend)\b/.test(text) && !/\b(what if|what happens)\b/.test(text)) {
    return {
      reply: `${installed ? 'Solar is already installed.' : `Solar is not installed yet.`} Your roof offers about ${fmtM2(s.usableRoofM2)} of usable area — roughly a ${s.capacityKw.toFixed(1)} kW system generating ${fmtKwh(s.potentialGenerationKwh)}/yr, costing about ${fmtMoney(s.systemCost, sim.cost.currency)} with a payback of ${s.paybackYears ?? '—'} years. The sunniest façade is ${s.sunniestFacade} (${fmtPct(s.facadeExposurePct[s.sunniestFacade.toLowerCase() as keyof typeof s.facadeExposurePct] ?? 0)} exposure).`,
      intent: 'advise',
      applied: false,
      understood: [{ label: 'Solar', value: installed ? 'Installed' : 'Not installed' }, { label: 'Potential', value: `${s.capacityKw.toFixed(1)} kW` }],
      suggestions: installed ? ['How much energy will solar generate?', 'What should I improve first?'] : ['Add solar panels', 'What if I add solar?', 'How much will solar generate?'],
    };
  }
  const monthly = s.monthly;
  const best = monthly.length ? [...monthly].sort((a, b) => b.kwh - a.kwh)[0] : null;
  const worst = monthly.length ? [...monthly].sort((a, b) => a.kwh - b.kwh)[0] : null;
  return {
    reply:
      `Solar status: ${installed ? 'installed' : 'not installed'}. Roof usable area ${fmtM2(s.usableRoofM2)} → ${s.capacityKw.toFixed(1)} kW capacity.\n` +
      `• Annual generation: ${installed ? `${fmtKwh(s.annualGenerationKwh)} (potential ${fmtKwh(s.potentialGenerationKwh)})` : `${fmtKwh(s.potentialGenerationKwh)} potential`}\n` +
      `• Solar resource: ${fmtNum(s.annualKwhPerM2)} kWh/m²/yr at latitude ${s.latitude}° · peak sun ${s.peakSunHours} h/day${s.paybackYears !== null ? ` · payback ${s.paybackYears} years` : ''}\n` +
      `• Sunniest façade: ${s.sunniestFacade}${best ? ` · best month ${best.month} (${fmtKwh(best.kwh)}), lowest ${worst?.month} (${fmtKwh(worst?.kwh ?? 0)})` : ''}\n` +
      (installed ? `• Offsets ${fmtPct(s.offsetPct)} of demand and saves ${fmtMoney(sim.energy.savingsPerYear, sim.cost.currency)}/yr.` : '• Say “add solar panels” to install it and update the model.'),
    intent: 'advise',
    applied: false,
    understood: [{ label: 'Solar', value: installed ? `${s.capacityKw.toFixed(1)} kW installed` : `${s.capacityKw.toFixed(1)} kW potential` }],
    suggestions: installed ? ['What is my energy score?', 'Show rain water harvesting'] : ['Add solar panels', 'What if I add solar?', 'How much does solar save?'],
  };
}

function waterAnswer(st: StudioStore, text: string): CopilotResult | null {
  if (!/\b(water|rain|rainfall|harvest|tank|rainwater)\b/.test(text)) return null;
  if (/\bwhat if\b/.test(text)) return null;
  const sim = getSim(st);
  const w = sim.water;
  const tank = st.state.design.features.some((f) => f.type === 'water_tank');
  const litres = (n: number) => `${fmtNum(Math.round(n), 0)} L`;
  return {
    reply:
      `Rainwater harvesting potential: ${fmtNum(w.roofCatchmentM2)} m² roof catchment × ${fmtNum(w.annualRainfallMm)} mm rain = about ${litres(w.harvestLitersYear)}/yr.\n` +
      `• Recommended tank: ${litres(w.recommendedTankLiters)}${tank || w.tankInstalled ? ' — a rainwater tank is on the plan ✓' : ' — no tank placed yet'}\n` +
      `• Estimated annual saving: ${fmtMoney(w.annualSavings, sim.cost.currency)}${tank || w.tankInstalled ? '' : `. Say “add a rainwater tank” to capture it.`}`,
    intent: 'advise',
    applied: false,
    understood: [{ label: 'Rainfall', value: `${fmtNum(w.annualRainfallMm)} mm/yr` }, { label: 'Harvest', value: litres(w.harvestLitersYear) }],
    suggestions: tank ? ['What should I improve first?', 'What is rainwater harvesting?'] : ['Add a rainwater tank', 'What if I add a rainwater tank?', 'What is rainwater harvesting?'],
  };
}

function soilAnswer(st: StudioStore, text: string): CopilotResult | null {
  if (!/\b(soil|foundation|footing|bearing|settlement|ground condition|geotech\w*|raft|pile|piling)\b/.test(text)) return null;
  // knowledge questions like "what is a raft foundation" are handled earlier by glossary, so only report current soil here
  const defQuestion = /\b(?:what is|what's|what are|define|explain|meaning of|tell me about|difference between)\b/.test(text);
  const ownsQuestion = /\b(?:my|our|here|current|do i (?:have|need)|should i|recommend\w*|suitable|best|for (?:this|my|the) (?:house|home|site|plot|build))\b/.test(text);
  if (defQuestion && !ownsQuestion) return null;
  const sim = getSim(st);
  const s = sim.soil;
  const f = s.foundation;
  return {
    reply:
      `Soil at ${designName(st.state)}: ${s.label} — bearing capacity ${fmtNum(s.bearingCapacityKpa)} kPa, ${s.drainage.toLowerCase()} drainage, frost risk ${s.frostRisk.toLowerCase()}.\n` +
      `• Load: ${fmtNum(s.totalLoadKn)} kN → pressure ${fmtNum(s.pressureKpa)} kPa (${fmtPct(s.utilizationPct)} utilised, safety factor ${s.safetyFactor}x, settlement ~${fmtNum(s.settlementMm)} mm) — ${s.ok ? 'safe ✓' : 'needs engineering review ✗'}\n` +
      `• Recommended foundation: ${f.label} — ${f.depthM} m deep, ${f.widthM} m wide.${f.notes.length ? ` ${f.notes[0]}` : ''}\n` +
      (() => { const extra = s.notes.filter((n) => !f.notes.includes(n)); return extra.length ? `• ${extra.join(' ')}` : ''; })(),
    intent: 'advise',
    applied: false,
    understood: [{ label: 'Soil', value: `${s.label} · ${s.bearingCapacityKpa} kPa` }, { label: 'Foundation', value: f.label }],
    suggestions: ['What is a raft foundation?', 'Switch the soil to clay', 'What should I improve first?'],
  };
}

function energyAnswer(st: StudioStore, text: string): CopilotResult | null {
  if (!/\b(energy|electricity|bills?|power|kwh|demand|net zero|running cost|operating cost)\b/.test(text)) return null;
  if (/\b(score|rating)\b/.test(text)) return null; // handled by scoreAnswer
  const sim = getSim(st);
  const e = sim.energy;
  const s = sim.solar;
  const tips: string[] = [];
  if (!st.state.design.roof.solar) tips.push('install rooftop solar (biggest single win)');
  if (sim.scores.energy < 75) tips.push('improve insulation and glazing quality');
  if (sim.scores.daylight < 70) tips.push('add windows or light-coloured surfaces to cut lighting load');
  return {
    reply:
      `Estimated annual energy demand: ${fmtKwh(e.annualDemandKwh)}/yr.\n` +
      `• Solar generation: ${fmtKwh(e.annualGenerationKwh)}/yr${st.state.design.roof.solar ? ` (${fmtPct(s.offsetPct)} of demand)` : ' — no solar installed yet'}\n` +
      `• Net grid demand: ${fmtKwh(e.netKwh)}/yr · bill savings ${fmtMoney(e.savingsPerYear, sim.cost.currency)}/yr · CO₂ avoided ${e.co2OffsetTons.toFixed(1)} t/yr\n` +
      `• Energy score ${sim.scores.energy}/100.\n` +
      (tips.length ? `Ways to cut bills further: ${tips.join('; ')}.` : 'Your home is already well optimised for energy.'),
    intent: 'advise',
    applied: false,
    understood: [{ label: 'Demand', value: `${fmtKwh(e.annualDemandKwh)}/yr` }, { label: 'Generation', value: `${fmtKwh(e.annualGenerationKwh)}/yr` }],
    suggestions: st.state.design.roof.solar ? ['How can I cut energy bills further?', 'What is my energy score?'] : ['Add solar panels', 'What if I add solar?', 'How can I cut energy bills?'],
  };
}

function daylightVentAnswer(st: StudioStore, text: string): CopilotResult | null {
  if (/\b(daylight|natural light|sunlight|ventilat|airflow|stuffy|cross.?ventilat)\b/.test(text) && /\b(how|what|score|much|good|well|which rooms?|report|check)\b/.test(text)) {
    const sim = getSim(st);
    const worstLight = [...sim.daylight.rooms].sort((a, b) => a.score - b.score).slice(0, 3);
    const worstVent = sim.ventilation.notes.slice(0, 3);
    return {
      reply:
        `Daylight score ${sim.scores.daylight}/100 · ventilation score ${sim.scores.ventilation}/100.\n` +
        `• Natural light: ${sim.daylight.rooms.length} rooms evaluated. Weakest: ${worstLight.map((r) => `${r.name} (${r.score}/100, ${r.exteriorSides.length ? r.exteriorSides.join('/') : 'no exterior wall'})`).join(', ') || '—'}.\n` +
        `• Ventilation: ${sim.ventilation.crossVentilatedRooms}/${sim.ventilation.totalHabitableRooms} habitable rooms are cross-ventilated.${worstVent.length ? ` ${worstVent.join(' ')}` : ' All habitable rooms benefit from through-breezes.'}\n` +
        'Tip: rooms on exterior walls with openings on opposite sides get the best light and airflow — move deep interior rooms toward the perimeter or add larger windows.',
      intent: 'advise',
      applied: false,
      understood: [{ label: 'Daylight', value: `${sim.scores.daylight}/100` }, { label: 'Ventilation', value: `${sim.scores.ventilation}/100` }],
      suggestions: ['What should I improve first?', 'What is cross ventilation?', 'What is daylighting?'],
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// House / room / inventory questions
// ---------------------------------------------------------------------------
function roomPhraseFromQuestion(text: string): string | null {
  const patterns = [
    /\b(?:how big is|how large is|size of|area of|dimensions of|measurements? of)\s+(?:the\s+|my\s+|our\s+)?(.+?)(?:\s+room)?(?:\s+in\s+(?:square|sq)[^?]*)?[?.!]?$/,
    /\b(?:what is|what's|whats)\s+(?:the\s+)?(?:size|area|dimensions?|floor area)\s+of\s+(?:the\s+|my\s+|our\s+)?(.+?)[?.!]?$/,
    /\b(?:where is|which floor is)\s+(?:the\s+|my\s+|our\s+)?(.+?)(?:\s+located|\s+on)?[?.!]?$/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const p = m[1].replace(/\b(on|in|located|floor|room)\b.*$/i, '').trim();
      if (p) return p;
    }
  }
  return null;
}

function roomQuestion(st: StudioStore, text: string): CopilotResult | null {
  if (/\bhow many (?:bedrooms?|bathrooms?|rooms?|floors?|storeys?|stories?|levels?|kitchens?|garages?|balcon(?:y|ies)|offices?|toilets?)\b/.test(text)) {
    const { design } = st.state;
    const countType = (type: string, singular: string, plural: string) => {
      const n = allRooms(st).filter((h) => h.room.type === type).length;
      return `${n} ${n === 1 ? singular : plural}`;
    };
    if (/\bbedrooms?\b/.test(text)) {
      const n = allRooms(st).filter((h) => h.room.type === 'bedroom').length;
      return { reply: `Your ${designName(st.state)} has ${n} bedroom${n === 1 ? '' : 's'}: ${allRooms(st).filter((h) => h.room.type === 'bedroom').map((h) => `${h.room.name} (${fmtDim(h.room.width)}×${fmtDim(h.room.height)} m)`).join(', ') || 'none yet'}.`, intent: 'advise', applied: false, understood: [{ label: 'Bedrooms', value: String(n) }] };
    }
    if (/\bbathrooms?\b/.test(text)) return { reply: `There ${allRooms(st).filter((h) => h.room.type === 'bathroom').length === 1 ? 'is' : 'are'} ${countType('bathroom', 'bathroom', 'bathrooms')} in the design.`, intent: 'advise', applied: false };
    if (/\b(?:floors?|storeys?|stories?|levels?)\b/.test(text)) {
      return { reply: `The home has ${design.floors.length} floor${design.floors.length === 1 ? '' : 's'}: ${design.floors.map((f) => `${f.name} (${f.rooms.length} rooms, ${fmtM(f.height)} high)`).join('; ')}.`, intent: 'advise', applied: false, understood: [{ label: 'Floors', value: String(design.floors.length) }], suggestions: ['Add a floor', 'Add a room', 'Describe my design'] };
    }
    if (/\b(?:rooms?)\b/.test(text)) {
      const n = allRooms(st).length;
      return { reply: `There are ${n} room${n === 1 ? '' : 's'} across ${design.floors.length} floor${design.floors.length === 1 ? '' : 's'}. ${n ? listNames(allRooms(st).map((h) => ({ name: `${h.room.name}` })), 10) + '.' : 'It is a blank canvas — say “add a living room” or draw rooms in Plan.'}`, intent: 'advise', applied: false, understood: [{ label: 'Rooms', value: String(n) }] };
    }
    const extra: Record<string, string> = {
      kitchen: countType('kitchen', 'kitchen', 'kitchens'), garage: countType('garage', 'garage', 'garages'),
      balcony: countType('balcony', 'balcony/terrace', 'balconies/terraces'), office: countType('study', 'office/study', 'offices/studies'),
      toilet: countType('bathroom', 'bathroom', 'bathrooms'),
    };
    const key = Object.keys(extra).find((k) => text.includes(k));
    if (key) return { reply: `You have ${extra[key]} in this design.`, intent: 'advise', applied: false };
  }

  if (/\b(?:what|which|list|show)(?: are)? (?:the )?rooms\b|\blist (?:all )?(?:my |the )?rooms\b|\bwhat rooms (?:are|do i have)\b/.test(text)) {
    const target = /\b(?:on|in)\s+(?:the\s+)?(ground|first|second|third|1st|2nd|3rd|top)\s+floor\b/.exec(text);
    let hits = allRooms(st);
    if (target) {
      const idx = /ground/.test(target[1]) ? 0 : /first|1st/.test(target[1]) ? 1 : /second|2nd/.test(target[1]) ? 2 : 3;
      hits = hits.filter((h) => h.floorIdx === idx);
      return { reply: hits.length ? `${st.state.design.floors[idx]?.name ?? 'That floor'} has ${hits.length} room${hits.length === 1 ? '' : 's'}: ${hits.map((h) => `${h.room.name} (${fmtDim(h.room.width)}×${fmtDim(h.room.height)} m)`).join(', ')}.` : `There are no rooms on ${st.state.design.floors[idx]?.name ?? 'that floor'} yet.`, intent: 'advise', applied: false };
    }
    if (!hits.length) return { reply: 'The design has no rooms yet — say “add a living room” or open Plan and use Draw Room.', intent: 'advise', applied: false };
    const byFloor = st.state.design.floors.map((f) => {
      const rs = f.rooms.map((r) => r.name);
      return `• ${f.name} (${rs.length}): ${rs.length ? rs.join(', ') : 'empty'}`;
    });
    return { reply: `Rooms in ${designName(st.state)} — ${hits.length} total:\n${byFloor.join('\n')}`, intent: 'advise', applied: false, understood: [{ label: 'Rooms', value: String(hits.length) }], suggestions: ['How many bedrooms?', 'Furnish the living room', 'How big is the kitchen?'] };
  }

  const whereRe = /\b(?:where is|which floor is|locate)\s+(?:the\s+|my\s+|our\s+)?(.+?)(?:\s+located|\s+on|\?|$)/;
  const whereM = text.match(whereRe);
  if (whereM && !/\b(?:sofa|bed|table|pool|tank|garden|car|plant)\b/.test(whereM[1])) {
    const hits = findRooms(st, whereM[1]);
    if (hits.length) {
      return { reply: `${hits[0].room.name} is on the ${hits[0].floor.name} at x ${fmtDim(hits[0].room.x)} m, y ${fmtDim(hits[0].room.y)} m — ${fmtDim(hits[0].room.width)} × ${fmtDim(hits[0].room.height)} m (${fmtM2(roomArea(hits[0].room))}).${hits.length > 1 ? ` Matches: ${hits.map((h) => `${h.room.name} (${h.floor.name})`).join(', ')}.` : ''}`, intent: 'advise', applied: false };
    }
  }

  const roomAsk = /\b(?:how big|how large|size of|area of|dimensions? of|floor area of)\b/.test(text) && !/\b(?:house|home|building|plot|land|site|footprint|property|floor)\b/.test(text);
  if (roomAsk) {
    const phrase = roomPhraseFromQuestion(text);
    if (phrase) {
      let hits = findRooms(st, phrase);
      if (!hits.length && /\b(?:ground|first|second) floor\b/.test(phrase)) hits = [];
      if (hits.length === 1) {
        const h = hits[0];
        const a = roomArea(h.room);
        return {
          reply: `${h.room.name} (${h.floor.name}) is ${fmtDim(h.room.width)} × ${fmtDim(h.room.height)} m = ${fmtM2(a)} (${fmtNum(a * 10.7639, 0)} ft²). Position x ${fmtDim(h.room.x)}, y ${fmtDim(h.room.y)} m.`,
          intent: 'advise', applied: false,
          understood: [{ label: 'Room', value: h.room.name }, { label: 'Area', value: fmtM2(a) }],
          suggestions: [`Resize ${h.room.name} to 5x4`, `Rename ${h.room.name}`, `Furnish ${h.room.name}`],
        };
      }
      if (hits.length > 1) {
        const lines = hits.map((h) => `• ${h.room.name} (${h.floor.name}): ${fmtDim(h.room.width)} × ${fmtDim(h.room.height)} m = ${fmtM2(roomArea(h.room))}`);
        return { reply: `There are ${hits.length} matching rooms:\n${lines.join('\n')}\nSay the full room name to edit or inspect a single one.`, intent: 'advise', applied: false, understood: [{ label: 'Matches', value: String(hits.length) }] };
      }
    }
  }
  return null;
}

function buildingQuestion(st: StudioStore, text: string): CopilotResult | null {
  const { land, design } = st.state;
  const sim = getSim(st);
  if (/\b(?:built.?up|built area|gross floor area|gfa|total floor area|total built)\b/.test(text)) {
    const car = sim.massing.builtAreaM2 * 0.86;
    return { reply: `Total built-up area is ${fmtM2(sim.massing.builtAreaM2)} across ${design.floors.length} floor${design.floors.length === 1 ? '' : 's'} (footprint ${fmtM2(sim.massing.footprintAreaM2)} × ${design.floors.length}). Carpet / usable area is roughly ${fmtM2(car)}. Built-up area × rate drives the construction estimate.`, intent: 'advise', applied: false, understood: [{ label: 'Built-up area', value: fmtM2(sim.massing.builtAreaM2) }] };
  }
  if (/\b(?:carpet area|usable area|net area)\b/.test(text)) {
    return { reply: `Estimated carpet (usable) area is about ${fmtM2(sim.massing.builtAreaM2 * 0.86)} — roughly 86% of the ${fmtM2(sim.massing.builtAreaM2)} built-up area, after external and internal walls.`, intent: 'advise', applied: false };
  }
  if (/\b(?:built|construction) area\b|\bfloor area per floor\b/.test(text)) {
    const rows = design.floors.map((f) => `• ${f.name}: ${fmtM2(floorArea(f))} of rooms inside a ${fmtM2(design.footprint.width * design.footprint.height)} footprint`);
    return { reply: `Floor-by-floor area:\n${rows.join('\n')}\nTotal built-up: ${fmtM2(sim.massing.builtAreaM2)}.`, intent: 'advise', applied: false };
  }
  if (/\b(?:footprint|house size|house dimensions?|building size|building dimensions?|home size|how big is (?:my |the )?(?:house|home|building)|size of (?:my |the )?(?:house|home|building))\b/.test(text)) {
    const fp = design.footprint;
    return { reply: `The building footprint is ${fmtDim(fp.width)} × ${fmtDim(fp.height)} m = ${fmtM2(fp.width * fp.height)}, placed at x ${fmtDim(fp.x)} m, y ${fmtDim(fp.y)} m. ${design.floors.length} floor${design.floors.length === 1 ? '' : 's'} · ${fmtM2(sim.massing.builtAreaM2)} built-up · ${fmtM(sim.massing.heightM)} tall. Say “make the house 18×13 m” to resize it.`, intent: 'advise', applied: false, understood: [{ label: 'Footprint', value: `${fmtDim(fp.width)}×${fmtDim(fp.height)} m` }], suggestions: ['Make the house 16x11', 'How many floors?', 'Am I within zoning?'] };
  }
  if (/\b(?:my |the )?(?:plot|land|site|property|lot)\b/.test(text) && /\b(size|area|dimensions?|big|large|how many square|measure|perimeter|boundary)\b/.test(text)) {
    return { reply: `Plot “${land.name}” is ${fmtDim(land.width)} × ${fmtDim(land.height)} m = ${fmtM2(land.area)} (${fmtNum(land.area * 10.7639, 0)} ft²) with a perimeter of ${fmtM(land.perimeter)}. It is zoned for max ${land.maxFloors} floors, ${fmtPct(land.maxCoverage * 100)} coverage, FAR ${land.far}, ${fmtM(land.maxHeight)} height and a ${fmtM(land.setback)} setback.`, intent: 'advise', applied: false, understood: [{ label: 'Plot', value: fmtM2(land.area) }], suggestions: ['Set the plot to 40x30', 'Show zoning limits', 'Am I within zoning?'] };
  }
  if (/\b(?:limits?|setback|coverage|far|floor area ratio|max(?:imum)? (?:height|floors?|storeys?)|what am i allowed|zoning rules|plot rules|land rules)\b/.test(text) && !/\bwhat is (?:a )?far\b/.test(text)) {
    return {
      reply: `Site limits for ${land.name} (${SOILS[land.soil]?.label ?? land.soil} soil):\n• Max ground coverage: ${fmtPct(land.maxCoverage * 100)} (${fmtM2(land.area * land.maxCoverage)})\n• Max FAR: ${land.far} (≈ ${fmtM2(land.area * land.far)} total floor area)\n• Max storeys: ${land.maxFloors} · max height ${fmtM(land.maxHeight)}\n• Setback: ${fmtM(land.setback)} · budget ${fmtMoney(land.budget, land.currency)}\n• Orientation ${land.orientation} · road on ${land.roadSide} · latitude ${land.latitude}° · rainfall ${fmtNum(land.rainfallMm)} mm/yr.`,
      intent: 'advise', applied: false, understood: [{ label: 'Coverage', value: fmtPct(land.maxCoverage * 100) }, { label: 'FAR', value: `${land.far}` }],
      suggestions: ['Am I within zoning?', 'Increase the FAR to 1.5', 'Set the budget to 450000'],
    };
  }
  if (/\b(?:massing|open space|how much open space|site coverage|covered area)\b/.test(text)) {
    return { reply: `Coverage is ${fmtPct(sim.massing.coveragePct)} (${fmtM2(sim.massing.footprintAreaM2)} of ${fmtM2(land.area)}), FAR ${fmtNum(sim.massing.far, 2)}, open space ${fmtPct(sim.massing.openSpacePct)}. Total building height ≈ ${fmtM(sim.massing.heightM)}.`, intent: 'advise', applied: false };
  }
  if (/\b(?:what|which) style\b|\bstyle (?:am i|is (?:my|the)) (?:house|home|design) using\b|\bwhat (?:roof|facade|theme)\b/.test(text)) {
    const stInfo = STYLES[design.style];
    return { reply: `${designName(st.state)} uses the ${stInfo?.label ?? design.style} style — ${stInfo?.description ?? ''} Roof: ${design.roof.type === 'gable' ? `gable, ${design.roof.pitch}° pitch, ${design.roof.overhang} m overhang` : 'flat'}, ${design.roof.solar ? 'with rooftop solar' : 'without solar'}. Finish quality: ${QUALITY_LABELS[design.quality] ?? design.quality}.`, intent: 'advise', applied: false, understood: [{ label: 'Style', value: stInfo?.label ?? design.style }], suggestions: ['Switch the style to Scandinavian', 'Change the roof to gable', 'Describe my design'] };
  }
  if (/\b(?:what|which) (?:template|model|type)\b|\bbuilding type\b/.test(text) && /\b(?:my|this|current|design|house|home)\b/.test(text)) {
    const t = TEMPLATES.find((x) => x.id === design.templateId);
    const bt = BUILDING_TYPES.find((b) => b.id === design.buildingType);
    return { reply: `${designName(st.state)} is a ${bt?.label ?? design.buildingType}${t ? ` based on the ${t.name} template` : ', built from scratch'}.`, intent: 'advise', applied: false };
  }
  return null;
}

function featureAnswer(st: StudioStore, text: string): CopilotResult | null {
  const feats = st.state.design.features;
  // existence
  if (/^(?:do i have|is there|have i got|does (?:my|the) (?:house|home|design|property) have|is my (?:house|home|design) (?:equipped|fitted) with)\b/.test(text)) {
    const lower = norm(text);
    if (/\bsolar\b/.test(lower)) {
      return { reply: st.state.design.roof.solar ? 'Yes — rooftop solar is installed.' : 'No — solar is not installed yet. Say “add solar panels” to add it.', intent: 'advise', applied: false, understood: [{ label: 'Solar', value: st.state.design.roof.solar ? 'Installed' : 'Not installed' }] };
    }
    const hit = findFeaturesByText(st, lower);
    if (!hit) return null;
    return { reply: hit.found ? `Yes — the ${FEATURE_LABEL(hit.type).toLowerCase()} is on your site plan (${fmtDim(hit.found.width)} × ${fmtDim(hit.found.height)} m).` : `No — there is no ${FEATURE_LABEL(hit.type).toLowerCase()} on the plan yet. Say “add a ${FEATURE_LABEL(hit.type).toLowerCase()}” to place one.`, intent: 'advise', applied: false, understood: [{ label: FEATURE_LABEL(hit.type), value: hit.found ? 'Yes' : 'No' }], suggestions: hit.found ? ['What should I improve first?'] : [`Add a ${FEATURE_LABEL(hit.type).toLowerCase()}`, `What if I add a ${FEATURE_LABEL(hit.type).toLowerCase()}?`] };
  }
  if (/\b(?:what|list|show)(?: are)? (?:my |the )?(?:site )?features\b|\bfeatures (?:do i have|are on|in my (?:design|plan|property))\b|\bwhat(?:'s| is) on (?:my |the )?(?:site|plot|land|property)\b|\blist (?:the )?(?:site )?features\b/.test(text)) {
    if (!feats.length) return { reply: 'There are no site features yet. Try “add a pool”, “add a garden”, “add a rainwater tank” or “add solar panels”.', intent: 'advise', applied: false };
    const solar = st.state.design.roof.solar ? ['Rooftop solar (roof)'] : [];
    const rows = [...feats.map((f) => `${FEATURE_LABEL(f.type)} (${fmtDim(f.width)}×${fmtDim(f.height)} m at x ${fmtDim(f.x)}, y ${fmtDim(f.y)})`), ...solar];
    return { reply: `Site features (${rows.length}):\n${rows.map((r) => `• ${r}`).join('\n')}`, intent: 'advise', applied: false, understood: [{ label: 'Features', value: String(rows.length) }], suggestions: ['Add a pool', 'Add a rainwater tank', 'Remove the garden'] };
  }
  return null;
}

function findFeaturesByText(st: StudioStore, text: string): { type: string; found: ReturnType<typeof st.state.design.features.find> } | null {
  // detect feature types mentioned in the query
  const order = ['pool', 'garden', 'patio', 'parking', 'driveway', 'trees', 'water_tank'];
  const synonyms: Record<string, RegExp> = {
    pool: /\b(?:pool|swimming pool)\b/,
    garden: /\b(?:garden|yard|backyard)\b/,
    patio: /\b(?:patio|deck|porch)\b/,
    parking: /\b(?:parking|car park)\b/,
    driveway: /\bdriveway\b/,
    trees: /\b(?:trees|tree grove|orchard|a tree)\b/,
    water_tank: /\b(?:water tank|rainwater tank|rain water tank|storage tank|rain barrel|water butt)\b/,
  };
  for (const type of order) {
    if (synonyms[type].test(text)) return { type, found: st.state.design.features.find((f) => f.type === type) };
  }
  return null;
}

function objectAnswer(st: StudioStore, text: string): CopilotResult | null {
  const { design, land } = st.state;
  const objs = design.objects;

  // where is my X?
  const where = text.match(/\bwhere (?:is|are|did i put|did you put)\s+(?:the\s+|my\s+|our\s+)?(.+?)[?.!]?$/);
  if (where) {
    const phrase = where[1].replace(/\b(?:placed|located)\b/g, '').trim();
    const keys = findAssetsInText(phrase);
    const named = objs.filter((o) => o.name && phrase && norm(o.name).includes(norm(phrase)));
    const matches = named.length ? named : keys.length ? objs.filter((o) => keys.includes(o.asset)) : [];
    if (matches.length) {
      const rows = matches.map((o) => {
        const f = o.floor !== null ? design.floors[o.floor] : null;
        const room = f ? roomUnderPoint(st, o.floor as number, o.x + o.width / 2, o.y + o.depth / 2) : null;
        return `${placedAssetLabel(o)} — ${o.floor === null ? `outdoors on the ${land.name} plot` : `${room?.name ?? 'the building'}, ${f?.name ?? `floor ${o.floor + 1}`}`} at x ${fmtDim(o.x)}, y ${fmtDim(o.y)} m (${fmtDim(o.width)}×${fmtDim(o.depth)} m, ${Math.round(o.rotation)}°)`;
      });
      return { reply: rows.length === 1 ? `${rows[0]}.` : `${matches.length} matching items:\n${rows.map((r) => `• ${r}`).join('\n')}`, intent: 'advise', applied: false, understood: [{ label: 'Found', value: String(matches.length) }], suggestions: ['Move it 1 m right', 'Recolour it teal', 'Rotate it 90 degrees'] };
    }
    if (keys.length) return { reply: `There is no ${ASSET_CATALOG[keys[0]].label.toLowerCase()} placed in the design yet. Say “add a ${ASSET_CATALOG[keys[0]].label.toLowerCase()}” to place one.`, intent: 'advise', applied: false };
  }

  // what furniture is in the X?
  const inRoom = text.match(/\b(?:what|which)(?:\s+furniture|\s+assets?|\s+objects?|\s+items?)? (?:is|are|do i have)?\s*(?:placed\s+)?(?:in|inside|on)\s+(?:the\s+|my\s+|our\s+)?(.+?)[?.!]?$/);
  if (inRoom && /\b(?:furniture|assets?|objects?|items?|placed|room|kitchen|bedroom|living|bathroom|office|study|dining|hall|balcony|garage|laundry)\b/.test(text)) {
    let phrase = inRoom[1].replace(/\b(?:right now|currently|room)\b/g, '').trim();
    const floorM = phrase.match(/\b(?:on|in) the (ground|first|second) floor\b|\b(ground|first|second) floor\b/);
    let floorFilter: number | undefined;
    if (floorM) {
      const fw = floorM[1] ?? floorM[2];
      floorFilter = fw === 'ground' ? 0 : fw === 'first' ? 1 : 2;
      phrase = phrase.replace(floorM[0], '').trim();
    }
    let hits = findRooms(st, phrase || (floorM ? 'room' : ''));
    if (floorFilter !== undefined) hits = hits.filter((x) => x.floorIdx === floorFilter);
    if (hits.length) {
      const h = hits[0];
      const inside = objs.filter((o) => {
        if (o.floor !== h.floorIdx) return false;
        const cx = o.x + o.width / 2;
        const cy = o.y + o.depth / 2;
        return cx >= h.room.x - 0.3 && cx <= h.room.x + h.room.width + 0.3 && cy >= h.room.y - 0.3 && cy <= h.room.y + h.room.height + 0.3;
      });
      if (!inside.length) return { reply: `${h.room.name} is empty right now. Say “furnish ${h.room.name}” and I will place a matching set of furniture.`, intent: 'advise', applied: false, suggestions: [`Furnish ${h.room.name}`, `Add a sofa to ${h.room.name}`] };
      return { reply: `${h.room.name} (${h.floor.name}) has ${inside.length} item${inside.length === 1 ? '' : 's'}: ${inside.map((o) => placedAssetLabel(o)).join(', ')}.`, intent: 'advise', applied: false, understood: [{ label: 'Items', value: String(inside.length) }, { label: 'Room', value: h.room.name }], suggestions: [`Add a plant to ${h.room.name}`, 'Make the sofa teal', 'Clear the room'] };
    }
  }

  // how many objects / assets placed
  if (/\bhow many (?:assets?|furniture|objects?|items?|things?)\b/.test(text) && /\b(?:placed|do i have|are (?:in|on|placed)|in (?:my|the)|right now|so far)\b/.test(text)) {
    const indoor = objs.filter((o) => o.floor !== null).length;
    const outdoor = objs.filter((o) => o.floor === null).length;
    return { reply: `You have placed ${objs.length} asset${objs.length === 1 ? '' : 's'}: ${indoor} indoor and ${outdoor} outdoor.${objs.length ? ` (${objs.slice(0, 10).map(placedAssetLabel).join(', ')}${objs.length > 10 ? '…' : ''})` : ''}`, intent: 'advise', applied: false, understood: [{ label: 'Placed', value: String(objs.length) }] };
  }

  // what assets exist in the catalog
  if (/\b(?:what|which|how many|list|show)(?: kinds? of| types? of)?\s+(?:assets?|furniture|objects?|decor|items?)\b|\b(?:asset|furniture) (?:catalog|catalogue|library|list)\b|\bwhat can i (?:place|add|furnish)\b/.test(text)) {
    const keys = Object.keys(ASSET_CATALOG);
    const byCat: Record<string, string[]> = {};
    for (const k of keys) {
      const a = ASSET_CATALOG[k];
      (byCat[a.category] ??= []).push(a.label);
    }
    const names: Record<string, string> = { living: 'Living & dining', bedroom: 'Bedroom', kitchen: 'Kitchen', bath: 'Bathroom', office: 'Office', decor: 'Decor & lighting', outdoor: 'Outdoor & garden' };
    const rows = Object.entries(byCat).map(([c, list]) => `• ${names[c] ?? c} (${list.length}): ${list.join(', ')}`);
    return { reply: `The built-in asset library has ${keys.length} procedural 3D assets:\n${rows.join('\n')}\nAsk me to add any of them, e.g. “add a fireplace to the living room” or “place a fire pit and two loungers outside”.`, intent: 'advise', applied: false, understood: [{ label: 'Asset catalog', value: `${keys.length} items` }], suggestions: ['Furnish the living room', 'Add a pool and patio set', 'How many rooms are in the catalog?'] };
  }
  return null;
}

function catalogAnswer(text: string): CopilotResult | null {
  if (/\bhow many (?:rooms?|room types?)\b.*\b(?:catalog|catalogue|available|can i (?:add|draw|choose)|do you have)\b|\b(?:room catalog|room types|what rooms can i (?:add|draw|create))\b/.test(text)) {
    const labels = Object.values(ROOM_CATALOG).map((r) => r.label);
    return { reply: `The room catalog has ${labels.length} room types: ${labels.join(', ')}. Say “add a home office” or pick one in Plan to place it.`, intent: 'advise', applied: false, understood: [{ label: 'Room catalog', value: `${labels.length} types` }], suggestions: ['Add a home office', 'Add a gym?', 'Draw rooms'] };
  }
  if (/\bhow many (?:features?|site features?)\b.*\b(?:catalog|catalogue|available|do you have|can i add)\b|\b(?:feature catalog|what features can i add)\b/.test(text)) {
    const labels = Object.values(FEATURE_CATALOG).map((f) => f.label);
    return { reply: `There are ${labels.length} site features you can add: ${labels.join(', ')} — plus rooftop solar on the roof. Try “add a pool”, “add a garden” or “add solar”.`, intent: 'advise', applied: false };
  }
  if (/\bhow many (?:styles?|themes?|templates?|designs?|house models?|models?)\b|\b(?:list|show) (?:the )?(?:styles|templates|house models?)\b|\bwhat (?:styles|templates|themes)\b/.test(text)) {
    const styleList = Object.entries(STYLES).map(([k, v]) => `${v.label} (${k})`);
    const tList = TEMPLATES.map((t) => `${t.name} (${t.bedrooms} bd, ${t.floors} fl)`);
    return { reply: `Styles (${styleList.length}): ${styleList.join(', ')}.\nTemplates (${tList.length}): ${tList.join(', ')}.\nSay “switch the style to Mediterranean” or open Homes to load a template.`, intent: 'advise', applied: false, suggestions: ['Switch the style to Mediterranean', 'Switch to Scandinavian', 'Describe my design'] };
  }
  if (/\bhow many (?:assets?|furniture pieces?|objects?)\b/.test(text) && !/\b(?:placed|in my|on the site|right now|do i have)\b/.test(text)) {
    return { reply: `The asset library contains ${Object.keys(ASSET_CATALOG).length} assets across living, bedroom, kitchen, bath, office, decor and outdoor categories. Ask “what assets do you have?” for the full list.`, intent: 'advise', applied: false };
  }
  if (/\bhow many (?:total )?(?:floors|storeys)\b.*\b(?:allowed|can i (?:build|add)|max|limit)\b/.test(text)) return null;
  return null;
}

function recommendationAnswer(st: StudioStore, text: string): CopilotResult | null {
  if (!/\b(?:what should i|what can i|how (?:can|do|should) i (?:improve|optimis|optimiz|make (?:it|this|my (?:house|home|design)) better|cut|reduce)|suggest(?:ions?)?(?: for)?(?: improvement| upgrade| changes?)?|improve (?:my|the)? ?(?:design|house|home|score)|any (?:advice|suggestions?|recommendations?)|next steps?|what(?:'s| is) missing|recommend(?:ations)?)\b/.test(text)) return null;
  if (/\b(?:energy|bills?|power)\b/.test(text)) {
    const sim = getSim(st);
    const rows: string[] = [];
    if (!st.state.design.roof.solar) rows.push('• Add rooftop solar — the largest single energy upgrade.');
    rows.push(`• Current energy score is ${sim.scores.energy}/100 with demand ${fmtKwh(sim.energy.annualDemandKwh)}/yr.`);
    rows.push('• Improve insulation, glazing and airtightness; use the premium finish quality for better envelope performance.');
    rows.push('• Add cross-ventilation and daylight so lighting and cooling loads drop.');
    return { reply: rows.join('\n'), intent: 'advise', applied: false, understood: [{ label: 'Focus', value: 'Energy' }], suggestions: ['Add solar panels', 'What if I add solar?', 'Set the quality to premium'] };
  }
  const sim = getSim(st);
  const { design } = st.state;
  const items: string[] = [];
  const failed = sim.zoning.checks.filter((c) => !c.pass);
  if (failed.length) items.push(`Fix zoning first: ${failed.map((f) => `${f.label} is ${fmtNum(f.actual, f.actual % 1 ? 2 : 0)}${f.unit === '%' ? '%' : ''} vs limit ${fmtNum(f.limit, f.limit % 1 ? 2 : 0)}${f.unit === '%' ? '%' : ''}`).join('; ')}.`);
  if (!design.roof.solar) items.push(`Install rooftop solar — about ${sim.solar.capacityKw.toFixed(1)} kW fits on the roof and could generate ${fmtKwh(sim.solar.potentialGenerationKwh)}/yr.`);
  if (!design.features.some((f) => f.type === 'water_tank')) items.push(`Add a rainwater tank — ${fmtNum(sim.water.harvestLitersYear, 0)} L/yr of rain falls on the roof.`);
  if (sim.scores.daylight < 75) items.push(`Improve daylight (score ${sim.scores.daylight}/100) — move deep rooms to exterior walls or enlarge windows.`);
  if (sim.scores.ventilation < 75) items.push(`Improve cross-ventilation (score ${sim.scores.ventilation}/100) — ${sim.ventilation.crossVentilatedRooms}/${sim.ventilation.totalHabitableRooms} habitable rooms currently have through-breezes.`);
  if (sim.scores.energy < 75 && design.roof.solar) items.push(`Energy score ${sim.scores.energy}/100 — try premium quality or a more compact footprint.`);
  if (sim.scores.comfort < 75) items.push(`Comfort score ${sim.scores.comfort}/100 — check room sizes, open space (${fmtPct(sim.massing.openSpacePct)}) and shading.`);
  if (!sim.cost.withinBudget) items.push(`You are ${fmtMoney(-sim.cost.deltaFromBudget, sim.cost.currency)} over budget — switch to economy/standard quality or reduce built-up area.`);
  if (design.objects.filter((o) => o.floor !== null).length === 0) items.push('The interior is empty — try “furnish the living room” or “furnish every room” to fill it with furniture.');
  if (!items.length) items.push('The design is already strong across zoning, energy, daylight, ventilation and budget — consider furnishing rooms and refining finishes.');
  const feasible = sim.scenarios.filter((s) => s.feasible).slice(0, 2);
  const sc = feasible.length ? `\n\nQuick what-if scenarios you can test:\n${feasible.map((s) => `• ${s.title} — “${s.title.toLowerCase().replace(/^add /, 'what if i add a ').replace(/\?$/, '')}?”`).join('\n')}` : '';
  return { reply: `Based on the live simulation (overall ${sim.scores.overall}/100):\n${items.map((i) => `• ${i}`).join('\n')}${sc}`, intent: 'advise', applied: false, understood: [{ label: 'Overall', value: `${sim.scores.overall}/100` }, { label: 'Budget', value: sim.cost.withinBudget ? 'Within budget' : 'Over budget' }], suggestions: design.roof.solar ? ['Add a rainwater tank', 'Furnish the living room', 'Show me the cost breakdown'] : ['Add solar panels', 'Add a rainwater tank', 'What if I add solar?'] };
}

function furnishTipsAnswer(st: StudioStore, raw: string): CopilotResult | null {
  const text = norm(raw);
  if (!/\b(?:how (?:should|do|would|can) i|what|which|any|suggest|ideas?|tips?|recommend\w*)(?: .*)?\bfurnish|decorate|style (?:my|the) (?:living|bedroom|kitchen|dining|room|study|office|bath(?:room)?|kids|hall|nursery)/.test(text)) return null;
  const phrase = text.replace(/^.*?\b(?:furnish|decorate|style)\b/, '').replace(/\b(?:the|my|our|a|an|room|how|should|i|do|what|is|best|way|to|for|ideas?|tips?|suggest|recommend\w*)\b/g, ' ').trim();
  let hits = phrase ? findRooms(st, phrase) : [];
  if (!hits.length) {
    const m = text.match(/\b(living|bedroom|kitchen|dining|study|office|bathroom|bath|kids|hall|laundry|garage|balcony)\b/);
    if (m) hits = findRooms(st, m[1]);
  }
  if (!hits.length) return { reply: ROOM_FURNISH_TIPS.default, intent: 'advise', applied: false };
  const pick = [...hits].sort((a, b) => (a.room.type === 'living' ? -1 : 0) - (b.room.type === 'living' ? -1 : 0))[0];
  const tip = ROOM_FURNISH_TIPS[pick.room.type] ?? ROOM_FURNISH_TIPS.default;
  return { reply: `${tip}\n\nSay “furnish ${pick.room.name}” and I will place the complete set automatically.`, intent: 'advise', applied: false, understood: [{ label: 'Room', value: pick.room.name }], suggestions: [`Furnish ${pick.room.name}`, `Add a plant to ${pick.room.name}`, `How big is ${pick.room.name}?`] };
}

function styleQuestion(_st: StudioStore, text: string): CopilotResult | null {
  // "tell me about the Mediterranean style" / "what is Scandinavian style"
  if (/\b(?:what is|what's|describe|tell me about|explain|about)\b.*\b(?:style|architecture|theme)\b/.test(text)) {
    const key = findStyle(text);
    if (key && STYLES[key]) {
      const s = STYLES[key];
      const others = Object.entries(STYLES).filter(([k]) => k !== key).map(([, v]) => v.label).join(', ');
      return { reply: `${s.label} style — ${s.description}\nRoof: ${s.roof === 'gable' ? 'pitched gable' : 'flat'} · palette: walls ${s.palette.wall}, accent ${s.palette.wallAccent}, roof ${s.palette.roof}.\nOther styles: ${others}. Say “switch the style to ${s.label}” to apply it without changing your layout.`, intent: 'advise', applied: false, understood: [{ label: 'Style', value: s.label }], suggestions: [`Switch the style to ${s.label}`, 'Switch to Scandinavian', 'Describe my design'] };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Main question router
// ---------------------------------------------------------------------------
function answerQuestionInternal(st: StudioStore, raw: string): CopilotResult | null {
  const text = norm(raw).replace(/[?!]+$/g, '').trim();
  if (!text) return null;

  // what-if questions must reach the backend scenario engine
  if (/\bwhat if\b|\bwhat happens if\b|\bshould i add\b|\bwould it (?:help|be worth)\b/.test(text)) return null;

  // knowledge base first for definition / standard / guide / compare questions
  const knowledge = knowledgeAnswer(st, raw);
  if (knowledge) return knowledge;

  const specific =
    recommendationAnswer(st, text) ??
    furnishTipsAnswer(st, raw) ??
    styleQuestion(st, text) ??
    catalogAnswer(text) ??
    roomQuestion(st, text) ??
    buildingQuestion(st, text) ??
    featureAnswer(st, text) ??
    objectAnswer(st, text) ??
    zoningAnswer(st, text) ??
    solarAnswer(st, text) ??
    waterAnswer(st, text) ??
    soilAnswer(st, text) ??
    energyAnswer(st, text) ??
    daylightVentAnswer(st, text) ??
    scoreAnswer(st, text) ??
    costAnswer(st, text);
  if (specific) return specific;

  // general "describe my design / summary / how is my house / what's my current design"
  if (
    /\b(?:describe|summary|summarise|summarize|overview|tell me about|review|assess|evaluate|rate|how is|how's|what do you think of)\b/.test(text) &&
    /\b(?:my|the|this|current)?\s*(?:design|house|home|plan|project|property|build|villa|place)\b/.test(text)
  ) {
    return describeDesign(st);
  }
  if (/^(?:summary|status|overview|describe|report|my design|show summary|show overview)$/.test(text)) return describeDesign(st);

  // final gentle catch for score-like and budget-like questions
  if (/\b(?:score|rating)\b/.test(text) && /\b(?:overall|myscore|design|house|home|my)\b/.test(text)) {
    const sim = getSim(st);
    return { reply: `Overall design score: ${sim.scores.overall}/100.\n• Energy ${sim.scores.energy} · Comfort ${sim.scores.comfort} · Structure ${sim.scores.structure}\n• Zoning ${sim.scores.zoning} · Sustainability ${sim.scores.sustainability}\n• Daylight ${sim.scores.daylight} · Ventilation ${sim.scores.ventilation}\nAsk about any category, e.g. “what is my energy score?”, or say “what should I improve first?”.`, intent: 'advise', applied: false, understood: [{ label: 'Overall score', value: `${sim.scores.overall}/100` }], suggestions: ['What should I improve first?', 'What is my energy score?', 'Describe my design'] };
  }
  if (/\b(?:how much (?:will|does|would) (?:it|this|my (?:house|home|design)) cost|total cost|construction cost|cost breakdown|cost estimate|what(?:'s| is) the cost|break down (?:my )?cost)\b/.test(text)) {
    return costAnswer(st, `${text} cost`);
  }
  if (/\b(?:overall|design) (?:score|rating|performance)\b|\bhow good is (?:my|the) (?:design|house|home)\b/.test(text)) {
    const sim = getSim(st);
    return { reply: `Overall design score: ${sim.scores.overall}/100 — energy ${sim.scores.energy}, comfort ${sim.scores.comfort}, structure ${sim.scores.structure}, zoning ${sim.scores.zoning}, sustainability ${sim.scores.sustainability}, daylight ${sim.scores.daylight}, ventilation ${sim.scores.ventilation}.`, intent: 'advise', applied: false, understood: [{ label: 'Overall score', value: `${sim.scores.overall}/100` }], suggestions: ['What should I improve first?', 'What is my energy score?', 'Am I within zoning?'] };
  }
  return null;
}

// Re-exported for the command engine.
export { answerQuestionInternal as answerQuestion, describeDesign };

