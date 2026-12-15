/** Operaciones puras sobre los elementos de la pizarra (sin React). */
import { descendants } from './mindmap';
import { absolutePosition, FRAME_Z, newId, nodeSize, sortForFlow, type BoardEdge, type BoardNode } from './model';

type Pt = { x: number; y: number };
type Box = { x: number; y: number; w: number; h: number };

export function absBox(n: BoardNode, byId: Map<string, BoardNode>): Box {
  const p = absolutePosition(n, byId);
  const s = nodeSize(n);
  return { x: p.x, y: p.y, w: s.width, h: s.height };
}

/**
 * Asigna cada elemento al marco que contiene su centro (el de encima si hay varios) o lo deja
 * suelto. Mantiene la posición absoluta: solo cambia la referencia.
 */
export function reparent(nodes: BoardNode[], onlyIds?: Set<string>): BoardNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const frames = nodes.filter((n) => n.type === 'frame').map((f) => ({ f, box: absBox(f, byId) }));
  let changed = false;
  const next = nodes.map((n) => {
    if (n.type === 'frame' || (onlyIds && !onlyIds.has(n.id))) return n;
    // Los nodos de un mapa mental que no son raíz van con su raíz (lo resuelve layoutMindmaps).
    if (n.type === 'mindmap' && n.data.mmParent) return n;
    const box = absBox(n, byId);
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    let parent: (typeof frames)[number] | undefined;
    for (const fr of frames) {
      if (cx >= fr.box.x && cx <= fr.box.x + fr.box.w && cy >= fr.box.y && cy <= fr.box.y + fr.box.h) {
        // El más pequeño gana (es el que está "dentro" visualmente).
        if (!parent || fr.box.w * fr.box.h < parent.box.w * parent.box.h) parent = fr;
      }
    }
    const newParent = parent?.f.id;
    if (newParent === n.parentId) return n;
    changed = true;
    const position = parent ? { x: box.x - parent.box.x, y: box.y - parent.box.y } : { x: box.x, y: box.y };
    const { parentId: _old, ...rest } = n;
    return newParent ? { ...rest, parentId: newParent, position } : { ...rest, position };
  });
  return changed ? sortForFlow(next) : nodes;
}

// ---- Guías de alineación

export interface HelperLines {
  vertical?: number;
  horizontal?: number;
}

const THRESHOLD = 6;

/**
 * Durante el arrastre de un elemento, lo pega a los bordes o centros de los demás cuando están a
 * menos de 6 px y devuelve dónde dibujar las guías (coordenadas absolutas).
 */
export function snapToNeighbours(dragged: BoardNode, position: Pt, nodes: BoardNode[]): { position: Pt; lines: HelperLines } {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parentAbs = dragged.parentId && byId.get(dragged.parentId) ? absolutePosition(byId.get(dragged.parentId)!, byId) : { x: 0, y: 0 };
  const { width: w, height: h } = nodeSize(dragged);
  const ax = position.x + parentAbs.x;
  const ay = position.y + parentAbs.y;
  const xs = [ax, ax + w / 2, ax + w];
  const ys = [ay, ay + h / 2, ay + h];
  let bestX: { d: number; delta: number; at: number } | undefined;
  let bestY: { d: number; delta: number; at: number } | undefined;
  for (const n of nodes) {
    if (n.id === dragged.id || n.selected || n.parentId === dragged.id) continue;
    const b = absBox(n, byId);
    if (Math.abs(b.x - ax) > 2000 || Math.abs(b.y - ay) > 2000) continue;
    const nxs = [b.x, b.x + b.w / 2, b.x + b.w];
    const nys = [b.y, b.y + b.h / 2, b.y + b.h];
    for (const x of xs)
      for (const nx of nxs) {
        const d = Math.abs(nx - x);
        if (d < THRESHOLD && (!bestX || d < bestX.d)) bestX = { d, delta: nx - x, at: nx };
      }
    for (const y of ys)
      for (const ny of nys) {
        const d = Math.abs(ny - y);
        if (d < THRESHOLD && (!bestY || d < bestY.d)) bestY = { d, delta: ny - y, at: ny };
      }
  }
  return {
    position: { x: position.x + (bestX?.delta ?? 0), y: position.y + (bestY?.delta ?? 0) },
    lines: { vertical: bestX?.at, horizontal: bestY?.at },
  };
}

