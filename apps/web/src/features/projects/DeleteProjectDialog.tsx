import type { Project } from '@myworkflow/shared';
import { useState } from 'react';
import { useDeleteProject } from '../../api/hooks';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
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
      toast.success(tr('«{name}» eliminado', { name: project.name }));
      onDeleted?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      title={tr('Eliminar el proyecto {name}', { name: project.name })}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-danger" onClick={submit} disabled={!matches || del.isPending}>
            {tr('Eliminar definitivamente')}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        {tr('Se borrarán')} <strong>{tr('todas sus issues')}</strong>{' '}
        {tr('({n}), comentarios, historial, sprints, versiones y la configuración del board.', { n: project.issueCount })}{' '}
        <strong>{tr('No se puede deshacer.')}</strong>
      </p>
      <p>
        {tr('Si solo quieres quitarlo de en medio, mejor')} <em>{tr('archívalo')}</em>. {tr('Si quieres conservar una copia,')}{' '}
        <button
          type="button"
          className="btn btn-subtle btn-sm"
          style={{ padding: '0 4px', height: 'auto', verticalAlign: 'baseline' }}
          onClick={() =>
            void downloadFromApi(`/export/json?project=${project.key}`, {}, `${project.key}.json`).catch((e: Error) => toast.error(e.message))
          }
        >
          {tr('expórtalo a JSON')}
        </button>{' '}
        {tr('antes.')}
      </p>
      <div className="field">
        <label>
          {tr('Escribe')} <span className="mono">{project.key}</span> {tr('para confirmar')}
        </label>
        <input
          className="input"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && matches && void submit()}
          autoFocus
          aria-label={tr('Clave del proyecto')}
        />
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
