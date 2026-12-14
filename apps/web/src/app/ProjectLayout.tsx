import { Archive, ChartColumn, GanttChart, ListTodo, Package, Rows3, Settings, SquareKanban } from 'lucide-react';
import { NavLink, Outlet, useParams } from 'react-router';
import { useProject } from '../api/hooks';
import { ErrorMessage, Spinner } from '../components/Misc';
import { ProjectAvatar } from '../components/ProjectAvatar';
import { IssueDrawer } from '../features/issues/IssueDrawer';
import { t } from '../i18n/es';
import styles from './ProjectLayout.module.css';

export function ProjectLayout() {
  const { projectKey = '' } = useParams();
  const { data: project, isLoading, error } = useProject(projectKey);

  const planning = [
    { to: 'roadmap', label: t.projectNav.roadmap, icon: GanttChart, soon: true },
    { to: 'backlog', label: t.projectNav.backlog, icon: ListTodo, soon: true },
    { to: 'board', label: t.projectNav.board, icon: SquareKanban },
    { to: 'reports', label: t.projectNav.reports, icon: ChartColumn, soon: true },
  ];
  const projectItems = [
    { to: 'issues', label: t.projectNav.issues, icon: Rows3 },
    { to: 'releases', label: t.projectNav.releases, icon: Package, soon: true },
    { to: 'settings', label: t.projectNav.settings, icon: Settings },
  ];

  return (
    <div className={styles.layout}>
      <aside className={styles.sidebar}>
        {project && (
          <div className={styles.projectHeader}>
            <ProjectAvatar projectKey={project.key} size={32} />
            <div style={{ minWidth: 0 }}>
              <div className={`${styles.projectName} truncate`} title={project.name}>
                {project.name}
              </div>
              <div className="small muted">
                {project.archivedAt ? (
                  <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <Archive size={12} /> Archivado
                  </span>
                ) : (
                  'Proyecto de software'
                )}
              </div>
            </div>
          </div>
        )}
        <div className={styles.section}>{t.projectNav.planning}</div>
        {planning.map((it) => (
          <SideLink key={it.to} {...it} />
        ))}
        <div className={styles.section}>{t.projectNav.development}</div>
        {projectItems.map((it) => (
          <SideLink key={it.to} {...it} />
        ))}
      </aside>
      <div className={styles.content}>
        {isLoading ? <Spinner /> : error ? <ErrorMessage error={error} /> : <Outlet />}
      </div>
      <IssueDrawer />
    </div>
  );
}

function SideLink({ to, label, icon: Icon, soon }: { to: string; label: string; icon: typeof Rows3; soon?: boolean }) {
  return (
    <NavLink to={to} className={({ isActive }) => `${styles.item} ${isActive ? styles.active : ''}`}>
      <Icon size={17} />
      <span className="spacer">{label}</span>
      {soon && <span className={styles.soon}>{t.common.comingSoon}</span>}
    </NavLink>
  );
}
