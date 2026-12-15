import type { Issue, Whiteboard } from '@myworkflow/shared';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  getNodesBounds,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  useViewport,
  ViewportPortal,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
  type OnBeforeDelete,
  type OnConnectEnd,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { toPng } from 'html-to-image';
import { AlertTriangle, ArrowLeft, Check, CloudOff, Download, Ellipsis, Loader2, Maximize, Minus, Plus, Star } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useSearch, useWhiteboard, useWhiteboardMutations } from '../../api/hooks';
import { Dropdown } from '../../components/Dropdown';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { IssueDrawer, useSelectIssue } from '../issues/IssueDrawer';
import { BoardContext, type BoardApi } from './BoardContext';
import { ConnectorEdge } from './edges/ConnectorEdge';
import { ConvertToIssueModal, ISSUE_DND_TYPE, IssuesPanel } from './IssuesPanel';
import { addMindmapNode, descendants, layoutMindmaps, makeMindmapRoot, mindmapEdges } from './mindmap';
import {
  autoSized,
  contentSignature,
  fromContent,
  GRID,
  makeNode,
  newId,
  snap,
  sortForFlow,
  toContent,
  type BoardEdge,
  type BoardNode,
  type ShapeData,
  type ShapeKind,
} from './model';
import { FrameNode, ShapeNode, StickyNode, TextNode } from './nodes/BasicNodes';
import { BoardIssuesContext, IssueCardNode, type IssueCardData } from './nodes/IssueCardNode';
import { MindMapNode, MindmapEdge } from './nodes/MindMapNode';
import { GanttNode } from './nodes/GanttNode';
import { GanttChart } from './gantt/GanttChart';
import { emptyGantt, ganttIssueIds, isGanttData, type GanttData } from './gantt/ganttModel';
import { align, copySelection, distribute, pasteInto, readClipboard, reorder, reparent, snapToNeighbours, type HelperLines } from './ops';
import { CONNECTOR_COLOR, CONNECTOR_SELECTED, previewColors, type StickyColor } from './palette';
import { SelectionToolbar } from './toolbar/SelectionToolbar';
import { ToolRail, type Tool } from './toolbar/ToolRail';
import { useAutosave, type SaveStatus } from './useAutosave';
import { useHistory } from './useHistory';
import { RenameWhiteboardModal } from './WhiteboardsPage';
import './whiteboard.css';

const nodeTypes = { shape: ShapeNode, sticky: StickyNode, text: TextNode, frame: FrameNode, mindmap: MindMapNode, issueCard: IssueCardNode, gantt: GanttNode };
const edgeTypes = { connector: ConnectorEdge, mindmap: MindmapEdge };

export function WhiteboardPage() {
  const params = useParams();
  const id = Number(params.whiteboardId);
  const { data, error, isLoading, refetch } = useWhiteboard(id);
  // Sube al recargar desde el servidor (conflicto): vuelve a montar el lienzo con lo guardado.
  const [loadToken, setLoadToken] = useState(0);
  const reload = useCallback(async () => {
    await refetch();
    setLoadToken((t) => t + 1);
  }, [refetch]);

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorMessage error={error ?? new Error(tr('Whiteboard no encontrado'))} />;
  return (
    <ReactFlowProvider key={`${id}-${loadToken}`}>
      <Board board={data} onReload={reload} ganttId={params.nodeId} />
    </ReactFlowProvider>
  );
}

