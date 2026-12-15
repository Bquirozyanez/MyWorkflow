import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { tr } from '../../../i18n';
import { useBoard } from '../BoardContext';
import { DEFAULT_SIZE, MIN_SIZE, type BoardNode, type FrameData, type ShapeData, type ShapeKind, type StickyData, type TextData } from '../model';
import { FONT_SIZES, SHAPE_COLORS, STICKY_COLORS } from '../palette';
import { EditableText, Handles, Resizer } from './common';

const STROKE = 1.5;

/** Contorno SVG de cada forma de diagrama, ocupando w×h (con medio trazo de margen). */
export function shapePath(kind: ShapeKind, w: number, h: number): { d?: string; rect?: { rx: number }; ellipse?: true; extra?: string } {
  const i = STROKE / 2;
  const W = w - i;
  const H = h - i;
  switch (kind) {
    case 'process':
      return { rect: { rx: 4 } };
    case 'rounded':
      return { rect: { rx: Math.min(16, h / 4) } };
    case 'terminal':
      return { rect: { rx: (h - STROKE) / 2 } };
    case 'circle':
      return { ellipse: true };
    case 'decision':
      return { d: `M${w / 2},${i} L${W},${h / 2} L${w / 2},${H} L${i},${h / 2} Z` };
    case 'io': {
      const s = Math.min(24, w * 0.18);
      return { d: `M${i + s},${i} L${W},${i} L${W - s},${H} L${i},${H} Z` };
    }
    case 'database': {
      const ry = Math.min(12, h * 0.16);
      return {
        d: `M${i},${i + ry} A${(w - STROKE) / 2},${ry} 0 0 1 ${W},${i + ry} V${H - ry} A${(w - STROKE) / 2},${ry} 0 0 1 ${i},${H - ry} Z`,
        extra: `M${i},${i + ry} A${(w - STROKE) / 2},${ry} 0 0 0 ${W},${i + ry}`,
      };
    }
    case 'document': {
      const k = Math.min(10, h * 0.12);
      return { d: `M${i},${i} H${W} V${H - k} Q${w * 0.75},${H - 3 * k} ${w / 2},${H - k} T${i},${H - k} Z` };
    }
  }
}

/** Margen interior del texto según la forma (el rombo y el paralelogramo dejan menos sitio). */
const TEXT_PAD: Record<ShapeKind, string> = {
  process: '8px 12px',
  rounded: '8px 14px',
  terminal: '8px 18px',
  circle: '14% 16%',
  decision: '18% 22%',
  io: '8px 28px',
  database: '22px 12px 10px',
  document: '8px 12px 18px',
};

export const ShapeNode = memo(function ShapeNode({ id, data, selected, width, height }: NodeProps<BoardNode>) {
  const d = data as ShapeData;
  const { updateNodeData } = useBoard();
  const w = width ?? DEFAULT_SIZE.shape.width;
  const h = height ?? DEFAULT_SIZE.shape.height;
  const c = SHAPE_COLORS[d.color] ?? SHAPE_COLORS.white;
  const p = shapePath(d.shape, w, h);
  const common = { fill: c.fill, stroke: c.stroke, strokeWidth: STROKE };
  return (
    <div className="wb-shape" style={{ width: w, height: h }}>
      <Resizer selected={selected} minWidth={MIN_SIZE.shape!.width} minHeight={MIN_SIZE.shape!.height} />
      <svg className="wb-shape-svg" width={w} height={h} aria-hidden>
        {p.rect && <rect x={STROKE / 2} y={STROKE / 2} width={w - STROKE} height={h - STROKE} rx={p.rect.rx} {...common} />}
        {p.ellipse && <ellipse cx={w / 2} cy={h / 2} rx={(w - STROKE) / 2} ry={(h - STROKE) / 2} {...common} />}
        {p.d && <path d={p.d} {...common} strokeLinejoin="round" />}
        {p.extra && <path d={p.extra} fill="none" stroke={c.stroke} strokeWidth={STROKE} />}
      </svg>
      <div className="wb-shape-label" style={{ padding: TEXT_PAD[d.shape] }}>
        <EditableText
          nodeId={id}
          value={d.label}
          className="wb-text-center"
          style={{ fontSize: FONT_SIZES[d.fontSize] ?? 14 }}
          onCommit={(label) => updateNodeData(id, { label })}
        />
      </div>
      <Handles />
    </div>
  );
});

export const StickyNode = memo(function StickyNode({ id, data, selected, width, height }: NodeProps<BoardNode>) {
  const d = data as StickyData;
  const { updateNodeData } = useBoard();
  const c = STICKY_COLORS[d.color] ?? STICKY_COLORS.yellow;
  return (
    <div className="wb-sticky" style={{ width: width ?? 200, height: height ?? 200, background: c.fill }}>
      <Resizer selected={selected} minWidth={MIN_SIZE.sticky!.width} minHeight={MIN_SIZE.sticky!.height} />
      <div className="wb-sticky-body">
        <EditableText
          nodeId={id}
          value={d.text}
          placeholder={tr('Escribe una idea…')}
          style={{ fontSize: FONT_SIZES[d.fontSize] ?? 14 }}
          onCommit={(text) => updateNodeData(id, { text })}
        />
      </div>
      <Handles />
    </div>
  );
});

export const TextNode = memo(function TextNode({ id, data, selected, width, height }: NodeProps<BoardNode>) {
  const d = data as TextData;
  const { updateNodeData } = useBoard();
  return (
    <div className="wb-textnode" style={{ width: width ?? 200, minHeight: height ?? 40 }}>
      <Resizer selected={selected} minWidth={MIN_SIZE.text!.width} minHeight={MIN_SIZE.text!.height} />
      <EditableText
        nodeId={id}
        value={d.text}
        placeholder={tr('Texto')}
        style={{ fontSize: FONT_SIZES[d.fontSize] ?? 14, fontWeight: d.bold ? 650 : 400 }}
        onCommit={(text) => updateNodeData(id, { text })}
      />
      <Handles />
    </div>
  );
});

/**
 * Marco: agrupa lo que tiene dentro (los elementos que caen dentro pasan a ser hijos y se mueven
 * con él). Se selecciona y arrastra por el título o por cualquier zona libre de su interior (lo que
 * contiene va por encima y se sigue pudiendo seleccionar).
 */
export const FrameNode = memo(function FrameNode({ id, data, selected, width, height }: NodeProps<BoardNode>) {
  const d = data as FrameData;
  const { updateNodeData, setEditingId } = useBoard();
  return (
    <div className={`wb-frame ${selected ? 'wb-frame-selected' : ''}`} style={{ width: width ?? 640, height: height ?? 400 }}>
      <Resizer selected={selected} minWidth={MIN_SIZE.frame!.width} minHeight={MIN_SIZE.frame!.height} />
      <div className="wb-frame-title" onDoubleClick={() => setEditingId(id)}>
        <EditableText nodeId={id} value={d.title} placeholder={tr('Marco')} singleLine onCommit={(title) => updateNodeData(id, { title })} />
      </div>
      <div className="wb-frame-body" />
    </div>
  );
});
