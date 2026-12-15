import type { Issue, StatusCategory } from '@myworkflow/shared';
import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useProject, useSearch, useVersion } from '../../api/hooks';
import { CategoryProgress, fmtNum } from '../../components/charts/Charts';
import { IssueTable } from '../../components/IssueTable';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { tr } from '../../i18n';
import { daysUntil, formatDateOnly, formatDateTime } from '../../lib/format';
import { useSelectIssue } from '../issues/IssueDrawer';
import styles from './Releases.module.css';
import { isOverdue, versionLozenge } from './ReleasesPage';
import { ReleaseModal, VersionFormModal } from './VersionModals';

/** Títulos en español; se traducen con tr() al pintarlos. */
const GROUPS: { category: StatusCategory; title: string }[] = [
  { category: 'todo', title: 'Por hacer' },
  { category: 'in_progress', title: 'En curso' },
  { category: 'done', title: 'Hechas' },
];

export function VersionPage() {
  const { projectKey = '', versionId } = useParams();
  const id = Number(versionId);
  const { data: project } = useProject(projectKey);
  const { data: version, isLoading, error } = useVersion(id);
  const { data: issues = [] } = useSearch({ versions: [id], sort: { field: 'rank', dir: 'asc' }, limit: 2000 }, !!version);
  const selectIssue = useSelectIssue();
  const [params] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [releasing, setReleasing] = useState(false);

  if (isLoading) return <Spinner />;
  if (error || !version) return <ErrorMessage error={error ?? new Error(tr('Versión no encontrada'))} />;

  const total = version.counts.todo + version.counts.in_progress + version.counts.done;
  const totalPoints = version.points.todo + version.points.in_progress + version.points.done;
  const byCat = (c: StatusCategory) => issues.filter((i: Issue) => i.status.category === c);
  const days = version.releaseDate ? daysUntil(version.releaseDate) : null;

  return (
    <div className="page" style={{ maxWidth: 1200 }}>
      <div className="breadcrumbs">
        <Link to="/projects">{tr('Projects')}</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link> /{' '}
        <Link to={`/projects/${projectKey}/releases`}>{tr('Releases')}</Link>
      </div>
      <div className="page-header">
        <h1>{version.name}</h1>
        {versionLozenge(version.status)}
        <div className="spacer" />
        <button className="btn btn-subtle" onClick={() => setEditing(true)}>
          {tr('Editar')}
        </button>
        {version.status === 'unreleased' && (
          <button className="btn btn-primary" onClick={() => setReleasing(true)}>
            {tr('Publicar')}
          </button>
        )}
      </div>
      {version.description && <p style={{ marginTop: 0 }}>{version.description}</p>}
      {isOverdue(version) && (
        <div className={styles.warning} role="alert">
          <AlertTriangle size={18} style={{ flex: 'none' }} />
          <div>
            {tr(
              'La fecha de publicación ({date}) ya ha pasado y quedan {n} issues sin terminar. Cambia la fecha o mueve esas issues a otra versión.',
              { date: formatDateOnly(version.releaseDate), n: version.counts.todo + version.counts.in_progress }
            )}
          </div>
        </div>
      )}
      <div className={styles.summary}>
        <div className={`card ${styles.stat}`}>
          <div className="small muted">{tr('Issues hechas')}</div>
          <div className={styles.statValue}>
            {version.counts.done} <span className="muted small">{tr('de {total}', { total })}</span>
          </div>
        </div>
        <div className={`card ${styles.stat}`}>
          <div className="small muted">{tr('Story points hechos')}</div>
          <div className={styles.statValue}>
            {fmtNum(version.points.done)} <span className="muted small">{tr('de {total}', { total: fmtNum(totalPoints) })}</span>
          </div>
        </div>
        <div className={`card ${styles.stat}`}>
          <div className="small muted">{tr('Inicio')}</div>
          <div className={styles.statValue} style={{ fontSize: 16, marginTop: 6 }}>
            {formatDateOnly(version.startDate) || '—'}
          </div>
        </div>
        <div className={`card ${styles.stat}`}>
          <div className="small muted">{version.status === 'released' ? tr('Publicada') : tr('Publicación prevista')}</div>
          <div className={styles.statValue} style={{ fontSize: 16, marginTop: 6 }}>
            {version.status === 'released' && version.releasedAt
              ? formatDateOnly(version.releaseDate) || formatDateTime(version.releasedAt)
              : formatDateOnly(version.releaseDate) || '—'}
          </div>
          {version.status === 'unreleased' && days !== null && (
            <div className="small" style={{ color: days < 0 ? 'var(--c-danger)' : 'var(--c-text-subtle)' }}>
              {days === 0 ? tr('hoy') : days > 0 ? tr('faltan {n} días', { n: days }) : tr('hace {n} días', { n: -days })}
            </div>
          )}
        </div>
      </div>
      <CategoryProgress counts={version.counts} height={10} />
      <div className="small muted" style={{ marginTop: 6 }}>
        {tr('{done} hechas · {inProgress} en curso · {todo} por hacer', {
          done: version.counts.done,
          inProgress: version.counts.in_progress,
          todo: version.counts.todo,
        })}
      </div>

      {GROUPS.map((g) => {
        const list = byCat(g.category);
        if (!list.length) return null;
        return (
          <section key={g.category}>
            <h3 className={styles.groupTitle}>
              <span className={`lozenge lozenge-${g.category}`}>{tr(g.title)}</span>
              <span className="muted small">{list.length}</span>
            </h3>
            <IssueTable issues={list} onOpen={(i) => selectIssue(i.key)} selectedKey={params.get('selectedIssue')} showSprint />
          </section>
        );
      })}
      {!total && <p className="muted">{tr('Esta versión aún no tiene issues. Asígnala desde el detalle de una issue (campo «Versión»).')}</p>}

      {editing && <VersionFormModal projectKey={projectKey} version={version} onClose={() => setEditing(false)} />}
      {releasing && <ReleaseModal projectKey={projectKey} version={version} onClose={() => setReleasing(false)} />}
    </div>
  );
}
