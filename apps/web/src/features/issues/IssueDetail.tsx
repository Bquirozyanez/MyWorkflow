import {
  allowedStatusIds,
  ISSUE_TYPE_LABELS,
  ISSUE_TYPES,
  LINK_LABELS,
  LINK_TYPES,
  PRIORITIES,
  PRIORITY_LABELS,
  type IssueDetail as IssueDetailT,
  type IssueRef,
  type IssueType,
  type LinkType,
  type Priority,
  type UpdateIssueInput,
} from '@myworkflow/shared';
import { ChevronDown, Ellipsis, Link2, Maximize2, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  useAddLink,
  useBoardConfig,
  useCreateIssue,
  useDeleteIssue,
  useIssue,
  useMe,
  useProject,
  useProjectIssues,
  useRecordView,
  useRemoveLink,
  useSprints,
  useVersions,
  useUpdateIssue,
} from '../../api/hooks';
import { Avatar } from '../../components/Avatar';
import { Dropdown } from '../../components/Dropdown';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from '../../components/icons';
import { LabelsInput } from '../../components/LabelsInput';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { ConfirmDialog } from '../../components/Modal';
import { RichTextEditor, RichTextView } from '../../components/RichText';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { formatDateTime, formatRelative } from '../../lib/format';
import { Activity } from './Activity';
import { IssuePicker } from './IssuePicker';
import styles from './IssueDetail.module.css';

interface Props {
  issueKey: string;
  mode: 'drawer' | 'page';
  onClose?: () => void;
}

export function IssueDetail({ issueKey, mode, onClose }: Props) {
  const { data: issue, isLoading, error } = useIssue(issueKey);
  if (isLoading) return <Spinner />;
  if (error || !issue) return <ErrorMessage error={error ?? new Error(tr('Issue no encontrada'))} />;
  return <IssueDetailLoaded key={issue.id} issue={issue} mode={mode} onClose={onClose} />;
}