// ---- Alinear y distribuir (posiciones absolutas, devueltas en relativas)

export type AlignKind = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

export function align(nodes: BoardNode[], ids: Set<string>, kind: AlignKind): BoardNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const sel = nodes.filter((n) => ids.has(n.id)).map((n) => ({ n, b: absBox(n, byId) }));
  if (sel.length < 2) return nodes;
  const minX = Math.min(...sel.map((s) => s.b.x));
  const maxX = Math.max(...sel.map((s) => s.b.x + s.b.w));
  const minY = Math.min(...sel.map((s) => s.b.y));
  const maxY = Math.max(...sel.map((s) => s.b.y + s.b.h));
  const target = new Map<string, Pt>();
  for (const { n, b } of sel) {
    let { x, y } = b;
    if (kind === 'left') x = minX;
    if (kind === 'right') x = maxX - b.w;
    if (kind === 'hcenter') x = (minX + maxX) / 2 - b.w / 2;
    if (kind === 'top') y = minY;
    if (kind === 'bottom') y = maxY - b.h;
    if (kind === 'vcenter') y = (minY + maxY) / 2 - b.h / 2;
    target.set(n.id, { x: Math.round(x - b.x), y: Math.round(y - b.y) });
  }
  return nodes.map((n) => {
    const d = target.get(n.id);
    return d ? { ...n, position: { x: n.position.x + d.x, y: n.position.y + d.y } } : n;
  });
}

export function distribute(nodes: BoardNode[], ids: Set<string>, axis: 'h' | 'v'): BoardNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const sel = nodes.filter((n) => ids.has(n.id)).map((n) => ({ n, b: absBox(n, byId) }));
  if (sel.length < 3) return nodes;
  const pos = (s: (typeof sel)[number]) => (axis === 'h' ? s.b.x : s.b.y);
  const size = (s: (typeof sel)[number]) => (axis === 'h' ? s.b.w : s.b.h);
  sel.sort((a, b) => pos(a) - pos(b));
  const first = sel[0]!;
  const last = sel[sel.length - 1]!;
  const total = pos(last) + size(last) - pos(first);
  const gap = (total - sel.reduce((acc, s) => acc + size(s), 0)) / (sel.length - 1);
  const delta = new Map<string, number>();
  let cursor = pos(first);
  for (const s of sel) {
    delta.set(s.n.id, Math.round(cursor - pos(s)));
    cursor += size(s) + gap;
  }
  return nodes.map((n) => {
    const d = delta.get(n.id);
    if (!d) return n;
    return { ...n, position: axis === 'h' ? { x: n.position.x + d, y: n.position.y } : { x: n.position.x, y: n.position.y + d } };
  });
}

/** Traer al frente / enviar atrás (los marcos siempre detrás del resto). */
export function reorder(nodes: BoardNode[], ids: Set<string>, toFront: boolean): BoardNode[] {
  const zs = nodes.filter((n) => n.type !== 'frame' && !ids.has(n.id)).map((n) => n.zIndex ?? 0);
  const target = toFront ? Math.max(0, ...zs) + 1 : Math.min(0, ...zs) - 1;
  // Los elementos nunca bajan de 0: así quedan siempre por encima de los marcos (FRAME_Z < 0).
  // Enviar al fondo sube a los demás en vez de hundir el elegido.
  const shift = Math.max(0, -target);
  return nodes.map((n) => {
    if (n.type === 'frame') return ids.has(n.id) ? { ...n, zIndex: toFront ? FRAME_Z : FRAME_Z - 1 } : n;
    const z = (ids.has(n.id) ? target : (n.zIndex ?? 0)) + shift;
    return z === (n.zIndex ?? 0) ? n : { ...n, zIndex: z };
  });
}

