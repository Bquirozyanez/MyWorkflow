import {
  GADGET_TYPE_LABELS,
  GADGETS_WITH_FILTER,
  GROUP_BY_LABELS,
  STATUS_CATEGORY_LABELS,
  type Gadget,
} from '@myworkflow/shared';
import { AlertTriangle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useBurndown, useCreatedResolved, useDashboardMutations, useFilters, useSearch, useSprints, useStats } from '../../api/hooks';
import { BarList, EmptyChart, fmtNum, Legend, TimeChart, type TimeSeries } from '../../components/charts/Charts';
import { IssueTypeIcon, StatusLozenge } from '../../components/icons';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { parseDateOnly, dtf } from '../../lib/format';
import { BurndownChart } from '../reports/BurndownChart';
import { ExportCsvButton } from '../transfer/ExportCsvButton';
import styles from './Dashboards.module.css';

/** Título visible de un widget: el suyo, o el nombre del filtro / proyecto. */
export function gadgetTitle(g: Gadget): string {
  if (g.title) return g.title;
  if (g.type === 'sprintBurndown') return tr('Burndown · {project}', { project: g.config.projectKey ?? '' });
  return g.filter ? `${tr(GADGET_TYPE_LABELS[g.type])}: ${g.filter.name}` : tr(GADGET_TYPE_LABELS[g.type]);
}

export function GadgetBody({ gadget }: { gadget: Gadget }) {
  if (GADGETS_WITH_FILTER.includes(gadget.type) && !gadget.filter) return <MissingFilter gadget={gadget} />;
  switch (gadget.type) {
    case 'filterResults':
      return <FilterResults gadget={gadget} />;
    case 'counter':
      return <Counter gadget={gadget} />;
    case 'distribution':
      return <Distribution gadget={gadget} />;
    case 'createdResolved':
      return <CreatedResolved gadget={gadget} />;
    case 'sprintBurndown':
      return <SprintBurndown gadget={gadget} />;
  }
}

