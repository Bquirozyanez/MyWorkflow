import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Charts.module.css';
import { locale, tr } from '../../i18n';

/*
 * Gráficos SVG propios (sin librerías). Criterios: marcas finas, líneas de 2px, columnas de como
 * mucho 24px con el extremo redondeado (4px) y base recta, rejilla discreta, leyenda con 2+ series
 * y tooltip al pasar el ratón (o con el teclado). El texto nunca usa el color de la serie.
 * Colores: --series-1 (azul) y --series-2 (naranja), validados para daltonismo.
 */

export interface SeriesDef {
  id: string;
  label: string;
  color: string;
  /** Línea discontinua (referencias, p. ej. la línea ideal). */
  dashed?: boolean;
}

const M = { top: 10, right: 16, bottom: 26, left: 36 };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Marcas de eje "redondas" (0, 2, 4…; 0, 5, 10…). */
export function niceTicks(max: number, target = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw && (s >= 1 || pow < 1)) ?? pow * 10;
  const s = Math.max(step, max < 1 ? step : 1);
  const ticks: number[] = [];
  for (let v = 0; v <= max + s * 0.001; v += s) ticks.push(Number(v.toFixed(6)));
  if (ticks.at(-1)! < max) ticks.push(Number((ticks.at(-1)! + s).toFixed(6)));
  return ticks;
}

export const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString(locale(), { maximumFractionDigits: 1 }));

export function Legend({ series }: { series: (SeriesDef & { kind?: 'line' | 'box' })[] }) {
  if (series.length < 2) return null;
  return (
    <div className={styles.legend}>
      {series.map((s) => (
        <span key={s.id} className={styles.legendItem}>
          {s.kind === 'box' ? (
            <span className={styles.swatch} style={{ background: s.color }} />
          ) : (
            <span className={styles.legendLine} style={{ borderColor: s.color, borderTopStyle: s.dashed ? 'dashed' : 'solid' }} />
          )}
          {s.label}
        </span>
      ))}
    </div>
  );
}

export interface TooltipRow {
  label: string;
  value: string;
  color: string;
  dashed?: boolean;
}

