import type {
  BacklogData,
  BoardColumn,
  CompleteSprintInput,
  CompleteSprintResult,
  CreateSprintInput,
  RecentIssue,
  SavedFilter,
  SavedFilterInput,
  SearchQuery,
  SetTransitionsInput,
  Sprint,
  StartSprintInput,
  StatusCategory,
  UpdateSprintInput,
  BoardConfig,
  Comment,
  CreateIssueInput,
  CreateProjectInput,
  HistoryEntry,
  Issue,
  IssueDetail,
  IssueLink,
  LinkType,
  MoveIssueInput,
  Project,
  Status,
  UpdateIssueInput,
  UpdateProjectInput,
  User,
} from '@myworkflow/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, qs } from './client';

export const keys = {
  me: ['me'] as const,
  users: ['users'] as const,
  projects: (includeArchived: boolean) => ['projects', { includeArchived }] as const,
  project: (key: string) => ['project', key] as const,
  boardConfig: (key: string) => ['boardConfig', key] as const,
  issues: (scope: string, filters?: object) => ['issues', scope, filters ?? {}] as const,
  issue: (key: string) => ['issue', key] as const,
  comments: (key: string) => ['comments', key] as const,
  history: (key: string) => ['history', key] as const,
  labels: ['labels'] as const,
  sprints: (key: string, includeClosed = false) => ['sprints', key, { includeClosed }] as const,
  backlog: (key: string) => ['backlog', key] as const,
  search: (query: SearchQuery) => ['search', query] as const,
  filters: ['filters'] as const,
  filter: (id: number) => ['filters', id] as const,
  recent: ['recent'] as const,
};

// ---- Consultas ---------------------------------------------------------------

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: () => api.get<User>('/me'), staleTime: Infinity });
export const useUsers = () => useQuery({ queryKey: keys.users, queryFn: () => api.get<User[]>('/users') });

export const useProjects = (includeArchived = false) =>
  useQuery({
    queryKey: keys.projects(includeArchived),
    queryFn: () => api.get<Project[]>(`/projects${qs({ includeArchived: includeArchived ? 1 : undefined })}`),
  });

export const useProject = (key: string | undefined) =>
  useQuery({
    queryKey: keys.project(key ?? ''),
    queryFn: () => api.get<Project>(`/projects/${key}`),
    enabled: !!key,
  });

export const useBoardConfig = (key: string | undefined) =>
  useQuery({
    queryKey: keys.boardConfig(key ?? ''),
    queryFn: () => api.get<BoardConfig>(`/projects/${key}/board-config`),
    enabled: !!key,
  });

export interface IssueListFilters {
  q?: string;
  type?: string[];
  label?: string[];
  assigneeId?: number;
  limit?: number;
}

export const useProjectIssues = (projectKey: string | undefined, filters: IssueListFilters = {}) =>
  useQuery({
    queryKey: keys.issues(projectKey ?? '', filters),
    queryFn: () => api.get<Issue[]>(`/projects/${projectKey}/issues${qs({ ...filters })}`),
    enabled: !!projectKey,
  });

export const useAllIssues = (filters: IssueListFilters, enabled = true) =>
  useQuery({
    queryKey: keys.issues('*', filters),
    queryFn: () => api.get<Issue[]>(`/issues${qs({ ...filters })}`),
    enabled,
  });

export const useIssue = (key: string | null | undefined) =>
  useQuery({
    queryKey: keys.issue(key ?? ''),
    queryFn: () => api.get<IssueDetail>(`/issues/${key}`),
    enabled: !!key,
    retry: false,
  });

export const useComments = (key: string) =>
  useQuery({ queryKey: keys.comments(key), queryFn: () => api.get<Comment[]>(`/issues/${key}/comments`) });

export const useHistory = (key: string) =>
  useQuery({ queryKey: keys.history(key), queryFn: () => api.get<HistoryEntry[]>(`/issues/${key}/history`) });

export const useLabels = () => useQuery({ queryKey: keys.labels, queryFn: () => api.get<string[]>('/labels') });
export const useStatusNames = () =>
  useQuery({ queryKey: ['statusNames'], queryFn: () => api.get<{ name: string; category: StatusCategory }[]>('/statuses') });

// ---- Mutaciones --------------------------------------------------------------