function MissingFilter({ gadget }: { gadget: Gadget }) {
  const { data: filters = [] } = useFilters();
  const m = useDashboardMutations();
  const toast = useToast();
  const [filterId, setFilterId] = useState('');
  return (
    <div>
      <div className={styles.warning}>
        <AlertTriangle size={14} style={{ verticalAlign: -2 }} /> {tr('El filtro de este widget se ha borrado. Elige otro para seguir viéndolo.')}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <select className="select select-sm" value={filterId} onChange={(e) => setFilterId(e.target.value)} aria-label={tr('Filtro')}>
          <option value="">{tr('Elige un filtro…')}</option>
          {filters.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <button
          className="btn btn-primary btn-sm"
          disabled={!filterId || m.updateGadget.isPending}
          onClick={async () => {
            try {
              await m.updateGadget.mutateAsync({ id: gadget.id, filterId: Number(filterId) });
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        >
          {tr('Usar')}
        </button>
      </div>
    </div>
  );
}

const filterLink = (g: Gadget) => `/filters/${g.filter!.id}`;

function FilterResults({ gadget }: { gadget: Gadget }) {
  const limit = gadget.config.limit ?? 10;
  const { data, isLoading, error } = useSearch({ ...gadget.filter!.query, limit: limit + 1 });
  const navigate = useNavigate();
  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;
  const shown = (data ?? []).slice(0, limit);
  return (
    <div>
      {!shown.length && <p className="muted small">{tr('Ninguna issue coincide con el filtro.')}</p>}
      {shown.map((i) => (
        <div key={i.id} className={styles.resultRow} onClick={() => navigate(`/browse/${i.key}`)}>
          <IssueTypeIcon type={i.type} size={14} />
          <span className="issue-key">{i.key}</span>
          <span className={`${styles.resultTitle} truncate`} title={i.title}>
            {i.title}
          </span>
          <StatusLozenge name={i.status.name} category={i.status.category} />
        </div>
      ))}
      <div className={styles.footer}>
        <span>{(data?.length ?? 0) > limit ? tr('Primeras {n}', { n: limit }) : tr('{n} issues', { n: shown.length })}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ExportCsvButton query={gadget.filter!.query} />
          <Link to={filterLink(gadget)}>{tr('Ver todas')}</Link>
        </span>
      </div>
    </div>
  );
}

function Counter({ gadget }: { gadget: Gadget }) {
  const { data, isLoading, error } = useSearch({ ...gadget.filter!.query, limit: 2000 });
  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;
  const n = data?.length ?? 0;
  return (
    <div>
      <div className={styles.hero}>{n >= 2000 ? '2000+' : n}</div>
      <div className={styles.footer}>
        <span>{tr(n === 1 ? 'issue en «{filter}»' : 'issues en «{filter}»', { filter: gadget.filter!.name })}</span>
        <Link to={filterLink(gadget)}>{tr('Ver')}</Link>
      </div>
    </div>
  );
}

function Distribution({ gadget }: { gadget: Gadget }) {
  const groupBy = gadget.config.groupBy ?? 'status';
  const { data, isLoading, error } = useStats(gadget.filter!.query, groupBy);
  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;
  const items = data ?? [];
  const total = items.reduce((s, b) => s + b.count, 0);
  return (
    <div>
      {!items.length ? (
        <EmptyChart height={100}>{tr('Ninguna issue coincide con el filtro.')}</EmptyChart>
      ) : (
        <BarList
          total={total}
          items={items.map((b) => ({
            key: b.key,
            count: b.count,
            label:
              groupBy === 'status' && b.category ? (
                <StatusLozenge name={b.label} category={b.category} />
              ) : groupBy === 'category' ? (
                <span className={`lozenge lozenge-${b.key}`}>{STATUS_CATEGORY_LABELS[b.key as 'todo'] ? tr(STATUS_CATEGORY_LABELS[b.key as 'todo']) : b.label}</span>
              ) : (
                <span className="truncate">{b.label}</span>
              ),
          }))}
        />
      )}
      <div className={styles.footer}>
        <span>
          {tr('Por {field}', { field: tr(GROUP_BY_LABELS[groupBy]).toLowerCase() })} · {tr(groupBy === 'label' ? '{n} etiquetas asignadas' : '{n} issues', { n: total })}
        </span>
        <Link to={filterLink(gadget)}>{tr('Ver')}</Link>
      </div>
    </div>
  );
}

const dayFmt = dtf({ day: 'numeric', month: 'short' });
const dayLongFmt = dtf({ weekday: 'short', day: 'numeric', month: 'short' });

function CreatedResolved({ gadget }: { gadget: Gadget }) {
  const days = gadget.config.days ?? 30;
  const { data, isLoading, error } = useCreatedResolved(gadget.filter!.query, days);
  const chart = useMemo(() => {
    const pts = (data ?? []).map((d) => ({ x: parseDateOnly(d.date).getTime(), created: d.created, resolved: d.resolved }));
    const series: TimeSeries[] = [
      { id: 'created', label: tr('Creadas'), color: 'var(--series-1)', points: pts.map((p) => ({ x: p.x, y: p.created })) },
      { id: 'resolved', label: tr('Resueltas'), color: 'var(--series-2)', points: pts.map((p) => ({ x: p.x, y: p.resolved })) },
    ];
    const every = Math.max(1, Math.ceil(pts.length / 5));
    return {
      series,
      xs: pts.map((p) => p.x),
      ticks: pts.filter((_, i) => (pts.length - 1 - i) % every === 0).map((p) => ({ x: p.x, label: dayFmt.format(p.x) })),
      created: pts.reduce((s, p) => s + p.created, 0),
      resolved: pts.reduce((s, p) => s + p.resolved, 0),
    };
  }, [data]);
  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;
  if (!chart.xs.length) return <EmptyChart height={120}>{tr('Sin datos')}</EmptyChart>;
  return (
    <div>
      <Legend series={chart.series} />
      <TimeChart
        series={chart.series}
        xMin={chart.xs[0]!}
        xMax={chart.xs.at(-1)!}
        height={190}
        xTicks={chart.ticks}
        snapXs={chart.xs}
        formatX={(x) => dayLongFmt.format(x)}
        ariaLabel={tr('Issues creadas y resueltas por día en los últimos {n} días', { n: days })}
      />
      <div className={styles.footer}>
        <span>
          {tr('Últimos {n} días:', { n: days })} <strong>{chart.created}</strong> {tr('creadas')} · <strong>{chart.resolved}</strong> {tr('resueltas')}
        </span>
        <Link to={filterLink(gadget)}>{tr('Ver')}</Link>
      </div>
    </div>
  );
}

function SprintBurndown({ gadget }: { gadget: Gadget }) {
  const projectKey = gadget.config.projectKey;
  const unit = gadget.config.unit ?? 'points';
  const { data: sprints, isLoading } = useSprints(projectKey);
  const active = sprints?.find((s) => s.state === 'active');
  const { data: report, error } = useBurndown(active?.id, unit);
  if (!projectKey) return <p className="muted small">{tr('Configura un proyecto.')}</p>;
  if (isLoading) return <Spinner />;
  if (!active) return <EmptyChart height={120}>{tr('No hay ningún sprint activo en {project}.', { project: projectKey })}</EmptyChart>;
  if (error) return <ErrorMessage error={error} />;
  if (!report) return <Spinner />;
  const last = report.series.at(-1);
  return (
    <div>
      <BurndownChart report={report} height={200} compact />
      <div className={styles.footer}>
        <span>
          {active.name}: <strong>{fmtNum(last?.remaining ?? 0)}</strong>{' '}
          {tr(unit === 'points' ? 'de {total} puntos pendientes' : 'de {total} issues pendientes', { total: fmtNum(last?.scope ?? 0) })}
        </span>
        <Link to={`/projects/${projectKey}/reports`}>{tr('Reports')}</Link>
      </div>
    </div>
  );
}