function Tooltip({ x, y, width, title, rows }: { x: number; y: number; width: number; title: ReactNode; rows: TooltipRow[] }) {
  const left = x > width - 170 ? x - 160 : x + 12;
  return (
    <div className={styles.tooltip} style={{ left: Math.max(0, left), top: Math.max(0, y) }}>
      <div className={styles.tooltipTitle}>{title}</div>
      {rows.map((r) => (
        <div key={r.label} className={styles.tooltipRow}>
          <span className={styles.lineKey} style={{ borderColor: r.color, borderTopStyle: r.dashed ? 'dashed' : 'solid' }} />
          <strong>{r.value}</strong>
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
}

export function EmptyChart({ height = 200, children }: { height?: number; children: ReactNode }) {
  return (
    <div className={styles.empty} style={{ height }}>
      {children}
    </div>
  );
}

// ---- Líneas sobre el tiempo -------------------------------------------------

export interface TimeSeries extends SeriesDef {
  points: { x: number; y: number }[];
  /** Escalones (el valor se mantiene hasta el siguiente punto). */
  step?: boolean;
  /** No aparece en el tooltip. */
  noTooltip?: boolean;
}

interface TimeChartProps {
  series: TimeSeries[];
  xMin: number;
  xMax: number;
  yMax?: number;
  height?: number;
  xTicks: { x: number; label: string }[];
  /** Franjas sombreadas (fines de semana). */
  bands?: { from: number; to: number }[];
  /** Línea vertical "ahora". */
  marker?: { x: number; label: string };
  /** Posiciones a las que se ajusta el cursor. */
  snapXs: number[];
  formatX: (x: number) => string;
  formatY?: (y: number) => string;
  ariaLabel: string;
}

/** Valor de una serie en x (para escalones, el último punto ≤ x; para líneas, interpolado). */
function valueAt(s: TimeSeries, x: number): number | null {
  const pts = s.points;
  if (!pts.length || x < pts[0]!.x) return null;
  let i = 0;
  while (i + 1 < pts.length && pts[i + 1]!.x <= x) i++;
  const a = pts[i]!;
  if (s.step || i + 1 >= pts.length) return a.y;
  const b = pts[i + 1]!;
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x || 1);
}

export function TimeChart({ series, xMin, xMax, yMax, height = 260, xTicks, bands = [], marker, snapXs, formatX, formatY = fmtNum, ariaLabel }: TimeChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const maxY = yMax ?? Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.y)));
  const ticks = niceTicks(maxY);
  const top = ticks.at(-1)!;
  const iw = Math.max(10, width - M.left - M.right);
  const ih = height - M.top - M.bottom;
  const sx = (x: number) => M.left + ((x - xMin) / (xMax - xMin || 1)) * iw;
  const sy = (y: number) => M.top + ih - (y / top) * ih;

  const path = (s: TimeSeries) =>
    s.points
      .map((p, i) => {
        if (i === 0) return `M${sx(p.x)},${sy(p.y)}`;
        return s.step ? `H${sx(p.x)}V${sy(p.y)}` : `L${sx(p.x)},${sy(p.y)}`;
      })
      .join('');

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best: number | null = null;
    for (const x of snapXs) if (best === null || Math.abs(sx(x) - px) < Math.abs(sx(best) - px)) best = x;
    setHover(best);
  };
  const sorted = [...snapXs].sort((a, b) => a - b);
  const onKey = (e: React.KeyboardEvent) => {
    if (!sorted.length) return;
    const i = hover === null ? -1 : sorted.indexOf(hover);
    if (e.key === 'ArrowRight') setHover(sorted[Math.min(sorted.length - 1, i + 1)]!);
    else if (e.key === 'ArrowLeft') setHover(sorted[Math.max(0, i - 1)]!);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={ref} className={styles.wrap}>
      {width > 0 && (
        <svg
          className={styles.svg}
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          tabIndex={0}
          onKeyDown={onKey}
          onFocus={() => hover === null && sorted.length && setHover(sorted[0]!)}
          onBlur={() => setHover(null)}
        >
          {bands.map((b, i) => (
            <rect key={i} x={sx(Math.max(xMin, b.from))} y={M.top} width={Math.max(0, sx(Math.min(xMax, b.to)) - sx(Math.max(xMin, b.from)))} height={ih} fill="var(--c-surface-2)" />
          ))}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + iw} y1={sy(t)} y2={sy(t)} stroke="var(--chart-grid)" />
              <text className={styles.axisText} x={M.left - 6} y={sy(t)} dy="0.32em" textAnchor="end">
                {formatY(t)}
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t.x} className={styles.axisText} x={sx(t.x)} y={height - 8} textAnchor="middle">
              {t.label}
            </text>
          ))}
          {marker && marker.x >= xMin && marker.x <= xMax && (
            <g>
              <line x1={sx(marker.x)} x2={sx(marker.x)} y1={M.top} y2={M.top + ih} stroke="var(--c-text-muted)" strokeDasharray="2 3" />
              <text className={styles.refText} x={sx(marker.x) + 4} y={M.top + 10}>
                {marker.label}
              </text>
            </g>
          )}
          {series.map((s) => (
            <path
              key={s.id}
              d={path(s)}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={s.dashed ? '5 4' : undefined}
            />
          ))}
          {hover !== null && (
            <g>
              <line x1={sx(hover)} x2={sx(hover)} y1={M.top} y2={M.top + ih} stroke="var(--c-text-subtle)" strokeWidth={1} />
              {series
                .filter((s) => !s.noTooltip)
                .map((s) => {
                  const v = valueAt(s, hover);
                  return v === null ? null : <circle key={s.id} cx={sx(hover)} cy={sy(v)} r={4} fill={s.color} stroke="var(--c-surface)" strokeWidth={2} />;
                })}
            </g>
          )}
          <rect
            x={M.left}
            y={M.top}
            width={iw}
            height={ih}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
      )}
      {hover !== null && (
        <Tooltip
          x={sx(hover)}
          y={M.top}
          width={width}
          title={formatX(hover)}
          rows={series
            .filter((s) => !s.noTooltip)
            .flatMap((s) => {
              const v = valueAt(s, hover);
              return v === null ? [] : [{ label: s.label, value: formatY(Math.round(v * 10) / 10), color: s.color, dashed: s.dashed }];
            })}
        />
      )}
    </div>
  );
}

// ---- Columnas agrupadas -----------------------------------------------------

interface ColumnChartProps {
  categories: { key: string; label: string; title?: string }[];
  series: SeriesDef[];
  /** values[serie][categoría] */
  values: number[][];
  height?: number;
  reference?: { value: number; label: string };
  formatY?: (y: number) => string;
  ariaLabel: string;
  /** Muestra el valor sobre cada columna (solo con una serie y pocas columnas). */
  capLabels?: boolean;
}

