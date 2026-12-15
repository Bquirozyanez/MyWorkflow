import { CSV_IMPORT_FIELDS, detectDelimiter, parseCsv, type CsvDelimiter, type CsvImportField, type CsvImportResult } from '@myworkflow/shared';
import { useQueryClient } from '@tanstack/react-query';
import { FileUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api } from '../../api/client';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { readTextFile } from './download';

/** Etiquetas del mapeo (en español; se traducen con tr() al pintarlas). */
const FIELD_LABELS: Record<CsvImportField, string> = {
  key: 'Clave original (para padres)',
  title: 'Resumen',
  type: 'Tipo',
  status: 'Estado',
  priority: 'Prioridad',
  assignee: 'Responsable',
  parent: 'Padre',
  storyPoints: 'Story points',
  labels: 'Etiquetas',
  startDate: 'Fecha de inicio',
  dueDate: 'Fecha límite',
  description: 'Descripción',
  sprint: 'Sprint',
  version: 'Versión',
};

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s_\-.]+/g, '');

/** Cabeceras reconocidas automáticamente (las de nuestra exportación y las habituales en inglés). */
const HEADER_ALIASES: Record<string, CsvImportField> = Object.fromEntries(
  (
    [
      ['key', ['clave', 'key', 'issuekey', 'id']],
      ['title', ['resumen', 'titulo', 'summary', 'title', 'nombre']],
      ['type', ['tipo', 'type', 'issuetype', 'tipodeissue']],
      ['status', ['estado', 'status']],
      ['priority', ['prioridad', 'priority']],
      ['assignee', ['responsable', 'asignado', 'assignee']],
      ['parent', ['padre', 'parent', 'parentkey', 'epica', 'epic', 'epiclink']],
      ['storyPoints', ['storypoints', 'puntos', 'points', 'estimacion']],
      ['labels', ['etiquetas', 'labels', 'etiqueta', 'label']],
      ['startDate', ['fechadeinicio', 'inicio', 'startdate', 'start']],
      ['dueDate', ['fechalimite', 'vence', 'vencimiento', 'duedate', 'due']],
      ['description', ['descripcion', 'description']],
      ['sprint', ['sprint']],
      ['version', ['version', 'fixversion', 'fixversions', 'versiones']],
    ] as [CsvImportField, string[]][]
  ).flatMap(([field, names]) => names.map((n) => [n, field]))
);

type Step = 'file' | 'map' | 'preview';

