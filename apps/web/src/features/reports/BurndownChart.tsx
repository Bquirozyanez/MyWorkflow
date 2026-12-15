import type { BurndownReport } from '@myworkflow/shared';
import { useMemo } from 'react';
import { fmtNum, Legend, TimeChart, type TimeSeries } from '../../components/charts/Charts';
import { parseDateOnly, dtf } from '../../lib/format';
import { tr } from '../../i18n';

const DAY = 86_400_000;
const dayFmt = dtf({ day: 'numeric', month: 'short' });
const pointFmt = dtf({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Burndown en días naturales: escalones de lo pendiente y del alcance, línea ideal y fines de semana sombreados. */
export function BurndownChart({ report, height = 280, compact }: { report: BurndownReport; height?: number; compact?: boolean }) {
  const data = useMemo(() => {
    const { sprint, series, startValue, endAt } = report;
    const start = sprint.startedAt ? Date.parse(sprint.startedAt) : sprint.startDate ? parseDateOnly(sprint.startDate).getTime() : Date.parse(series[0]!.at);
    // Fin previsto: el final del último día del sprint.
    const plannedEnd = sprint.endDate ? parseDateOnly(sprint.endDate).getTime() + DAY : Date.parse(endAt);
    const last = Date.parse(endAt);
    const xMax = Math.max(plannedEnd, last);
    const pts = series.map((p) => ({ x: Date.parse(p.at), remaining: p.remaining, scope: p.scope }));

    const days: number[] = [];
    const d0 = new Date(start);
    d0.setHours(0, 0, 0, 0);
    for (let d = new Date(d0); d.getTime() <= xMax; d.setDate(d.getDate() + 1)) days.push(d.getTime());
    const bands = days.filter((d) => [0, 6].includes(new Date(d).getDay())).map((d) => ({ from: d, to: d + DAY }));
    const visibleDays = days.filter((d) => d >= start - DAY / 2);
    const every = Math.max(1, Math.ceil(visibleDays.length / (compact ? 5 : 9)));
    const xTicks = visibleDays.filter((_, i) => i % every === 0).map((d) => ({ x: Math.max(d, start), label: dayFmt.format(d) }));
    const snapXs = [...new Set([...pts.map((p) => p.x), ...days.map((d) => d + DAY / 2).filter((d) => d > start && d <= last)])];

    const s: TimeSeries[] = [
      { id: 'remaining', label: tr('Pendiente'), color: 'var(--series-1)', step: true, points: pts.map((p) => ({ x: p.x, y: p.remaining })) },
      { id: 'scope', label: tr('Alcance'), color: 'var(--series-2)', step: true, points: pts.map((p) => ({ x: p.x, y: p.scope })) },
      {
        id: 'ideal',
        label: tr('Ideal'),
        color: 'var(--c-text-muted)',
        dashed: true,
        points: [
          { x: start, y: startValue },
          { x: plannedEnd, y: 0 },
        ],
      },
    ];
    return { start, xMax, bands, xTicks, snapXs, series: s, now: sprint.state === 'active' ? last : null };
  }, [report, compact]);

  return (
    <div>
      <Legend series={data.series} />
      <TimeChart
        series={data.series}
        xMin={data.start}
        xMax={data.xMax}
        height={height}
        xTicks={data.xTicks}
        bands={data.bands}
        marker={data.now ? { x: data.now, label: tr('Hoy') } : undefined}
        snapXs={data.snapXs}
        formatX={(x) => pointFmt.format(x)}
        formatY={fmtNum}
        ariaLabel={tr(report.unit === 'points' ? 'Burndown de {sprint} en story points' : 'Burndown de {sprint} en número de issues', { sprint: report.sprint.name })}
      />
    </div>
  );
}
