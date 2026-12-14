import type { IssueType } from '@myworkflow/shared';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CreateIssueModal } from '../features/issues/CreateIssueModal';

export interface CreateIssueDefaults {
  projectKey?: string;
  type?: IssueType;
  parentId?: number;
  statusId?: number;
  sprintId?: number | null;
}

const Ctx = createContext<(defaults?: CreateIssueDefaults) => void>(() => {});

export function CreateIssueProvider({ children }: { children: ReactNode }) {
  const [defaults, setDefaults] = useState<CreateIssueDefaults | null>(null);
  const open = useCallback((d: CreateIssueDefaults = {}) => setDefaults(d), []);
  return (
    <Ctx.Provider value={open}>
      {children}
      {defaults && <CreateIssueModal defaults={defaults} onClose={() => setDefaults(null)} />}
    </Ctx.Provider>
  );
}

export const useOpenCreateIssue = () => useContext(Ctx);
