import type { Issue, SearchQuery, SearchSortField } from '@myworkflow/shared';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { daysUntil, formatDateOnly, formatRelative } from '../lib/format';
import { Avatar } from './Avatar';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from './icons';
import { tr } from '../i18n';

export type IssueSort = NonNullable<SearchQuery['sort']>;

interface Props {
  issues: Issue[];
  /** Orden actual (lo aplica el servidor); sin `onSort` las cabeceras no son ordenables. */
  sort?: IssueSort;
  onSort?: (s: IssueSort) => void;
  onOpen: (issue: Issue) => void;
  selectedKey?: string | null;
  /** Columnas opcionales. */
  showSprint?: boolean;
  showVersion?: boolean;
  extra?: { header: string; width?: number; render: (i: Issue) => ReactNode };
}

/** Tabla de issues compartida por la lista del proyecto, Filters y Your work. */
export function IssueTable({ issues, sort, onSort, onOpen, selectedKey, showSprint, showVersion, extra }: Props) {
  const Th = ({ field, children, width }: { field?: SearchSortField; children?: ReactNode; width?: number }) => {
    const sortable = !!field && !!onSort;
    const active = sortable && sort?.field === field;
    return (
      <th
        style={{ width, cursor: sortable ? 'pointer' : undefined }}
        onClick={sortable ? () => onSort!({ field: field!, dir: active && sort?.dir === 'asc' ? 'desc' : 'asc' }) : undefined}
        aria-sort={active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {children}
          {active && (sort?.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </span>
      </th>
    );
  };

  return (
    <div className="card" style={{ overflow: 'auto' }}>
      <table className="table" style={{ minWidth: 1040 + (showSprint ? 140 : 0) + (showVersion ? 110 : 0) }}>
        <thead>
          <tr>
            <Th width={44}>{tr('Tipo')}</Th>
            <Th field="key" width={96}>
              {tr('Clave')}
            </Th>
            <Th>{tr('Resumen')}</Th>
            <Th field="status" width={130}>
              {tr('Estado')}
            </Th>
            <Th field="priority" width={64}>
              {tr('Prior.')}
            </Th>
            <Th width={150}>{tr('Responsable')}</Th>
            {showSprint && <Th width={140}>{tr('Sprint')}</Th>}
            {showVersion && <Th width={110}>{tr('Versión')}</Th>}
            <Th>{tr('Etiquetas')}</Th>
            <Th field="due" width={110}>
              {tr('Vence')}
            </Th>
            <Th field="updated" width={120}>
              {tr('Actualizada')}
            </Th>
            {extra && <Th width={extra.width}>{extra.header}</Th>}
          </tr>
        </thead>
        <tbody>
          {issues.map((i) => (
            <tr
              key={i.id}
              className="clickable"
              onClick={() => onOpen(i)}
              style={i.key === selectedKey ? { background: 'var(--c-primary-soft)' } : undefined}
            >
              <td>
                <IssueTypeIcon type={i.type} />
              </td>
              <td className="issue-key">{i.key}</td>
              <td>
                <div className="truncate" style={{ maxWidth: 480 }}>
                  {i.title}
                </div>
                {i.parent && (
                  <div className="small muted truncate">
                    {i.parent.key} · {i.parent.title}
                  </div>
                )}
              </td>
              <td>
                <StatusLozenge name={i.status.name} category={i.status.category} />
              </td>
              <td>
                <PriorityIcon priority={i.priority} />
              </td>
              <td>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Avatar user={i.assignee} size={22} /> <span className="small">{i.assignee?.name ?? tr('Sin asignar')}</span>
                </span>
              </td>
              {showSprint && (
                <td className="small" style={{ whiteSpace: 'nowrap' }}>
                  {i.sprint?.name ?? <span className="muted">—</span>}
                </td>
              )}
              {showVersion && (
                <td className="small" style={{ whiteSpace: 'nowrap' }}>
                  {i.fixVersion?.name ?? <span className="muted">—</span>}
                </td>
              )}
              <td>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {i.labels.map((l) => (
                    <span key={l} className="chip">
                      {l}
                    </span>
                  ))}
                </div>
              </td>
              <td
                className="small"
                style={{ whiteSpace: 'nowrap', color: i.dueDate && i.status.category !== 'done' && daysUntil(i.dueDate) < 0 ? 'var(--c-danger)' : undefined }}
              >
                {formatDateOnly(i.dueDate)}
              </td>
              <td className="small muted" style={{ whiteSpace: 'nowrap' }}>
                {formatRelative(i.updatedAt)}
              </td>
              {extra && <td className="small muted">{extra.render(i)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
