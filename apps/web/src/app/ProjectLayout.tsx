import { Archive, ChartColumn, GanttChart, ListTodo, Package, Rows3, Settings, SquareKanban } from 'lucide-react';
import { NavLink, Outlet, useParams } from 'react-router';
import { useProject } from '../api/hooks';
import { ErrorMessage, Spinner } from '../components/Misc';
import { ProjectAvatar } from '../components/ProjectAvatar';
import { IssueDrawer } from '../features/issues/IssueDrawer';
import { tr } from '../i18n';
import styles from './ProjectLayout.module.css';

export function ProjectLayout() {
  const { projectKey = '' } = useParams();
  const { data: project, isLoading, error } = useProject(projectKey);

  const planning = [
    { to: 'roadmap', label: tr('Roadmap'), icon: GanttChart },
    { to: 'backlog', label: tr('Backlog'), icon: ListTodo },
    { to: 'board', label: tr('Board'), icon: SquareKanban },
    { to: 'reports', label: tr('Reports'), icon: ChartColumn },
  ];
  const projectItems = [
    { to: 'issues', label: tr('Issues'), icon: Rows3 },
    { to: 'releases', label: tr('Releases'), icon: Package },
    { to: 'settings', label: tr('Configuración'), icon: Settings },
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
        <div className={styles.section}>{tr('Planificación')}</div>
        {planning.map((it) => (
          <SideLink key={it.to} {...it} />
        ))}
        <div className={styles.section}>{tr('Proyecto')}</div>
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

function SideLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof Rows3 }) {
  return (
    <NavLink to={to} className={({ isActive }) => `${styles.item} ${isActive ? styles.active : ''}`}>
      <Icon size={17} />
      <span className="spacer">{label}</span>
    </NavLink>
  );
}
