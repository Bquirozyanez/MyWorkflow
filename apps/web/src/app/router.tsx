import { createBrowserRouter, Navigate } from 'react-router';
import { BoardPage } from '../features/board/BoardPage';
import { YourWorkPage } from '../features/home/YourWorkPage';
import { IssuePage } from '../features/issues/IssuePage';
import { IssuesListPage } from '../features/issues/IssuesListPage';
import { ProjectSettingsPage } from '../features/projects/ProjectSettingsPage';
import { ProjectsPage } from '../features/projects/ProjectsPage';
import { AppLayout } from './AppLayout';
import { ComingSoon, NotFound, RouteError } from './ComingSoon';
import { ProjectLayout } from './ProjectLayout';

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to="/your-work" replace /> },
      { path: 'your-work', element: <YourWorkPage /> },
      { path: 'projects', element: <ProjectsPage /> },
      {
        path: 'projects/:projectKey',
        element: <ProjectLayout />,
        children: [
          { index: true, element: <Navigate to="board" replace /> },
          { path: 'board', element: <BoardPage /> },
          { path: 'issues', element: <IssuesListPage /> },
          { path: 'settings', element: <ProjectSettingsPage /> },
          { path: 'roadmap', element: <ComingSoon title="Roadmap" phase={3} /> },
          { path: 'backlog', element: <ComingSoon title="Backlog y sprints" phase={2} /> },
          { path: 'reports', element: <ComingSoon title="Reports" phase={3} /> },
          { path: 'releases', element: <ComingSoon title="Releases" phase={3} /> },
        ],
      },
      { path: 'browse/:issueKey', element: <IssuePage /> },
      { path: 'filters', element: <ComingSoon title="Filters" phase={2} /> },
      { path: 'dashboards', element: <ComingSoon title="Dashboards" phase={3} /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
