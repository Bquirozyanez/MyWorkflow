import type { Project } from '@myworkflow/shared';
import { useState } from 'react';
import { useDeleteProject } from '../../api/hooks';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { downloadFromApi } from '../transfer/download';

/** Confirmación para eliminar un proyecto: hay que escribir su clave. */
export function DeleteProjectDialog({ project, onClose, onDeleted }: { project: Project; onClose: () => void; onDeleted?: () => void }) {
  const del = useDeleteProject();
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toUpperCase() === project.key;

  const submit = async () => {
    setError(null);
    try {
      await del.mutateAsync({ key: project.key, confirm: typed });
      toast.success(`«${project.name}» eliminado`);
      onDeleted?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      title={`Eliminar el proyecto ${project.name}`}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-danger" onClick={submit} disabled={!matches || del.isPending}>
            Eliminar definitivamente
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        Se borrarán <strong>todas sus issues</strong> ({project.issueCount}), comentarios, historial, sprints, versiones y la configuración del
        board. <strong>No se puede deshacer.</strong>
      </p>
      <p>
        Si solo quieres quitarlo de en medio, mejor <em>archívalo</em>. Si quieres conservar una copia,{' '}
        <button
          type="button"
          className="btn btn-subtle btn-sm"
          style={{ padding: '0 4px', height: 'auto', verticalAlign: 'baseline' }}
          onClick={() =>
            void downloadFromApi(`/export/json?project=${project.key}`, {}, `${project.key}.json`).catch((e: Error) => toast.error(e.message))
          }
        >
          expórtalo a JSON
        </button>{' '}
        antes.
      </p>
      <div className="field">
        <label>
          Escribe <span className="mono">{project.key}</span> para confirmar
        </label>
        <input
          className="input"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && matches && void submit()}
          autoFocus
          aria-label="Clave del proyecto"
        />
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
