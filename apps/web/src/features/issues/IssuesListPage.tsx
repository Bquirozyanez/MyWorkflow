import { Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useProject, useSearch } from '../../api/hooks';
import { IssueTable, type IssueSort } from '../../components/IssueTable';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { tr } from '../../i18n';
import { ExportCsvButton } from '../transfer/ExportCsvButton';
import { useSelectIssue } from './IssueDrawer';

export function IssuesListPage() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  const [q, setQ] = useState('');
  const text = useDeferredValue(q.trim());
  const [sort, setSort] = useState<IssueSort>({ field: 'key', dir: 'desc' });
  const { data: issues, isLoading, error } = useSearch({ projectKeys: [projectKey], text: text || undefined, sort, limit: 2000 });
  const selectIssue = useSelectIssue();
  const [params] = useSearchParams();
  const selected = params.get('selectedIssue');
  const searchLink = `/filters/search?q=${encodeURIComponent(JSON.stringify({ projectKeys: [projectKey] }))}`;

  return (
    <div className="page" style={{ maxWidth: 'none' }}>
      <div className="breadcrumbs">
        <Link to="/projects">{tr('Projects')}</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link>
      </div>
      <div className="page-header">
        <h1>{tr('Issues')}</h1>
        <div className="spacer" />
        <ExportCsvButton query={{ projectKeys: [projectKey], text: text || undefined, sort }} />
        <Link to={searchLink} className="btn btn-subtle btn-sm">
          {tr('Búsqueda avanzada')}
        </Link>
        <div style={{ position: 'relative', width: 260 }}>
          <Search size={15} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--c-text-muted)' }} />
          <input
            className="input input-sm"
            style={{ paddingLeft: 30 }}
            placeholder={tr('Filtrar por texto o clave')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : !issues?.length ? (
        <EmptyState title={tr('No hay issues')} />
      ) : (
        <IssueTable issues={issues} sort={sort} onSort={setSort} onOpen={(i) => selectIssue(i.key)} selectedKey={selected} showSprint showVersion={issues.some((i) => i.fixVersion)} />
      )}
      <p className="small muted" style={{ marginTop: 8 }}>
        {tr('{n} issues', { n: issues?.length ?? 0 })}
      </p>
    </div>
  );
}
