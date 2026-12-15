import { createContext, useContext } from 'react';

/** Acciones que los elementos del lienzo necesitan sin pasar props por React Flow. */
export interface BoardApi {
  /** Elemento cuyo texto se está editando (doble clic, Enter o recién creado). */
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  /** Mezcla `patch` en `data` del nodo. */
  updateNodeData: (id: string, patch: Record<string, unknown>) => void;
  updateEdgeData: (id: string, patch: Record<string, unknown>) => void;
  deleteEdge: (id: string) => void;
}

export const BoardContext = createContext<BoardApi | null>(null);

export function useBoard(): BoardApi {
  const ctx = useContext(BoardContext);
  if (!ctx) throw new Error('useBoard fuera de la pizarra');
  return ctx;
}
