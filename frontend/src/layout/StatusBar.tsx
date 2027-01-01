import { useStudio } from '../store/studio';
import { Icon } from '../ui/Icon';
import { assetLabel } from '../data/assets';
import { fmtM, fmtM2, fmtMoney } from '../lib/format';

export default function StatusBar() {
  const state = useStudio((s) => s.state);
  const simulation = useStudio((s) => s.simulation);
  const lastMessage = useStudio((s) => s.lastMessage);
  const simLoading = useStudio((s) => s.simLoading);
  const engineOnline = useStudio((s) => s.engineOnline);
  const activeFloor = useStudio((s) => s.activeFloor);
  const mode = useStudio((s) => s.mode);
  const selection = useStudio((s) => s.selection);
  const ui = useStudio((s) => s.ui);
  const properties = useStudio((s) => s.properties);
  const activePropertyId = useStudio((s) => s.activePropertyId);

  const { land, design } = state;
  const fp = design.footprint;
  const floor = design.floors[activeFloor];
  const activeProperty = properties.find((p) => p.id === activePropertyId) ?? null;
  const interiorRoom =
    design.floors[activeFloor]?.rooms.find((r) => r.id === ui.interiorRoomId) ??
    (ui.interiorView === '3d' ? design.floors[activeFloor]?.rooms[0] : undefined);

  let selectionLabel: string | null = null;
  if (selection) {
    if (selection.kind === 'room') selectionLabel = 'Room selected';
    else if (selection.kind === 'feature') selectionLabel = 'Feature selected';
    else if (selection.kind === 'building') selectionLabel = 'House selected';
    else if (selection.kind === 'object') {
      const obj = design.objects.find((o) => o.id === selection.id);
      selectionLabel = obj ? obj.name || assetLabel(obj.asset) : 'Object selected';
    } else if (selection.kind === 'vertex') selectionLabel = `Vertex ${selection.index + 1}`;
  }

  return (
    <footer className="statusbar">
      <span className="status-item">
        <Icon name="land" size={12} />
        <b>{land.width.toFixed(1)} × {land.height.toFixed(1)} m</b>
        <span>· {fmtM2(land.area)}</span>
      </span>
      <span className="status-item">
        <Icon name="home" size={12} />
        <b>{design.name}</b>
        <span>· {design.floors.length} floor{design.floors.length > 1 ? 's' : ''}</span>
      </span>
      {mode === 'plan' && floor && (
        <span className="status-item">
          <Icon name="layers" size={12} />
          <span>{floor.name} · {floor.rooms.length} rooms</span>
        </span>
      )}
      {mode === 'homes' && (
        <span className="status-item">
          <Icon name="home" size={12} />
          <span>
            My Homes · {properties.length} saved
            {activeProperty ? ` · ${activeProperty.name}` : ''}
          </span>
        </span>
      )}
      {mode === 'interior' && (
        <span className="status-item">
          <Icon name={ui.interiorView === 'map' ? 'map' : ui.interior3dMode === 'walk' ? 'drive' : 'sofa'} size={12} />
          <span>
            {ui.interiorView === 'map'
              ? 'Interior map'
              : ui.interior3dMode === 'walk'
                ? `Walkthrough · ${ui.avatar === 'boy' ? 'Boy' : 'Girl'}`
                : 'Interior 3D · Whole-floor overview'}
            {interiorRoom ? ` · ${interiorRoom.name}` : ''}
          </span>
        </span>
      )}
      {selectionLabel && (
        <span className="status-item">
          <Icon name="crosshair" size={12} />
          <span>{selectionLabel}</span>
        </span>
      )}
      <span className="status-spacer" />
      {lastMessage && <span className="status-message" title={lastMessage}>{lastMessage}</span>}
      {simulation && (
        <span className="status-item">
          <Icon name="gauge" size={12} />
          <b>{simulation.scores.overall.toFixed(0)}/100</b>
          <span>· {fmtMoney(simulation.cost.total, simulation.cost.currency)}</span>
          {simLoading && <Icon name="loader" size={11} className="spin" />}
        </span>
      )}
      <span className="status-item" title={engineOnline ? 'Local engine connected' : 'Local engine offline'}>
        <Icon name="cpu" size={12} />
        <b>{engineOnline ? 'Local engine' : 'Offline estimate'}</b>
      </span>
      <span className="status-item faint" title="Current footprint">
        FP {fmtM(fp.width)} × {fmtM(fp.height)}
      </span>
    </footer>
  );
}
