import type { CompleteSprintTarget, Sprint } from '@myworkflow/shared';
import { useMemo, useState } from 'react';
import { useBacklog, useSprintMutations } from '../../api/hooks';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { addDaysDateOnly, todayDateOnly } from '../../lib/format';

/** Duraciones (etiquetas en español: se traducen con tr() al pintar). */
const DURATIONS = [
  { value: '1', label: '1 semana' },
  { value: '2', label: '2 semanas' },
  { value: '3', label: '3 semanas' },
  { value: '4', label: '4 semanas' },
  { value: 'custom', label: 'Personalizada' },
];

/** Fecha de fin inclusiva: un sprint de 2 semanas que empieza el lunes 1 termina el domingo 14. */
const endFor = (start: string, weeks: number) => addDaysDateOnly(start, weeks * 7 - 1);

/** Modal para iniciar o editar un sprint. */
export function SprintFormModal({ sprint, projectKey, mode, onClose }: { sprint: Sprint; projectKey: string; mode: 'start' | 'edit'; onClose: () => void }) {
  const m = useSprintMutations(projectKey);
  const toast = useToast();
  const initialStart = sprint.startDate ?? todayDateOnly();
  const [name, setName] = useState(sprint.name);
  const [goal, setGoal] = useState(sprint.goal);
  const [duration, setDuration] = useState(sprint.startDate && sprint.endDate ? 'custom' : '2');
  const [startDate, setStartDate] = useState(initialStart);
  const [endDate, setEndDate] = useState(sprint.endDate ?? endFor(initialStart, 2));
  const [error, setError] = useState<string | null>(null);
  const closed = sprint.state === 'closed';

  const changeStart = (v: string) => {
    setStartDate(v);
    if (duration !== 'custom' && v) setEndDate(endFor(v, Number(duration)));
  };
  const changeDuration = (v: string) => {
    setDuration(v);
    if (v !== 'custom' && startDate) setEndDate(endFor(startDate, Number(v)));
  };

  const submit = async () => {
    setError(null);
    if (!name.trim()) return setError(tr('El nombre es obligatorio'));
    if (mode === 'start' && (!startDate || !endDate)) return setError(tr('Indica las fechas de inicio y fin'));
    if (startDate && endDate && endDate < startDate) return setError(tr('La fecha de fin no puede ser anterior a la de inicio'));
    try {
      if (mode === 'start') {
        await m.start.mutateAsync({ id: sprint.id, name: name.trim(), goal, startDate, endDate });
        toast.success(tr('{name} iniciado', { name: name.trim() }));
      } else {
        await m.update.mutateAsync({
          id: sprint.id,
          name: name.trim(),
          goal,
          ...(closed ? {} : { startDate: startDate || null, endDate: endDate || null }),
        });
        toast.success(tr('Sprint actualizado'));
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      title={mode === 'start' ? tr('Iniciar sprint') : tr('Editar sprint')}
      onClose={onClose}
      width={500}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={m.start.isPending || m.update.isPending}>
            {mode === 'start' ? tr('Iniciar') : tr('Guardar')}
          </button>
        </>
      }
    >
      {mode === 'start' && (
        <p className="muted" style={{ marginTop: 0 }}>
          {sprint.issueCount === 1 ? tr('1 issue entra en este sprint.') : tr('{n} issues entran en este sprint.', { n: sprint.issueCount })}
        </p>
      )}
      <div className="field">
        <label className="required">{tr('Nombre del sprint')}</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
      </div>
      {!closed && (
        <>
          <div className="field">
            <label>{tr('Duración')}</label>
            <select className="select" value={duration} onChange={(e) => changeDuration(e.target.value)}>
              {DURATIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {tr(d.label)}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <div className="field">
              <label className={mode === 'start' ? 'required' : ''}>{tr('Fecha de inicio')}</label>
              <input className="input" type="date" value={startDate} onChange={(e) => changeStart(e.target.value)} />
            </div>
            <div className="field">
              <label className={mode === 'start' ? 'required' : ''}>{tr('Fecha de fin')}</label>
              <input
                className="input"
                type="date"
                value={endDate}
                min={startDate || undefined}
                disabled={duration !== 'custom'}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        </>
      )}
      <div className="field">
        <label>{tr('Objetivo del sprint')}</label>
        <textarea className="textarea" rows={3} value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={2000} />
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}

/** Modal para completar el sprint activo y decidir a dónde van las issues sin terminar. */
export function CompleteSprintModal({ sprint, projectKey, onClose }: { sprint: Sprint; projectKey: string; onClose: () => void }) {
  const { data } = useBacklog(projectKey);
  const m = useSprintMutations(projectKey);
  const toast = useToast();
  const [target, setTarget] = useState<CompleteSprintTarget>('backlog');
  const [error, setError] = useState<string | null>(null);

  const { done, open } = useMemo(() => {
    const issues = (data?.issues ?? []).filter((i) => i.sprint?.id === sprint.id);
    return {
      done: issues.filter((i) => i.status.category === 'done').length,
      open: issues.filter((i) => i.status.category !== 'done').length,
    };
  }, [data, sprint.id]);
  const nextSprint = data?.sprints.find((s) => s.state === 'future');

  const submit = async () => {
    setError(null);
    try {
      const res = await m.complete.mutateAsync({ id: sprint.id, moveOpenTo: target });
      const doneText = res.completedCount === 1 ? tr('1 issue hecha') : tr('{n} issues hechas', { n: res.completedCount });
      let msg = tr('{name} completado: {done}', { name: sprint.name, done: doneText });
      if (res.movedCount) {
        const to = res.movedTo?.name ?? tr('el backlog');
        msg += res.movedCount === 1 ? tr(', 1 movida a {to}', { to }) : tr(', {n} movidas a {to}', { n: res.movedCount, to });
      }
      toast.success(msg);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      title={tr('Completar {name}', { name: sprint.name })}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={m.complete.isPending}>
            {tr('Completar sprint')}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        {tr('Este sprint tiene')} <strong>{done}</strong> {done === 1 ? tr('issue hecha') : tr('issues hechas')} {tr('y')}{' '}
        <strong>{open}</strong> {open === 1 ? tr('issue sin terminar') : tr('issues sin terminar')}.
      </p>
      {open > 0 && (
        <div className="field">
          <label>{tr('Mover las issues sin terminar a')}</label>
          <select className="select" value={target} onChange={(e) => setTarget(e.target.value as CompleteSprintTarget)}>
            <option value="backlog">{tr('Backlog')}</option>
            {nextSprint && <option value="next">{nextSprint.name}</option>}
            <option value="new">{tr('Nuevo sprint')}</option>
          </select>
          <span className="field-hint">{tr('Sus subtareas las acompañan. Las issues hechas quedan registradas en este sprint.')}</span>
        </div>
      )}
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
