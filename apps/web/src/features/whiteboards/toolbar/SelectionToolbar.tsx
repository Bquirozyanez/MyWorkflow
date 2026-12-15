import { NodeToolbar, Position, useReactFlow, useViewportStore } from '@xyflow/react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  Copy,
  TicketPlus,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../../../i18n';
import { SHAPE_KINDS, SHAPE_LABELS, type BoardNode, type ShapeKind } from '../model';
import type { AlignKind } from '../ops';
import { FONT_SIZES, SHAPE_COLOR_KEYS, SHAPE_COLORS, STICKY_COLOR_KEYS, STICKY_COLORS, type FontSize } from '../palette';
import { ShapeIcon } from './ToolRail';

interface Props {
  selected: BoardNode[];
  visible: boolean;
  onData: (patch: Record<string, unknown>, onlyTypes?: string[]) => void;
  onAlign: (k: AlignKind) => void;
  onDistribute: (axis: 'h' | 'v') => void;
  onOrder: (front: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onConvert: () => void;
}

const FONT_LABELS: Record<FontSize, string> = { s: 'S', m: 'M', l: 'L', xl: 'XL' };

/** Barra flotante sobre la selección: color, forma, tamaño de texto, alinear, orden, duplicar y borrar. */
export function SelectionToolbar({ selected, visible, onData, onAlign, onDistribute, onOrder, onDuplicate, onDelete, onConvert }: Props) {
  const [popover, setPopover] = useState<'color' | 'shape' | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const rf = useReactFlow();
  const tx = useViewportStore((s) => s.transform[0]);
  const ty = useViewportStore((s) => s.transform[1]);
  const zoom = useViewportStore((s) => s.transform[2]);
  useEffect(() => {
    if (!popover) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setPopover(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [popover]);
  useEffect(() => setPopover(null), [selected.length]);

  if (!selected.length) return null;
  // Si la selección está pegada al borde superior del lienzo, la barra va debajo (arriba quedaría
  // cortada); cerca de un lateral se alinea con ese borde para no quedar bajo la barra de herramientas.
  const bounds = rf.getNodesBounds(selected.map((n) => n.id));
  const below = bounds.y * zoom + ty < 64;
  const center = (bounds.x + bounds.width / 2) * zoom + tx;
  const half = (ref.current?.offsetWidth ?? 420) / 2;
  const canvasW = ref.current?.closest('.react-flow')?.clientWidth ?? window.innerWidth;
  const align = center - half < 72 ? 'start' : center + half > canvasW - 8 ? 'end' : 'center';
  const types = new Set(selected.map((n) => n.type));
  const only = (t: string) => types.size === 1 && types.has(t as BoardNode['type']);
  const first = selected[0]!.data as Record<string, unknown>;
  const hasText = [...types].every((t) => t === 'shape' || t === 'sticky' || t === 'text');
  const convertible = selected.length === 1 && hasText;
  const onlyMindmap = only('mindmap');
  const fontSize = (first.fontSize as FontSize) ?? 'm';

  let colorButton: ReactNode = null;
  if (only('shape')) {
    const c = SHAPE_COLORS[(first.color as keyof typeof SHAPE_COLORS) ?? 'white'] ?? SHAPE_COLORS.white;
    colorButton = (
      <Popover open={popover === 'color'} onToggle={() => setPopover(popover === 'color' ? null : 'color')} label={tr('Color')} swatch={c.fill} swatchBorder={c.stroke}>
        <div className="wb-swatches">
          {SHAPE_COLOR_KEYS.map((k) => (
            <button
              key={k}
              className={`wb-swatch ${first.color === k ? 'wb-swatch-on' : ''}`}
              style={{ background: SHAPE_COLORS[k].fill, borderColor: SHAPE_COLORS[k].stroke }}
              title={tr(SHAPE_COLORS[k].label)}
              aria-label={tr(SHAPE_COLORS[k].label)}
              onClick={() => onData({ color: k }, ['shape'])}
            />
          ))}
        </div>
      </Popover>
    );
  } else if (only('sticky')) {
    const c = STICKY_COLORS[(first.color as keyof typeof STICKY_COLORS) ?? 'yellow'] ?? STICKY_COLORS.yellow;
    colorButton = (
      <Popover open={popover === 'color'} onToggle={() => setPopover(popover === 'color' ? null : 'color')} label={tr('Color')} swatch={c.fill}>
        <div className="wb-swatches">
          {STICKY_COLOR_KEYS.map((k) => (
            <button
              key={k}
              className={`wb-swatch ${first.color === k ? 'wb-swatch-on' : ''}`}
              style={{ background: STICKY_COLORS[k].fill }}
              title={tr(STICKY_COLORS[k].label)}
              aria-label={tr(STICKY_COLORS[k].label)}
              onClick={() => onData({ color: k }, ['sticky'])}
            />
          ))}
        </div>
      </Popover>
    );
  }

  return (
    // zIndex fijo: por defecto React Flow usa el del nodo + 1, y con un elemento al fondo (o un marco,
    // que vive en -1) la barra quedaba debajo del lienzo y no recibía clics.
    <NodeToolbar
      nodeId={selected.map((n) => n.id)}
      isVisible={visible}
      position={below ? Position.Bottom : Position.Top}
      align={align}
      // El título de un marco va encima del marco: la barra se separa más para no taparlo.
      offset={!below && only('frame') ? 36 : 14}
      style={{ zIndex: 1000 }}
    >
      <div className="wb-toolbar" ref={ref} role="toolbar" aria-label={tr('Opciones de la selección')}>
        {only('shape') && (
          <Popover
            open={popover === 'shape'}
            onToggle={() => setPopover(popover === 'shape' ? null : 'shape')}
            label={tr('Tipo de forma')}
            icon={<ShapeIcon kind={(first.shape as ShapeKind) ?? 'process'} size={18} />}
          >
            <div className="wb-swatches wb-shape-grid">
              {SHAPE_KINDS.map((k) => (
                <button
                  key={k}
                  className={`wb-tb-btn ${first.shape === k ? 'wb-tb-on' : ''}`}
                  title={tr(SHAPE_LABELS[k])}
                  aria-label={tr(SHAPE_LABELS[k])}
                  onClick={() => onData({ shape: k }, ['shape'])}
                >
                  <ShapeIcon kind={k} size={20} />
                </button>
              ))}
            </div>
          </Popover>
        )}
        {colorButton}
        {hasText && (
          <>
            {(colorButton || only('shape')) && <span className="wb-toolbar-sep" />}
            {(Object.keys(FONT_SIZES) as FontSize[]).map((f) => (
              <button
                key={f}
                className={`wb-tb-btn wb-tb-text ${fontSize === f ? 'wb-tb-on' : ''}`}
                onClick={() => onData({ fontSize: f })}
                title={tr('Tamaño de texto {size}', { size: FONT_LABELS[f] })}
                aria-pressed={fontSize === f}
              >
                {FONT_LABELS[f]}
              </button>
            ))}
            {only('text') && (
              <button
                className={`wb-tb-btn ${first.bold ? 'wb-tb-on' : ''}`}
                onClick={() => onData({ bold: !first.bold }, ['text'])}
                title={tr('Negrita')}
                aria-pressed={!!first.bold}
              >
                <Bold size={15} />
              </button>
            )}
          </>
        )}
        {selected.length >= 2 && !onlyMindmap && (
          <>
            <span className="wb-toolbar-sep" />
            <TbBtn label={tr('Alinear a la izquierda')} onClick={() => onAlign('left')} icon={<AlignStartVertical size={15} />} />
            <TbBtn label={tr('Centrar en horizontal')} onClick={() => onAlign('hcenter')} icon={<AlignCenterVertical size={15} />} />
            <TbBtn label={tr('Alinear a la derecha')} onClick={() => onAlign('right')} icon={<AlignEndVertical size={15} />} />
            <TbBtn label={tr('Alinear arriba')} onClick={() => onAlign('top')} icon={<AlignStartHorizontal size={15} />} />
            <TbBtn label={tr('Centrar en vertical')} onClick={() => onAlign('vcenter')} icon={<AlignCenterHorizontal size={15} />} />
            <TbBtn label={tr('Alinear abajo')} onClick={() => onAlign('bottom')} icon={<AlignEndHorizontal size={15} />} />
            {selected.length >= 3 && (
              <>
                <TbBtn label={tr('Distribuir en horizontal')} onClick={() => onDistribute('h')} icon={<AlignHorizontalSpaceAround size={15} />} />
                <TbBtn label={tr('Distribuir en vertical')} onClick={() => onDistribute('v')} icon={<AlignVerticalSpaceAround size={15} />} />
              </>
            )}
          </>
        )}
        {convertible && (
          <>
            <span className="wb-toolbar-sep" />
            <button className="wb-tb-btn wb-tb-label" onClick={onConvert} title={tr('Crear una issue con este texto')}>
              <TicketPlus size={15} /> {tr('Convertir en issue')}
            </button>
          </>
        )}
        <span className="wb-toolbar-sep" />
        {!onlyMindmap && (
          <>
            <TbBtn label={tr('Traer al frente')} onClick={() => onOrder(true)} icon={<ArrowUpToLine size={15} />} />
            <TbBtn label={tr('Enviar atrás')} onClick={() => onOrder(false)} icon={<ArrowDownToLine size={15} />} />
            <TbBtn label={tr('Duplicar')} onClick={onDuplicate} icon={<Copy size={15} />} />
          </>
        )}
        <TbBtn label={tr('Eliminar')} onClick={onDelete} icon={<Trash2 size={15} />} />
      </div>
    </NodeToolbar>
  );
}

function TbBtn({ label, onClick, icon }: { label: string; onClick: () => void; icon: ReactNode }) {
  return (
    <button className="wb-tb-btn" onClick={onClick} title={label} aria-label={label}>
      {icon}
    </button>
  );
}

function Popover({
  open,
  onToggle,
  label,
  swatch,
  swatchBorder,
  icon,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  swatch?: string;
  swatchBorder?: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="wb-popover-anchor">
      <button className={`wb-tb-btn ${open ? 'wb-tb-on' : ''}`} onClick={onToggle} title={label} aria-label={label} aria-expanded={open}>
        {icon ?? <span className="wb-swatch-dot" style={{ background: swatch, borderColor: swatchBorder ?? 'rgba(0,0,0,0.15)' }} />}
      </button>
      {open && <div className="wb-popover">{children}</div>}
    </div>
  );
}
