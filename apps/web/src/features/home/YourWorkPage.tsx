import { CircleCheck } from 'lucide-react';
import { Link } from 'react-router';
import { useAllIssues, useMe, useProjects } from '../../api/hooks';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from '../../components/icons';
import { EmptyState, Spinner } from '../../components/Misc';
import { ProjectAvatar } from '../../components/ProjectAvatar';
import { daysUntil, formatDateOnly } from '../../lib/format';

/** Fase 1: "Asignado a mí". La fase 2 añade "Visto recientemente" y "Vence esta semana". */
export function YourWorkPage() {
  const { data: me } = useMe();
  const { data: projects = [] } = useProjects();
  const { data: issues, isLoading } = useAllIssues({ assigneeId: me?.id }, !!me);
  const open = (issues ?? []).filter((i) => i.status.category !== 'done');

  return (
    <div className="page">
      <h1 style={{ marginBottom: 20 }}>Your work</h1>

      <h2 style={{ marginBottom: 10 }}>Proyectos recientes</h2>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 28 }}>
        {projects.map((p) => (
          <Link key={p.id} to={`/projects/${p.key}/board`} className="card" style={{ width: 220, padding: 14, display: 'flex', gap: 10, alignItems: 'center', color: 'inherit' }}>
            <ProjectAvatar projectKey={p.key} size={36} />
            <div style={{ minWidth: 0 }}>
              <div className="truncate" style={{ fontWeight: 600 }}>{p.name}</div>
              <div className="small muted">{p.issueCount} issues</div>
            </div>
          </Link>
        ))}
      </div>

      <h2 style={{ marginBottom: 10 }}>Asignado a mí</h2>
      {isLoading ? (
        <Spinner />
      ) : open.length === 0 ? (
        <EmptyState icon={<CircleCheck size={36} />} title="Nada pendiente">
          <p>No tienes issues abiertas asignadas.</p>
        </EmptyState>
      ) : (
        <div className="card">
          <table className="table">
            <tbody>
              {open.map((i) => (
                <tr key={i.id}>
                  <td style={{ width: 30 }}><IssueTypeIcon type={i.type} /></td>
                  <td style={{ width: 90 }}><Link to={`/browse/${i.key}`} className="issue-key">{i.key}</Link></td>
                  <td><Link to={`/browse/${i.key}`} style={{ color: 'inherit' }}>{i.title}</Link></td>
                  <td style={{ width: 30 }}><PriorityIcon priority={i.priority} /></td>
                  <td style={{ width: 120 }} className="small" >
                    {i.dueDate && <span style={{ color: daysUntil(i.dueDate) < 0 ? 'var(--c-danger)' : undefined }}>{formatDateOnly(i.dueDate)}</span>}
                  </td>
                  <td style={{ width: 130 }}><StatusLozenge name={i.status.name} category={i.status.category} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
