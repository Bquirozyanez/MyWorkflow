import { ISSUE_TYPE_LABELS, type Issue, type IssueType } from '@myworkflow/shared';
import { ChevronDown, Search, X } from 'lucide-react';
import { useMemo } from 'react';
import { Dropdown } from '../../components/Dropdown';
import { IssueTypeIcon } from '../../components/icons';
import styles from './Board.module.css';

export interface BoardFilters {
  text: string;
  onlyMine: boolean;
  types: IssueType[];
  labels: string[];
}

export const emptyFilters: BoardFilters = { text: '', onlyMine: false, types: [], labels: [] };

export function matchesFilters(i: Issue, f: BoardFilters, myId?: number): boolean {
  if (f.onlyMine && i.assignee?.id !== myId) return false;
  if (f.types.length && !f.types.includes(i.type)) return false;
  if (f.labels.length && !i.labels.some((l) => f.labels.includes(l))) return false;
  const q = f.text.trim().toLowerCase();
  if (q && !i.title.toLowerCase().includes(q) && !i.key.toLowerCase().includes(q)) return false;
  return true;
}

const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

export function QuickFilters({ issues, value, onChange }: { issues: Issue[]; value: BoardFilters; onChange: (f: BoardFilters) => void }) {
  const labels = useMemo(() => [...new Set(issues.flatMap((i) => i.labels))].sort((a, b) => a.localeCompare(b)), [issues]);
  const types: IssueType[] = ['story', 'task', 'bug', 'subtask'];
  const active = value.text || value.onlyMine || value.types.length || value.labels.length;

  return (
    <div className={styles.filters}>
      <div className={styles.filterSearch}>
        <Search size={15} />
        <input
          className="input input-sm"
          placeholder="Buscar en el board"
          value={value.text}
          onChange={(e) => onChange({ ...value, text: e.target.value })}
        />
      </div>
      <button className={`btn btn-sm ${value.onlyMine ? 'is-active' : 'btn-subtle'}`} onClick={() => onChange({ ...value, onlyMine: !value.onlyMine })}>
        Solo mis issues
      </button>
      <Dropdown
        trigger={({ toggle: t }) => (
          <button className={`btn btn-sm ${value.types.length ? 'is-active' : 'btn-subtle'}`} onClick={t}>
            Tipo{value.types.length ? ` (${value.types.length})` : ''} <ChevronDown size={14} />
          </button>
        )}
        items={types.map((t) => ({
          key: t,
          label: (
            <>
              <input type="checkbox" readOnly checked={value.types.includes(t)} /> <IssueTypeIcon type={t} /> {ISSUE_TYPE_LABELS[t]}
            </>
          ),
          onSelect: () => onChange({ ...value, types: toggle(value.types, t) }),
        }))}
      />
      <Dropdown
        trigger={({ toggle: t }) => (
          <button className={`btn btn-sm ${value.labels.length ? 'is-active' : 'btn-subtle'}`} onClick={t}>
            Etiqueta{value.labels.length ? ` (${value.labels.length})` : ''} <ChevronDown size={14} />
          </button>
        )}
        items={
          labels.length
            ? labels.map((l) => ({
                key: l,
                label: (
                  <>
                    <input type="checkbox" readOnly checked={value.labels.includes(l)} /> {l}
                  </>
                ),
                onSelect: () => onChange({ ...value, labels: toggle(value.labels, l) }),
              }))
            : [{ key: 'none', label: 'No hay etiquetas', disabled: true, onSelect: () => {} }]
        }
      />
      {active ? (
        <button className="btn btn-subtle btn-sm" onClick={() => onChange(emptyFilters)}>
          <X size={14} /> Limpiar filtros
        </button>
      ) : null}
    </div>
  );
}
