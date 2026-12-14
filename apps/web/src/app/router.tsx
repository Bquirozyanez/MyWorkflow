import { createBrowserRouter, Navigate } from 'react-router';
import { BacklogPage } from '../features/backlog/BacklogPage';
import { BoardPage } from '../features/board/BoardPage';
import { DashboardPage } from '../features/dashboards/DashboardPage';
import { DashboardsPage } from '../features/dashboards/DashboardsPage';
import { FilterSearchPage } from '../features/filters/FilterSearchPage';
import { FiltersPage } from '../features/filters/FiltersPage';
import { YourWorkPage } from '../features/home/YourWorkPage';
import { IssuePage } from '../features/issues/IssuePage';
import { IssuesListPage } from '../features/issues/IssuesListPage';
import { ProjectSettingsPage } from '../features/projects/ProjectSettingsPage';
import { ProjectsPage } from '../features/projects/ProjectsPage';
import { ReleasesPage } from '../features/releases/ReleasesPage';
import { VersionPage } from '../features/releases/VersionPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { RoadmapPage } from '../features/roadmap/RoadmapPage';
import { AppLayout } from './AppLayout';
import { NotFound, RouteError } from './RouteStates';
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
          { path: 'roadmap', element: <RoadmapPage /> },
          { path: 'backlog', element: <BacklogPage /> },
          { path: 'reports', element: <ReportsPage /> },
          { path: 'releases', element: <ReleasesPage /> },
          { path: 'releases/:versionId', element: <VersionPage /> },
        ],
      },
      { path: 'browse/:issueKey', element: <IssuePage /> },
      { path: 'filters', element: <FiltersPage /> },
      { path: 'filters/search', element: <FilterSearchPage /> },
      { path: 'filters/:filterId', element: <FilterSearchPage /> },
      { path: 'dashboards', element: <DashboardsPage /> },
      { path: 'dashboards/:dashboardId', element: <DashboardPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
