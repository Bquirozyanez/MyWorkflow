import type { BoardConfig, Status } from '@myworkflow/shared';
import { TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useBoardConfig, useSetTransitions } from '../../api/hooks';
import { StatusLozenge } from '../../components/icons';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import styles from './ProjectSettings.module.css';

/** Clave de una transición en el borrador: "from>to"; from "*" = desde cualquier estado. */
type Key = string;
const k = (from: number | null, to: number): Key => `${from ?? '*'}>${to}`;

const sortStatuses = (statuses: Status[]) => {
  const cat = { todo: 0, in_progress: 1, done: 2 } as const;
  return [...statuses].sort((a, b) => cat[a.category] - cat[b.category] || a.position - b.position || a.id - b.id);
};

/** Mismo criterio que el servidor (defaultStatusId): primer estado "Por hacer" por posición. */
const initialStatus = (statuses: Status[]) => sortStatuses(statuses)[0];

function fromConfig(config: BoardConfig): Set<Key> {
  return new Set(config.transitions.map((t) => k(t.fromStatusId, t.toStatusId)));
}

/**
 * Editor del workflow: matriz "desde → hasta". Sin transiciones definidas se permite cualquier
 * cambio de estado; al activar la restricción se parte de "todo permitido" para ir quitando.
 */
export function TransitionsSection() {
  const { projectKey = '' } = useParams();
  const { data: config, isLoading, error } = useBoardConfig(projectKey);
  if (isLoading) return <Spinner />;
  if (error || !config) return <ErrorMessage error={error} />;
  return <TransitionsEditor key={config.statuses.map((s) => s.id).join(',')} config={config} projectKey={projectKey} />;
}

function TransitionsEditor({ config, projectKey }: { config: BoardConfig; projectKey: string }) {
  const save = useSetTransitions(projectKey);
  const toast = useToast();
  const statuses = useMemo(() => sortStatuses(config.statuses), [config.statuses]);
  const [restricted, setRestricted] = useState(config.transitions.length > 0);
  const [draft, setDraft] = useState<Set<Key>>(() => fromConfig(config));

  // Si el servidor cambia (p. ej. tras guardar), sincronizar el borrador.
  useEffect(() => {
    setDraft(fromConfig(config));
    setRestricted(config.transitions.length > 0);
  }, [config]);

  const allPairs = () => {
    const s = new Set<Key>();
    for (const a of statuses) for (const b of statuses) if (a.id !== b.id) s.add(k(a.id, b.id));
    return s;
  };

  const toggleRestricted = (on: boolean) => {
    setRestricted(on);
    setDraft(on ? allPairs() : new Set());
  };

  const toggle = (key: Key) =>
    setDraft((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const dirty = useMemo(() => {
    const server = fromConfig(config);
    return server.size !== draft.size || [...draft].some((x) => !server.has(x));
  }, [config, draft]);

  // Estados a los que no se puede llegar desde ningún otro (excepto el inicial).
  const unreachable = useMemo(() => {
    if (!restricted) return [];
    const initial = initialStatus(statuses);
    return statuses.filter(
      (s) => s.id !== initial?.id && !draft.has(k(null, s.id)) && !statuses.some((from) => from.id !== s.id && draft.has(k(from.id, s.id)))
    );
  }, [restricted, draft, statuses]);

  const submit = () => {
    const transitions = [...draft].map((key) => {
      const [from, to] = key.split('>');
      return { fromStatusId: from === '*' ? null : Number(from), toStatusId: Number(to) };
    });
    if (restricted && transitions.length === 0) {
      toast.error(tr('Marca al menos una transición o desactiva la restricción'));
      return;
    }
    save.mutate(
      { transitions },
      { onSuccess: () => toast.success(tr('Workflow guardado')), onError: (e) => toast.error(e.message) }
    );
  };

  return (
    <section className={`card ${styles.section}`}>
      <h2>{tr('Workflow')}</h2>
      <p className="muted small" style={{ marginTop: 4 }}>
        {tr(
          'Define a qué estados puede pasar una issue desde cada estado. Sin restricciones, cualquier cambio está permitido. En el board, las columnas a las que no se puede mover una tarjeta se atenúan al arrastrarla.'
        )}
      </p>

      <label className={styles.switchRow}>
        <input type="checkbox" checked={restricted} onChange={(e) => toggleRestricted(e.target.checked)} />
        {tr('Restringir transiciones')}
      </label>

      {restricted && (
        <div className={styles.matrixWrap}>
          <table className={`table ${styles.matrix}`}>
            <thead>
              <tr>
                <th className={styles.matrixCorner}>{tr('Desde ↓ / Hasta →')}</th>
                {statuses.map((s) => (
                  <th key={s.id}>
                    <StatusLozenge name={s.name} category={s.category} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className={styles.anyRow}>
                <td>
                  <em>{tr('Cualquier estado')}</em>
                </td>
                {statuses.map((to) => (
                  <td key={to.id}>
                    <input
                      type="checkbox"
                      aria-label={tr('Desde cualquier estado a {to}', { to: to.name })}
                      checked={draft.has(k(null, to.id))}
                      onChange={() => toggle(k(null, to.id))}
                    />
                  </td>
                ))}
              </tr>
              {statuses.map((from) => (
                <tr key={from.id}>
                  <td>
                    <StatusLozenge name={from.name} category={from.category} />
                  </td>
                  {statuses.map((to) =>
                    to.id === from.id ? (
                      <td key={to.id} className={styles.matrixSelf}>
                        –
                      </td>
                    ) : (
                      <td key={to.id}>
                        <input
                          type="checkbox"
                          aria-label={tr('De {from} a {to}', { from: from.name, to: to.name })}
                          checked={draft.has(k(from.id, to.id)) || draft.has(k(null, to.id))}
                          disabled={draft.has(k(null, to.id))}
                          onChange={() => toggle(k(from.id, to.id))}
                        />
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {unreachable.length > 0 && (
            <p className={styles.warning}>
              <TriangleAlert size={15} />{' '}
              {tr('No se puede llegar a {names} desde ningún otro estado.', { names: unreachable.map((s) => `"${s.name}"`).join(', ') })}
            </p>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn btn-primary" onClick={submit} disabled={!dirty || save.isPending}>
          {tr('Guardar workflow')}
        </button>
        {dirty && (
          <button
            className="btn btn-subtle"
            onClick={() => {
              setDraft(fromConfig(config));
              setRestricted(config.transitions.length > 0);
            }}
          >
            {tr('Descartar cambios')}
          </button>
        )}
      </div>
    </section>
  );
}
