import type {
  GadgetType,
  IssueType,
  Language,
  LinkType,
  Priority,
  ReportUnit,
  SprintState,
  StatusCategory,
  Theme,
  VersionStatus,
  WhiteboardNodeType,
} from './constants';
import type { GadgetConfig, SearchQuery, WhiteboardContent } from './schemas';

export interface User {
  id: number;
  name: string;
  email: string | null;
  avatarColor: string;
}

/** Ajustes del usuario (menú del perfil). `User.name` = nombre y apellido juntos. */
export interface UserSettings {
  language: Language;
  theme: Theme;
  firstName: string;
  lastName: string;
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
  /** Versión de entrega. */
  fixVersion: { id: number; name: string; status: VersionStatus } | null;
  subtaskCount: number;
  subtaskDoneCount: number;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

/** Enlace «bloquea a»: la issue `sourceId` bloquea a `targetId`. */
export interface BlockLink {
  id: number;
  sourceId: number;
  targetId: number;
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

// ---- Fase 3 -------------------------------------------------------------------

export interface CategoryCounts {
  todo: number;
  in_progress: number;
  done: number;
}

export interface Version {
  id: number;
  projectId: number;
  name: string;
  description: string;
  status: VersionStatus;
  startDate: string | null;
  releaseDate: string | null;
  releasedAt: string | null;
  position: number;
  /** Issues por categoría de estado. */
  counts: CategoryCounts;
  points: CategoryCounts;
  createdAt: string;
  updatedAt: string;
}

export interface BurndownPoint {
  at: string;
  /** Pendiente (puntos o número de issues) tras el cambio. */
  remaining: number;
  /** Alcance total tras el cambio. */
  scope: number;
}

export interface ScopeChange {
  at: string;
  event: 'added' | 'removed' | 'estimate_changed';
  issue: IssueRef;
  pointsBefore: number | null;
  pointsAfter: number | null;
}

export interface BurndownReport {
  sprint: Sprint;
  unit: ReportUnit;
  /** Pendiente al inicio (origen de la línea ideal). */
  startValue: number;
  series: BurndownPoint[];
  /** Momento final de la serie (fin del sprint, cierre o ahora). */
  endAt: string;
  scopeChanges: ScopeChange[];
  completed: IssueRef[];
  notCompleted: IssueRef[];
}

export interface VelocityEntry {
  sprint: Pick<Sprint, 'id' | 'name' | 'startDate' | 'endDate' | 'completedAt'>;
  committed: number;
  completed: number;
}

export interface VelocityReport {
  unit: ReportUnit;
  sprints: VelocityEntry[];
  averageCompleted: number;
}

export interface WeekBucket {
  /** Lunes de la semana (YYYY-MM-DD). */
  weekStart: string;
  count: number;
  points: number;
}

export interface CompletedPerWeekReport {
  weeks: WeekBucket[];
  averageCount: number;
  averagePoints: number;
}

export interface DayCreatedResolved {
  date: string;
  created: number;
  resolved: number;
}

export interface StatBucket {
  key: string;
  label: string;
  count: number;
  /** Para estados: categoría, para colorear. */
  category?: StatusCategory;
}

export interface Gadget {
  id: number;
  dashboardId: number;
  type: GadgetType;
  title: string;
  /** Filtro usado (null si no tiene o si se borró). */
  filter: { id: number; name: string; query: SearchQuery } | null;
  config: GadgetConfig;
  column: number;
  position: number;
}

export interface Dashboard {
  id: number;
  name: string;
  description: string;
  columns: number;
  isFavorite: boolean;
  owner: User | null;
  gadgets: Gadget[];
  createdAt: string;
  updatedAt: string;
}

export interface CsvImportResult {
  /** Filas válidas (que se crearían o se han creado). */
  valid: number;
  errors: { row: number; message: string }[];
  created: string[];
  /** Versiones creadas automáticamente. */
  createdVersions: string[];
}

export interface JsonImportResult {
  projects: { key: string; name: string; issues: number }[];
  filters: number;
  dashboards: number;
  whiteboards: number;
}

// ---- Pizarras (Fase 4)

/** Rectángulo de la miniatura de una pizarra (coordenadas del lienzo). */
export interface WhiteboardPreviewItem {
  x: number;
  y: number;
  w: number;
  h: number;
  type: WhiteboardNodeType;
  color?: string;
}

export interface WhiteboardSummary {
  id: number;
  name: string;
  description: string;
  isFavorite: boolean;
  revision: number;
  owner: User | null;
  nodeCount: number;
  preview: WhiteboardPreviewItem[];
  createdAt: string;
  updatedAt: string;
}

export interface Whiteboard extends WhiteboardSummary {
  content: WhiteboardContent;
}
