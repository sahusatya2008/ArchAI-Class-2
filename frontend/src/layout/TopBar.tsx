import { useRef } from 'react';
import type { Mode } from '../types';
import { useStudio } from '../store/studio';
import { Icon } from '../ui/Icon';
import { downloadJson, isStudioData, readJsonFile } from '../lib/storage';

const MODES: { id: Mode; label: string; icon: string; long?: boolean }[] = [
  { id: 'homes', label: 'Homes', icon: 'home' },
  { id: 'land', label: 'Land', icon: 'map' },
  { id: 'plan', label: 'Plan', icon: 'drafting' },
  { id: 'studio', label: '3D Studio', icon: 'box' },
  { id: 'interior', label: 'Interior', icon: 'sofa' },
  { id: 'simulate', label: 'Simulate', icon: 'gauge' },
  { id: 'ai', label: 'ArchAI', icon: 'sparkles' },
];

export default function TopBar() {
  const mode = useStudio((s) => s.mode);
  const setMode = useStudio((s) => s.setMode);
  const undo = useStudio((s) => s.undo);
  const redo = useStudio((s) => s.redo);
  const past = useStudio((s) => s.past);
  const future = useStudio((s) => s.future);
  const state = useStudio((s) => s.state);
  const engineOnline = useStudio((s) => s.engineOnline);
  const toast = useStudio((s) => s.toast);
  const importState = useStudio((s) => s.importState);
  const resetShowcase = useStudio((s) => s.resetShowcase);
  const planBusy = useStudio((s) => s.planBusy);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleExport = () => {
    const safeName = (state.design.name || 'archai-design').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadJson(state, `${safeName}.archai.json`);
    toast('Design exported as JSON.', 'info');
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = await readJsonFile<unknown>(file);
      if (!isStudioData(data)) {
        toast('That file is not an ArchAI design.', 'error');
        return;
      }
      importState(data);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    }
  };

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">
          <Icon name="compass" size={20} strokeWidth={2.4} />
        </div>
        <div>
          <div className="brand-name">
            Arch<span>AI</span> Studio
          </div>
          <div className="brand-sub">Local architectural engine</div>
        </div>
      </div>

      <nav className="mode-nav" aria-label="Studio modes">
        {MODES.map((m) => (
          <button
            key={m.id}
            className={`mode-btn ${mode === m.id ? 'active' : ''} ${m.id === 'ai' ? 'ai-active' : ''}`}
            onClick={() => setMode(m.id)}
            title={m.label}
          >
            <Icon name={m.icon} size={15} />
            <span className="mode-text">{m.label}</span>
            {m.id === 'ai' && <span className="mode-badge">LOCAL</span>}
          </button>
        ))}
      </nav>

      <div className="topbar-actions">
        <div className={`engine-pill ${engineOnline ? '' : 'offline'}`} title={engineOnline ? 'Local engine connected' : 'Local engine offline'}>
          <span className="engine-dot" />
          <span>{engineOnline ? 'Engine online' : 'Offline'}</span>
        </div>
        <button className="icon-btn" onClick={undo} disabled={past.length === 0} title="Undo (Ctrl/⌘ Z)">
          <Icon name="undo" size={16} />
        </button>
        <button className="icon-btn" onClick={redo} disabled={future.length === 0} title="Redo (Ctrl/⌘ Shift Z)">
          <Icon name="redo" size={16} />
        </button>
        <button
          className="icon-btn"
          onClick={() => void resetShowcase()}
          disabled={planBusy}
          title="Reset to the showcase villa"
        >
          <Icon name={planBusy ? 'loader' : 'refresh'} size={16} className={planBusy ? 'spin' : ''} />
        </button>
        <button className="icon-btn" onClick={() => fileRef.current?.click()} title="Import design JSON">
          <Icon name="upload" size={16} />
        </button>
        <button className="icon-btn" onClick={handleExport} title="Export design JSON">
          <Icon name="download" size={16} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            void handleImportFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
    </header>
  );
}
