import type { Issue } from '@myworkflow/shared';
import { CalendarClock, SquareSplitVertical } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { IssueTypeIcon, PriorityIcon } from '../../components/icons';
import { tr } from '../../i18n';
import { daysUntil, formatDateOnly } from '../../lib/format';
import styles from './Board.module.css';

export function BoardCard({ issue, dragging, selected }: { issue: Issue; dragging?: boolean; selected?: boolean }) {
  const done = issue.status.category === 'done';
  const due = issue.dueDate && !done ? daysUntil(issue.dueDate) : null;
  return (
    <article className={`${styles.card} ${dragging ? styles.dragging : ''} ${selected ? styles.selected : ''}`}>
      <div className={`${styles.cardTitle} ${done ? styles.cardDone : ''}`}>{issue.title}</div>
      {(issue.parent || issue.labels.length > 0) && (
        <div className={styles.cardTags}>
          {issue.parent && issue.type !== 'subtask' && (
            <span className={styles.epicTag} title={tr('Épica {key}', { key: issue.parent.key })}>
              {issue.parent.title}
            </span>
          )}
          {issue.parent && issue.type === 'subtask' && (
            <span className="chip" title={tr('Issue padre')}>
              {issue.parent.key}
            </span>
          )}
          {issue.labels.slice(0, 3).map((l) => (
            <span key={l} className="chip">
              {l}
            </span>
          ))}
          {issue.labels.length > 3 && <span className="chip">+{issue.labels.length - 3}</span>}
        </div>
      )}
      {due != null && (
        <div className={`${styles.due} ${due < 0 ? styles.overdue : due <= 2 ? styles.dueSoon : ''}`}>
          <CalendarClock size={13} /> {formatDateOnly(issue.dueDate)}
        </div>
      )}
      <div className={styles.cardFooter}>
        <IssueTypeIcon type={issue.type} />
        <span className={`issue-key ${done ? styles.keyDone : ''}`}>{issue.key}</span>
        {issue.subtaskCount > 0 && (
          <span className={styles.subtasks} title={tr('Subtareas hechas')}>
            <SquareSplitVertical size={13} /> {issue.subtaskDoneCount}/{issue.subtaskCount}
          </span>
        )}
        <div className="spacer" />
        {issue.storyPoints != null && <span className="badge" title={tr('Story points')}>{issue.storyPoints}</span>}
        <PriorityIcon priority={issue.priority} />
        <Avatar user={issue.assignee} size={22} />
      </div>
    </article>
  );
}
