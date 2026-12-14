import type { Version } from '@myworkflow/shared';
import { useState } from 'react';
import { useVersionMutations, useVersions } from '../../api/hooks';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { todayDateOnly } from '../../lib/format';

/** Crear o editar una versión. */
export function VersionFormModal({ projectKey, version, onClose }: { projectKey: string; version?: Version; onClose: () => void }) {
  const m = useVersionMutations(projectKey);
  const toast = useToast();
  const [name, setName] = useState(version?.name ?? '');
  const [description, setDescription] = useState(version?.description ?? '');
  const [startDate, setStartDate] = useState(version?.startDate ?? '');
  const [releaseDate, setReleaseDate] = useState(version?.releaseDate ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!name.trim()) return setError('El nombre es obligatorio');
    if (startDate && releaseDate && releaseDate < startDate) return setError('La fecha de publicación no puede ser anterior a la de inicio');
    const input = { name: name.trim(), description, startDate: startDate || null, releaseDate: releaseDate || null };
    try {
      if (version) await m.update.mutateAsync({ id: version.id, ...input });
      else await m.create.mutateAsync(input);
      toast.success(version ? 'Versión actualizada' : `Versión ${input.name} creada`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      title={version ? 'Editar versión' : 'Crear versión'}
      onClose={onClose}
      width={500}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={m.create.isPending || m.update.isPending}>
            {version ? 'Guardar' : 'Crear'}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="required">Nombre</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="p. ej. v1.2" autoFocus />
      </div>
      <div className="row">
        <div className="field">
          <label>Fecha de inicio</label>
          <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className="field">
          <label>Fecha de publicación</label>
          <input className="input" type="date" value={releaseDate} min={startDate || undefined} onChange={(e) => setReleaseDate(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Descripción</label>
        <textarea className="textarea" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}

/** Publicar una versión; si tiene issues abiertas, permite moverlas a otra versión sin publicar. */
export function ReleaseModal({ projectKey, version, onClose }: { projectKey: string; version: Version; onClose: () => void }) {
  const m = useVersionMutations(projectKey);
  const { data: versions = [] } = useVersions(projectKey);
  const toast = useToast();
  const open = version.counts.todo + version.counts.in_progress;
  const targets = versions.filter((v) => v.status === 'unreleased' && v.id !== version.id);
  const [releaseDate, setReleaseDate] = useState(version.releaseDate ?? todayDateOnly());
  const [moveTo, setMoveTo] = useState<string>(targets[0] ? String(targets[0].id) : 'keep');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    try {
      await m.release.mutateAsync({
        id: version.id,
        releaseDate: releaseDate || undefined,
        moveOpenToVersionId: open && moveTo !== 'keep' ? Number(moveTo) : undefined,
      });
      toast.success(`${version.name} publicada`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      title={`Publicar ${version.name}`}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={m.release.isPending}>
            Publicar
          </button>
        </>
      }
    >
      <div className="field">
        <label>Fecha de publicación</label>
        <input className="input" type="date" value={releaseDate} onChange={(e) => setReleaseDate(e.target.value)} />
      </div>
      {open > 0 ? (
        <div className="field">
          <label>
            {open === 1 ? 'Hay 1 issue sin terminar' : `Hay ${open} issues sin terminar`}. ¿Qué hacemos con {open === 1 ? 'ella' : 'ellas'}?
          </label>
          <select className="select" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
            {targets.map((v) => (
              <option key={v.id} value={v.id}>
                Moverlas a {v.name}
              </option>
            ))}
            <option value="keep">Dejarlas en {version.name}</option>
          </select>
        </div>
      ) : (
        <p className="muted">Todas las issues de esta versión están hechas.</p>
      )}
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
