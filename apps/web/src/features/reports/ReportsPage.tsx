import type { IssueRef, ReportUnit, ScopeChange } from '@myworkflow/shared';
import { ChartColumn } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useBurndown, useCompletedPerWeek, useProject, useSprints, useVelocity } from '../../api/hooks';
import { ColumnChart, EmptyChart, fmtNum } from '../../components/charts/Charts';
import { IssueTypeIcon, StatusLozenge } from '../../components/icons';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { formatDateRange, formatDateTime, parseDateOnly, dtf } from '../../lib/format';
import { tr } from '../../i18n';
import { useSelectIssue } from '../issues/IssueDrawer';
import { BurndownChart } from './BurndownChart';
import styles from './Reports.module.css';

type ReportTab = 'burndown' | 'velocity' | 'weekly';
// Etiquetas en español: se traducen al pintar.
const TABS: { id: ReportTab; label: string }[] = [
  { id: 'burndown', label: 'Burndown del sprint' },
  { id: 'velocity', label: 'Velocidad' },
  { id: 'weekly', label: 'Completadas por semana' },
];

export function ReportsPage() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get('report'))?.id ?? 'burndown') as ReportTab;
  const [unit, setUnit] = useState<ReportUnit>('points');

  return (
    <div className="page" style={{ maxWidth: 1200 }}>
      <div className="breadcrumbs">
        <Link to="/projects">{tr('Projects')}</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link>
      </div>
      <div className="page-header">
        <h1>{tr('Reports')}</h1>
      </div>
      <div className={styles.tabs} role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`${styles.tab} ${tab === t.id ? styles.tabActive : ''}`}
            onClick={() =>
              setParams(
                (p) => {
                  p.set('report', t.id);
                  return p;
                },
                { replace: true }
              )
            }
          >
            {tr(t.label)}
          </button>
        ))}
      </div>
      {tab === 'burndown' && <BurndownTab projectKey={projectKey} unit={unit} setUnit={setUnit} />}
      {tab === 'velocity' && <VelocityTab projectKey={projectKey} unit={unit} setUnit={setUnit} />}
      {tab === 'weekly' && <WeeklyTab projectKey={projectKey} unit={unit} setUnit={setUnit} />}
    </div>
  );
}

export function UnitToggle({ unit, setUnit }: { unit: ReportUnit; setUnit: (u: ReportUnit) => void }) {
  return (
    <div className={styles.segmented} role="group" aria-label={tr('Unidad')}>
      <button aria-pressed={unit === 'points'} onClick={() => setUnit('points')}>
        {tr('Story points')}
      </button>
      <button aria-pressed={unit === 'count'} onClick={() => setUnit('count')}>
        {tr('Nº de issues')}
      </button>
    </div>
  );
}

const unitLabel = (u: ReportUnit) => (u === 'points' ? tr('puntos') : tr('issues'));

function DataToggle({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.dataToggle}>
      <button className="btn btn-subtle btn-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? tr('Ocultar datos') : tr('Ver datos')}
      </button>
      {open && <div style={{ marginTop: 8, overflow: 'auto' }}>{children}</div>}
    </div>
  );
}

// ---- Burndown ---------------------------------------------------------------

// Etiquetas en español: se traducen al pintar.
const EVENT_LABELS: Record<ScopeChange['event'], string> = {
  added: 'Añadida',
  removed: 'Quitada',
  estimate_changed: 'Re-estimada',
};