/** Rectángulo con las esquinas superiores redondeadas (4px) y la base recta. */
function colPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export function ColumnChart({ categories, series, values, height = 240, reference, formatY = fmtNum, ariaLabel, capLabels }: ColumnChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const maxY = Math.max(1, reference?.value ?? 0, ...values.flat());
  const ticks = niceTicks(maxY);
  const top = ticks.at(-1)!;
  const iw = Math.max(10, width - M.left - M.right);
  const ih = height - M.top - M.bottom;
  const band = iw / Math.max(1, categories.length);
  const gap = 2;
  const barW = Math.max(3, Math.min(24, (band * 0.7 - gap * (series.length - 1)) / series.length));
  const groupW = barW * series.length + gap * (series.length - 1);
  const sy = (y: number) => M.top + ih - (y / top) * ih;
  // Etiquetas del eje X: si no caben, se muestran salteadas.
  const every = Math.max(1, Math.ceil(categories.length / Math.max(1, Math.floor(iw / 64))));

  return (
    <div ref={ref} className={styles.wrap}>
      {width > 0 && (
        <svg className={styles.svg} width={width} height={height} role="img" aria-label={ariaLabel}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + iw} y1={sy(t)} y2={sy(t)} stroke="var(--chart-grid)" />
              <text className={styles.axisText} x={M.left - 6} y={sy(t)} dy="0.32em" textAnchor="end">
                {formatY(t)}
              </text>
            </g>
          ))}
          {categories.map((c, ci) => {
            const x0 = M.left + band * ci + (band - groupW) / 2;
            return (
              <g key={c.key}>
                <rect
                  className={styles.barHit}
                  x={M.left + band * ci}
                  y={M.top}
                  width={band}
                  height={ih}
                  tabIndex={0}
                  aria-label={`${c.title ?? c.label}: ${series.map((s, si) => `${s.label} ${formatY(values[si]![ci]!)}`).join(', ')}`}
                  onPointerEnter={() => setHover(ci)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(ci)}
                  onBlur={() => setHover(null)}
                />
                <g pointerEvents="none" opacity={hover === null || hover === ci ? 1 : 0.55}>
                  {series.map((s, si) => {
                    const v = values[si]![ci]!;
                    const x = x0 + si * (barW + gap);
                    return <path key={s.id} d={colPath(x, sy(v), barW, sy(0) - sy(v))} fill={s.color} />;
                  })}
                  {capLabels && series.length === 1 && values[0]![ci]! > 0 && (
                    <text className={styles.refText} x={x0 + barW / 2} y={sy(values[0]![ci]!) - 4} textAnchor="middle">
                      {formatY(values[0]![ci]!)}
                    </text>
                  )}
                </g>
                {ci % every === 0 && (
                  <text className={styles.axisText} x={M.left + band * ci + band / 2} y={height - 8} textAnchor="middle">
                    {c.label}
                  </text>
                )}
              </g>
            );
          })}
          <line x1={M.left} x2={M.left + iw} y1={sy(0)} y2={sy(0)} stroke="var(--c-border-strong)" />
          {reference && reference.value > 0 && (
            <g pointerEvents="none">
              <line x1={M.left} x2={M.left + iw} y1={sy(reference.value)} y2={sy(reference.value)} stroke="var(--c-text-subtle)" strokeDasharray="5 4" />
              <text className={styles.refText} x={M.left + iw} y={sy(reference.value) - 5} textAnchor="end">
                {reference.label}
              </text>
            </g>
          )}
        </svg>
      )}
      {hover !== null && (
        <Tooltip
          x={M.left + band * hover + band / 2}
          y={M.top}
          width={width}
          title={categories[hover]!.title ?? categories[hover]!.label}
          rows={series.map((s, si) => ({ label: s.label, value: formatY(values[si]![hover]!), color: s.color }))}
        />
      )}
    </div>
  );
}

// ---- Lista de barras (distribución) ----------------------------------------

/** Barras horizontales ordenadas con nombre, barra y cifra (en vez de un gráfico de tarta). */
export function BarList({ items, total }: { items: { key: string; label: ReactNode; count: number; title?: string }[]; total: number }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className={styles.barList}>
      {items.map((i) => (
        <div key={i.key} style={{ display: 'contents' }} title={i.title}>
          <div className={styles.barListLabel}>{i.label}</div>
          <div className={styles.barTrack}>
            <div className={styles.barFill} style={{ width: `${(i.count / max) * 100}%` }} />
          </div>
          <div className={styles.barListValue}>
            <strong>{i.count}</strong> <span className="muted small">{total ? Math.round((i.count / total) * 100) : 0}%</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Barra de progreso segmentada por categoría (hecho / en curso / por hacer). */
export function CategoryProgress({ counts, height = 8, title }: { counts: { todo: number; in_progress: number; done: number }; height?: number; title?: string }) {
  const total = counts.todo + counts.in_progress + counts.done;
  const parts = [
    { key: 'done', n: counts.done, color: 'var(--c-success)' },
    { key: 'in_progress', n: counts.in_progress, color: 'var(--c-primary)' },
    { key: 'todo', n: counts.todo, color: 'var(--c-border-strong)' },
  ].filter((p) => p.n > 0);
  return (
    <div
      title={title ?? tr('{done} hechas · {inProgress} en curso · {todo} por hacer', { done: counts.done, inProgress: counts.in_progress, todo: counts.todo })}
      style={{ display: 'flex', gap: 2, height, borderRadius: height / 2, overflow: 'hidden', background: total ? undefined : 'var(--c-surface-2)' }}
    >
      {parts.map((p) => (
        <div key={p.key} style={{ flex: p.n, background: p.color }} />
      ))}
    </div>
  );
}
