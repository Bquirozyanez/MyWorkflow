import type { Issue } from '@myworkflow/shared';
import type { NodeProps } from '@xyflow/react';
import { CalendarDays, CircleHelp } from 'lucide-react';
import { createContext, memo, useContext } from 'react';
import { Avatar } from '../../../components/Avatar';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from '../../../components/icons';
import { tr } from '../../../i18n';
import { daysUntil, parseDateOnly, dtf } from '../../../lib/format';
import type { BoardNode } from '../model';
import { Handles, Resizer } from './common';

export interface IssueCardData extends Record<string, unknown> {
  issueId: number;
  /** Clave al crear la tarjeta (se muestra si la issue ya no existe). */
  issueKey?: string;
}

/** Issues de las tarjetas, cargadas de una vez por la pizarra (se refrescan al cambiar una issue). */
export const BoardIssuesContext = createContext<{ issues: Map<number, Issue>; loading: boolean }>({ issues: new Map(), loading: false });

const dateFmt = dtf({ day: 'numeric', month: 'short' });

export const IssueCardNode = memo(function IssueCardNode({ data, selected, width }: NodeProps<BoardNode>) {
  const d = data as IssueCardData;
  const { issues, loading } = useContext(BoardIssuesContext);
  const issue = issues.get(d.issueId);
  const w = width ?? 260;

  if (!issue) {
    return (
      <div className="wb-card wb-card-missing" style={{ width: w }}>
        <Resizer selected={selected} minWidth={200} minHeight={40} />
        {loading ? (
          <span className="muted small">{d.issueKey ? tr('Cargando {key}…', { key: d.issueKey }) : tr('Cargando issue…')}</span>
        ) : (
          <>
            <CircleHelp size={16} />
            <span className="small">
              <strong>{d.issueKey ?? tr('Issue')}</strong> {tr('no encontrada (se borró o el proyecto ya no existe).')}
            </span>
          </>
        )}
        <Handles />
      </div>
    );
  }

  const done = issue.status.category === 'done';
  const due = issue.dueDate ? daysUntil(issue.dueDate) : null;
  const overdue = due !== null && due < 0 && !done;
  return (
    <div className={`wb-card ${done ? 'wb-card-done' : ''}`} style={{ width: w }} title={tr('Doble clic para abrir el detalle')}>
      <Resizer selected={selected} minWidth={200} minHeight={60} />
      <div className="wb-card-top">
        <IssueTypeIcon type={issue.type} size={16} />
        <span className="wb-card-key">{issue.key}</span>
        <span className="spacer" />
        <PriorityIcon priority={issue.priority} size={15} />
      </div>
      <div className="wb-card-title">{issue.title}</div>
      <div className="wb-card-bottom">
        <StatusLozenge name={issue.status.name} category={issue.status.category} />
        <span className="spacer" />
        {issue.storyPoints != null && <span className="wb-card-points" title={tr('Story points')}>{issue.storyPoints}</span>}
        {issue.dueDate && (
          <span className={`wb-card-due ${overdue ? 'wb-card-overdue' : ''}`} title={overdue ? tr('Vencida') : tr('Fecha límite')}>
            <CalendarDays size={12} /> {dateFmt.format(parseDateOnly(issue.dueDate))}
          </span>
        )}
        <Avatar user={issue.assignee} size={20} />
      </div>
      <Handles />
    </div>
  );
});