export function CsvImportModal({ projectKey, onClose }: { projectKey: string; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>('file');
  const [fileName, setFileName] = useState('');
  const [text, setText] = useState('');
  const [encoding, setEncoding] = useState('');
  const [delimiter, setDelimiter] = useState<CsvDelimiter>(';');
  const [mapping, setMapping] = useState<(CsvImportField | '')[]>([]);
  const [result, setResult] = useState<CsvImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const table = useMemo(() => (text ? parseCsv(text, delimiter) : []), [text, delimiter]);
  const headers = table[0] ?? [];
  const body = table.slice(1);

  const autoMap = (hs: string[]) => {
    const used = new Set<CsvImportField>();
    return hs.map((h) => {
      const f = HEADER_ALIASES[norm(h)];
      if (!f || used.has(f)) return '';
      used.add(f);
      return f;
    });
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const { text: t, encoding: enc } = await readTextFile(file);
    const d = detectDelimiter(t);
    const parsed = parseCsv(t, d);
    if (parsed.length < 2) return setError(tr('El archivo no tiene filas de datos (la primera fila debe ser la cabecera).'));
    setFileName(file.name);
    setText(t);
    setEncoding(enc);
    setDelimiter(d);
    setMapping(autoMap(parsed[0]!));
    setStep('map');
  };

  const changeDelimiter = (d: CsvDelimiter) => {
    setDelimiter(d);
    setMapping(autoMap(parseCsv(text, d)[0] ?? []));
  };

  const rows = () =>
    body.map((r) => {
      const o: Record<string, string> = {};
      mapping.forEach((f, i) => {
        if (f) o[f] = r[i] ?? '';
      });
      return o;
    });

  const send = async (dryRun: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<CsvImportResult>(`/projects/${projectKey}/import/csv`, { rows: rows(), dryRun });
      if (dryRun) {
        setResult(res);
        setStep('preview');
      } else if (res.errors.length) {
        setResult(res);
      } else {
        void qc.invalidateQueries();
        toast.success(
          tr('{n} issues importadas', { n: res.created.length }) +
            (res.createdVersions.length ? tr('; versiones creadas: {list}', { list: res.createdVersions.join(', ') }) : '')
        );
        onClose();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const hasTitle = mapping.includes('title');
  const tooMany = body.length > 5000;

  return (
    <Modal
      title={tr('Importar issues a {key} desde CSV', { key: projectKey })}
      onClose={onClose}
      width={step === 'file' ? 520 : 820}
      footer={
        step === 'file' ? (
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
        ) : (
          <>
            <button className="btn btn-subtle" onClick={() => (step === 'preview' ? setStep('map') : setStep('file'))}>
              {tr('Atrás')}
            </button>
            {step === 'map' ? (
              <button className="btn btn-primary" disabled={!hasTitle || tooMany || busy} onClick={() => send(true)}>
                {tr('Comprobar')}
              </button>
            ) : (
              <button className="btn btn-primary" disabled={!!result?.errors.length || !result?.valid || busy} onClick={() => send(false)}>
                {tr('Importar {n} issues', { n: result?.valid ?? 0 })}
              </button>
            )}
          </>
        )
      }
    >
      {step === 'file' && (
        <>
          <p style={{ marginTop: 0 }}>
            {tr('La primera fila debe tener los nombres de las columnas. Se aceptan archivos con separador')} <code>;</code>, <code>,</code>{' '}
            {tr('o tabulador, en UTF-8 o en la codificación de Excel para Windows. Puedes importar un CSV exportado desde MyWorkflow.')}
          </p>
          <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
            <FileUp size={16} /> {tr('Elegir archivo CSV')}
            <input type="file" accept=".csv,.txt,text/csv" hidden onChange={(e) => void pickFile(e.target.files?.[0])} />
          </label>
        </>
      )}

      {step === 'map' && (
        <>
          <p className="small muted" style={{ marginTop: 0 }}>
            {fileName} · {tr('{n} filas', { n: body.length })} · {tr('codificación {encoding}', { encoding })} ·{' '}
            <label>
              {tr('separador')}{' '}
              <select className="select select-sm" style={{ width: 'auto', display: 'inline-block' }} value={delimiter} onChange={(e) => changeDelimiter(e.target.value as CsvDelimiter)}>
                <option value=";">{tr('punto y coma (;)')}</option>
                <option value=",">{tr('coma (,)')}</option>
                <option value={'\t'}>{tr('tabulador')}</option>
              </select>
            </label>
          </p>
          {tooMany && <div className="field-error">{tr('Como máximo se pueden importar 5000 filas de una vez.')}</div>}
          <div className="card" style={{ overflow: 'auto', maxHeight: 420 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{tr('Columna del archivo')}</th>
                  <th>{tr('Ejemplo')}</th>
                  <th style={{ width: 240 }}>{tr('Campo de MyWorkflow')}</th>
                </tr>
              </thead>
              <tbody>
                {headers.map((h, i) => (
                  <tr key={i}>
                    <td>
                      <strong>{h || <span className="muted">{tr('(sin nombre)')}</span>}</strong>
                    </td>
                    <td className="small muted">
                      <div className="truncate" style={{ maxWidth: 260 }}>
                        {body.find((r) => r[i])?.[i] ?? ''}
                      </div>
                    </td>
                    <td>
                      <select
                        className="select select-sm"
                        value={mapping[i] ?? ''}
                        onChange={(e) => setMapping((m) => m.map((x, j) => (j === i ? (e.target.value as CsvImportField | '') : x === e.target.value ? '' : x)))}
                        aria-label={tr('Campo para la columna {name}', { name: h })}
                      >
                        <option value="">{tr('No importar')}</option>
                        {CSV_IMPORT_FIELDS.map((f) => (
                          <option key={f} value={f}>
                            {tr(FIELD_LABELS[f])}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!hasTitle && <div className="field-error">{tr('Asigna alguna columna al campo «Resumen» (obligatorio).')}</div>}
          <p className="small muted">
            {tr(
              'Valores aceptados: tipo (Historia, Tarea, Bug, Épica, Subtarea o en inglés), estado por nombre (si se omite, el inicial), prioridad, fechas AAAA-MM-DD o DD/MM/AAAA, etiquetas separadas por espacios o comas. El sprint debe existir (abierto); las versiones que no existan se crean.'
            )}
          </p>
        </>
      )}

      {step === 'preview' && result && (
        <>
          {result.errors.length ? (
            <div className="field-error" style={{ marginBottom: 12 }}>
              {result.errors.length === 1
                ? tr('Hay 1 fila con errores. Corrige el archivo o el mapeo: no se importa nada hasta que todas las filas sean válidas.')
                : tr('Hay {n} filas con errores. Corrige el archivo o el mapeo: no se importa nada hasta que todas las filas sean válidas.', {
                    n: result.errors.length,
                  })}
            </div>
          ) : (
            <p style={{ marginTop: 0 }}>
              {tr('Todo correcto: se crearán')} <strong>{result.valid}</strong> {tr('issues en {key}', { key: projectKey })}
              {result.createdVersions.length ? ` ${tr('y las versiones {list}', { list: result.createdVersions.join(', ') })}` : ''}.
            </p>
          )}
          {result.errors.length > 0 && (
            <div className="card" style={{ overflow: 'auto', maxHeight: 360 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 70 }}>{tr('Fila')}</th>
                    <th>{tr('Error')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.errors.map((e, i) => (
                    <tr key={i}>
                      <td>{e.row}</td>
                      <td className="small">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
