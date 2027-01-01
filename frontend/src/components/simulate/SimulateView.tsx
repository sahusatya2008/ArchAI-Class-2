// Simulation mode: live 3D scene on top, full engineering report below.

import { useMemo } from 'react';
import type { ReactNode } from 'react';
import type { Simulation } from '../../types';
import { useStudio } from '../../store/studio';
import { SIDE_LABELS } from '../../data/catalog';
import {
  clamp,
  fmtCompactMoney,
  fmtHours,
  fmtKwh,
  fmtM,
  fmtM2,
  fmtMoney,
  fmtNum,
  fmtPct,
} from '../../lib/format';
import { Icon } from '../../ui/Icon';
import { Scene3D } from '../viewer/Scene3D';

function scoreColor(v: number): string {
  if (v >= 75) return '#4fd18b';
  if (v >= 55) return '#f6a94a';
  return '#ef6f6c';
}

function Ring({ value, size = 78, stroke = 7 }: { value: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = clamp(value, 0, 100);
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={scoreColor(pct)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset .5s ease' }}
        />
      </svg>
      <span className="ring-text" style={{ fontSize: size * 0.27, color: scoreColor(pct) }}>
        {Math.round(pct)}
      </span>
    </div>
  );
}

function Bar({ label, value, max = 100, text, tone = '' }: { label: string; value: number; max?: number; text: string; tone?: string }) {
  const pct = max > 0 ? clamp((value / max) * 100, 0, 100) : 0;
  return (
    <div className="bar-row">
      <span className="bl" title={label}>
        {label}
      </span>
      <div className="bar-track">
        <div className={`bar-fill ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="bv">{text}</span>
    </div>
  );
}

function Stat({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function Card({ icon, title, right, children }: { icon: string; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="sim-card">
      <div className="sim-card-head">
        <div className="sim-card-title">
          <Icon name={icon} size={14} />
          {title}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function Report({ sim }: { sim: Simulation }) {
  const engineOnline = useStudio((s) => s.engineOnline);
  const simLoading = useStudio((s) => s.simLoading);
  const scenarioBusy = useStudio((s) => s.scenarioBusy);
  const applyScenario = useStudio((s) => s.applyScenario);
  const runSimulation = useStudio((s) => s.runSimulation);

  const sc = sim.scores;
  const solar = sim.solar;
  const energy = sim.energy;
  const soil = sim.soil;
  const water = sim.water;
  const cost = sim.cost;
  const mass = sim.massing;

  const maxMonthly = useMemo(() => Math.max(1, ...solar.monthly.map((m) => m.kwh)), [solar.monthly]);
  const roofRooms = useMemo(() => sim.daylight.rooms.slice(0, 8), [sim.daylight.rooms]);
  const maxBreak = useMemo(() => Math.max(1, ...cost.breakdown.map((b) => b.amount)), [cost.breakdown]);
  const feasible = sim.scenarios.filter((s) => s.feasible).length;
  const currency = cost.currency || 'USD';

  return (
    <div className="sim-report">
      <div className="sim-report-head">
        <div className="sim-report-title">
          <Icon name="activity" size={17} />
          Simulation report
          <span className={`badge ${engineOnline ? 'badge-ok' : 'badge-warn'}`}>{engineOnline ? 'Local engine' : 'Offline estimate'}</span>
          {simLoading && (
            <span className="badge badge-info">
              <Icon name="loader" size={11} className="spin" /> Updating
            </span>
          )}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => void runSimulation()} disabled={simLoading}>
          <Icon name="refresh" size={13} className={simLoading ? 'spin' : ''} />
          Re-run simulation
        </button>
      </div>

      <div className="score-row">
        <div className="score-card">
          <Ring value={sc.overall} />
          <div className="grow">
            <div className="sc-label">Overall</div>
            <div className="sc-val">{Math.round(sc.overall)}<span className="sc-sub"> / 100</span></div>
            <div className="sc-sub">{sc.overall >= 75 ? 'Excellent' : sc.overall >= 55 ? 'Solid' : 'Needs work'}</div>
          </div>
        </div>
        {(
          [
            ['Energy', sc.energy],
            ['Comfort', sc.comfort],
            ['Structure', sc.structure],
            ['Zoning', sc.zoning],
            ['Daylight', sc.daylight],
          ] as [string, number][]
        ).map(([label, value]) => (
          <div key={label} className="score-card">
            <Ring value={value} size={44} stroke={5} />
            <div className="grow">
              <div className="sc-label">{label}</div>
              <div className="sc-val" style={{ color: scoreColor(value) }}>
                {Math.round(value)}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="sim-columns">
        {/* Solar & PV */}
        <Card
          icon="sun"
          title="Solar & PV"
          right={<span className={`badge ${solar.installed ? 'badge-ok' : 'badge-warn'}`}>{solar.installed ? 'PV installed' : 'No PV array'}</span>}
        >
          <div className="stat-grid" style={{ marginBottom: 10 }}>
            <Stat label="Peak sun" value={fmtNum(solar.peakSunHours, 1)} unit="h/day" sub={`${fmtNum(solar.annualKwhPerM2, 0)} kWh/m²/yr`} />
            <Stat label="Array capacity" value={fmtNum(solar.capacityKw, 1)} unit="kW" sub={`${fmtM2(solar.usableRoofM2)} usable roof`} />
            <Stat label="Generation" value={fmtKwh(solar.annualGenerationKwh)} sub={solar.installed ? `Solar offset ${fmtPct(solar.offsetPct)}` : `Potential ${fmtKwh(solar.potentialGenerationKwh)}`} />
            <Stat
              label="Payback"
              value={solar.paybackYears != null ? fmtNum(solar.paybackYears, 1) : '—'}
              unit={solar.paybackYears != null ? 'yrs' : undefined}
              sub={`System ${fmtCompactMoney(solar.systemCost, currency)}`}
            />
          </div>
          <div className="chart">
            {solar.monthly.map((m) => (
              <div key={m.month} className="chart-col" title={`${m.month}: ${fmtKwh(m.kwh)}`}>
                <div className="chart-bar" style={{ height: `${Math.max(2, (m.kwh / maxMonthly) * 100)}%` }} />
                <span className="chart-x">{m.month.slice(0, 1)}</span>
              </div>
            ))}
          </div>
          <div className="divider" />
          {(['north', 'east', 'south', 'west'] as const).map((side) => (
            <Bar key={side} label={`${SIDE_LABELS[side] ?? side} facade`} value={solar.facadeExposurePct?.[side] ?? 0} text={fmtPct(solar.facadeExposurePct?.[side] ?? 0)} tone="cyan" />
          ))}
          <div className="kv">
            <span className="k">Sunniest facade · sunrise / sunset</span>
            <span className="v">
              {solar.sunniestFacade} · {fmtHours(solar.sunrise)}–{fmtHours(solar.sunset)}
            </span>
          </div>
        </Card>

        {/* Energy */}
        <Card icon="zap" title="Energy balance" right={<span className="badge badge-info">Annual</span>}>
          <div className="stat-grid" style={{ marginBottom: 10 }}>
            <Stat label="Demand" value={fmtKwh(energy.annualDemandKwh)} />
            <Stat label="Generation" value={fmtKwh(energy.annualGenerationKwh)} />
            <Stat label="Net" value={fmtKwh(energy.netKwh)} sub={energy.netKwh <= 0 ? 'Net producer' : 'Grid draw'} />
            <Stat label="CO₂ offset" value={fmtNum(energy.co2OffsetTons, 1)} unit="t/yr" sub={`Saves ${fmtCompactMoney(energy.savingsPerYear, currency)}/yr`} />
          </div>
          <Bar label="Renewable share" value={energy.annualDemandKwh > 0 ? Math.min(100, (energy.annualGenerationKwh / energy.annualDemandKwh) * 100) : 0} text={fmtPct(energy.annualDemandKwh > 0 ? Math.min(100, (energy.annualGenerationKwh / energy.annualDemandKwh) * 100) : 0)} tone="green" />
          <Bar label="Sustainability" value={sc.sustainability} text={`${Math.round(sc.sustainability)} / 100`} tone="green" />
          <Bar label="Comfort" value={sc.comfort} text={`${Math.round(sc.comfort)} / 100`} />
          <div className="callout" style={{ marginTop: 8 }}>
            <Icon name="lightbulb" size={14} />
            <span>
              {solar.installed
                ? `Your PV array offsets ${fmtPct(solar.offsetPct)} of annual demand — about ${fmtCompactMoney(energy.savingsPerYear, currency)} in yearly savings.`
                : `The roof could host ${fmtNum(solar.capacityKw, 1)} kW and generate ${fmtKwh(solar.potentialGenerationKwh)} per year. Apply “Add solar array” to realise it.`}
            </span>
          </div>
        </Card>

        {/* Daylight */}
        <Card icon="cloudSun" title="Daylight" right={<span className="badge badge-info">{fmtNum(sc.daylight)} / 100</span>}>
          {roofRooms.map((r) => (
            <Bar key={`${r.floor}-${r.id}`} label={`${r.name}${r.floor > 0 ? ` · L${r.floor}` : ''}`} value={r.score} text={`${Math.round(r.score)}`} />
          ))}
          {sim.daylight.rooms.length > roofRooms.length && (
            <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
              +{sim.daylight.rooms.length - roofRooms.length} more rooms assessed
            </div>
          )}
          {roofRooms.length === 0 && <div className="empty">Add rooms to assess daylight.</div>}
        </Card>

        {/* Ventilation */}
        <Card icon="wind" title="Ventilation" right={<span className="badge badge-info">{fmtNum(sc.ventilation)} / 100</span>}>
          <div className="stat-grid" style={{ marginBottom: 10 }}>
            <Stat label="Cross-ventilated" value={`${sim.ventilation.crossVentilatedRooms}`} unit={`/ ${sim.ventilation.totalHabitableRooms} rooms`} />
            <Stat label="Ventilation score" value={fmtNum(sim.ventilation.score)} unit="/ 100" />
          </div>
          <Bar label="Cross-ventilation" value={sim.ventilation.totalHabitableRooms > 0 ? (sim.ventilation.crossVentilatedRooms / sim.ventilation.totalHabitableRooms) * 100 : 0} text={fmtPct(sim.ventilation.totalHabitableRooms > 0 ? (sim.ventilation.crossVentilatedRooms / sim.ventilation.totalHabitableRooms) * 100 : 0)} tone="cyan" />
          {sim.ventilation.notes.map((n, i) => (
            <div key={i} className="kv">
              <span className="k" style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                <span style={{ flexShrink: 0, marginTop: 2, display: 'inline-flex' }}>
                  <Icon name="info" size={12} />
                </span>
                {n}
              </span>
            </div>
          ))}
        </Card>

        {/* Soil & foundation */}
        <Card
          icon="shovel"
          title="Soil & foundation"
          right={<span className={`badge ${soil.ok ? 'badge-ok' : 'badge-bad'}`}>{soil.ok ? 'Safe' : 'Check needed'}</span>}
        >
          <div className="stat-grid" style={{ marginBottom: 10 }}>
            <Stat label={soil.label} value={fmtNum(soil.bearingCapacityKpa)} unit="kPa" sub="Allowable bearing" />
            <Stat label="Applied pressure" value={fmtNum(soil.pressureKpa)} unit="kPa" sub={`${fmtPct(soil.utilizationPct)} utilised`} />
            <Stat label="Safety factor" value={fmtNum(soil.safetyFactor, 2)} sub={`Total load ${fmtNum(soil.totalLoadKn)} kN`} />
            <Stat label="Settlement" value={fmtNum(soil.settlementMm, 1)} unit="mm" sub={`${soil.drainage} drainage`} />
          </div>
          <Bar label="Bearing utilisation" value={soil.utilizationPct} text={fmtPct(soil.utilizationPct)} tone={soil.utilizationPct > 90 ? 'red' : soil.utilizationPct > 70 ? '' : 'green'} />
          <div className="kv">
            <span className="k">Recommended foundation</span>
            <span className="v">{soil.foundation.label}</span>
          </div>
          <div className="kv">
            <span className="k">Depth / width</span>
            <span className="v">
              {fmtM(soil.foundation.depthM)} × {fmtM(soil.foundation.widthM)}
            </span>
          </div>
          <div className="kv">
            <span className="k">Frost risk</span>
            <span className="v">{soil.frostRisk}</span>
          </div>
          {[...soil.foundation.notes, ...soil.notes].slice(0, 4).map((n, i) => (
            <div key={i} className="callout" style={{ marginTop: 6 }}>
              <Icon name="info" size={13} />
              <span>{n}</span>
            </div>
          ))}
        </Card>

        {/* Water */}
        <Card icon="droplets" title="Rainwater harvesting" right={<span className={`badge ${water.tankInstalled ? 'badge-ok' : 'badge-info'}`}>{water.tankInstalled ? 'Tank installed' : 'No tank'}</span>}>
          <div className="stat-grid" style={{ marginBottom: 10 }}>
            <Stat label="Annual rainfall" value={fmtNum(water.annualRainfallMm)} unit="mm" />
            <Stat label="Roof catchment" value={fmtM2(water.roofCatchmentM2)} />
            <Stat label="Harvestable" value={fmtNum(water.harvestLitersYear)} unit="L/yr" />
            <Stat label="Recommended tank" value={fmtNum(water.recommendedTankLiters)} unit="L" sub={`Saves ${fmtCompactMoney(water.annualSavings, currency)}/yr`} />
          </div>
          <Bar label="Tank capacity vs. need" value={water.tankInstalled ? 100 : 0} text={water.tankInstalled ? 'Installed' : 'Not yet'} tone="cyan" />
          <div className="callout" style={{ marginTop: 8 }}>
            <Icon name="leaf" size={14} />
            <span>
              {water.tankInstalled
                ? `Your tank captures about ${fmtNum(water.harvestLitersYear)} L of rain per year for irrigation and non-potable use.`
                : `A ${fmtNum(water.recommendedTankLiters)} L tank could harvest ${fmtNum(water.harvestLitersYear)} L per year.`}
            </span>
          </div>
        </Card>

        {/* Zoning */}
        <Card icon="shieldCheck" title="Zoning & planning checks" right={<span className={`badge ${sim.zoning.allPass ? 'badge-ok' : 'badge-bad'}`}>{sim.zoning.passed}/{sim.zoning.total} passed</span>}>
          {sim.zoning.checks.map((c) => (
            <div key={c.id} className="zone-check">
              <span className="row" style={{ gap: 6 }}>
                <span style={{ color: c.pass ? '#4fd18b' : '#ef6f6c', display: 'inline-flex' }}>
                  <Icon name={c.pass ? 'check' : 'xCircle'} size={13} />
                </span>
                {c.label}
              </span>
              <span className="row" style={{ gap: 8 }}>
                <span className="zone-vals">
                  {fmtNum(c.actual, 1)} / {fmtNum(c.limit, 1)} {c.unit}
                </span>
                <span className={`badge ${c.pass ? 'badge-ok' : 'badge-bad'}`}>{c.pass ? 'Pass' : 'Fail'}</span>
              </span>
            </div>
          ))}
        </Card>

        {/* Cost */}
        <Card icon="dollar" title="Cost estimate" right={<span className={`badge ${cost.withinBudget ? 'badge-ok' : 'badge-warn'}`}>{cost.withinBudget ? 'Within budget' : 'Over budget'}</span>}>
          <div className="stat-grid" style={{ marginBottom: 10 }}>
            <Stat label="Total estimate" value={fmtCompactMoney(cost.total, currency)} sub={fmtMoney(cost.total, currency)} />
            <Stat label="Rate" value={fmtNum(cost.perM2, 0)} unit={`${currency}/m²`} sub={`${fmtM2(cost.builtAreaM2)} built`} />
            <Stat label="Budget" value={fmtCompactMoney(cost.budget, currency)} sub={cost.deltaFromBudget >= 0 ? `${fmtCompactMoney(cost.deltaFromBudget, currency)} headroom` : `${fmtCompactMoney(-cost.deltaFromBudget, currency)} over`} />
            <Stat label="Features / PV" value={fmtCompactMoney(cost.featuresCost + cost.solarCost, currency)} sub={`Soft costs ${fmtCompactMoney(cost.softCost, currency)}`} />
          </div>
          {cost.breakdown.map((b) => (
            <Bar key={b.label} label={b.label} value={b.amount} max={maxBreak} text={`${fmtPct(b.pct)}`} />
          ))}
          <div className="divider" />
          {cost.materials.map((m) => (
            <div key={m.name} className="material-row">
              <span>{m.name}</span>
              <span className="mq">
                {fmtNum(m.qty, 1)} {m.unit}
              </span>
              <span className="mono">{fmtCompactMoney(m.cost, currency)}</span>
            </div>
          ))}
        </Card>

        {/* Massing */}
        <Card icon="building" title="Massing & envelope" right={<span className="badge badge-info">{mass.floors} floor{mass.floors === 1 ? '' : 's'}</span>}>
          <div className="stat-grid" style={{ marginBottom: 10 }}>
            <Stat label="Height" value={fmtM(mass.heightM)} />
            <Stat label="Built area" value={fmtM2(mass.builtAreaM2)} />
            <Stat label="Coverage" value={fmtPct(mass.coveragePct)} sub={`Footprint ${fmtM2(mass.footprintAreaM2)}`} />
            <Stat label="FAR" value={fmtNum(mass.far, 2)} sub={`Open space ${fmtPct(mass.openSpacePct)}`} />
          </div>
          <Bar label="Site coverage" value={mass.coveragePct} text={fmtPct(mass.coveragePct)} />
          <Bar label="Open space" value={mass.openSpacePct} text={fmtPct(mass.openSpacePct)} tone="green" />
          <Bar label="Floor area ratio" value={Math.min(100, mass.far * 100)} text={fmtNum(mass.far, 2)} tone="violet" />
        </Card>

        {/* Scenarios */}
        <Card icon="sparkles" title="What-if scenarios" right={<span className="badge badge-info">{feasible} feasible</span>}>
          {sim.scenarios.length === 0 && <div className="empty">No further scenarios for this design.</div>}
          {sim.scenarios.map((s) => (
            <div key={s.id} className="row-between" style={{ padding: '7px 0', borderBottom: '1px dashed rgba(148,163,184,0.12)' }}>
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: 12 }}>{s.title}</div>
                <div className="scenario-tagline">{s.feasible ? s.tagline : s.reason ?? 'Not feasible with the current limits.'}</div>
              </div>
              {s.feasible ? (
                <button className="btn btn-ghost btn-sm" disabled={scenarioBusy !== null} onClick={() => void applyScenario(s.action)}>
                  <Icon name={scenarioBusy === s.action ? 'loader' : 'plus'} size={12} className={scenarioBusy === s.action ? 'spin' : ''} />
                  Apply
                </button>
              ) : (
                <span className="badge badge-warn">Blocked</span>
              )}
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}

export function SimulateView() {
  const simulation = useStudio((s) => s.simulation);
  return (
    <div className="sim-wrap">
      <div className="sim-scene">
        <Scene3D compact />
      </div>
      {simulation ? (
        <Report sim={simulation} />
      ) : (
        <div className="sim-report">
          <div className="empty">Run a simulation to see the report.</div>
        </div>
      )}
    </div>
  );
}
