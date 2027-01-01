import { useStudio } from '../store/studio';
import { Icon } from '../ui/Icon';

const ICON_BY_KIND: Record<string, string> = {
  success: 'check',
  info: 'info',
  warn: 'alert',
  error: 'xCircle',
};

export default function Toasts() {
  const toasts = useStudio((s) => s.toasts);
  const dismiss = useStudio((s) => s.dismissToast);
  if (toasts.length === 0) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span className="toast-icon">
            <Icon name={ICON_BY_KIND[t.kind] ?? 'info'} size={16} />
          </span>
          <span>{t.text}</span>
          <button className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
