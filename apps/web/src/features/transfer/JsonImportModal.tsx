import { PROJECT_KEY_REGEX, type JsonImportResult } from '@myworkflow/shared';
import { useQueryClient } from '@tanstack/react-query';
import { FileUp } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';

interface Inspection {
  projects: { key: string; name: string; issues: number; exists: boolean }[];
  filters: number;
  dashboards: number;
  whiteboards: number;
}

/** Importa una exportación JSON de MyWorkflow como proyectos nuevos (pide otra clave si ya existe). */
export function JsonImportModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [data, setData] = useState<unknown>(null);
  const [fileName, setFileName] = useState('');
  const [info, setInfo] = useState<Inspection | null>(null);
  const [keyMap, setKeyMap] = useState<Record<string, string>>({});
  const [includeFilters, setIncludeFilters] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setInfo(null);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const res = await api.post<Inspection>('/import/json/inspect', parsed);
      setData(parsed);
      setFileName(file.name);
      setInfo(res);
      // Sugerencia para las claves que ya existen: KEY2, KEY3…
      setKeyMap(Object.fromEntries(res.projects.filter((p) => p.exists).map((p) => [p.key, `${p.key.slice(0, 9)}2`])));
    } catch (e) {
      setError(e instanceof SyntaxError ? tr('El archivo no es un JSON válido') : (e as Error).message);
    }
  };

  const invalidKeys = Object.values(keyMap).filter((k) => !PROJECT_KEY_REGEX.test(k));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<JsonImportResult>('/import/json', { data, keyMap, includeFilters });
      void qc.invalidateQueries();
      const extra = [
        res.filters ? tr('{n} filtros', { n: res.filters }) : '',
        res.dashboards ? tr('{n} dashboards', { n: res.dashboards }) : '',
        res.whiteboards ? tr('{n} whiteboards', { n: res.whiteboards }) : '',
      ]
        .filter(Boolean)
        .join(', ');
      const projects = res.projects.map((p) => tr('{key} ({n} issues)', { key: p.key, n: p.issues })).join(', ');
      toast.success(tr('Importado: {list}', { list: `${projects}${extra ? `, ${extra}` : ''}` }));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={tr('Importar desde JSON')}
      onClose={onClose}
      width={560}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" disabled={!info || busy || invalidKeys.length > 0} onClick={submit}>
            {tr('Importar')}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        {tr('Elige un archivo exportado desde MyWorkflow. Cada proyecto se crea como')} <strong>{tr('proyecto nuevo')}</strong>
        {tr(', con sus issues, números, fechas, historial, sprints y versiones. No se modifica nada de lo que ya tienes.')}
      </p>
      <label className="btn btn-subtle" style={{ cursor: 'pointer' }}>
        <FileUp size={16} /> {fileName || tr('Elegir archivo JSON')}
        <input type="file" accept=".json,application/json" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      </label>
      {info && (
        <div style={{ marginTop: 16 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{tr('Proyecto')}</th>
                <th style={{ width: 80 }}>{tr('Issues')}</th>
                <th style={{ width: 170 }}>{tr('Clave')}</th>
              </tr>
            </thead>
            <tbody>
              {info.projects.map((p) => (
                <tr key={p.key}>
                  <td>{p.name}</td>
                  <td>{p.issues}</td>
                  <td>
                    {p.exists ? (
                      <>
                        <input
                          className="input input-sm"
                          value={keyMap[p.key] ?? ''}
                          onChange={(e) => setKeyMap((m) => ({ ...m, [p.key]: e.target.value.toUpperCase() }))}
                          aria-label={tr('Nueva clave para {key}', { key: p.key })}
                        />
                        <div className="small" style={{ color: 'var(--c-warning)' }}>
                          {tr('{key} ya existe: elige otra', { key: p.key })}
                        </div>
                      </>
                    ) : (
                      <span className="mono">{p.key}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(info.filters > 0 || info.dashboards > 0 || info.whiteboards > 0) && (
            <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 12 }}>
              <input type="checkbox" checked={includeFilters} onChange={(e) => setIncludeFilters(e.target.checked)} />
              {tr('Importar también {filters} filtros, {dashboards} dashboards y {whiteboards} whiteboards', {
                filters: info.filters,
                dashboards: info.dashboards,
                whiteboards: info.whiteboards,
              })}
            </label>
          )}
          {invalidKeys.length > 0 && (
            <div className="field-error">{tr('Las claves deben empezar por letra y tener de 2 a 10 letras mayúsculas o números.')}</div>
          )}
        </div>
      )}
      {error && (
        <div className="field-error" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}
    </Modal>
  );
}
