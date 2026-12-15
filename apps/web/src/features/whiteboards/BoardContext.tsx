import { createContext, useContext } from 'react';

/** Acciones que los elementos del lienzo necesitan sin pasar props por React Flow. */
export interface BoardApi {
  /** Elemento cuyo texto se está editando (doble clic, Enter o recién creado). */
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  /** Mezcla `patch` en `data` del nodo. */
  updateNodeData: (id: string, patch: Record<string, unknown>) => void;
  /** Sustituye `data` del nodo a partir del valor más reciente (cambios encadenados). */
  mapNodeData: (id: string, fn: (data: Record<string, unknown>) => Record<string, unknown>) => void;
  updateEdgeData: (id: string, patch: Record<string, unknown>) => void;
  deleteEdge: (id: string) => void;
  deleteNode: (id: string) => void;
  /** Mapa mental: añade un hijo o un hermano y lo deja en edición. */
  addMindmap: (fromId: string, relation: 'child' | 'sibling') => void;
  /** Tarjetas de issue: abre el detalle en el panel lateral. */
  openIssue: (key: string) => void;
  /** Carta Gantt: la abre a pantalla completa. */
  openGantt: (id: string) => void;
}

export const BoardContext = createContext<BoardApi | null>(null);

export function useBoard(): BoardApi {
  const ctx = useContext(BoardContext);
  if (!ctx) throw new Error('useBoard fuera de la pizarra');
  return ctx;
}
