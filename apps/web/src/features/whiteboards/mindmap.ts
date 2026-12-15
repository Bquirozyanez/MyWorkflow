/**
 * Mapas mentales: cada nodo `mindmap` guarda su padre en `data.mmParent` (no se usa el `parentId`
 * de React Flow, que es para los marcos). La raíz es el que no tiene padre. La posición de los
 * descendientes la calcula siempre `layoutMindmaps` (árbol horizontal a ambos lados de la raíz).
 */
import { tr } from '../../i18n';
import { makeNode, newId, type BoardEdge, type BoardNode } from './model';

export type MindmapSide = 'left' | 'right';
export interface MindmapData extends Record<string, unknown> {
  text: string;
  /** Id del nodo padre (sin él, es la raíz). */
  mmParent?: string;
  /** Solo hijos directos de la raíz: a qué lado van (los nietos heredan). */
  side?: MindmapSide;
  /** Orden entre hermanos. */
  order?: number;
  collapsed?: boolean;
  /** Calculado: color de la rama (índice en MINDMAP_COLORS). */
  branch?: number;
  /** Calculado: profundidad (0 = raíz). */
  depth?: number;
  /** Calculado: número de hijos directos. */
  childCount?: number;
  /** Calculado: lado hacia el que crece (botón de plegar). */
  dir?: MindmapSide;
}

/** Colores de rama, en orden fijo. Bordes/trazos sobre fondo claro; el texto va en tinta oscura. */
export const MINDMAP_COLORS = ['#2a6fe0', '#2b9a59', '#df6326', '#7b4fcb', '#1f8a94', '#d4443b', '#b98a00', '#c2407e'];

const HGAP = 56;
const VGAP = 12;
const DEFAULT_W = 120;
const DEFAULT_H = 36;

const isMm = (n: BoardNode) => n.type === 'mindmap';
const mmData = (n: BoardNode) => n.data as MindmapData;

function size(n: BoardNode) {
  return { w: n.measured?.width ?? n.width ?? DEFAULT_W, h: n.measured?.height ?? n.height ?? DEFAULT_H };
}

export function childrenMap(nodes: BoardNode[]): Map<string, BoardNode[]> {
  const map = new Map<string, BoardNode[]>();
  for (const n of nodes) {
    if (!isMm(n)) continue;
    const p = mmData(n).mmParent;
    if (!p) continue;
    const list = map.get(p) ?? [];
    list.push(n);
    map.set(p, list);
  }
  for (const list of map.values()) list.sort((a, b) => (mmData(a).order ?? 0) - (mmData(b).order ?? 0));
  return map;
}