function BurndownTab({ projectKey, unit, setUnit }: { projectKey: string; unit: ReportUnit; setUnit: (u: ReportUnit) => void }) {
  const { data: sprints, isLoading: loadingSprints } = useSprints(projectKey, true);
  const candidates = (sprints ?? []).filter((s) => s.state !== 'future').sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''));
  const [sprintId, setSprintId] = useState<number | undefined>();
  useEffect(() => {
    if (sprintId === undefined && candidates.length) setSprintId((candidates.find((s) => s.state === 'active') ?? candidates[0])!.id);
  }, [candidates, sprintId]);
  const { data: report, isLoading, error } = useBurndown(sprintId, unit);
  const selectIssue = useSelectIssue();

  if (loadingSprints) return <Spinner />;
  if (!candidates.length)
    return (
      <EmptyState icon={<ChartColumn size={40} />} title={tr('Aún no hay sprints iniciados')}>
        <p>{tr('El burndown aparece cuando inicias un sprint desde el backlog.')}</p>
      </EmptyState>
    );

  const done = report?.series.at(-1);
  return (
    <>
      <div className={styles.toolbar}>
        <select className="select select-sm" style={{ width: 'auto' }} value={sprintId ?? ''} onChange={(e) => setSprintId(Number(e.target.value))} aria-label={tr('Sprint')}>
          {candidates.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} {s.state === 'active' ? tr('(activo)') : `(${formatDateRange(s.startDate, s.endDate)})`}
            </option>
          ))}
        </select>
        <UnitToggle unit={unit} setUnit={setUnit} />
      </div>
      {isLoading || !report ? (
        error ? <ErrorMessage error={error} /> : <Spinner />
      ) : (
        <>
          <div className={`card ${styles.chartCard}`}>
            <div className={styles.kpis}>
              <div className={styles.kpi}>
                <span className="small muted">{tr('Al iniciar')}</span>
                <strong>{fmtNum(report.startValue)}</strong>
              </div>
              <div className={styles.kpi}>
                <span className="small muted">{tr('Alcance actual')}</span>
                <strong>{fmtNum(done?.scope ?? 0)}</strong>
              </div>
              <div className={styles.kpi}>
                <span className="small muted">{tr('Pendiente')}</span>
                <strong>{fmtNum(done?.remaining ?? 0)}</strong>
              </div>
              <div className={styles.kpi}>
                <span className="small muted">{tr('Fechas')}</span>
                <strong style={{ fontSize: 15, marginTop: 6 }}>{formatDateRange(report.sprint.startDate, report.sprint.endDate)}</strong>
              </div>
            </div>
            {report.series.length ? (
              <BurndownChart report={report} />
            ) : (
              <EmptyChart>{tr('Sin datos para este sprint.')}</EmptyChart>
            )}
            <p className="small muted" style={{ margin: '8px 0 0' }}>
              {unit === 'points'
                ? tr('Story points pendientes en días naturales; los fines de semana aparecen sombreados. Las subtareas no cuentan.')
                : tr('Número de issues pendientes en días naturales; los fines de semana aparecen sombreados. Las subtareas no cuentan.')}
            </p>
            <DataToggle>
              <table className="table">
                <thead>
                  <tr>
                    <th>{tr('Momento')}</th>
                    <th>{tr('Pendiente')}</th>
                    <th>{tr('Alcance')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.series.map((p, i) => (
                    <tr key={i}>
                      <td className="small">{formatDateTime(p.at)}</td>
                      <td>{fmtNum(p.remaining)}</td>
                      <td>{fmtNum(p.scope)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataToggle>
          </div>

          {report.scopeChanges.length > 0 && (
            <div className={`card ${styles.listCard}`} style={{ marginBottom: 16 }}>
              <h3>{tr('Cambios de alcance')}</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 170 }}>{tr('Fecha')}</th>
                    <th style={{ width: 120 }}>{tr('Cambio')}</th>
                    <th>{tr('Issue')}</th>
                    <th style={{ width: 140 }}>{tr('Story points')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.scopeChanges.map((c, i) => (
                    <tr key={i} className="clickable" onClick={() => selectIssue(c.issue.key)}>
                      <td className="small">{formatDateTime(c.at)}</td>
                      <td className="small">{tr(EVENT_LABELS[c.event])}</td>
                      <td>
                        <span className="issue-key">{c.issue.key}</span> {c.issue.title}
                      </td>
                      <td className="small">
                        {c.event === 'estimate_changed'
                          ? `${c.pointsBefore ?? '—'} → ${c.pointsAfter ?? '—'}`
                          : c.event === 'added'
                            ? `+${c.pointsAfter ?? 0}`
                            : `−${c.pointsBefore ?? 0}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className={styles.grid2}>
            <IssueRefList title={tr('Completadas ({n})', { n: report.completed.length })} issues={report.completed} onOpen={selectIssue} empty={tr('Ninguna todavía.')} />
            <IssueRefList
              title={tr('Sin completar ({n})', { n: report.notCompleted.length })}
              issues={report.notCompleted}
              onOpen={selectIssue}
              empty={tr('¡Todo hecho!')}
            />
          </div>
        </>
      )}
    </>
  );
}

function IssueRefList({ title, issues, onOpen, empty }: { title: string; issues: IssueRef[]; onOpen: (key: string) => void; empty: string }) {
  return (
    <div className={`card ${styles.listCard}`}>
      <h3>{title}</h3>
      {issues.length === 0 && <p className="small muted">{empty}</p>}
      {issues.map((i) => (
        <div key={i.id} className={styles.issueLine} onClick={() => onOpen(i.key)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(i.key)}>
          <IssueTypeIcon type={i.type} />
          <span className="issue-key">{i.key}</span>
          <span className={`${styles.issueTitle} truncate`}>{i.title}</span>
          <StatusLozenge name={i.status.name} category={i.status.category} />
        </div>
      ))}
    </div>
  );
}

// ---- Velocidad --------------------------------------------------------------

function VelocityTab({ projectKey, unit, setUnit }: { projectKey: string; unit: ReportUnit; setUnit: (u: ReportUnit) => void }) {
  const { data, isLoading, error } = useVelocity(projectKey, unit);
  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorMessage error={error} />;
  const series = [
    { id: 'committed', label: tr('Comprometido'), color: 'var(--series-1)', kind: 'box' as const },
    { id: 'completed', label: tr('Completado'), color: 'var(--series-2)', kind: 'box' as const },
  ];
  return (
    <>
      <div className={styles.toolbar}>
        <UnitToggle unit={unit} setUnit={setUnit} />
      </div>
      {!data.sprints.length ? (
        <EmptyState icon={<ChartColumn size={40} />} title={tr('Aún no hay sprints cerrados')}>
          <p>{tr('La velocidad compara lo comprometido al iniciar cada sprint con lo completado al cerrarlo.')}</p>
        </EmptyState>
      ) : (
        <div className={`card ${styles.chartCard}`}>
          <div className={styles.kpis}>
            <div className={styles.kpi}>
              <span className="small muted">{tr('Media completada ({n} sprints)', { n: data.sprints.length })}</span>
              <strong>
                {fmtNum(data.averageCompleted)} <span className="small muted">{unitLabel(unit)}</span>
              </strong>
            </div>
          </div>
          <LegendBoxes series={series} />
          <ColumnChart
            categories={data.sprints.map((s) => ({ key: String(s.sprint.id), label: s.sprint.name.replace(/^\S+\s+/, ''), title: `${s.sprint.name} · ${formatDateRange(s.sprint.startDate, s.sprint.endDate)}` }))}
            series={series}
            values={[data.sprints.map((s) => s.committed), data.sprints.map((s) => s.completed)]}
            reference={{ value: data.averageCompleted, label: tr('Media {value}', { value: fmtNum(data.averageCompleted) }) }}
            ariaLabel={tr('Velocidad de los últimos {n} sprints', { n: data.sprints.length })}
          />
          <table className="table" style={{ marginTop: 12 }}>
            <thead>
              <tr>
                <th>{tr('Sprint')}</th>
                <th>{tr('Fechas')}</th>
                <th>{tr('Comprometido')}</th>
                <th>{tr('Completado')}</th>
                <th>{tr('% completado')}</th>
              </tr>
            </thead>
            <tbody>
              {data.sprints.map((s) => (
                <tr key={s.sprint.id}>
                  <td>{s.sprint.name}</td>
                  <td className="small">{formatDateRange(s.sprint.startDate, s.sprint.endDate)}</td>
                  <td>{fmtNum(s.committed)}</td>
                  <td>{fmtNum(s.completed)}</td>
                  <td className="small">{s.committed ? `${Math.round((s.completed / s.committed) * 100)}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted" style={{ margin: '8px 0 0' }}>
            {tr('Comprometido: lo que había en el sprint al iniciarlo. Completado: lo hecho al cerrarlo, incluido lo añadido después.')}
          </p>
        </div>
      )}
    </>
  );
}

function LegendBoxes({ series }: { series: { id: string; label: string; color: string; kind: 'box' }[] }) {
  return (
    <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--c-text-subtle)', marginBottom: 8 }}>
      {series.map((s) => (
        <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

// ---- Completadas por semana ----------------------------------------------------

const weekFmt = dtf({ day: 'numeric', month: 'short' });

function WeeklyTab({ projectKey, unit, setUnit }: { projectKey: string; unit: ReportUnit; setUnit: (u: ReportUnit) => void }) {
  const { data, isLoading, error } = useCompletedPerWeek(projectKey);
  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorMessage error={error} />;
  const values = data.weeks.map((w) => (unit === 'points' ? w.points : w.count));
  const avg = unit === 'points' ? data.averagePoints : data.averageCount;
  const range = (start: string) => {
    const d = parseDateOnly(start);
    const end = new Date(d);
    end.setDate(end.getDate() + 6);
    return `${weekFmt.format(d)} – ${weekFmt.format(end)}`;
  };
  return (
    <>
      <div className={styles.toolbar}>
        <UnitToggle unit={unit} setUnit={setUnit} />
      </div>
      <div className={`card ${styles.chartCard}`}>
        <div className={styles.kpis}>
          <div className={styles.kpi}>
            <span className="small muted">{tr('Media semanal (semanas completas)')}</span>
            <strong>
              {fmtNum(avg)} <span className="small muted">{unitLabel(unit)}</span>
            </strong>
          </div>
          <div className={styles.kpi}>
            <span className="small muted">{tr('Esta semana')}</span>
            <strong>{fmtNum(values.at(-1) ?? 0)}</strong>
          </div>
        </div>
        <ColumnChart
          categories={data.weeks.map((w) => ({ key: w.weekStart, label: weekFmt.format(parseDateOnly(w.weekStart)), title: tr('Semana del {range}', { range: range(w.weekStart) }) }))}
          series={[{ id: 'done', label: unit === 'points' ? tr('Story points') : tr('Issues'), color: 'var(--series-1)' }]}
          values={[values]}
          reference={{ value: avg, label: tr('Media {value}', { value: fmtNum(avg) }) }}
          ariaLabel={tr('Issues completadas por semana en las últimas {n} semanas', { n: data.weeks.length })}
        />
        <p className="small muted" style={{ margin: '8px 0 0' }}>
          {tr('Historias, tareas y bugs que pasaron a «hecho» cada semana (de lunes a domingo, hora local). No cuentan épicas ni subtareas.')}
        </p>
        <DataToggle>
          <table className="table">
            <thead>
              <tr>
                <th>{tr('Semana')}</th>
                <th>{tr('Issues')}</th>
                <th>{tr('Story points')}</th>
              </tr>
            </thead>
            <tbody>
              {data.weeks.map((w) => (
                <tr key={w.weekStart}>
                  <td className="small">{range(w.weekStart)}</td>
                  <td>{w.count}</td>
                  <td>{fmtNum(w.points)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataToggle>
      </div>
    </>
  );
}