function decorateEdge(e: BoardEdge): BoardEdge {
  const arrow = e.data?.arrow ?? 'end';
  const color = e.selected ? CONNECTOR_SELECTED : CONNECTOR_COLOR;
  const marker = { type: MarkerType.ArrowClosed, color, width: 14, height: 14, markerUnits: 'userSpaceOnUse' };
  return {
    ...e,
    type: 'connector',
    markerEnd: arrow === 'none' ? undefined : marker,
    markerStart: arrow === 'both' ? marker : undefined,
  };
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

/** Tipos que se editan con doble clic o Enter. */
const EDITABLE = new Set(['shape', 'sticky', 'text', 'frame', 'mindmap']);

/** Después de cualquier cambio estructural: tamaños automáticos y disposición de los mapas mentales. */
const settle = (nodes: BoardNode[]) => layoutMindmaps(nodes.some((n) => autoSized(n) !== n) ? nodes.map(autoSized) : nodes);

function Board({ board, onReload, ganttId }: { board: Whiteboard; onReload: () => Promise<void>; ganttId?: string }) {
  const initial = useMemo(() => fromContent(board.content), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [nodes, setNodes] = useState<BoardNode[]>(() => settle(initial.nodes));
  const [edges, setEdges] = useState<BoardEdge[]>(initial.edges);
  const [tool, setTool] = useState<Tool>({ kind: 'select' });
  const [lastShape, setLastShape] = useState<ShapeKind>('process');
  const [lastSticky, setLastSticky] = useState<StickyColor>('yellow');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lines, setLines] = useState<HelperLines>({});
  const [busy, setBusy] = useState(false);
  const [viewportTick, setViewportTick] = useState(0);
  const [renaming, setRenaming] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [converting, setConverting] = useState<{ id: string; text: string } | null>(null);
  const selectIssue = useSelectIssue();
  const rf = useReactFlow<BoardNode, BoardEdge>();
  const toast = useToast();
  const navigate = useNavigate();
  const m = useWhiteboardMutations();
  const wrapper = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);

  const latest = useRef({ nodes, edges });
  latest.current = { nodes, edges };

  // ---- Historia y autoguardado
  const history = useHistory(nodes, edges, setNodes, setEdges, busy);
  const sigRef = useRef('');
  const signature = useMemo(() => {
    if (!busy) sigRef.current = contentSignature(nodes, edges);
    return sigRef.current;
  }, [nodes, edges, busy]);
  const getContent = useCallback(() => toContent(latest.current.nodes, latest.current.edges, rf.getViewport()), [rf]);
  const autosave = useAutosave({ id: board.id, revision: board.revision, signature, viewportTick, getContent, busy });

  // ---- API para los elementos
  const api = useMemo<BoardApi>(
    () => ({
      editingId,
      setEditingId,
      updateNodeData: (id, patch) => setNodes((nds) => settle(nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)))),
      mapNodeData: (id, fn) => setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: fn(n.data) } : n))),
      updateEdgeData: (id, patch) => setEdges((eds) => eds.map((e) => (e.id === id ? { ...e, data: { ...e.data, ...patch } } : e))),
      deleteEdge: (id) => setEdges((eds) => eds.filter((e) => e.id !== id)),
      deleteNode: (id) => {
        setNodes((nds) => settle(nds.filter((n) => n.id !== id)));
        setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
      },
      addMindmap: (fromId, relation) => {
        const id = newId('m');
        setNodes((nds) => addMindmapNode(nds, fromId, relation, id)?.nodes ?? nds);
        setEditingId(id);
      },
      openIssue: selectIssue,
      openGantt: (nodeId) => navigate(`/whiteboards/${board.id}/gantt/${nodeId}`),
    }),
    [editingId, selectIssue, navigate, board.id]
  );

  // ---- Cambios de React Flow
  const onNodesChange = useCallback((changes: NodeChangeset<BoardNode>) => {
    const positions = changes.getByType('position');
    const dims = changes.getByType('dimensions');
    const draggingNow = positions.some((c) => c.dragging) || dims.some((c) => c.resizing);
    setBusy(draggingNow);

    // Guías de alineación al arrastrar un solo elemento.
    const single = positions.length === 1 ? positions[0] : undefined;
    if (single?.dragging && single.position) {
      const node = latest.current.nodes.find((n) => n.id === single.id);
      if (node) {
        const r = snapToNeighbours(node, single.position, latest.current.nodes);
        single.position = r.position;
        setLines(r.lines);
      }
    } else if (!draggingNow) {
      setLines((l) => (l.horizontal === undefined && l.vertical === undefined ? l : {}));
    }

    const resizedFrame = dims.some((c) => c.resizing === false && latest.current.nodes.find((n) => n.id === c.id)?.type === 'frame');
    setNodes((nds) => {
      const next = changes.applyTo(nds);
      return settle(resizedFrame ? reparent(next) : next);
    });
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChangeset<BoardEdge>) => setEdges((eds) => changes.applyTo(eds)), []);

  const onNodeDragStop = useCallback((_e: unknown, _node: BoardNode, dragged: BoardNode[]) => {
    setBusy(false);
    setLines({});
    const moved = new Set(dragged.map((n) => n.id));
    const hasFrame = dragged.some((n) => n.type === 'frame');
    setNodes((nds) => settle(reparent(nds, hasFrame ? undefined : moved)));
  }, []);

  /** Al borrar un nodo de mapa mental se borra su rama. */
  const onBeforeDelete: OnBeforeDelete<BoardNode, BoardEdge> = useCallback(async ({ nodes: del, edges: delEdges }) => {
    const all = latest.current.nodes;
    const ids = new Set(del.map((n) => n.id));
    for (const n of del) if (n.type === 'mindmap') for (const d of descendants(all, n.id)) ids.add(d);
    return { nodes: all.filter((n) => ids.has(n.id)), edges: delEdges.filter((e) => !e.id.startsWith('mm-')) };
  }, []);

  const onConnect = useCallback((c: Connection) => {
    if (c.source === c.target) return;
    setEdges((eds) => [...eds, { id: newId('e'), source: c.source, target: c.target, sourceHandle: c.sourceHandle, targetHandle: c.targetHandle, type: 'connector', data: {} }]);
  }, []);

  /** Soltar un conector en vacío crea la siguiente forma ya conectada. */
  const onConnectEnd: OnConnectEnd = useCallback(
    (event, state) => {
      if (state.isValid || !state.fromNode || !state.fromHandle) return;
      const target = event.target as HTMLElement | null;
      if (!target?.classList.contains('react-flow__pane')) return;
      const pt = 'changedTouches' in event ? event.changedTouches[0]! : (event as MouseEvent);
      const at = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
      const from = latest.current.nodes.find((n) => n.id === state.fromNode!.id);
      const data = from?.type === 'shape' ? { shape: (from.data as ShapeData).shape, color: (from.data as ShapeData).color } : {};
      const node = { ...makeNode('shape', at, data), selected: true };
      const opposite: Record<string, string> = { t: 'b', b: 't', l: 'r', r: 'l' };
      const fromHandle = state.fromHandle.id ?? 'r';
      setNodes((nds) => reparent(sortForFlow([...nds.map((n) => (n.selected ? { ...n, selected: false } : n)), node]), new Set([node.id])));
      setEdges((eds) => [
        ...eds,
        { id: newId('e'), source: state.fromNode!.id, sourceHandle: fromHandle, target: node.id, targetHandle: opposite[fromHandle] ?? 'l', type: 'connector', data: {} },
      ]);
      setEditingId(node.id);
    },
    [rf]
  );

  // ---- Colocar elementos con la herramienta activa
  const place = useCallback(
    (at: { x: number; y: number }) => {
      let node: BoardNode | null = null;
      if (tool.kind === 'shape') node = makeNode('shape', at, { shape: tool.shape, color: tool.shape === 'decision' ? 'yellow' : 'white' });
      if (tool.kind === 'sticky') node = makeNode('sticky', at, { color: tool.color });
      if (tool.kind === 'text') {
        node = makeNode('text', at);
        delete node.height;
      }
      if (tool.kind === 'frame') node = makeNode('frame', at);
      if (tool.kind === 'mindmap') node = makeMindmapRoot(at);
      if (tool.kind === 'gantt') node = makeNode('gantt', at, emptyGantt());
      if (!node) return;
      const created = { ...node, selected: true };
      setNodes((nds) => {
        const next = sortForFlow([...nds.map((n) => (n.selected ? { ...n, selected: false } : n)), created]);
        return settle(reparent(next, created.type === 'frame' ? undefined : new Set([created.id])));
      });
      setEdges((eds) => eds.map((e) => (e.selected ? { ...e, selected: false } : e)));
      if (created.type !== 'frame') setEditingId(created.id);
      setTool({ kind: 'select' });
    },
    [tool]
  );

  const onPaneClick = useCallback(
    (e: ReactMouseEvent) => {
      setEditingId(null);
      if (tool.kind === 'select' || tool.kind === 'hand') return;
      place(rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    },
    [tool, place, rf]
  );

  const onNodeClick = useCallback(
    (e: ReactMouseEvent) => {
      if (tool.kind === 'select' || tool.kind === 'hand') return;
      place(rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    },
    [tool, place, rf]
  );

  const chooseTool = useCallback((t: Tool) => {
    setTool(t);
    if (t.kind === 'shape') setLastShape(t.shape);
    if (t.kind === 'sticky') setLastSticky(t.color);
  }, []);

  // ---- Selección: barra flotante
  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const selectedIds = useMemo(() => new Set(selectedNodes.map((n) => n.id)), [selectedNodes]);

  const applyToSelection = useCallback(
    (patch: Record<string, unknown>, onlyTypes?: string[]) =>
      setNodes((nds) => nds.map((n) => (n.selected && (!onlyTypes || onlyTypes.includes(n.type!)) ? { ...n, data: { ...n.data, ...patch } } : n))),
    []
  );

  const deleteSelection = useCallback(() => {
    const { nodes: ns, edges: es } = latest.current;
    void rf.deleteElements({ nodes: ns.filter((n) => n.selected), edges: es.filter((e) => e.selected) });
  }, [rf]);

  const paste = useCallback(
    (clip = readClipboard(), offset?: { x: number; y: number }) => {
      if (!clip?.nodes.length) return;
      let delta = offset;
      if (!delta) {
        const top = clip.nodes.filter((n) => !n.parentId);
        const b = getNodesBounds(top);
        const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        delta = pointer.current ? { x: snap(pointer.current.x - center.x), y: snap(pointer.current.y - center.y) } : { x: GRID * 3, y: GRID * 3 };
      }
      const r = pasteInto(latest.current.nodes, latest.current.edges, clip, delta);
      setNodes(settle(r.nodes));
      setEdges(r.edges);
    },
    []
  );

  const duplicate = useCallback(() => {
    const clip = copySelection(latest.current.nodes, latest.current.edges, false);
    if (clip) paste(clip, { x: GRID * 3, y: GRID * 3 });
  }, [paste]);

  // ---- Atajos de teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || document.querySelector('[role="dialog"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod) {
        if (k === 'z') {
          e.preventDefault();
          if (e.shiftKey) history.redo();
          else history.undo();
        } else if (k === 'y') {
          e.preventDefault();
          history.redo();
        } else if (k === 'c' || k === 'x') {
          if (copySelection(latest.current.nodes, latest.current.edges) && k === 'x') deleteSelection();
        } else if (k === 'v') {
          e.preventDefault();
          paste();
        } else if (k === 'd') {
          e.preventDefault();
          duplicate();
        } else if (k === 'a') {
          e.preventDefault();
          setNodes((nds) => nds.map((n) => ({ ...n, selected: true })));
        }
        return;
      }
      if (e.altKey) return;
      if (k === 'escape') {
        setTool({ kind: 'select' });
        setNodes((nds) => (nds.some((n) => n.selected) ? nds.map((n) => (n.selected ? { ...n, selected: false } : n)) : nds));
        setEdges((eds) => (eds.some((x) => x.selected) ? eds.map((x) => (x.selected ? { ...x, selected: false } : x)) : eds));
      } else if (k === 'enter' || k === 'tab' || k === 'f2') {
        const sel = latest.current.nodes.filter((n) => n.selected);
        const one = sel.length === 1 ? sel[0]! : undefined;
        if (!one) return;
        // Mapa mental: Tab = hijo, Enter = hermano (F2 edita). En el resto, Enter edita.
        if (one.type === 'mindmap' && k !== 'f2') {
          e.preventDefault();
          api.addMindmap(one.id, k === 'tab' ? 'child' : 'sibling');
        } else if (k !== 'tab' && EDITABLE.has(one.type!)) {
          e.preventDefault();
          setEditingId(one.id);
        }
      } else if (k === 'v') setTool({ kind: 'select' });
      else if (k === 'h') setTool({ kind: 'hand' });
      else if (k === 'r') chooseTool({ kind: 'shape', shape: lastShape });
      else if (k === 'n') chooseTool({ kind: 'sticky', color: lastSticky });
      else if (k === 't') setTool({ kind: 'text' });
      else if (k === 'f') setTool({ kind: 'frame' });
      else if (k === 'm') setTool({ kind: 'mindmap' });
      else if (k === 'g') setTool({ kind: 'gantt' });
      else if (k === 'i') {
        e.preventDefault(); // si no, la «i» acaba escrita en el buscador del panel
        setIssuesOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history, deleteSelection, paste, duplicate, chooseTool, lastShape, lastSticky, api]);

  // ---- Tarjetas de issues: se cargan todas de una vez y se refrescan al cambiar cualquier issue.
  const issueIdsKey = useMemo(
    () =>
      [
        ...new Set(
          nodes.flatMap((n) =>
            n.type === 'issueCard'
              ? [(n.data as IssueCardData).issueId].filter((i) => i > 0) // 0 = no vino en una importación
              : n.type === 'gantt' && isGanttData(n.data)
                ? ganttIssueIds(n.data)
                : []
          )
        ),
      ]
        .sort((a, b) => a - b)
        .join(','),
    [nodes]
  );
  const issueIds = useMemo(() => (issueIdsKey ? issueIdsKey.split(',').map(Number) : []), [issueIdsKey]);
  const issuesQuery = useSearch({ issueIds, limit: 2000 }, issueIds.length > 0);
  // El mapa solo cambia con datos nuevos (no al empezar a recargar): la Gantt lo usa para soltar sus fechas provisionales.
  const issuesMap = useMemo(() => new Map((issuesQuery.data ?? []).map((i) => [i.id, i])), [issuesQuery.data]);
  const issuesValue = useMemo(
    () => ({ issues: issuesMap, loading: issuesQuery.isFetching }),
    [issuesMap, issuesQuery.isFetching]
  );
  const onBoardIssues = useMemo(() => new Set(issueIds), [issueIds]);

  const addIssueCard = useCallback(
    (issue: { id: number; key: string }, at?: { x: number; y: number }) => {
      let pos = at;
      if (!pos) {
        const r = wrapper.current!.getBoundingClientRect();
        const c = rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        const k = latest.current.nodes.filter((n) => n.type === 'issueCard').length % 6;
        pos = { x: c.x + k * 24, y: c.y + k * 24 };
      }
      const node = { ...makeNode('issueCard', pos, { issueId: issue.id, issueKey: issue.key } satisfies IssueCardData), selected: true };
      setNodes((nds) => settle(reparent(sortForFlow([...nds.map((n) => (n.selected ? { ...n, selected: false } : n)), node]), new Set([node.id]))));
    },
    [rf]
  );

  const onDrop = useCallback(
    (e: ReactDragEvent) => {
      const raw = e.dataTransfer.getData(ISSUE_DND_TYPE);
      if (!raw) return;
      e.preventDefault();
      const issue = JSON.parse(raw) as { id: number; key: string };
      addIssueCard(issue, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    },
    [addIssueCard, rf]
  );

  /** Sustituye la forma o nota por la tarjeta de la issue creada (mismo id: conserva conectores). */
  const replaceWithIssue = useCallback((nodeId: string, issue: Issue) => {
    setNodes((nds) =>
      settle(
        nds.map((n) => {
          if (n.id !== nodeId) return n;
          const { height: _h, ...rest } = n;
          return { ...rest, type: 'issueCard', width: 260, data: { issueId: issue.id, issueKey: issue.key } satisfies IssueCardData };
        })
      )
    );
  }, []);

  const onNodeDoubleClick = useCallback(
    (_e: ReactMouseEvent, n: BoardNode) => {
      if (n.type === 'issueCard') {
        const d = n.data as IssueCardData;
        const key = issuesValue.issues.get(d.issueId)?.key ?? d.issueKey;
        if (key) selectIssue(key);
      } else if (EDITABLE.has(n.type!)) setEditingId(n.id);
    },
    [issuesValue, selectIssue]
  );

  // ---- Exportar PNG
  const exportPng = useCallback(async () => {
    const ns = latest.current.nodes;
    if (!ns.length) return toast.error(tr('El whiteboard está vacío'));
    const bounds = getNodesBounds(ns.filter((n) => !n.parentId));
    // Margen generoso: los títulos de los marcos quedan por encima de su caja.
    const pad = 56;
    const scale = Math.min(2, 4096 / Math.max(bounds.width + pad * 2, bounds.height + pad * 2));
    const width = Math.round((bounds.width + pad * 2) * scale);
    const height = Math.round((bounds.height + pad * 2) * scale);
    const vp = { x: (pad - bounds.x) * scale, y: (pad - bounds.y) * scale, zoom: scale };
    const el = wrapper.current?.querySelector<HTMLElement>('.react-flow__viewport');
    if (!el) return;
    try {
      const url = await toPng(el, {
        backgroundColor: '#ffffff',
        width,
        height,
        pixelRatio: 1,
        style: { width: `${width}px`, height: `${height}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
        filter: (node) =>
          !(node instanceof HTMLElement && (node.classList.contains('react-flow__handle') || node.classList.contains('react-flow__resize-control') || node.classList.contains('wb-guides'))),
      });
      const a = document.createElement('a');
      a.href = url;
      a.download = `${board.name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'whiteboard'}.png`;
      a.click();
    } catch (e) {
      toast.error(tr('No se pudo exportar: {error}', { error: (e as Error).message }));
    }
  }, [board.name, toast]);

  const decoratedEdges = useMemo(() => [...mindmapEdges(nodes), ...edges.map(decorateEdge)], [edges, nodes]);
  const placing = tool.kind !== 'select' && tool.kind !== 'hand';

  const reload = async () => {
    await onReload();
  };
  const overwrite = () => void autosave.save(true);

  return (
    <BoardContext.Provider value={api}>
      <div className="wb-page">
        <header className="wb-header">
          <Link to="/whiteboards" className="btn btn-subtle btn-icon btn-sm" aria-label={tr('Volver a Whiteboards')} title={tr('Whiteboards')}>
            <ArrowLeft size={16} />
          </Link>
          <button className="wb-title" onClick={() => setRenaming(true)} title={tr('Renombrar')}>
            {board.name}
          </button>
          <button
            className={`btn btn-subtle btn-icon btn-sm ${board.isFavorite ? 'wb-star-on' : 'wb-star'}`}
            onClick={() => m.update.mutate({ id: board.id, isFavorite: !board.isFavorite })}
            aria-label={board.isFavorite ? tr('Quitar de favoritos') : tr('Marcar como favorito')}
            aria-pressed={board.isFavorite}
          >
            <Star size={16} fill={board.isFavorite ? 'currentColor' : 'none'} />
          </button>
          <SaveIndicator status={autosave.status} />
          <div className="spacer" />
          <button className="btn btn-sm" onClick={() => void exportPng()}>
            <Download size={14} /> {tr('Exportar PNG')}
          </button>
          <Dropdown
            align="right"
            trigger={({ toggle }) => (
              <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label={tr('Más acciones')}>
                <Ellipsis size={16} />
              </button>
            )}
            items={[
              { key: 'rename', label: tr('Renombrar'), onSelect: () => setRenaming(true) },
              {
                key: 'dup',
                label: tr('Duplicar whiteboard'),
                onSelect: async () => {
                  await autosave.save();
                  const copy = await m.duplicate.mutateAsync(board.id);
                  navigate(`/whiteboards/${copy.id}`);
                },
              },
            ]}
          />
        </header>
        {autosave.status === 'conflict' && (
          <div className="wb-banner wb-banner-warn" role="alert">
            <AlertTriangle size={16} />
            <span>{tr('Este whiteboard se guardó desde otra ventana. Tus últimos cambios no se han guardado.')}</span>
            <div className="spacer" />
            <button className="btn btn-sm" onClick={() => void reload()}>
              {tr('Cargar la versión guardada')}
            </button>
            <button className="btn btn-sm btn-primary" onClick={overwrite}>
              {tr('Sobrescribir con la mía')}
            </button>
          </div>
        )}
        {autosave.status === 'error' && (
          <div className="wb-banner wb-banner-error" role="alert">
            <CloudOff size={16} />
            <span>{tr('No se pudo guardar: {error}', { error: autosave.lastError ?? '' })}</span>
            <div className="spacer" />
            <button className="btn btn-sm" onClick={() => void autosave.save()}>
              {tr('Reintentar')}
            </button>
          </div>
        )}
        <div className="wb-body">
          <BoardIssuesContext.Provider value={issuesValue}>
            <div
              className={`wb-canvas ${placing ? 'wb-placing' : ''} ${tool.kind === 'hand' ? 'wb-hand' : ''}`}
              ref={wrapper}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes(ISSUE_DND_TYPE)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }
              }}
              onDrop={onDrop}
            >
              <ReactFlow<BoardNode, BoardEdge>
                nodes={nodes}
                edges={decoratedEdges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onConnectEnd={onConnectEnd}
                onNodeDragStop={onNodeDragStop}
                onNodeClick={onNodeClick}
                onNodeDoubleClick={onNodeDoubleClick}
                onBeforeDelete={onBeforeDelete}
                onPaneClick={onPaneClick}
                onMoveEnd={() => setViewportTick((t) => t + 1)}
                onPointerMove={(e) => (pointer.current = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }))}
                onPointerLeave={() => (pointer.current = null)}
                isValidConnection={(c) => c.source !== c.target}
                connectionMode={ConnectionMode.Loose}
                connectionRadius={28}
                defaultViewport={initial.viewport ?? { x: 0, y: 0, zoom: 1 }}
                fitView={!initial.viewport && initial.nodes.length > 0}
                fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
                minZoom={0.1}
                maxZoom={3}
                snapToGrid
                snapGrid={[GRID, GRID]}
                selectionOnDrag={tool.kind === 'select'}
                selectionMode={SelectionMode.Full}
                panOnDrag={tool.kind === 'hand' ? true : [1, 2]}
                panOnScroll
                zoomOnDoubleClick={false}
                deleteKeyCode={['Backspace', 'Delete']}
                multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
                elevateNodesOnSelect={false}
                nodesDraggable={tool.kind === 'select'}
                elementsSelectable={tool.kind === 'select'}
                proOptions={{ hideAttribution: true }}
                aria-label={tr('Lienzo del whiteboard')}
              >
                <Background variant={BackgroundVariant.Dots} gap={24} size={1.4} color="var(--c-canvas-dot)" />
                <HelperLinesLayer lines={lines} />
                <SelectionToolbar
                  selected={selectedNodes}
                  visible={!busy && selectedNodes.length > 0}
                  onData={applyToSelection}
                  onAlign={(k) => setNodes((nds) => align(nds, selectedIds, k))}
                  onDistribute={(axis) => setNodes((nds) => distribute(nds, selectedIds, axis))}
                  onOrder={(front) => setNodes((nds) => reorder(nds, selectedIds, front))}
                  onDuplicate={duplicate}
                  onDelete={deleteSelection}
                  onConvert={() => {
                    const n = selectedNodes[0];
                    if (n) setConverting({ id: n.id, text: String(n.data.label ?? n.data.text ?? '') });
                  }}
                />
                <MiniMap
                  pannable
                  zoomable
                  position="bottom-right"
                  className="wb-minimap"
                  nodeColor={(n) => minimapColors(n).fill}
                  nodeStrokeColor={(n) => minimapColors(n).stroke}
                  nodeBorderRadius={2}
                  maskColor="var(--c-minimap-mask)"
                  ariaLabel={tr('Minimapa')}
                />
                <ZoomControls />
              </ReactFlow>
              <ToolRail
                tool={tool}
                onTool={chooseTool}
                lastShape={lastShape}
                lastSticky={lastSticky}
                canUndo={history.canUndo}
                canRedo={history.canRedo}
                onUndo={history.undo}
                onRedo={history.redo}
                issuesOpen={issuesOpen}
                onToggleIssues={() => setIssuesOpen((o) => !o)}
              />
              {nodes.length === 0 && (
                <div className="wb-empty-hint">
                  {tr('Elige una herramienta a la izquierda y haz clic en el lienzo.')} <kbd>R</kbd> {tr('forma')} · <kbd>N</kbd> {tr('nota')} ·{' '}
                  <kbd>T</kbd> {tr('texto')} · <kbd>F</kbd> {tr('marco')} · <kbd>M</kbd> {tr('mapa mental')} · <kbd>I</kbd> {tr('issues')}
                </div>
              )}
              {ganttId && (
                <GanttFullscreen
                  node={nodes.find((n) => n.id === ganttId)}
                  issues={issuesMap}
                  onChange={(fn) => api.mapNodeData(ganttId, (d) => fn(isGanttData(d) ? d : emptyGantt()))}
                  onClose={() => navigate(`/whiteboards/${board.id}`)}
                />
              )}
              {issuesOpen && <IssuesPanel onClose={() => setIssuesOpen(false)} onAdd={(i) => addIssueCard(i)} onBoard={onBoardIssues} />}
            </div>
          </BoardIssuesContext.Provider>
          <IssueDrawer />
        </div>
      </div>
      {converting && (
        <ConvertToIssueModal text={converting.text} onClose={() => setConverting(null)} onCreated={(issue) => replaceWithIssue(converting.id, issue)} />
      )}
      {renaming && <RenameWhiteboardModal board={board} onClose={() => setRenaming(false)} />}
    </BoardContext.Provider>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === 'saving' || status === 'dirty')
    return (
      <span className="wb-save" aria-live="polite">
        <Loader2 size={13} className="wb-spin" /> {tr('Guardando…')}
      </span>
    );
  if (status === 'saved')
    return (
      <span className="wb-save" aria-live="polite">
        <Check size={13} /> {tr('Guardado')}
      </span>
    );
  return (
    <span className="wb-save wb-save-bad" aria-live="polite">
      <CloudOff size={13} /> {tr('Sin guardar')}
    </span>
  );
}

/** Guías de alineación (en coordenadas del lienzo). */
function HelperLinesLayer({ lines }: { lines: HelperLines }) {
  const { zoom } = useViewport();
  if (lines.vertical === undefined && lines.horizontal === undefined) return null;
  const w = 1 / zoom;
  return (
    <ViewportPortal>
      <div className="wb-guides">
        {lines.vertical !== undefined && <div className="wb-guide" style={{ left: lines.vertical - w / 2, top: -1e5, width: w, height: 2e5 }} />}
        {lines.horizontal !== undefined && <div className="wb-guide" style={{ top: lines.horizontal - w / 2, left: -1e5, height: w, width: 2e5 }} />}
      </div>
    </ViewportPortal>
  );
}

function ZoomControls() {
  const { zoomIn, zoomOut, fitView, zoomTo } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <div className="wb-zoom" role="toolbar" aria-label={tr('Zoom')}>
      <button className="wb-tb-btn" onClick={() => void zoomOut({ duration: 150 })} title={tr('Alejar')} aria-label={tr('Alejar')}>
        <Minus size={15} />
      </button>
      <button className="wb-zoom-value" onClick={() => void zoomTo(1, { duration: 150 })} title={tr('Zoom al 100 %')}>
        {Math.round(zoom * 100)} %
      </button>
      <button className="wb-tb-btn" onClick={() => void zoomIn({ duration: 150 })} title={tr('Acercar')} aria-label={tr('Acercar')}>
        <Plus size={15} />
      </button>
      <button className="wb-tb-btn" onClick={() => void fitView({ padding: 0.2, duration: 200, maxZoom: 1.5 })} title={tr('Ver todo')} aria-label={tr('Ver todo')}>
        <Maximize size={15} />
      </button>
    </div>
  );
}

/** Carta Gantt a pantalla completa, sobre el lienzo (que sigue montado: deshacer y autoguardado). */
function GanttFullscreen({
  node,
  issues,
  onChange,
  onClose,
}: {
  node: BoardNode | undefined;
  issues: Map<number, Issue>;
  onChange: (fn: (d: GanttData) => GanttData) => void;
  onClose: () => void;
}) {
  if (!node || node.type !== 'gantt' || !isGanttData(node.data))
    return (
      <div className="wb-gantt-full">
        <div className="wb-gantt-missing">
          <p>{tr('Esta carta Gantt ya no está en el whiteboard.')}</p>
          <button className="btn btn-primary" onClick={onClose}>
            {tr('Volver al lienzo')}
          </button>
        </div>
      </div>
    );
  return (
    <div className="wb-gantt-full">
      <GanttChart data={node.data} onChange={onChange} issues={issues} mode="full" onClose={onClose} />
    </div>
  );
}

/** Colores del minimapa: el contenido con color propio conserva el suyo; marcos, tarjetas y Gantt siguen al tema. */
function minimapColors(n: { type?: string; data: Record<string, unknown> }): { fill: string; stroke: string } {
  if (n.type === 'frame') return { fill: 'var(--c-surface-2)', stroke: 'var(--c-border-strong)' };
  if (n.type === 'issueCard' || n.type === 'gantt') return { fill: 'var(--c-surface)', stroke: 'var(--c-border-strong)' };
  if (n.type === 'mindmap') return { fill: 'var(--c-surface)', stroke: 'var(--c-primary)' };
  return previewColors(n.type ?? 'shape', (n.data as { color?: string }).color);
}
