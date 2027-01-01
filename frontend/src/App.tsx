// ArchAI Studio — application shell: boots the local engine, routes the
// workspaces (Homes hub + the design workspaces), wires global undo/redo
// shortcuts and hosts the toasts.

import { useEffect } from 'react';
import { useStudio } from './store/studio';
import { Icon } from './ui/Icon';
import TopBar from './layout/TopBar';
import LeftRail from './layout/LeftRail';
import RightPanel from './layout/RightPanel';
import StatusBar from './layout/StatusBar';
import Toasts from './layout/Toasts';
import LandCanvas from './components/land/LandCanvas';
import PlanCanvas from './components/plan/PlanCanvas';
import { Scene3D } from './components/viewer/Scene3D';
import InteriorView from './components/interior/InteriorView';
import { SimulateView } from './components/simulate/SimulateView';
import { AIMode } from './components/ai/AIMode';
import HomesView from './components/homes/HomesView';

export default function App() {
  const ready = useStudio((s) => s.ready);
  const mode = useStudio((s) => s.mode);
  const boot = useStudio((s) => s.boot);
  const undo = useStudio((s) => s.undo);
  const redo = useStudio((s) => s.redo);

  useEffect(() => {
    void boot();
  }, [boot]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (typing) return;
      if (!e.metaKey && !e.ctrlKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  if (!ready) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <Icon name="drafting" size={34} />
        </div>
        <div className="boot-title">ArchAI Studio</div>
        <div className="boot-sub">Booting the local architectural engine…</div>
        <div className="boot-bar">
          <span />
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell" data-mode={mode}>
      <TopBar />
      <div className={`workspace${mode === 'ai' ? ' no-left' : ''}${mode === 'homes' ? ' no-left no-right' : ''}`}>
        <LeftRail />
        <main className="center-stage">
          {mode === 'homes' && <HomesView />}
          {mode === 'land' && <LandCanvas />}
          {mode === 'plan' && <PlanCanvas />}
          {mode === 'studio' && <Scene3D />}
          {mode === 'interior' && <InteriorView />}
          {mode === 'simulate' && <SimulateView />}
          {mode === 'ai' && <AIMode />}
        </main>
        <RightPanel />
      </div>
      <StatusBar />
      <Toasts />
    </div>
  );
}
