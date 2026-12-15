import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { tr } from '../i18n';

export function Spinner({ label }: { label?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 24, color: 'var(--c-text-subtle)' }}>
      <Loader2 size={18} style={{ animation: 'mw-spin 1s linear infinite' }} />
      {label ?? tr('Cargando…')}
      <style>{'@keyframes mw-spin { to { transform: rotate(360deg) } }'}</style>
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--c-text-subtle)' }}>
      {icon && <div style={{ marginBottom: 12, color: 'var(--c-text-muted)' }}>{icon}</div>}
      <h2 style={{ marginBottom: 6 }}>{title}</h2>
      {children}
    </div>
  );
}

export function ErrorMessage({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : tr('Algo salió mal');
  return <div style={{ padding: 16, color: 'var(--c-danger)' }}>{msg}</div>;
}