/** Tras cambiar una issue: refresca listas, detalle e historial. */
function invalidateIssues(qc: QueryClient, key?: string) {
  void qc.invalidateQueries({ queryKey: ['issues'] });
  void qc.invalidateQueries({ queryKey: ['backlog'] });
  void qc.invalidateQueries({ queryKey: ['sprints'] });
  void qc.invalidateQueries({ queryKey: ['search'] });
  void qc.invalidateQueries({ queryKey: keys.recent });
  void qc.invalidateQueries({ queryKey: ['issue'] });
  void qc.invalidateQueries({ queryKey: ['projects'] });
  void qc.invalidateQueries({ queryKey: keys.labels });
  if (key) void qc.invalidateQueries({ queryKey: keys.history(key) });
}

export function useCreateIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateIssueInput) => api.post<Issue>('/issues', input),
    onSuccess: () => invalidateIssues(qc),
  });
}

export function useUpdateIssue(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: UpdateIssueInput) => api.patch<Issue>(`/issues/${key}`, patch),
    onSuccess: () => invalidateIssues(qc, key),
  });
}

export function useMoveIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, ...input }: MoveIssueInput & { key: string }) => api.post<Issue>(`/issues/${key}/move`, input),
    // Devuelve la promesa: la mutación sigue "pendiente" hasta que la lista se ha recargado.
    onSettled: (_d, _e, v) => {
      invalidateIssues(qc, v.key);
      return Promise.all([qc.invalidateQueries({ queryKey: ['issues'] }), qc.invalidateQueries({ queryKey: ['backlog'] })]);
    },
  });
}

export function useDeleteIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => api.del(`/issues/${key}`),
    onSuccess: () => invalidateIssues(qc),
  });
}

export function useAddComment(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (bodyHtml: string) => api.post<Comment>(`/issues/${key}/comments`, { bodyHtml }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.comments(key) }),
  });
}

export function useUpdateComment(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, bodyHtml }: { id: number; bodyHtml: string }) => api.patch<Comment>(`/comments/${id}`, { bodyHtml }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.comments(key) }),
  });
}

export function useDeleteComment(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/comments/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.comments(key) }),
  });
}

/** Crea un enlace sourceKey → targetKey (para "está bloqueada por", la fuente es la otra issue). */
export function useAddLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sourceKey, ...input }: { sourceKey: string; targetKey: string; type: LinkType }) =>
      api.post<IssueLink[]>(`/issues/${sourceKey}/links`, input),
    onSuccess: (_d, v) => {
      invalidateIssues(qc, v.sourceKey);
      void qc.invalidateQueries({ queryKey: keys.history(v.targetKey) });
    },
  });
}

export function useRemoveLink(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId: number) => api.del(`/links/${linkId}`),
    onSuccess: () => invalidateIssues(qc, key),
  });
}

function invalidateProjects(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: ['projects'] });
  void qc.invalidateQueries({ queryKey: ['project'] });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProjectInput) => api.post<Project>('/projects', input),
    onSuccess: () => invalidateProjects(qc),
  });
}

export function useUpdateProject(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProjectInput) => api.patch<Project>(`/projects/${key}`, input),
    onSuccess: () => {
      invalidateProjects(qc);
      invalidateIssues(qc);
    },
  });
}

export function useArchiveProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, archived }: { key: string; archived: boolean }) =>
      api.post<Project>(`/projects/${key}/${archived ? 'archive' : 'restore'}`),
    onSuccess: () => invalidateProjects(qc),
  });
}

