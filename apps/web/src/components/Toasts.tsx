import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import styles from './Toasts.module.css';
import { tr } from '../i18n';

interface Toast {
  id: number;
  kind: 'success' | 'error';
  message: ReactNode;
}

const ToastCtx = createContext<(kind: Toast['kind'], message: ReactNode) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], message: ReactNode) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className={styles.stack} aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`${styles.toast} ${styles[t.kind]}`}>
            {t.kind === 'success' ? <CircleCheck size={18} /> : <CircleAlert size={18} />}
            <div className={styles.msg}>{t.message}</div>
            <button className="btn btn-subtle btn-icon btn-sm" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label={tr('Cerrar')}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const push = useContext(ToastCtx);
  return {
    success: (m: ReactNode) => push('success', m),
    error: (m: ReactNode) => push('error', m),
  };
}
