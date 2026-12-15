import {
  ISSUE_TYPE_LABELS,
  PRIORITY_LABELS,
  type IssueType,
  type Priority,
  type StatusCategory,
} from '@myworkflow/shared';
import {
  Bookmark,
  Bug,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Equal,
  Layers,
  SquareSplitVertical,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { tr } from '../i18n';

const TYPE_ICON: Record<IssueType, { icon: LucideIcon; color: string }> = {
  epic: { icon: Zap, color: 'var(--type-epic)' },
  story: { icon: Bookmark, color: 'var(--type-story)' },
  task: { icon: Check, color: 'var(--type-task)' },
  bug: { icon: Bug, color: 'var(--type-bug)' },
  subtask: { icon: SquareSplitVertical, color: 'var(--type-subtask)' },
};

/** Icono cuadrado de color para el tipo de issue. */
export function IssueTypeIcon({ type, size = 16 }: { type: IssueType; size?: number }) {
  const { icon: Icon, color } = TYPE_ICON[type];
  const style: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: size,
    height: size,
    borderRadius: 3,
    background: color,
    color: '#fff',
    flexShrink: 0,
  };
  return (
    <span style={style} title={tr(ISSUE_TYPE_LABELS[type])} aria-label={tr(ISSUE_TYPE_LABELS[type])}>
      <Icon size={size - 5} strokeWidth={2.8} />
    </span>
  );
}

const PRIORITY_ICON: Record<Priority, { icon: LucideIcon; color: string }> = {
  highest: { icon: ChevronsUp, color: '#c93a32' },
  high: { icon: ChevronUp, color: '#e0663a' },
  medium: { icon: Equal, color: '#d39b14' },
  low: { icon: ChevronDown, color: '#3a78d8' },
  lowest: { icon: ChevronsDown, color: '#6c8fc4' },
};

export function PriorityIcon({ priority, size = 16 }: { priority: Priority; size?: number }) {
  const { icon: Icon, color } = PRIORITY_ICON[priority];
  return (
    <Icon
      size={size}
      color={color}
      strokeWidth={2.6}
      aria-label={tr('Prioridad {priority}', { priority: tr(PRIORITY_LABELS[priority]) })}
      style={{ flexShrink: 0 }}
    >
      <title>{tr('Prioridad: {priority}', { priority: tr(PRIORITY_LABELS[priority]) })}</title>
    </Icon>
  );
}

export function StatusLozenge({ name, category }: { name: string; category: StatusCategory }) {
  return <span className={`lozenge lozenge-${category}`}>{name}</span>;
}

export const EpicIcon = Layers;