/** Mutaciones de configuración del board (columnas y estados) de un proyecto. */
export function useBoardConfigMutations(projectKey: string) {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: keys.boardConfig(projectKey) });
    invalidateIssues(qc);
  };
  return {
    createColumn: useMutation({
      mutationFn: (name: string) => api.post<BoardColumn>(`/projects/${projectKey}/columns`, { name }),
      onSuccess: done,
    }),
    updateColumn: useMutation({
      mutationFn: ({ id, ...input }: { id: number; name?: string; wipLimit?: number | null }) =>
        api.patch<BoardColumn>(`/columns/${id}`, input),
      onSuccess: done,
    }),
    deleteColumn: useMutation({ mutationFn: (id: number) => api.del(`/columns/${id}`), onSuccess: done }),
    reorderColumns: useMutation({
      mutationFn: (ids: number[]) => api.put<BoardConfig>(`/projects/${projectKey}/columns/order`, { ids }),
      onSuccess: done,
    }),
    createStatus: useMutation({
      mutationFn: (input: Pick<Status, 'name' | 'category'> & { columnId: number | null }) =>
        api.post<Status>(`/projects/${projectKey}/statuses`, input),
      onSuccess: done,
    }),
    updateStatus: useMutation({
      mutationFn: ({ id, ...input }: Partial<Pick<Status, 'name' | 'category' | 'columnId'>> & { id: number }) =>
        api.patch<Status>(`/statuses/${id}`, input),
      onSuccess: done,
    }),
    deleteStatus: useMutation({
      mutationFn: ({ id, moveTo }: { id: number; moveTo?: number }) => api.del(`/statuses/${id}${qs({ moveTo })}`),
      onSuccess: done,
    }),
  };
}

// ---- Fase 2: sprints, backlog, transiciones, búsqueda, filtros, vistos ----------

export const useSprints = (projectKey: string | undefined, includeClosed = false) =>
  useQuery({
    queryKey: keys.sprints(projectKey ?? '', includeClosed),
    queryFn: () => api.get<Sprint[]>(`/projects/${projectKey}/sprints${qs({ includeClosed: includeClosed ? 1 : undefined })}`),
    enabled: !!projectKey,
  });

export const useBacklog = (projectKey: string | undefined) =>
  useQuery({
    queryKey: keys.backlog(projectKey ?? ''),
    queryFn: () => api.get<BacklogData>(`/projects/${projectKey}/backlog`),
    enabled: !!projectKey,
  });

export function useSprintMutations(projectKey: string) {
  const qc = useQueryClient();
  const done = () => invalidateIssues(qc);
  return {
    create: useMutation({
      mutationFn: (input: CreateSprintInput) => api.post<Sprint>(`/projects/${projectKey}/sprints`, input),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: UpdateSprintInput & { id: number }) => api.patch<Sprint>(`/sprints/${id}`, input),
      onSuccess: done,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.del(`/sprints/${id}`), onSuccess: done }),
    start: useMutation({
      mutationFn: ({ id, ...input }: StartSprintInput & { id: number }) => api.post<Sprint>(`/sprints/${id}/start`, input),
      onSuccess: done,
    }),
    complete: useMutation({
      mutationFn: ({ id, ...input }: CompleteSprintInput & { id: number }) =>
        api.post<CompleteSprintResult>(`/sprints/${id}/complete`, input),
      onSuccess: done,
    }),
  };
}

export function useSetTransitions(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SetTransitionsInput) => api.put<BoardConfig>(`/projects/${projectKey}/transitions`, input),
    onSuccess: (cfg) => qc.setQueryData(keys.boardConfig(projectKey), cfg),
  });
}

export const useSearch = (query: SearchQuery, enabled = true) =>
  useQuery({
    queryKey: keys.search(query),
    queryFn: () => api.post<Issue[]>('/search', { query }),
    enabled,
    placeholderData: (prev) => prev,
  });

export const useFilters = () => useQuery({ queryKey: keys.filters, queryFn: () => api.get<SavedFilter[]>('/filters') });
export const useFilter = (id: number | undefined) =>
  useQuery({ queryKey: keys.filter(id ?? 0), queryFn: () => api.get<SavedFilter>(`/filters/${id}`), enabled: !!id });

export function useFilterMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: keys.filters });
  return {
    create: useMutation({ mutationFn: (input: SavedFilterInput) => api.post<SavedFilter>('/filters', input), onSuccess: done }),
    update: useMutation({
      mutationFn: ({ id, ...input }: Partial<SavedFilterInput> & { id: number }) => api.patch<SavedFilter>(`/filters/${id}`, input),
      onSuccess: done,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.del(`/filters/${id}`), onSuccess: done }),
  };
}

export const useRecent = (limit = 20) =>
  useQuery({ queryKey: [...keys.recent, limit], queryFn: () => api.get<RecentIssue[]>(`/me/recent${qs({ limit })}`) });

export function useRecordView() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => api.post<void>(`/issues/${key}/view`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.recent }),
  });
}
