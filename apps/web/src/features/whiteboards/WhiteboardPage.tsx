import type { Whiteboard } from '@myworkflow/shared';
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
  type OnConnectEnd,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { toPng } from 'html-to-image';
import { AlertTriangle, ArrowLeft, Check, CloudOff, Download, Ellipsis, Loader2, Maximize, Minus, Plus, Star } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useWhiteboard, useWhiteboardMutations } from '../../api/hooks';
import { Dropdown } from '../../components/Dropdown';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { useToast } from '../../components/Toasts';
import { BoardContext, type BoardApi } from './BoardContext';
import { ConnectorEdge } from './edges/ConnectorEdge';
import {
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
import { align, copySelection, distribute, pasteInto, readClipboard, reorder, reparent, snapToNeighbours, type HelperLines } from './ops';
import { CONNECTOR_COLOR, CONNECTOR_SELECTED, previewColors, type StickyColor } from './palette';
import { SelectionToolbar } from './toolbar/SelectionToolbar';
import { ToolRail, type Tool } from './toolbar/ToolRail';
import { useAutosave, type SaveStatus } from './useAutosave';
import { useHistory } from './useHistory';
import { RenameWhiteboardModal } from './WhiteboardsPage';
import './whiteboard.css';

const nodeTypes = { shape: ShapeNode, sticky: StickyNode, text: TextNode, frame: FrameNode };
const edgeTypes = { connector: ConnectorEdge };

export function WhiteboardPage() {
  const id = Number(useParams().whiteboardId);
  const { data, error, isLoading, refetch } = useWhiteboard(id);
  // Sube al recargar desde el servidor (conflicto): vuelve a montar el lienzo con lo guardado.
  const [loadToken, setLoadToken] = useState(0);
  const reload = useCallback(async () => {
    await refetch();
    setLoadToken((t) => t + 1);
  }, [refetch]);

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorMessage error={error ?? new Error('Pizarra no encontrada')} />;
  return (
    <ReactFlowProvider key={`${id}-${loadToken}`}>
      <Board board={data} onReload={reload} />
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
const EDITABLE = new Set(['shape', 'sticky', 'text', 'frame']);

function Board({ board, onReload }: { board: Whiteboard; onReload: () => Promise<void> }) {
  const initial = useMemo(() => fromContent(board.content), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [nodes, setNodes] = useState<BoardNode[]>(initial.nodes);
  const [edges, setEdges] = useState<BoardEdge[]>(initial.edges);
  const [tool, setTool] = useState<Tool>({ kind: 'select' });
  const [lastShape, setLastShape] = useState<ShapeKind>('process');
  const [lastSticky, setLastSticky] = useState<StickyColor>('yellow');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lines, setLines] = useState<HelperLines>({});
  const [busy, setBusy] = useState(false);
  const [viewportTick, setViewportTick] = useState(0);
  const [renaming, setRenaming] = useState(false);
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
      updateNodeData: (id, patch) => setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n))),
      updateEdgeData: (id, patch) => setEdges((eds) => eds.map((e) => (e.id === id ? { ...e, data: { ...e.data, ...patch } } : e))),
      deleteEdge: (id) => setEdges((eds) => eds.filter((e) => e.id !== id)),
    }),
    [editingId]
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
      let next = changes.applyTo(nds);
      // El texto suelto crece en alto con su contenido.
      next = next.map((n) => (n.type === 'text' && n.height !== undefined ? { ...n, height: undefined } : n));
      return resizedFrame ? reparent(next) : next;
    });
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChangeset<BoardEdge>) => setEdges((eds) => changes.applyTo(eds)), []);

  const onNodeDragStop = useCallback((_e: unknown, _node: BoardNode, dragged: BoardNode[]) => {
    setBusy(false);
    setLines({});
    const moved = new Set(dragged.map((n) => n.id));
    const hasFrame = dragged.some((n) => n.type === 'frame');
    setNodes((nds) => reparent(nds, hasFrame ? undefined : moved));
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
      if (!node) return;
      const created = { ...node, selected: true };
      setNodes((nds) => {
        const next = sortForFlow([...nds.map((n) => (n.selected ? { ...n, selected: false } : n)), created]);
        return reparent(next, created.type === 'frame' ? undefined : new Set([created.id]));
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
      setNodes(r.nodes);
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
      } else if (k === 'enter') {
        const sel = latest.current.nodes.filter((n) => n.selected);
        if (sel.length === 1 && EDITABLE.has(sel[0]!.type!)) {
          e.preventDefault();
          setEditingId(sel[0]!.id);
        }
      } else if (k === 'v') setTool({ kind: 'select' });
      else if (k === 'h') setTool({ kind: 'hand' });
      else if (k === 'r') chooseTool({ kind: 'shape', shape: lastShape });
      else if (k === 'n') chooseTool({ kind: 'sticky', color: lastSticky });
      else if (k === 't') setTool({ kind: 'text' });
      else if (k === 'f') setTool({ kind: 'frame' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history, deleteSelection, paste, duplicate, chooseTool, lastShape, lastSticky]);

  // ---- Exportar PNG
  const exportPng = useCallback(async () => {
    const ns = latest.current.nodes;
    if (!ns.length) return toast.error('La pizarra está vacía');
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
      a.download = `${board.name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'pizarra'}.png`;
      a.click();
    } catch (e) {
      toast.error(`No se pudo exportar: ${(e as Error).message}`);
    }
  }, [board.name, toast]);

  const decoratedEdges = useMemo(() => edges.map(decorateEdge), [edges]);
  const placing = tool.kind !== 'select' && tool.kind !== 'hand';

  const reload = async () => {
    await onReload();
  };
  const overwrite = () => void autosave.save(true);

  return (
    <BoardContext.Provider value={api}>
      <div className="wb-page">
        <header className="wb-header">
          <Link to="/whiteboards" className="btn btn-subtle btn-icon btn-sm" aria-label="Volver a Pizarras" title="Pizarras">
            <ArrowLeft size={16} />
          </Link>
          <button className="wb-title" onClick={() => setRenaming(true)} title="Renombrar">
            {board.name}
          </button>
          <button
            className={`btn btn-subtle btn-icon btn-sm ${board.isFavorite ? 'wb-star-on' : 'wb-star'}`}
            onClick={() => m.update.mutate({ id: board.id, isFavorite: !board.isFavorite })}
            aria-label={board.isFavorite ? 'Quitar de favoritos' : 'Marcar como favorita'}
            aria-pressed={board.isFavorite}
          >
            <Star size={16} fill={board.isFavorite ? 'currentColor' : 'none'} />
          </button>
          <SaveIndicator status={autosave.status} />
          <div className="spacer" />
          <button className="btn btn-sm" onClick={() => void exportPng()}>
            <Download size={14} /> Exportar PNG
          </button>
          <Dropdown
            align="right"
            trigger={({ toggle }) => (
              <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label="Más acciones">
                <Ellipsis size={16} />
              </button>
            )}
            items={[
              { key: 'rename', label: 'Renombrar', onSelect: () => setRenaming(true) },
              {
                key: 'dup',
                label: 'Duplicar pizarra',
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
            <span>Esta pizarra se guardó desde otra ventana. Tus últimos cambios no se han guardado.</span>
            <div className="spacer" />
            <button className="btn btn-sm" onClick={() => void reload()}>
              Cargar la versión guardada
            </button>
            <button className="btn btn-sm btn-primary" onClick={overwrite}>
              Sobrescribir con la mía
            </button>
          </div>
        )}
        {autosave.status === 'error' && (
          <div className="wb-banner wb-banner-error" role="alert">
            <CloudOff size={16} />
            <span>No se pudo guardar: {autosave.lastError}</span>
            <div className="spacer" />
            <button className="btn btn-sm" onClick={() => void autosave.save()}>
              Reintentar
            </button>
          </div>
        )}
        <div className={`wb-canvas ${placing ? 'wb-placing' : ''} ${tool.kind === 'hand' ? 'wb-hand' : ''}`} ref={wrapper}>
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
            onNodeDoubleClick={(_e, n) => EDITABLE.has(n.type!) && setEditingId(n.id)}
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
            aria-label="Lienzo de la pizarra"
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={1.4} color="#cdd4df" />
            <HelperLinesLayer lines={lines} />
            <SelectionToolbar
              selected={selectedNodes}
              visible={!busy && !editingId && selectedNodes.length > 0}
              onData={applyToSelection}
              onAlign={(k) => setNodes((nds) => align(nds, selectedIds, k))}
              onDistribute={(axis) => setNodes((nds) => distribute(nds, selectedIds, axis))}
              onOrder={(front) => setNodes((nds) => reorder(nds, selectedIds, front))}
              onDuplicate={duplicate}
              onDelete={deleteSelection}
            />
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              className="wb-minimap"
              nodeColor={(n) => previewColors(n.type ?? 'shape', (n.data as { color?: string }).color).fill}
              nodeStrokeColor={(n) => previewColors(n.type ?? 'shape', (n.data as { color?: string }).color).stroke}
              nodeBorderRadius={2}
              maskColor="rgba(240, 243, 248, 0.7)"
              ariaLabel="Minimapa"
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
          />
          {nodes.length === 0 && (
            <div className="wb-empty-hint">
              Elige una herramienta a la izquierda y haz clic en el lienzo. <kbd>R</kbd> forma · <kbd>N</kbd> nota · <kbd>T</kbd> texto ·{' '}
              <kbd>F</kbd> marco
            </div>
          )}
        </div>
      </div>
      {renaming && <RenameWhiteboardModal board={board} onClose={() => setRenaming(false)} />}
    </BoardContext.Provider>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === 'saving' || status === 'dirty')
    return (
      <span className="wb-save" aria-live="polite">
        <Loader2 size={13} className="wb-spin" /> Guardando…
      </span>
    );
  if (status === 'saved')
    return (
      <span className="wb-save" aria-live="polite">
        <Check size={13} /> Guardado
      </span>
    );
  return (
    <span className="wb-save wb-save-bad" aria-live="polite">
      <CloudOff size={13} /> Sin guardar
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
    <div className="wb-zoom" role="toolbar" aria-label="Zoom">
      <button className="wb-tb-btn" onClick={() => void zoomOut({ duration: 150 })} title="Alejar" aria-label="Alejar">
        <Minus size={15} />
      </button>
      <button className="wb-zoom-value" onClick={() => void zoomTo(1, { duration: 150 })} title="Zoom al 100 %">
        {Math.round(zoom * 100)} %
      </button>
      <button className="wb-tb-btn" onClick={() => void zoomIn({ duration: 150 })} title="Acercar" aria-label="Acercar">
        <Plus size={15} />
      </button>
      <button className="wb-tb-btn" onClick={() => void fitView({ padding: 0.2, duration: 200, maxZoom: 1.5 })} title="Ver todo" aria-label="Ver todo">
        <Maximize size={15} />
      </button>
    </div>
  );
}
