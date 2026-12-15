import { ISSUE_TYPE_LABELS, ISSUE_TYPES, PRIORITIES, PRIORITY_LABELS, type IssueType, type Priority } from '@myworkflow/shared';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useBoardConfig, useCreateIssue, useMe, useProjectIssues, useProjects, useSprints, useVersions } from '../../api/hooks';
import type { CreateIssueDefaults } from '../../app/CreateIssueContext';
import { IssueTypeIcon } from '../../components/icons';
import { LabelsInput } from '../../components/LabelsInput';
import { Modal } from '../../components/Modal';
import { RichTextEditor } from '../../components/RichText';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';

export function CreateIssueModal({ defaults, onClose }: { defaults: CreateIssueDefaults; onClose: () => void }) {
  const { data: projects = [] } = useProjects();
  const { data: me } = useMe();
  const toast = useToast();
  const create = useCreateIssue();

  const [projectKey, setProjectKey] = useState(defaults.projectKey ?? '');
  const effectiveProject = projectKey || projects[0]?.key || '';
  const [type, setType] = useState<IssueType>(defaults.type ?? 'task');
  const [title, setTitle] = useState('');
  const [descriptionHtml, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [assigneeId, setAssigneeId] = useState<number | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [parentId, setParentId] = useState<number | null>(defaults.parentId ?? null);
  const [statusId, setStatusId] = useState<number | null>(defaults.statusId ?? null);
  const [sprintId, setSprintId] = useState<number | null>(defaults.sprintId ?? null);
  const [fixVersionId, setFixVersionId] = useState<number | null>(null);
  const [storyPoints, setStoryPoints] = useState('');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [createAnother, setCreateAnother] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editorKey, setEditorKey] = useState(0);

  const { data: projectIssues = [] } = useProjectIssues(effectiveProject);
  const { data: config } = useBoardConfig(effectiveProject);
  const { data: sprints = [] } = useSprints(effectiveProject);
  const { data: versions = [] } = useVersions(effectiveProject);
  // Épicas no van a sprints; las subtareas heredan el de su padre.
  const sprintSelectable = type !== 'epic' && type !== 'subtask';

  const parentOptions = useMemo(() => {
    if (type === 'epic') return [];
    if (type === 'subtask') return projectIssues.filter((i) => ['story', 'task', 'bug'].includes(i.type));
    return projectIssues.filter((i) => i.type === 'epic');
  }, [projectIssues, type]);

  const changeType = (t: IssueType) => {
    setType(t);
    // El padre elegido puede dejar de ser válido con el nuevo tipo.
    setParentId(null);
  };

  const submit = async () => {
    setError(null);
    if (!title.trim()) return setError(tr('El resumen es obligatorio'));
    if (type === 'subtask' && !parentId) return setError(tr('Una subtarea necesita una issue padre'));
    try {
      const issue = await create.mutateAsync({
        projectKey: effectiveProject,
        type,
        title: title.trim(),
        descriptionHtml,
        priority,
        assigneeId,
        labels,
        parentId,
        statusId: statusId ?? undefined,
        sprintId: sprintSelectable ? sprintId : null,
        fixVersionId,
        storyPoints: storyPoints === '' ? null : Number(storyPoints),
        startDate: startDate || null,
        dueDate: dueDate || null,
      });
      toast.success(
        <span>
          {tr('Creada')} <Link to={`/browse/${issue.key}`}>{issue.key}</Link>: {issue.title}
        </span>
      );
      if (createAnother) {
        setTitle('');
        setDescription('');
        setEditorKey((k) => k + 1);
      } else onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('No se pudo crear la issue'));
    }
  };

  return (
    <Modal
      title={tr('Crear issue')}
      onClose={onClose}
      width={640}
      footer={
        <>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginRight: 'auto' }} className="small">
            <input type="checkbox" checked={createAnother} onChange={(e) => setCreateAnother(e.target.checked)} />
            {tr('Crear otra')}
          </label>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={create.isPending || !effectiveProject}>
            {tr('Crear')}
          </button>
        </>
      }
    >
      {projects.length === 0 ? (
        <p>
          {tr('Primero crea un proyecto en')} <Link to="/projects" onClick={onClose}>{tr('Projects')}</Link>.
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="row">
            <div className="field">
              <label className="required">{tr('Proyecto')}</label>
              <select className="select" value={effectiveProject} onChange={(e) => { setProjectKey(e.target.value); setParentId(null); setStatusId(null); setSprintId(null); setFixVersionId(null); }}>
                {projects.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name} ({p.key})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="required">{tr('Tipo de issue')}</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <IssueTypeIcon type={type} size={20} />
                <select className="select" value={type} onChange={(e) => changeType(e.target.value as IssueType)}>
                  {ISSUE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {tr(ISSUE_TYPE_LABELS[t])}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="field">
            <label className="required">{tr('Resumen')}</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus maxLength={255} />
          </div>

          <div className="field">
            <label>{tr('Descripción')}</label>
            <RichTextEditor key={editorKey} initialHtml="" onChange={setDescription} minHeight={100} />
          </div>

          {type !== 'epic' && (
            <div className="field">
              <label className={type === 'subtask' ? 'required' : ''}>{type === 'subtask' ? tr('Issue padre') : tr('Épica')}</label>
              <select className="select" value={parentId ?? ''} onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{type === 'subtask' ? tr('Elige una issue…') : tr('Sin épica')}</option>
                {parentOptions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.key} · {i.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="row">
            <div className="field">
              <label>{tr('Estado')}</label>
              <select className="select" value={statusId ?? ''} onChange={(e) => setStatusId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{tr('Estado inicial')}</option>
                {config?.statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{tr('Prioridad')}</label>
              <select className="select" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {tr(PRIORITY_LABELS[p])}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="row">
            <div className="field">
              <label>{tr('Responsable')}</label>
              <select className="select" value={assigneeId ?? ''} onChange={(e) => setAssigneeId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{tr('Sin asignar')}</option>
                {me && <option value={me.id}>{me.name}</option>}
              </select>
              {me && assigneeId !== me.id && (
                <button type="button" className="btn btn-subtle btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAssigneeId(me.id)}>
                  {tr('Asignarme')}
                </button>
              )}
            </div>
            <div className="field">
              <label>{tr('Story points')}</label>
              <input className="input" type="number" min={0} step={0.5} value={storyPoints} onChange={(e) => setStoryPoints(e.target.value)} />
            </div>
          </div>

          <div className="row">
            <div className="field">
              <label>{tr('Sprint')}</label>
              <select
                className="select"
                value={sprintSelectable ? (sprintId ?? '') : ''}
                disabled={!sprintSelectable}
                onChange={(e) => setSprintId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">{type === 'subtask' ? tr('El de su issue padre') : type === 'epic' ? tr('Las épicas no van a sprints') : tr('Backlog')}</option>
                {sprintSelectable &&
                  sprints.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.state === 'active' ? ` ${tr('(activo)')}` : ''}
                    </option>
                  ))}
              </select>
            </div>
            <div className="field">
              <label>{tr('Versión')}</label>
              <select className="select" value={fixVersionId ?? ''} onChange={(e) => setFixVersionId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{tr('Ninguna')}</option>
                {versions
                  .filter((v) => v.status !== 'archived')
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                      {v.status === 'released' ? ` ${tr('(publicada)')}` : ''}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label>{tr('Etiquetas')}</label>
            <LabelsInput value={labels} onChange={setLabels} />
          </div>

          <div className="row">
            <div className="field">
              <label>{tr('Fecha de inicio')}</label>
              <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="field">
              <label>{tr('Fecha límite')}</label>
              <input className="input" type="date" value={dueDate} min={startDate || undefined} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          {error && <div className="field-error">{error}</div>}
          <button type="submit" hidden />
        </form>
      )}
    </Modal>
  );
}
