import type { SearchQuery } from '@myworkflow/shared';
import { Download } from 'lucide-react';
import { Dropdown } from '../../components/Dropdown';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { downloadFromApi } from './download';

/** Botón "Exportar CSV" con elección de separador (`;` para Excel en español, `,` para el resto). */
export function ExportCsvButton({ query, small = true }: { query: SearchQuery; small?: boolean }) {
  const toast = useToast();
  const run = async (delimiter: ';' | ',') => {
    try {
      const { limit: _limit, ...q } = query;
      await downloadFromApi(
        '/export/csv',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, delimiter }) },
        'issues.csv'
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Dropdown
      align="right"
      header={<span className="small muted">{tr('Exportar las issues de esta lista')}</span>}
      trigger={({ toggle }) => (
        <button className={`btn btn-subtle ${small ? 'btn-sm' : ''}`} onClick={toggle}>
          <Download size={15} /> {tr('Exportar CSV')}
        </button>
      )}
      items={[
        { key: 'semi', label: tr('CSV con «;» (Excel en español)'), onSelect: () => void run(';') },
        { key: 'comma', label: tr('CSV con «,» (Excel en inglés, Google Sheets…)'), onSelect: () => void run(',') },
      ]}
    />
  );
}
