import type { IssueType, LinkType, Priority, SprintState, StatusCategory } from './constants';
import type { SearchQuery } from './schemas';

export interface User {
  id: number;
  name: string;
  email: string | null;
  avatarColor: string;
}

export interface Project {
  id: number;
  key: string;
  name: string;
  description: string;
  lead: User | null;
  issueCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Status {
  id: number;
  projectId: number;
  name: string;
  category: StatusCategory;
  position: number;
  columnId: number | null;
}

export interface BoardColumn {
  id: number;
  projectId: number;
  name: string;
  position: number;
  wipLimit: number | null;
}

export interface Transition {
  id: number;
  projectId: number;
  fromStatusId: number | null;
  toStatusId: number;
  name: string;
}

export interface BoardConfig {
  columns: BoardColumn[];
  statuses: Status[];
  transitions: Transition[];
}

export interface IssueRef {
  id: number;
  key: string;
  title: string;
  type: IssueType;
  status: Pick<Status, 'id' | 'name' | 'category'>;
}

export interface Issue {
  id: number;
  key: string;
  projectId: number;
  projectKey: string;
  number: number;
  type: IssueType;
  title: string;
  descriptionHtml: string;
  status: Pick<Status, 'id' | 'name' | 'category'>;
  priority: Priority;
  assignee: User | null;
  reporter: User | null;
  parent: Omit<IssueRef, 'status'> | null;
  storyPoints: number | null;
  startDate: string | null;
  dueDate: string | null;
  rank: string;
  labels: string[];
  /** Sprint al que pertenece (null = backlog). */
  sprint: { id: number; name: string; state: SprintState } | null;
  subtaskCount: number;
  subtaskDoneCount: number;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface IssueLink {
  id: number;
  type: LinkType;
  /** outward: esta issue → otra; inward: otra → esta issue. */
  direction: 'outward' | 'inward';
  issue: IssueRef;
}

export interface IssueDetail extends Issue {
  children: IssueRef[];
  links: IssueLink[];
}

export interface Comment {
  id: number;
  issueId: number;
  author: User | null;
  bodyHtml: string;
  createdAt: string;
  updatedAt: string;
}

export interface HistoryEntry {
  id: number;
  issueId: number;
  actor: User | null;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}

export interface ApiError {
  error: string;
  message: string;
  details?: unknown;
}

export interface Sprint {
  id: number;
  projectId: number;
  name: string;
  goal: string;
  state: SprintState;
  startDate: string | null;
  endDate: string | null;
  startedAt: string | null;
  completedAt: string | null;
  position: number;
  issueCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Datos de la vista Backlog: sprints abiertos (activo + futuros) e issues planificables. */
export interface BacklogData {
  sprints: Sprint[];
  /** Issues que no son épicas ni subtareas: las de sprints abiertos y las del backlog sin terminar. */
  issues: Issue[];
}

export interface CompleteSprintResult {
  sprint: Sprint;
  completedCount: number;
  movedCount: number;
  /** Sprint destino de las issues sin terminar (null = backlog). */
  movedTo: Sprint | null;
}

export interface RecentIssue extends Issue {
  viewedAt: string;
}

export interface SavedFilter {
  id: number;
  name: string;
  description: string;
  query: SearchQuery;
  isFavorite: boolean;
  owner: User | null;
  createdAt: string;
  updatedAt: string;
}
