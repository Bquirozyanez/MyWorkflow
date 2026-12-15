import { useCallback, useEffect, useRef, useState } from 'react';
import { contentSignature, type BoardEdge, type BoardNode } from './model';

interface Snapshot {
  sig: string;
  nodes: BoardNode[];
  edges: BoardEdge[];
}

const LIMIT = 100;
const clean = <T extends { selected?: boolean; dragging?: boolean }>(xs: T[]): T[] =>
  xs.map((x) => (x.selected || x.dragging ? { ...x, selected: false, dragging: false } : x));

/**
 * Deshacer/rehacer por instantáneas: cada cambio real del contenido (no la selección ni el
 * arrastre en curso) se registra tras una pausa breve, así escribir o arrastrar es un solo paso.
 */
export function useHistory(
  nodes: BoardNode[],
  edges: BoardEdge[],
  setNodes: (n: BoardNode[]) => void,
  setEdges: (e: BoardEdge[]) => void,
  busy: boolean
) {
  const current = useRef<Snapshot>({ sig: contentSignature(nodes, edges), nodes, edges });
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const latest = useRef({ nodes, edges });
  latest.current = { nodes, edges };
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [, bump] = useState(0);

  const commit = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const { nodes: n, edges: e } = latest.current;
    const sig = contentSignature(n, e);
    if (sig === current.current.sig) return;
    past.current.push(current.current);
    if (past.current.length > LIMIT) past.current.shift();
    current.current = { sig, nodes: n, edges: e };
    future.current = [];
    bump((x) => x + 1);
  }, []);

  useEffect(() => {
    if (busy) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(commit, 300);
  }, [nodes, edges, busy, commit]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const restore = (s: Snapshot) => {
    current.current = s;
    setNodes(clean(s.nodes));
    setEdges(clean(s.edges));
    bump((x) => x + 1);
  };

  const undo = useCallback(() => {
    commit();
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(current.current);
    restore(prev);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commit]);

  const redo = useCallback(() => {
    commit();
    const next = future.current.pop();
    if (!next) return;
    past.current.push(current.current);
    restore(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commit]);

  /** Tras recargar desde el servidor: la historia anterior ya no aplica. */
  const reset = useCallback((n: BoardNode[], e: BoardEdge[]) => {
    clearTimeout(timer.current);
    past.current = [];
    future.current = [];
    current.current = { sig: contentSignature(n, e), nodes: n, edges: e };
    bump((x) => x + 1);
  }, []);

  return { undo, redo, reset, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}
