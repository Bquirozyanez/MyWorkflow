import type { Issue } from '@myworkflow/shared';
import { CalendarClock, CircleCheck, History } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useProjects, useRecent, useSearch } from '../../api/hooks';
import { Avatar } from '../../components/Avatar';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from '../../components/icons';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { ProjectAvatar } from '../../components/ProjectAvatar';
import { tr } from '../../i18n';
import { addDaysDateOnly, daysUntil, formatDateOnly, formatRelative, todayDateOnly } from '../../lib/format';
import styles from './YourWork.module.css';

/** Pestañas (etiquetas en español: se traducen con tr() al pintar). */
const TABS = [
  { id: 'assigned', label: 'Asignado a mí' },
  { id: 'recent', label: 'Visto recientemente' },
  { id: 'due', label: 'Vence esta semana' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function YourWorkPage() {
  const { data: projects = [] } = useProjects();
  const [params, setParams] = useSearchParams();
  const tab: Tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'assigned') as Tab;
  const recentProjects = projects.filter((p) => !p.archivedAt).slice(0, 6);

  return (
    <div className="page">
      <h1 style={{ marginBottom: 20 }}>{tr('Your work')}</h1>

      {recentProjects.length > 0 && (
        <>
          <h2 style={{ marginBottom: 10 }}>{tr('Proyectos')}</h2>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 28 }}>
            {recentProjects.map((p) => (
              <Link key={p.id} to={`/projects/${p.key}/board`} className={`card ${styles.project}`}>
                <ProjectAvatar projectKey={p.key} size={36} />
                <div style={{ minWidth: 0 }}>
                  <div className="truncate" style={{ fontWeight: 600 }}>
                    {p.name}
                  </div>
                  <div className="small muted">{tr('{n} issues', { n: p.issueCount })}</div>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      <div className={styles.tabs} role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`${styles.tab} ${tab === t.id ? styles.tabActive : ''}`}
            onClick={() => setParams(t.id === 'assigned' ? {} : { tab: t.id }, { replace: true })}
          >
            {tr(t.label)}
          </button>
        ))}
      </div>
      {tab === 'assigned' && <AssignedTab />}
      {tab === 'recent' && <RecentTab />}
      {tab === 'due' && <DueTab />}
    </div>
  );
}

function AssignedTab() {
  const open = useSearch({ assignee: ['me'], statusCategories: ['todo', 'in_progress'], sort: { field: 'priority', dir: 'asc' } });
  const done = useSearch({
    assignee: ['me'],
    statusCategories: ['done'],
    updated: { from: addDaysDateOnly(todayDateOnly(), -7) },
    sort: { field: 'updated', dir: 'desc' },
    limit: 20,
  });
  if (open.isLoading) return <Spinner />;
  if (open.error) return <ErrorMessage error={open.error} />;
  return (
    <>
      {open.data?.length ? (
        <IssueGroup title={tr('Abiertas')} issues={open.data} />
      ) : (
        <EmptyState icon={<CircleCheck size={36} />} title={tr('Nada pendiente')}>
          <p>{tr('No tienes issues abiertas asignadas.')}</p>
        </EmptyState>
      )}
      {!!done.data?.length && <IssueGroup title={tr('Completadas en los últimos 7 días')} issues={done.data} />}
    </>
  );
}

function RecentTab() {
  const { data, isLoading, error } = useRecent(20);
  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;
  if (!data?.length)
    return (
      <EmptyState icon={<History size={36} />} title={tr('Aún no has abierto ninguna issue')}>
        <p>{tr('Las issues que abras aparecerán aquí.')}</p>
      </EmptyState>
    );
  return <IssueGroup issues={data} aside={(i) => tr('Vista {when}', { when: formatRelative((i as (typeof data)[number]).viewedAt) })} />;
}

function DueTab() {
  const overdue = useSearch({ duePreset: 'overdue', sort: { field: 'due', dir: 'asc' } });
  const week = useSearch({ duePreset: 'thisWeek', statusCategories: ['todo', 'in_progress'], sort: { field: 'due', dir: 'asc' } });
  if (overdue.isLoading || week.isLoading) return <Spinner />;
  if (overdue.error || week.error) return <ErrorMessage error={overdue.error ?? week.error} />;
  const today = todayDateOnly();
  const thisWeek = (week.data ?? []).filter((i) => i.dueDate && i.dueDate >= today);
  if (!overdue.data?.length && !thisWeek.length)
    return (
      <EmptyState icon={<CalendarClock size={36} />} title={tr('Nada vence esta semana')}>
        <p>{tr('Ninguna issue abierta tiene fecha límite entre el lunes y el domingo.')}</p>
      </EmptyState>
    );
  return (
    <>
      {!!overdue.data?.length && <IssueGroup title={tr('Vencidas')} danger issues={overdue.data} />}
      {thisWeek.length > 0 && <IssueGroup title={tr('Esta semana')} issues={thisWeek} />}
      <p className="small muted">{tr('Incluye todas las issues abiertas con fecha límite, estén asignadas a quien estén.')}</p>
    </>
  );
}

function IssueGroup({ title, issues, danger, aside }: { title?: string; issues: Issue[]; danger?: boolean; aside?: (i: Issue) => ReactNode }) {
  return (
    <div style={{ marginBottom: 20 }}>
      {title && (
        <h3 className={styles.groupTitle} style={danger ? { color: 'var(--c-danger)' } : undefined}>
          {title} <span className="muted small">({issues.length})</span>
        </h3>
      )}
      <div className="card">
        <table className="table">
          <tbody>
            {issues.map((i) => (
              <tr key={i.id}>
                <td style={{ width: 30 }}>
                  <IssueTypeIcon type={i.type} />
                </td>
                <td style={{ width: 96 }}>
                  <Link to={`/browse/${i.key}`} className="issue-key">
                    {i.key}
                  </Link>
                </td>
                <td>
                  <Link to={`/browse/${i.key}`} style={{ color: 'inherit' }}>
                    {i.title}
                  </Link>
                  {i.sprint?.state === 'active' && <div className="small muted">{i.sprint.name}</div>}
                </td>
                <td style={{ width: 30 }}>
                  <PriorityIcon priority={i.priority} />
                </td>
                <td style={{ width: 30 }}>
                  <Avatar user={i.assignee} size={22} />
                </td>
                <td style={{ width: 120 }} className="small">
                  {aside
                    ? aside(i)
                    : i.dueDate && (
                        <span style={{ color: i.status.category !== 'done' && daysUntil(i.dueDate) < 0 ? 'var(--c-danger)' : undefined }}>
                          {formatDateOnly(i.dueDate)}
                        </span>
                      )}
                </td>
                <td style={{ width: 130 }}>
                  <StatusLozenge name={i.status.name} category={i.status.category} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