export function descendants(nodes: BoardNode[], id: string): string[] {
  const kids = childrenMap(nodes);
  const out: string[] = [];
  const walk = (x: string) => {
    for (const c of kids.get(x) ?? []) {
      out.push(c.id);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

/**
 * Coloca los descendientes de cada raíz. Solo devuelve un array nuevo si algo cambia (posición,
 * visibilidad, color de rama, profundidad o marco), para no provocar renders en bucle.
 */
export function layoutMindmaps(nodes: BoardNode[]): BoardNode[] {
  if (!nodes.some(isMm)) return nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const kids = childrenMap(nodes);
  const updates = new Map<string, Partial<BoardNode> & { data?: MindmapData }>();

  const heightCache = new Map<string, number>();
  const subtreeH = (n: BoardNode): number => {
    const cached = heightCache.get(n.id);
    if (cached !== undefined) return cached;
    const own = size(n).h;
    const list = mmData(n).collapsed ? [] : (kids.get(n.id) ?? []);
    const total = list.reduce((acc, c) => acc + subtreeH(c), 0) + Math.max(0, list.length - 1) * VGAP;
    const h = Math.max(own, total);
    heightCache.set(n.id, h);
    return h;
  };

  const placeChildren = (
    parent: BoardNode,
    pos: { x: number; y: number },
    side: MindmapSide,
    list: BoardNode[],
    depth: number,
    branchOf: (c: BoardNode, i: number) => number,
    hidden: boolean,
    frame: string | undefined
  ) => {
    const ps = size(parent);
    const total = list.reduce((acc, c) => acc + subtreeH(c), 0) + Math.max(0, list.length - 1) * VGAP;
    let y = pos.y + ps.h / 2 - total / 2;
    list.forEach((c, i) => {
      const cs = size(c);
      const sh = subtreeH(c);
      const cx = side === 'right' ? pos.x + ps.w + HGAP : pos.x - HGAP - cs.w;
      const cy = y + sh / 2 - cs.h / 2;
      const branch = branchOf(c, i);
      const d = mmData(c);
      const childHidden = hidden;
      const patch: Partial<BoardNode> & { data?: MindmapData } = {};
      if (Math.abs(c.position.x - cx) > 0.5 || Math.abs(c.position.y - cy) > 0.5) patch.position = { x: cx, y: cy };
      if (!!c.hidden !== childHidden) patch.hidden = childHidden;
      if (c.parentId !== frame) patch.parentId = frame;
      if (c.draggable !== false) patch.draggable = false;
      const childCount = (kids.get(c.id) ?? []).length;
      if (d.branch !== branch || d.depth !== depth || d.childCount !== childCount || d.dir !== side) {
        patch.data = { ...d, branch, depth, childCount, dir: side };
      }
      if (Object.keys(patch).length) updates.set(c.id, patch);
      const next = kids.get(c.id) ?? [];
      if (next.length) placeChildren(c, { x: cx, y: cy }, side, next, depth + 1, () => branch, hidden || !!d.collapsed, frame);
      y += sh + VGAP;
    });
  };

  for (const root of nodes) {
    if (!isMm(root) || (mmData(root).mmParent && byId.has(mmData(root).mmParent!))) continue;
    const rd = mmData(root);
    const list = kids.get(root.id) ?? [];
    if (rd.depth !== 0 || rd.branch !== undefined || rd.childCount !== list.length || rd.dir !== 'right' || root.draggable === false) {
      updates.set(root.id, { data: { ...rd, depth: 0, branch: undefined, childCount: list.length, dir: 'right' }, draggable: true });
    }
    const right = list.filter((c) => mmData(c).side !== 'left');
    const left = list.filter((c) => mmData(c).side === 'left');
    const colorIndex = new Map(list.map((c, i) => [c.id, i % MINDMAP_COLORS.length]));
    const collapsed = !!rd.collapsed;
    placeChildren(root, root.position, 'right', right, 1, (c) => colorIndex.get(c.id)!, collapsed, root.parentId);
    placeChildren(root, root.position, 'left', left, 1, (c) => colorIndex.get(c.id)!, collapsed, root.parentId);
  }

  // Huérfanos (su padre se borró): pasan a ser raíces.
  for (const n of nodes) {
    const p = isMm(n) ? mmData(n).mmParent : undefined;
    if (p && !byId.has(p)) {
      const { mmParent: _drop, ...rest } = mmData(n);
      updates.set(n.id, { ...(updates.get(n.id) ?? {}), data: { ...rest, depth: 0 } as MindmapData, draggable: true, hidden: false });
    }
  }

  if (!updates.size) return nodes;
  return nodes.map((n) => {
    const u = updates.get(n.id);
    if (!u) return n;
    const next = { ...n, ...u } as BoardNode;
    if ('parentId' in u && u.parentId === undefined) delete next.parentId;
    return next;
  });
}

/** Lado de un nodo: el de su antepasado hijo directo de la raíz. */
function sideOf(nodes: Map<string, BoardNode>, n: BoardNode): MindmapSide {
  let cur: BoardNode | undefined = n;
  let guard = 0;
  while (cur && guard++ < 100) {
    const d = mmData(cur);
    const parent = d.mmParent ? nodes.get(d.mmParent) : undefined;
    if (parent && !mmData(parent).mmParent) return d.side ?? 'right';
    cur = parent;
  }
  return 'right';
}

/** Añade un hijo (o un hermano) al nodo `fromId`. Devuelve los nodos nuevos y el id creado. */
export function addMindmapNode(
  nodes: BoardNode[],
  fromId: string,
  relation: 'child' | 'sibling',
  id = newId('m')
): { nodes: BoardNode[]; id: string } | null {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const from = byId.get(fromId);
  if (!from || !isMm(from)) return null;
  const fd = mmData(from);
  // El hermano de la raíz no existe: se añade un hijo.
  const parent = relation === 'sibling' && fd.mmParent ? byId.get(fd.mmParent) : from;
  if (!parent) return null;
  const siblings = childrenMap(nodes).get(parent.id) ?? [];
  const isRootParent = !mmData(parent).mmParent;
  let side: MindmapSide | undefined;
  if (isRootParent) {
    if (relation === 'sibling' && fd.side) side = fd.side;
    else {
      const right = siblings.filter((s) => mmData(s).side !== 'left').length;
      const left = siblings.length - right;
      side = left < right ? 'left' : 'right';
    }
  }
  // Hermano: justo después del actual; hijo: al final.
  let order: number;
  if (relation === 'sibling' && parent !== from) {
    const idx = siblings.findIndex((s) => s.id === from.id);
    const cur = mmData(from).order ?? idx;
    const next = siblings[idx + 1];
    order = next ? (cur + (mmData(next).order ?? cur + 2)) / 2 : cur + 1;
  } else {
    order = siblings.length ? Math.max(...siblings.map((s) => mmData(s).order ?? 0)) + 1 : 0;
  }
  const sideHint = side ?? sideOf(byId, from);
  const node: BoardNode = {
    id,
    type: 'mindmap',
    // Posición provisional (la recalcula el layout) cerca del padre para que no "vuele".
    position: { x: parent.position.x + (sideHint === 'left' ? -200 : 200), y: parent.position.y },
    ...(parent.parentId ? { parentId: parent.parentId } : {}),
    draggable: false,
    selected: true,
    data: { text: '', mmParent: parent.id, order, ...(side ? { side } : {}) } satisfies MindmapData,
  };
  const withNew = [...nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), node];
  // Si el padre estaba plegado, se despliega para ver el nuevo.
  const unfolded = mmData(parent).collapsed ? withNew.map((n) => (n.id === parent.id ? { ...n, data: { ...n.data, collapsed: false } } : n)) : withNew;
  return { nodes: layoutMindmaps(unfolded), id };
}

/** Nodo raíz nuevo (herramienta Mapa mental). */
export function makeMindmapRoot(at: { x: number; y: number }, text = tr('Tema central')): BoardNode {
  const n = makeNode('mindmap', at, { text });
  delete n.width;
  delete n.height;
  return n;
}

/** Conexiones dibujadas (no se guardan: salen de mmParent). */
export function mindmapEdges(nodes: BoardNode[]): BoardEdge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: BoardEdge[] = [];
  for (const n of nodes) {
    if (!isMm(n) || n.hidden) continue;
    const d = mmData(n);
    const parent = d.mmParent ? byId.get(d.mmParent) : undefined;
    if (!parent) continue;
    const left = (d.side ?? sideOf(byId, n)) === 'left';
    out.push({
      id: `mm-${n.id}`,
      source: parent.id,
      target: n.id,
      sourceHandle: left ? 'l' : 'r',
      targetHandle: left ? 'r' : 'l',
      type: 'mindmap',
      selectable: false,
      deletable: false,
      focusable: false,
      data: { color: MINDMAP_COLORS[d.branch ?? 0], depth: d.depth ?? 1 } as never,
    });
  }
  return out;
}
