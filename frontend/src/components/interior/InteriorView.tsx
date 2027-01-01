// Interior workspace shell: switches between the property/interior map view
// and the whole-floor Interior 3D view (overview + walkthrough), with floor
// tabs and a quick way back to the exterior 3D studio.

import { useStudio } from '../../store/studio';
import { Icon } from '../../ui/Icon';
import PlanCanvas from '../plan/PlanCanvas';
import Interior3D from './Interior3D';

export default function InteriorView() {
  const state = useStudio((s) => s.state);
  const activeFloor = useStudio((s) => s.activeFloor);
  const ui = useStudio((s) => s.ui);
  const setMode = useStudio((s) => s.setMode);
  const setActiveFloor = useStudio((s) => s.setActiveFloor);
  const setInteriorView = useStudio((s) => s.setInteriorView);

  const { design } = state;
  const floors = design.floors;
  const roomCount = floors.reduce((n, f) => n + f.rooms.length, 0);

  return (
    <div className="interior-view">
      <div className="interior-bar">
        <div className="interior-bar-left">
          <button
            className="btn btn-sm btn-ghost interior-exterior-btn"
            onClick={() => setMode('studio')}
            title="Return to the exterior 3D studio"
          >
            <Icon name="arrowLeft" size={14} /> Exterior
          </button>
          <span className="interior-house">
            <span className="interior-house-icon">
              <Icon name="building" size={15} />
            </span>
            <span className="interior-house-text">
              <span className="interior-house-name">{design.name}</span>
              <span className="interior-house-sub">
                {roomCount} room{roomCount === 1 ? '' : 's'} · {floors.length} floor{floors.length === 1 ? '' : 's'}
              </span>
            </span>
          </span>
        </div>

        <div className="interior-bar-center">
          <div className="segmented interior-view-toggle" role="tablist" aria-label="Interior view">
            <button
              className={`seg-btn ${ui.interiorView === 'map' ? 'active amber' : ''}`}
              onClick={() => setInteriorView('map')}
              title="Property & floor plan map — draw and edit rooms"
              data-interior-view="map"
            >
              <Icon name="map" size={14} /> Interior map
            </button>
            <button
              className={`seg-btn ${ui.interiorView === '3d' ? 'active amber' : ''}`}
              onClick={() => setInteriorView('3d')}
              title="Whole-floor 3D overview and avatar walkthrough"
              data-interior-view="3d"
            >
              <Icon name="sofa" size={14} /> Interior 3D
            </button>
          </div>
        </div>

        <div className="interior-bar-right">
          <div className="interior-floor-tabs">
            {floors.map((f) => (
              <button
                key={f.level}
                className={`floor-tab compact ${f.level === activeFloor ? 'active' : ''}`}
                onClick={() => setActiveFloor(f.level)}
              >
                <span className="floor-idx">{f.level === 0 ? 'G' : f.level}</span>
                {f.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="interior-content">
        {ui.interiorView === 'map' ? <PlanCanvas context="interior" /> : <Interior3D />}
      </div>
    </div>
  );
}
