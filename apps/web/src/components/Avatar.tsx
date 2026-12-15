import type { User } from '@myworkflow/shared';
import { User as UserIcon } from 'lucide-react';
import { initials } from '../lib/format';
import { tr } from '../i18n';

export function Avatar({ user, size = 24 }: { user: User | null; size?: number }) {
  const base = {
    width: size,
    height: size,
    borderRadius: '50%',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    fontSize: Math.round(size * 0.42),
    fontWeight: 600,
  } as const;
  if (!user) {
    return (
      <span style={{ ...base, background: 'var(--c-surface-2)', color: 'var(--c-text-muted)', border: '1px dashed var(--c-border-strong)' }} title={tr('Sin asignar')}>
        <UserIcon size={size * 0.6} />
      </span>
    );
  }
  return (
    <span style={{ ...base, background: user.avatarColor, color: '#fff' }} title={user.name}>
      {initials(user.name)}
    </span>
  );
}