// ---- Copiar y pegar

export interface ClipboardData {
  kind: 'myworkflow-whiteboard';
  nodes: BoardNode[];
  edges: BoardEdge[];
}
const CLIPBOARD_KEY = 'mw-whiteboard-clipboard';

/** Copia la selección (los hijos de un marco seleccionado van con él) en coordenadas absolutas. */
export function copySelection(nodes: BoardNode[], edges: BoardEdge[], store = true): ClipboardData | null {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const selected = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
  for (const n of nodes) if (n.type === 'mindmap' && n.selected) for (const d of descendants(nodes, n.id)) selected.add(d);
  for (const n of nodes) if (n.parentId && selected.has(n.parentId)) selected.add(n.id);
  if (!selected.size) return null;
  const picked = nodes
    .filter((n) => selected.has(n.id))
    .map((n) => {
      const keepParent = n.parentId && selected.has(n.parentId);
      const { parentId: _p, selected: _s, dragging: _d, measured: _m, ...rest } = n;
      return keepParent ? { ...rest, parentId: n.parentId } : { ...rest, position: absolutePosition(n, byId) };
    }) as BoardNode[];
  const data: ClipboardData = {
    kind: 'myworkflow-whiteboard',
    nodes: picked,
    edges: edges.filter((e) => selected.has(e.source) && selected.has(e.target)).map(({ selected: _s, ...e }) => e),
  };
  if (!store) return data;
  try {
    localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(data));
  } catch {
    /* sin espacio: se queda solo en memoria */
  }
  memoryClipboard = data;
  return data;
}

let memoryClipboard: ClipboardData | null = null;

export function readClipboard(): ClipboardData | null {
  try {
    const raw = localStorage.getItem(CLIPBOARD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ClipboardData;
      if (parsed?.kind === 'myworkflow-whiteboard' && Array.isArray(parsed.nodes)) return parsed;
    }
  } catch {
    /* ignorar */
  }
  return memoryClipboard;
}

/** Ids nuevos y desplazamiento; lo pegado queda seleccionado. */
export function pasteInto(
  nodes: BoardNode[],
  edges: BoardEdge[],
  clip: ClipboardData,
  offset: Pt
): { nodes: BoardNode[]; edges: BoardEdge[]; ids: string[] } {
  const map = new Map<string, string>();
  for (const n of clip.nodes) map.set(n.id, newId(n.type === 'frame' ? 'f' : 'n'));
  const pasted = clip.nodes.map((n) => {
    const parentId = n.parentId ? map.get(n.parentId) : undefined;
    // Mapa mental: el padre copiado pasa al nuevo id; si no se copió, el nodo es una raíz nueva.
    let data = n.data;
    if (n.type === 'mindmap' && typeof data.mmParent === 'string') {
      const { mmParent, ...rest } = data;
      const mapped = map.get(mmParent as string);
      data = mapped ? { ...rest, mmParent: mapped } : rest;
    }
    return {
      ...n,
      data,
      id: map.get(n.id)!,
      selected: true,
      position: parentId ? n.position : { x: n.position.x + offset.x, y: n.position.y + offset.y },
      ...(parentId ? { parentId } : {}),
    } as BoardNode;
  });
  const pastedEdges = clip.edges.map((e) => ({ ...e, id: newId('e'), source: map.get(e.source)!, target: map.get(e.target)!, selected: false }));
  const nextNodes = sortForFlow([...nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), ...pasted]);
  return {
    nodes: reparent(nextNodes, new Set(pasted.filter((p) => !p.parentId).map((p) => p.id))),
    edges: [...edges.map((e) => (e.selected ? { ...e, selected: false } : e)), ...pastedEdges],
    ids: pasted.map((p) => p.id),
  };
}
