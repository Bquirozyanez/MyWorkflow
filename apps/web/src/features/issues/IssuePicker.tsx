import type { Issue, IssueRef } from '@myworkflow/shared';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, qs } from '../../api/client';
import { IssueTypeIcon } from '../../components/icons';
import { tr } from '../../i18n';
import styles from './IssuePicker.module.css';

/** Buscador de issues por clave o texto (en todos los proyectos). */
export function IssuePicker({ value, onChange, excludeIds = [] }: { value: IssueRef | null; onChange: (v: IssueRef | null) => void; excludeIds?: number[] }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Issue[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q.trim()) return setResults([]);
    const h = setTimeout(() => {
      api.get<Issue[]>(`/issues${qs({ q: q.trim(), limit: 10 })}`).then((r) => setResults(r.filter((i) => !excludeIds.includes(i.id))), () => setResults([]));
    }, 150);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  if (value) {
    return (
      <span className={styles.selected}>
        <IssueTypeIcon type={value.type} />
        <span className="issue-key">{value.key}</span>
        <span className="truncate">{value.title}</span>
        <button className="btn btn-subtle btn-icon btn-sm" onClick={() => onChange(null)} aria-label={tr('Quitar')}>
          <X size={13} />
        </button>
      </span>
    );
  }
  return (
    <div className={styles.wrap} ref={ref}>
      <input className="input input-sm" autoFocus placeholder={tr('Busca por clave o texto…')} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      {open && results.length > 0 && (
        <div className={styles.menu}>
          {results.map((r) => (
            <button
              key={r.id}
              className={styles.item}
              onClick={() => {
                onChange({ id: r.id, key: r.key, title: r.title, type: r.type, status: r.status });
                setOpen(false);
              }}
            >
              <IssueTypeIcon type={r.type} />
              <span className="issue-key">{r.key}</span>
              <span className="truncate">{r.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