function IssueDetailLoaded({ issue, mode, onClose }: { issue: IssueDetailT; mode: Props['mode']; onClose?: () => void }) {
  const update = useUpdateIssue(issue.key);
  const del = useDeleteIssue();
  const toast = useToast();
  const navigate = useNavigate();
  const { data: project } = useProject(issue.projectKey);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const recordView = useRecordView();

  // "Visto recientemente" (Your work): se registra al abrir la issue.
  useEffect(() => {
    recordView.mutate(issue.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue.key]);

  const save = (patch: UpdateIssueInput) =>
    update.mutateAsync(patch).catch((e: Error) => {
      toast.error(e.message);
      throw e;
    });

  const copyLink = () => {
    const url = `${window.location.origin}/browse/${issue.key}`;
    void navigator.clipboard?.writeText(url).then(() => toast.success(tr('Enlace copiado')));
  };

  const doDelete = async () => {
    try {
      await del.mutateAsync(issue.key);
      toast.success(tr('{key} eliminada', { key: issue.key }));
      setConfirmDelete(false);
      if (mode === 'drawer') onClose?.();
      else navigate(`/projects/${issue.projectKey}/board`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className={`${styles.detail} ${mode === 'page' ? styles.pageMode : ''}`}>
      <div className={styles.topbar}>
        <div className={styles.crumbs}>
          <Link to={`/projects/${issue.projectKey}/board`}>{project?.name ?? issue.projectKey}</Link>
          {issue.parent && (
            <>
              <span>/</span>
              <IssueTypeIcon type={issue.parent.type} size={14} />
              <Link to={`/browse/${issue.parent.key}`}>{issue.parent.key}</Link>
            </>
          )}
          <span>/</span>
          <IssueTypeIcon type={issue.type} size={14} />
          <Link to={`/browse/${issue.key}`}>{issue.key}</Link>
        </div>
        <div className="spacer" />
        <button className="btn btn-subtle btn-icon btn-sm" onClick={copyLink} title={tr('Copiar enlace')}>
          <Link2 size={16} />
        </button>
        {mode === 'drawer' && (
          <Link className="btn btn-subtle btn-icon btn-sm" to={`/browse/${issue.key}`} title={tr('Abrir en página completa')}>
            <Maximize2 size={15} />
          </Link>
        )}
        <Dropdown
          align="right"
          trigger={({ toggle }) => (
            <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} title={tr('Más acciones')}>
              <Ellipsis size={16} />
            </button>
          )}
          items={[{ key: 'del', label: <><Trash2 size={14} /> {tr('Eliminar')}</>, danger: true, onSelect: () => setConfirmDelete(true) }]}
        />
        {onClose && (
          <button className="btn btn-subtle btn-icon btn-sm" onClick={onClose} title={tr('Cerrar')}>
            <X size={17} />
          </button>
        )}
      </div>

      <div className={styles.columns}>
        <div className={styles.main}>
          <InlineTitle value={issue.title} onSave={(title) => save({ title })} />
          <Description issue={issue} onSave={(descriptionHtml) => save({ descriptionHtml })} />
          <ChildIssues issue={issue} />
          <LinkedIssues issue={issue} />
          <Activity issueKey={issue.key} />
        </div>

        <aside className={styles.side}>
          <StatusButton issue={issue} onChange={(statusId) => save({ statusId })} />
          <DetailsPanel issue={issue} save={save} />
          <div className={styles.timestamps}>
            <div>{tr('Creada {date}', { date: formatDateTime(issue.createdAt) })}</div>
            <div>{tr('Actualizada {date}', { date: formatRelative(issue.updatedAt) })}</div>
            {issue.resolvedAt && <div>{tr('Resuelta {date}', { date: formatDateTime(issue.resolvedAt) })}</div>}
          </div>
        </aside>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title={tr('¿Eliminar {key}?', { key: issue.key })}
          message={
            <p>
              {tr('Se eliminará la issue con sus comentarios e historial')}
              {issue.subtaskCount > 0 && <> {tr('y sus')} <strong>{tr('{n} subtareas', { n: issue.subtaskCount })}</strong></>}. {tr('No se puede deshacer.')}
            </p>
          }
          confirmLabel={tr('Eliminar')}
          danger
          busy={del.isPending}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}

// ---- Título y descripción --------------------------------------------------------

function InlineTitle({ value, onSave }: { value: string; onSave: (v: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const commit = async () => {
    const v = draft.trim();
    if (v && v !== value) await onSave(v).catch(() => setDraft(value));
    setEditing(false);
  };
  if (editing) {
    return (
      <textarea
        className={`textarea ${styles.titleInput}`}
        value={draft}
        autoFocus
        rows={2}
        maxLength={255}
        onChange={(e) => setDraft(e.target.value.replace(/\n/g, ' '))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void commit();
          } else if (e.key === 'Escape') {
            setDraft(value);
            setEditing(false);
          }
        }}
      />
    );
  }
  return (
    <h1
      className={styles.title}
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
      title={tr('Haz clic para editar')}
    >
      {value}
    </h1>
  );
}

function Description({ issue, onSave }: { issue: IssueDetailT; onSave: (html: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(issue.descriptionHtml);
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{tr('Descripción')}</h3>
      {editing ? (
        <>
          <RichTextEditor initialHtml={issue.descriptionHtml} onChange={setDraft} autoFocus minHeight={140} />
          <div className={styles.editorActions}>
            <button
              className="btn btn-primary btn-sm"
              onClick={async () => {
                await onSave(draft).then(() => setEditing(false), () => {});
              }}
            >
              {tr('Guardar')}
            </button>
            <button className="btn btn-subtle btn-sm" onClick={() => setEditing(false)}>
              {tr('Cancelar')}
            </button>
          </div>
        </>
      ) : (
        <div
          className={styles.editable}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a')) return;
            setDraft(issue.descriptionHtml);
            setEditing(true);
          }}
        >
          <RichTextView html={issue.descriptionHtml} emptyText={tr('Añade una descripción…')} />
        </div>
      )}
    </section>
  );
}

// ---- Subtareas / hijas de la épica --------------------------------------------------

function ChildIssues({ issue }: { issue: IssueDetailT }) {
  const create = useCreateIssue();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const isEpic = issue.type === 'epic';
  const [childType, setChildType] = useState<IssueType>(isEpic ? 'story' : 'subtask');
  if (issue.type === 'subtask') return null;

  const done = issue.children.filter((c) => c.status.category === 'done').length;
  const pct = issue.children.length ? Math.round((done / issue.children.length) * 100) : 0;

  const submit = async () => {
    if (!title.trim()) return;
    try {
      await create.mutateAsync({ projectKey: issue.projectKey, type: childType, title: title.trim(), parentId: issue.id });
      setTitle('');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h3 className={styles.sectionTitle}>{isEpic ? tr('Issues de la épica') : tr('Subtareas')}</h3>
        <div className="spacer" />
        <button className="btn btn-subtle btn-sm" onClick={() => setAdding(true)} title={tr('Añadir')}>
          <Plus size={15} /> {isEpic ? tr('Añadir issue') : tr('Crear subtarea')}
        </button>
      </div>
      {issue.children.length > 0 && (
        <div className={styles.progress} title={tr('{done} de {total} hechas', { done, total: issue.children.length })}>
          <div className={styles.progressBar} style={{ width: `${pct}%` }} />
          <span className="small muted">{tr('{pct}% hecho', { pct })}</span>
        </div>
      )}
      <IssueRefList items={issue.children} />
      {adding && (
        <div className={styles.inlineCreate}>
          {isEpic && (
            <select className="select select-sm" style={{ width: 120 }} value={childType} onChange={(e) => setChildType(e.target.value as IssueType)}>
              {(['story', 'task', 'bug'] as const).map((t) => (
                <option key={t} value={t}>
                  {tr(ISSUE_TYPE_LABELS[t])}
                </option>
              ))}
            </select>
          )}
          <input
            className="input input-sm"
            autoFocus
            placeholder={tr('¿Qué hay que hacer?')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit();
              if (e.key === 'Escape') setAdding(false);
            }}
          />
          <button className="btn btn-primary btn-sm" onClick={submit} disabled={create.isPending}>
            {tr('Crear')}
          </button>
          <button className="btn btn-subtle btn-sm" onClick={() => setAdding(false)}>
            {tr('Cancelar')}
          </button>
        </div>
      )}
    </section>
  );
}

function IssueRefList({ items, onRemove, labelFor }: { items: IssueRef[]; onRemove?: (i: number) => void; labelFor?: (i: number) => string }) {
  if (!items.length) return null;
  return (
    <ul className={styles.refList}>
      {items.map((it, idx) => (
        <li key={`${it.id}-${idx}`} className={styles.refRow}>
          {labelFor && <span className={`${styles.linkLabel} small muted`}>{labelFor(idx)}</span>}
          <IssueTypeIcon type={it.type} />
          <Link to={`/browse/${it.key}`} className="issue-key">
            {it.key}
          </Link>
          <span className={`truncate ${it.status.category === 'done' ? styles.doneTitle : ''}`}>{it.title}</span>
          <div className="spacer" />
          <StatusLozenge name={it.status.name} category={it.status.category} />
          {onRemove && (
            <button className="btn btn-subtle btn-icon btn-sm" onClick={() => onRemove(idx)} title={tr('Quitar enlace')}>
              <X size={14} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

// ---- Enlaces ----------------------------------------------------------------------

type LinkChoice = `${LinkType}:${'outward' | 'inward'}`;
const LINK_CHOICES: { value: LinkChoice; label: string }[] = LINK_TYPES.flatMap((t) =>
  t === 'relates'
    ? [{ value: `${t}:outward` as LinkChoice, label: LINK_LABELS[t].outward }]
    : [
        { value: `${t}:outward` as LinkChoice, label: LINK_LABELS[t].outward },
        { value: `${t}:inward` as LinkChoice, label: LINK_LABELS[t].inward },
      ]
);

function LinkedIssues({ issue }: { issue: IssueDetailT }) {
  const add = useAddLink();
  const remove = useRemoveLink(issue.key);
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [choice, setChoice] = useState<LinkChoice>('relates:outward');
  const [target, setTarget] = useState<IssueRef | null>(null);

  const submit = async () => {
    if (!target) return;
    const [type, dir] = choice.split(':') as [LinkType, 'outward' | 'inward'];
    try {
      await add.mutateAsync(
        dir === 'outward'
          ? { sourceKey: issue.key, targetKey: target.key, type }
          : { sourceKey: target.key, targetKey: issue.key, type }
      );
      setTarget(null);
      setAdding(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <h3 className={styles.sectionTitle}>{tr('Issues enlazadas')}</h3>
        <div className="spacer" />
        <button className="btn btn-subtle btn-sm" onClick={() => setAdding(true)}>
          <Plus size={15} /> {tr('Enlazar')}
        </button>
      </div>
      <IssueRefList
        items={issue.links.map((l) => l.issue)}
        labelFor={(i) => tr(LINK_LABELS[issue.links[i]!.type][issue.links[i]!.direction])}
        onRemove={(i) => remove.mutate(issue.links[i]!.id, { onError: (e) => toast.error(e.message) })}
      />
      {adding && (
        <div className={styles.inlineCreate}>
          <select className="select select-sm" style={{ width: 170 }} value={choice} onChange={(e) => setChoice(e.target.value as LinkChoice)}>
            {LINK_CHOICES.map((c) => (
              <option key={c.value} value={c.value}>
                {tr(c.label)}
              </option>
            ))}
          </select>
          <IssuePicker value={target} onChange={setTarget} excludeIds={[issue.id]} />
          <button className="btn btn-primary btn-sm" onClick={submit} disabled={!target || add.isPending}>
            {tr('Enlazar')}
          </button>
          <button className="btn btn-subtle btn-sm" onClick={() => setAdding(false)}>
            {tr('Cancelar')}
          </button>
        </div>
      )}
    </section>
  );
}

// ---- Panel lateral ---------------------------------------------------------------

function StatusButton({ issue, onChange }: { issue: IssueDetailT; onChange: (statusId: number) => Promise<unknown> }) {
  const { data: config } = useBoardConfig(issue.projectKey);
  const allowed = config ? allowedStatusIds(config, issue.status.id) : new Set<number>();
  return (
    <Dropdown
      trigger={({ toggle }) => (
        <button className={`btn ${styles.statusBtn} ${styles[`status_${issue.status.category}`]}`} onClick={toggle}>
          {issue.status.name} <ChevronDown size={15} />
        </button>
      )}
      header={tr('Cambiar estado')}
      items={(config?.statuses ?? [])
        .filter((s) => s.id !== issue.status.id)
        .map((s) => ({
          key: s.id,
          label: <StatusLozenge name={s.name} category={s.category} />,
          disabled: !allowed.has(s.id),
          title: allowed.has(s.id) ? undefined : tr('El workflow no permite esta transición'),
          onSelect: () => void onChange(s.id).catch(() => {}),
        }))}
    />
  );
}

function SprintField({ issue, onChange }: { issue: IssueDetailT; onChange: (id: number | null) => void }) {
  const { data: sprints = [] } = useSprints(issue.projectKey);
  if (issue.type === 'epic') return null;
  if (issue.type === 'subtask') {
    return (
      <Field label={tr('Sprint')}>
        <span className={issue.sprint ? '' : 'muted'} title={tr('Las subtareas siguen el sprint de su issue padre')}>
          {issue.sprint?.name ?? tr('Backlog')}
        </span>
      </Field>
    );
  }
  const current = issue.sprint;
  const options = current && !sprints.some((s) => s.id === current.id) ? [current, ...sprints] : sprints;
  return (
    <Field label={tr('Sprint')}>
      <select
        className={`select select-sm ${styles.subtle}`}
        value={current?.id ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">{tr('Backlog')}</option>
        {options.map((s) => (
          <option key={s.id} value={s.id} disabled={s.state === 'closed'}>
            {s.name}
            {s.state === 'active' ? ` ${tr('(activo)')}` : s.state === 'closed' ? ` ${tr('(cerrado)')}` : ''}
          </option>
        ))}
      </select>
    </Field>
  );
}

function VersionField({ issue, onChange }: { issue: IssueDetailT; onChange: (id: number | null) => void }) {
  const { data: versions = [] } = useVersions(issue.projectKey);
  const current = issue.fixVersion;
  const options = versions.filter((v) => v.status !== 'archived' || v.id === current?.id);
  return (
    <Field label={tr('Versión')}>
      <select
        className={`select select-sm ${styles.subtle}`}
        value={current?.id ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">{tr('Ninguna')}</option>
        {options.map((v) => (
          <option key={v.id} value={v.id} disabled={v.status === 'archived'}>
            {v.name}
            {v.status === 'released' ? ` ${tr('(publicada)')}` : v.status === 'archived' ? ` ${tr('(archivada)')}` : ''}
          </option>
        ))}
      </select>
    </Field>
  );
}

function DetailsPanel({ issue, save }: { issue: IssueDetailT; save: (p: UpdateIssueInput) => Promise<unknown> }) {
  const { data: me } = useMe();
  const { data: projectIssues = [] } = useProjectIssues(issue.projectKey);
  const [points, setPoints] = useState(issue.storyPoints?.toString() ?? '');
  const [editingLabels, setEditingLabels] = useState(false);
  const [labels, setLabels] = useState(issue.labels);
  const labelsRef = useRef(issue.labels);
  const quiet = (p: UpdateIssueInput) => void save(p).catch(() => {});

  const parentOptions =
    issue.type === 'epic'
      ? []
      : projectIssues.filter((i) =>
          issue.type === 'subtask' ? ['story', 'task', 'bug'].includes(i.type) && i.id !== issue.id : i.type === 'epic'
        );

  return (
    <div className={styles.detailsBox}>
      <div className={styles.detailsTitle}>{tr('Detalles')}</div>

      <Field label={tr('Responsable')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Avatar user={issue.assignee} />
          <select className={`select select-sm ${styles.subtle}`} value={issue.assignee?.id ?? ''} onChange={(e) => quiet({ assigneeId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{tr('Sin asignar')}</option>
            {me && <option value={me.id}>{me.name}</option>}
          </select>
        </div>
        {me && issue.assignee?.id !== me.id && (
          <button className={styles.linkBtn} onClick={() => quiet({ assigneeId: me.id })}>
            {tr('Asignarme')}
          </button>
        )}
      </Field>

      <Field label={tr('Prioridad')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <PriorityIcon priority={issue.priority} />
          <select className={`select select-sm ${styles.subtle}`} value={issue.priority} onChange={(e) => quiet({ priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {tr(PRIORITY_LABELS[p])}
              </option>
            ))}
          </select>
        </div>
      </Field>

      <Field label={tr('Tipo')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <IssueTypeIcon type={issue.type} />
          <select className={`select select-sm ${styles.subtle}`} value={issue.type} onChange={(e) => quiet({ type: e.target.value as IssueType })}>
            {ISSUE_TYPES.map((t) => (
              <option key={t} value={t}>
                {tr(ISSUE_TYPE_LABELS[t])}
              </option>
            ))}
          </select>
        </div>
      </Field>

      <Field label={tr('Etiquetas')}>
        {editingLabels ? (
          <LabelsInput
            value={labels}
            onChange={(v) => {
              labelsRef.current = v;
              setLabels(v);
            }}
            autoFocus
            onBlur={() => {
              setEditingLabels(false);
              const next = labelsRef.current;
              if (next.join('|') !== issue.labels.join('|')) quiet({ labels: next });
            }}
          />
        ) : (
          <div
            className={styles.editableField}
            onClick={() => {
              setLabels(issue.labels);
              labelsRef.current = issue.labels;
              setEditingLabels(true);
            }}
          >
            {issue.labels.length ? issue.labels.map((l) => <span key={l} className="chip">{l}</span>) : <span className="muted">{tr('Ninguna')}</span>}
          </div>
        )}
      </Field>

      {issue.type !== 'epic' && (
        <Field label={issue.type === 'subtask' ? tr('Padre') : tr('Épica')}>
          <select
            className={`select select-sm ${styles.subtle}`}
            value={issue.parent?.id ?? ''}
            onChange={(e) => quiet({ parentId: e.target.value ? Number(e.target.value) : null })}
          >
            {issue.type !== 'subtask' && <option value="">{tr('Sin épica')}</option>}
            {parentOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.key} · {p.title}
              </option>
            ))}
          </select>
        </Field>
      )}

      <SprintField issue={issue} onChange={(sprintId) => quiet({ sprintId })} />
      <VersionField issue={issue} onChange={(fixVersionId) => quiet({ fixVersionId })} />

      <Field label={tr('Story points')}>
        <input
          className={`input input-sm ${styles.subtle}`}
          type="number"
          min={0}
          step={0.5}
          value={points}
          placeholder={tr('Ninguno')}
          onChange={(e) => setPoints(e.target.value)}
          onBlur={() => {
            const v = points === '' ? null : Number(points);
            if (v !== issue.storyPoints) quiet({ storyPoints: v });
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </Field>

      <Field label={tr('Fecha de inicio')}>
        <input className={`input input-sm ${styles.subtle}`} type="date" value={issue.startDate ?? ''} onChange={(e) => quiet({ startDate: e.target.value || null })} />
      </Field>
      <Field label={tr('Fecha límite')}>
        <input className={`input input-sm ${styles.subtle}`} type="date" value={issue.dueDate ?? ''} onChange={(e) => quiet({ dueDate: e.target.value || null })} />
      </Field>

      <Field label={tr('Informador')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Avatar user={issue.reporter} />
          {issue.reporter?.name ?? tr('Nadie')}
        </div>
      </Field>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.detailRow}>
      <div className={styles.detailLabel}>{label}</div>
      <div className={styles.detailValue}>{children}</div>
    </div>
  );
}
