import { ISSUE_TYPE_LABELS, PRIORITIES, type Issue } from '@myworkflow/shared';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useProject, useProjectIssues } from '../../api/hooks';
import { Avatar } from '../../components/Avatar';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from '../../components/icons';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { daysUntil, formatDateOnly, formatRelative } from '../../lib/format';
import { useSelectIssue } from './IssueDrawer';

type SortKey = 'key' | 'title' | 'type' | 'status' | 'priority' | 'assignee' | 'dueDate' | 'updatedAt';

const sorters: Record<SortKey, (a: Issue, b: Issue) => number> = {
  key: (a, b) => a.number - b.number,
  title: (a, b) => a.title.localeCompare(b.title),
  type: (a, b) => ISSUE_TYPE_LABELS[a.type].localeCompare(ISSUE_TYPE_LABELS[b.type]),
  status: (a, b) => a.status.name.localeCompare(b.status.name),
  priority: (a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority),
  assignee: (a, b) => (a.assignee?.name ?? '~').localeCompare(b.assignee?.name ?? '~'),
  dueDate: (a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
  updatedAt: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
};

export function IssuesListPage() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  const [q, setQ] = useState('');
  const { data: issues, isLoading, error } = useProjectIssues(projectKey);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'key', dir: -1 });
  const selectIssue = useSelectIssue();
  const [params] = useSearchParams();
  const selected = params.get('selectedIssue');

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (issues ?? []).filter((i) => !term || i.title.toLowerCase().includes(term) || i.key.toLowerCase().includes(term) || i.labels.some((l) => l.toLowerCase().includes(term)));
    return [...list].sort((a, b) => sorters[sort.key](a, b) * sort.dir);
  }, [issues, q, sort]);

  const Th = ({ k, children, width }: { k: SortKey; children: ReactNode; width?: number }) => (
    <th style={{ width, cursor: 'pointer' }} onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : 1 }))}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </span>
    </th>
  );

  return (
    <div className="page" style={{ maxWidth: 'none' }}>
      <div className="breadcrumbs">
        <Link to="/projects">Projects</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link>
      </div>
      <div className="page-header">
        <h1>Issues</h1>
        <div className="spacer" />
        <div style={{ position: 'relative', width: 260 }}>
          <Search size={15} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--c-text-muted)' }} />
          <input className="input input-sm" style={{ paddingLeft: 30 }} placeholder="Filtrar por texto, clave o etiqueta" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : rows.length === 0 ? (
        <EmptyState title="No hay issues" />
      ) : (
        <div className="card" style={{ overflow: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <Th k="type" width={50}>Tipo</Th>
                <Th k="key" width={90}>Clave</Th>
                <Th k="title">Resumen</Th>
                <Th k="status" width={130}>Estado</Th>
                <Th k="priority" width={60}>Prior.</Th>
                <Th k="assignee" width={150}>Responsable</Th>
                <th>Etiquetas</th>
                <Th k="dueDate" width={120}>Vence</Th>
                <Th k="updatedAt" width={120}>Actualizada</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} className="clickable" onClick={() => selectIssue(i.key)} style={i.key === selected ? { background: 'var(--c-primary-soft)' } : undefined}>
                  <td><IssueTypeIcon type={i.type} /></td>
                  <td className="issue-key">{i.key}</td>
                  <td>
                    <div className="truncate" style={{ maxWidth: 480 }}>{i.title}</div>
                    {i.parent && <div className="small muted truncate">{i.parent.key} · {i.parent.title}</div>}
                  </td>
                  <td><StatusLozenge name={i.status.name} category={i.status.category} /></td>
                  <td><PriorityIcon priority={i.priority} /></td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Avatar user={i.assignee} size={22} /> <span className="small">{i.assignee?.name ?? 'Sin asignar'}</span>
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {i.labels.map((l) => <span key={l} className="chip">{l}</span>)}
                    </div>
                  </td>
                  <td className="small" style={{ color: i.dueDate && i.status.category !== 'done' && daysUntil(i.dueDate) < 0 ? 'var(--c-danger)' : undefined }}>
                    {formatDateOnly(i.dueDate)}
                  </td>
                  <td className="small muted">{formatRelative(i.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted" style={{ marginTop: 8 }}>{rows.length} issues</p>
    </div>
  );
}
