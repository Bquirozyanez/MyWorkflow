import type { WhiteboardContent, WhiteboardEdge, WhiteboardNode, WhiteboardNodeType } from '@myworkflow/shared';
import type { Edge, Node, Viewport } from '@xyflow/react';
import { tr } from '../../i18n';
import type { FontSize, ShapeColor, StickyColor } from './palette';

// ---- Datos de cada tipo de elemento (se guardan tal cual en `data`)

export const SHAPE_KINDS = ['process', 'rounded', 'decision', 'terminal', 'io', 'database', 'document', 'circle'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
/** En español: se traducen al pintarlas con `tr()`. */
export const SHAPE_LABELS: Record<ShapeKind, string> = {
  process: 'Proceso',
  rounded: 'Proceso redondeado',
  decision: 'Decisión',
  terminal: 'Inicio / fin',
  io: 'Entrada / salida',
  database: 'Base de datos',
  document: 'Documento',
  circle: 'Círculo',
};

export interface ShapeData extends Record<string, unknown> {
  shape: ShapeKind;
  label: string;
  color: ShapeColor;
  fontSize: FontSize;
}
export interface StickyData extends Record<string, unknown> {
  text: string;
  color: StickyColor;
  fontSize: FontSize;
}
export interface TextData extends Record<string, unknown> {
  text: string;
  fontSize: FontSize;
  bold?: boolean;
}
export interface FrameData extends Record<string, unknown> {
  title: string;
}

export type ConnectorRouting = 'orthogonal' | 'straight' | 'curved';
export type ConnectorArrow = 'end' | 'both' | 'none';
export interface ConnectorData extends Record<string, unknown> {
  label?: string;
  routing?: ConnectorRouting;
  arrow?: ConnectorArrow;
  dashed?: boolean;
}

export type BoardNode = Node<Record<string, unknown>, WhiteboardNodeType>;
export type BoardEdge = Edge<ConnectorData>;

/** Tamaño por defecto de cada tipo (también lo usa el servidor para la miniatura). */
export const DEFAULT_SIZE: Record<WhiteboardNodeType, { width: number; height: number }> = {
  shape: { width: 160, height: 72 },
  sticky: { width: 200, height: 200 },
  text: { width: 200, height: 40 },
  frame: { width: 640, height: 400 },
  mindmap: { width: 160, height: 44 },
  issueCard: { width: 260, height: 112 },
  gantt: { width: 960, height: 400 },
};
export const MIN_SIZE: Partial<Record<WhiteboardNodeType, { width: number; height: number }>> = {
  shape: { width: 48, height: 32 },
  sticky: { width: 80, height: 80 },
  text: { width: 40, height: 24 },
  frame: { width: 160, height: 120 },
};

export const GRID = 8;

export function newId(prefix = 'n'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-3)}`;
}

export function defaultData(type: WhiteboardNodeType, extra: Record<string, unknown> = {}): Record<string, unknown> {
  switch (type) {
    case 'shape':
      return { shape: 'process', label: '', color: 'white', fontSize: 'm', ...extra } satisfies ShapeData;
    case 'sticky':
      return { text: '', color: 'yellow', fontSize: 'm', ...extra } satisfies StickyData;
    case 'text':
      return { text: tr('Texto'), fontSize: 'm', ...extra } satisfies TextData;
    case 'frame':
      return { title: tr('Marco'), ...extra } satisfies FrameData;
    default:
      return { ...extra };
  }
}

/** Los marcos van detrás de todo y antes en el array (React Flow exige padres antes que hijos). */
export const FRAME_Z = -1;

export function makeNode(
  type: WhiteboardNodeType,
  position: { x: number; y: number },
  data: Record<string, unknown> = {},
  size?: { width: number; height: number }
): BoardNode {
  const s = size ?? DEFAULT_SIZE[type];
  return {
    id: newId(type === 'frame' ? 'f' : 'n'),
    type,
    position: snapPoint({ x: position.x - s.width / 2, y: position.y - s.height / 2 }),
    width: s.width,
    height: s.height,
    data: defaultData(type, data),
    ...(type === 'frame' ? { zIndex: FRAME_Z } : {}),
  };
}

export const snap = (v: number) => Math.round(v / GRID) * GRID;
export const snapPoint = (p: { x: number; y: number }) => ({ x: snap(p.x), y: snap(p.y) });

/** Padres antes que hijos (marcos primero), manteniendo el orden relativo del resto. */
export function sortForFlow<T extends { id: string; type?: string; parentId?: string }>(nodes: T[]): T[] {
  const frames = nodes.filter((n) => n.type === 'frame');
  const rest = nodes.filter((n) => n.type !== 'frame');
  return [...frames, ...rest];
}

// ---- Conversión documento ⇄ React Flow

/**
 * Tipos cuyo tamaño sale del contenido: el mapa mental en ancho y alto; el texto y las tarjetas de
 * issue solo en alto (el ancho se puede ajustar). Se guarda el tamaño medido (para la miniatura),
 * pero en el lienzo no se fija.
 */
export function autoSized(n: BoardNode): BoardNode {
  if (n.type === 'mindmap' && (n.width !== undefined || n.height !== undefined)) {
    const { width: _w, height: _h, ...rest } = n;
    return rest as BoardNode;
  }
  if ((n.type === 'text' || n.type === 'issueCard') && n.height !== undefined) {
    const { height: _h, ...rest } = n;
    return rest as BoardNode;
  }
  return n;
}

export function fromContent(content: WhiteboardContent): { nodes: BoardNode[]; edges: BoardEdge[]; viewport?: Viewport } {
  const nodes = sortForFlow(
    content.nodes.map(
      (n): BoardNode => autoSized({
        id: n.id,
        type: n.type,
        position: n.position,
        width: n.width ?? DEFAULT_SIZE[n.type].width,
        height: n.height ?? DEFAULT_SIZE[n.type].height,
        data: n.data,
        ...(n.parentId ? { parentId: n.parentId } : {}),
        ...(n.zIndex !== undefined ? { zIndex: n.zIndex } : n.type === 'frame' ? { zIndex: FRAME_Z } : {}),
      })
    )
  );
  const edges = content.edges.map(
    (e): BoardEdge => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
      type: 'connector',
      data: e.data as ConnectorData,
    })
  );
  return { nodes, edges, viewport: content.viewport };
}

const round = (v: number) => Math.round(v * 100) / 100;

export function toContent(nodes: BoardNode[], edges: BoardEdge[], viewport?: Viewport): WhiteboardContent {
  return {
    version: 1,
    nodes: nodes.map(
      (n): WhiteboardNode => ({
        id: n.id,
        type: n.type as WhiteboardNodeType,
        position: { x: round(n.position.x), y: round(n.position.y) },
        width: round(n.width ?? n.measured?.width ?? DEFAULT_SIZE[n.type as WhiteboardNodeType].width),
        height: round(n.height ?? n.measured?.height ?? DEFAULT_SIZE[n.type as WhiteboardNodeType].height),
        ...(n.parentId ? { parentId: n.parentId } : {}),
        ...(n.zIndex !== undefined ? { zIndex: n.zIndex } : {}),
        data: n.data,
      })
    ),
    edges: edges.map(
      (e): WhiteboardEdge => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? null,
        targetHandle: e.targetHandle ?? null,
        data: (e.data ?? {}) as Record<string, unknown>,
      })
    ),
    ...(viewport ? { viewport: { x: round(viewport.x), y: round(viewport.y), zoom: round(viewport.zoom) } } : {}),
  };
}

/** Firma del contenido (sin selección ni medidas): detecta cambios reales para deshacer y guardar. */
export function contentSignature(nodes: BoardNode[], edges: BoardEdge[]): string {
  return JSON.stringify(toContent(nodes, edges));
}

/** Posición absoluta de un nodo (los hijos de un marco van relativos a él). */
export function absolutePosition(node: BoardNode, byId: Map<string, BoardNode>): { x: number; y: number } {
  let x = node.position.x;
  let y = node.position.y;
  let parent = node.parentId ? byId.get(node.parentId) : undefined;
  let guard = 0;
  while (parent && guard++ < 20) {
    x += parent.position.x;
    y += parent.position.y;
    parent = parent.parentId ? byId.get(parent.parentId) : undefined;
  }
  return { x, y };
}

export const nodeSize = (n: BoardNode) => ({
  width: n.width ?? n.measured?.width ?? DEFAULT_SIZE[n.type as WhiteboardNodeType].width,
  height: n.height ?? n.measured?.height ?? DEFAULT_SIZE[n.type as WhiteboardNodeType].height,
});
