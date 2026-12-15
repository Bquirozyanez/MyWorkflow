import { BaseEdge, getBezierPath, type EdgeProps, type NodeProps } from '@xyflow/react';
import { memo, type CSSProperties } from 'react';
import { tr } from '../../../i18n';
import { useBoard } from '../BoardContext';
import { MINDMAP_COLORS, type MindmapData } from '../mindmap';
import type { BoardEdge, BoardNode } from '../model';
import { EditableText, Handles } from './common';

/**
 * Nodo de mapa mental. Raíz destacada; primer nivel con borde del color de su rama; el resto
 * subrayado. Con el nodo en edición: Tab añade un hijo y Enter un hermano (Mayús+Enter = salto).
 */
export const MindMapNode = memo(function MindMapNode({ id, data, selected }: NodeProps<BoardNode>) {
  const d = data as MindmapData;
  const { updateNodeData, addMindmap, deleteNode } = useBoard();
  const depth = d.depth ?? 0;
  const color = depth === 0 ? 'var(--c-primary)' : MINDMAP_COLORS[d.branch ?? 0];
  const level = Math.min(depth, 2);
  const count = d.childCount ?? 0;
  return (
    <div className={`wb-mm wb-mm-${level} ${selected ? 'wb-mm-selected' : ''}`} style={{ '--mm-color': color } as CSSProperties}>
      <EditableText
        nodeId={id}
        value={d.text}
        placeholder={depth === 0 ? tr('Tema central') : tr('Idea')}
        className="wb-mm-text"
        onCommit={(text) => updateNodeData(id, { text })}
        // Una idea que se deja vacía (y sin ramas) desaparece; la raíz se conserva.
        onEmpty={depth > 0 && count === 0 ? () => deleteNode(id) : undefined}
        onKey={(e, draft) => {
          const tab = e.key === 'Tab';
          const enter = e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey;
          if (!tab && !enter) return false;
          if (draft !== d.text) updateNodeData(id, { text: draft });
          addMindmap(id, tab ? 'child' : 'sibling');
          return true;
        }}
      />
      {count > 0 && (
        <button
          className={`wb-mm-toggle nodrag ${d.dir === 'left' && depth > 0 ? 'wb-mm-toggle-left' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            updateNodeData(id, { collapsed: !d.collapsed });
          }}
          title={d.collapsed ? tr('Desplegar ({n})', { n: count }) : tr('Plegar')}
          aria-label={d.collapsed ? (count === 1 ? tr('Desplegar 1 idea') : tr('Desplegar {n} ideas', { n: count })) : tr('Plegar rama')}
          aria-expanded={!d.collapsed}
        >
          {d.collapsed ? count : '−'}
        </button>
      )}
      <Handles />
    </div>
  );
});

/** Rama del mapa mental: curva suave del color de la rama (no se selecciona ni se guarda). */
export const MindmapEdge = memo(function MindmapEdge(props: EdgeProps<BoardEdge>) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition } = props;
  const data = (props.data ?? {}) as { color?: string; depth?: number };
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, curvature: 0.35 });
  return <BaseEdge path={path} interactionWidth={0} style={{ stroke: data.color ?? '#7b8597', strokeWidth: (data.depth ?? 1) <= 1 ? 2.5 : 1.75 }} />;
});
