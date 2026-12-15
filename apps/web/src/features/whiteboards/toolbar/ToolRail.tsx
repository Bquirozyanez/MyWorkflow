import { Frame, GanttChart, Hand, MousePointer2, Network, Redo2, Shapes, StickyNote, Ticket, Type, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../../../i18n';
import { shapePath } from '../nodes/BasicNodes';
import { SHAPE_KINDS, SHAPE_LABELS, type ShapeKind } from '../model';
import { STICKY_COLOR_KEYS, STICKY_COLORS, type StickyColor } from '../palette';

export type Tool =
  | { kind: 'select' }
  | { kind: 'hand' }
  | { kind: 'shape'; shape: ShapeKind }
  | { kind: 'sticky'; color: StickyColor }
  | { kind: 'text' }
  | { kind: 'frame' }
  | { kind: 'mindmap' }
  | { kind: 'gantt' };

interface Props {
  tool: Tool;
  onTool: (t: Tool) => void;
  lastShape: ShapeKind;
  lastSticky: StickyColor;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  issuesOpen: boolean;
  onToggleIssues: () => void;
  /** Herramientas extra (Gantt). */
  extra?: ReactNode;
}

const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

export function ToolRail({ tool, onTool, lastShape, lastSticky, canUndo, canRedo, onUndo, onRedo, issuesOpen, onToggleIssues, extra }: Props) {
  const [flyout, setFlyout] = useState<'shape' | 'sticky' | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!flyout) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setFlyout(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [flyout]);

  return (
    <div className="wb-rail" ref={ref} role="toolbar" aria-label={tr('Herramientas')} aria-orientation="vertical">
      <RailButton active={tool.kind === 'select'} label={tr('Seleccionar')} shortcut="V" onClick={() => onTool({ kind: 'select' })}>
        <MousePointer2 size={18} />
      </RailButton>
      <RailButton active={tool.kind === 'hand'} label={tr('Mover el lienzo')} shortcut="H" onClick={() => onTool({ kind: 'hand' })}>
        <Hand size={18} />
      </RailButton>
      <span className="wb-rail-sep" />
      <div className="wb-rail-group">
        <RailButton
          active={tool.kind === 'shape'}
          label={tr('Forma')}
          shortcut="R"
          onClick={() => {
            onTool({ kind: 'shape', shape: lastShape });
            setFlyout(flyout === 'shape' ? null : 'shape');
          }}
        >
          <Shapes size={18} />
        </RailButton>
        {flyout === 'shape' && (
          <div className="wb-flyout" role="menu" aria-label={tr('Formas')}>
            {SHAPE_KINDS.map((k) => (
              <button
                key={k}
                role="menuitemradio"
                aria-checked={tool.kind === 'shape' && tool.shape === k}
                className={`wb-flyout-item ${tool.kind === 'shape' && tool.shape === k ? 'wb-tb-on' : ''}`}
                title={tr(SHAPE_LABELS[k])}
                onClick={() => {
                  onTool({ kind: 'shape', shape: k });
                  setFlyout(null);
                }}
              >
                <ShapeIcon kind={k} />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="wb-rail-group">
        <RailButton
          active={tool.kind === 'sticky'}
          label={tr('Nota adhesiva')}
          shortcut="N"
          onClick={() => {
            onTool({ kind: 'sticky', color: lastSticky });
            setFlyout(flyout === 'sticky' ? null : 'sticky');
          }}
        >
          <StickyNote size={18} />
        </RailButton>
        {flyout === 'sticky' && (
          <div className="wb-flyout wb-flyout-colors" role="menu" aria-label={tr('Color de la nota')}>
            {STICKY_COLOR_KEYS.map((c) => (
              <button
                key={c}
                role="menuitemradio"
                aria-checked={tool.kind === 'sticky' && tool.color === c}
                className={`wb-swatch wb-swatch-lg ${tool.kind === 'sticky' && tool.color === c ? 'wb-swatch-on' : ''}`}
                style={{ background: STICKY_COLORS[c].fill }}
                title={tr(STICKY_COLORS[c].label)}
                onClick={() => {
                  onTool({ kind: 'sticky', color: c });
                  setFlyout(null);
                }}
              />
            ))}
          </div>
        )}
      </div>
      <RailButton active={tool.kind === 'text'} label={tr('Texto')} shortcut="T" onClick={() => onTool({ kind: 'text' })}>
        <Type size={18} />
      </RailButton>
      <RailButton active={tool.kind === 'frame'} label={tr('Marco')} shortcut="F" onClick={() => onTool({ kind: 'frame' })}>
        <Frame size={18} />
      </RailButton>
      <RailButton active={tool.kind === 'mindmap'} label={tr('Mapa mental')} shortcut="M" onClick={() => onTool({ kind: 'mindmap' })}>
        <Network size={18} />
      </RailButton>
      <RailButton active={tool.kind === 'gantt'} label={tr('Carta Gantt')} shortcut="G" onClick={() => onTool({ kind: 'gantt' })}>
        <GanttChart size={18} />
      </RailButton>
      <RailButton active={issuesOpen} label={tr('Issues')} shortcut="I" onClick={onToggleIssues}>
        <Ticket size={18} />
      </RailButton>
      {extra}
      <span className="wb-rail-sep" />
      <RailButton label={tr('Deshacer')} shortcut={`${mod}Z`} onClick={onUndo} disabled={!canUndo}>
        <Undo2 size={18} />
      </RailButton>
      <RailButton label={tr('Rehacer')} shortcut={`${mod}⇧Z`} onClick={onRedo} disabled={!canRedo}>
        <Redo2 size={18} />
      </RailButton>
    </div>
  );
}

export function RailButton({
  active,
  label,
  shortcut,
  onClick,
  disabled,
  children,
}: {
  active?: boolean;
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      className={`wb-rail-btn ${active ? 'wb-rail-on' : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
    >
      {children}
    </button>
  );
}

export function ShapeIcon({ kind, size = 22 }: { kind: ShapeKind; size?: number }) {
  const w = size;
  const h = kind === 'circle' || kind === 'decision' ? size : Math.round(size * 0.66);
  const p = shapePath(kind, w, h);
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 };
  return (
    <svg width={w} height={h} aria-hidden style={{ overflow: 'visible' }}>
      {p.rect && <rect x={0.75} y={0.75} width={w - 1.5} height={h - 1.5} rx={Math.min(p.rect.rx, h / 2)} {...common} />}
      {p.ellipse && <ellipse cx={w / 2} cy={h / 2} rx={(w - 1.5) / 2} ry={(h - 1.5) / 2} {...common} />}
      {p.d && <path d={p.d} {...common} strokeLinejoin="round" />}
      {p.extra && <path d={p.extra} {...common} />}
    </svg>
  );
}
