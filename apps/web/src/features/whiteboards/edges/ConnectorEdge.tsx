import {
  BaseEdge,
  EdgeLabelRenderer,
  EdgeToolbar,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  type EdgeProps,
} from '@xyflow/react';
import { ArrowLeftRight, ArrowRight, CornerDownRight, Minus, Spline, Trash2, Type } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../../../i18n';
import { useBoard } from '../BoardContext';
import type { BoardEdge, ConnectorArrow, ConnectorData, ConnectorRouting } from '../model';
import { CONNECTOR_COLOR, CONNECTOR_SELECTED } from '../palette';

export const ConnectorEdge = memo(function ConnectorEdge(props: EdgeProps<BoardEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, markerEnd, markerStart } = props;
  const data = (props.data ?? {}) as ConnectorData;
  const { updateEdgeData, deleteEdge } = useBoard();
  const [editing, setEditing] = useState(false);

  const routing = data.routing ?? 'orthogonal';
  const params = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition };
  const [path, labelX, labelY] =
    routing === 'straight'
      ? getStraightPath(params)
      : routing === 'curved'
        ? getBezierPath(params)
        : getSmoothStepPath({ ...params, borderRadius: 10, offset: 24 });

  const color = selected ? CONNECTOR_SELECTED : CONNECTOR_COLOR;
  const hasLabel = !!data.label?.trim();

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        markerStart={markerStart}
        interactionWidth={18}
        style={{ stroke: color, strokeWidth: selected ? 2 : 1.5, strokeDasharray: data.dashed ? '6 5' : undefined }}
      />
      {(hasLabel || editing) && (
        <EdgeLabelRenderer>
          <div
            className={`wb-edge-label nodrag nopan ${selected ? 'wb-edge-label-selected' : ''}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            onDoubleClick={() => setEditing(true)}
          >
            {editing ? (
              <LabelInput
                value={data.label ?? ''}
                onDone={(label) => {
                  setEditing(false);
                  if (label !== (data.label ?? '')) updateEdgeData(id, { label: label.trim() ? label : undefined });
                }}
              />
            ) : (
              data.label
            )}
          </div>
        </EdgeLabelRenderer>
      )}
      <EdgeToolbar edgeId={id} x={labelX} y={labelY - (hasLabel ? 22 : 14)} alignY="bottom" isVisible={selected && !editing}>
        <div className="wb-toolbar" role="toolbar" aria-label={tr('Opciones del conector')}>
          <ToolbarGroup<ConnectorRouting>
            value={routing}
            onChange={(v) => updateEdgeData(id, { routing: v })}
            options={[
              { value: 'orthogonal', label: tr('En ángulo'), icon: <CornerDownRight size={15} /> },
              { value: 'straight', label: tr('Recto'), icon: <Minus size={15} style={{ transform: 'rotate(-45deg)' }} /> },
              { value: 'curved', label: tr('Curvo'), icon: <Spline size={15} /> },
            ]}
          />
          <span className="wb-toolbar-sep" />
          <ToolbarGroup<ConnectorArrow>
            value={data.arrow ?? 'end'}
            onChange={(v) => updateEdgeData(id, { arrow: v })}
            options={[
              { value: 'end', label: tr('Flecha al final'), icon: <ArrowRight size={15} /> },
              { value: 'both', label: tr('Flecha en ambos extremos'), icon: <ArrowLeftRight size={15} /> },
              { value: 'none', label: tr('Sin flechas'), icon: <Minus size={15} /> },
            ]}
          />
          <span className="wb-toolbar-sep" />
          <button
            className={`wb-tb-btn ${data.dashed ? 'wb-tb-on' : ''}`}
            onClick={() => updateEdgeData(id, { dashed: !data.dashed })}
            title={tr('Línea discontinua')}
            aria-pressed={!!data.dashed}
          >
            <DashedIcon />
          </button>
          <button className="wb-tb-btn" onClick={() => setEditing(true)} title={tr('Etiqueta')}>
            <Type size={15} />
          </button>
          <span className="wb-toolbar-sep" />
          <button className="wb-tb-btn" onClick={() => deleteEdge(id)} title={tr('Eliminar conector')}>
            <Trash2 size={15} />
          </button>
        </div>
      </EdgeToolbar>
    </>
  );
});

function LabelInput({ value, onDone }: { value: string; onDone: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone(draftRef.current);
  };
  useEffect(() => () => finish(), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      ref={ref}
      className="wb-edge-input nodrag nopan"
      value={draft}
      size={Math.max(4, draft.length + 1)}
      maxLength={200}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
      }}
      aria-label={tr('Etiqueta del conector')}
    />
  );
}

export function ToolbarGroup<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon: ReactNode }[];
}) {
  return (
    <>
      {options.map((o) => (
        <button
          key={o.value}
          className={`wb-tb-btn ${value === o.value ? 'wb-tb-on' : ''}`}
          onClick={() => onChange(o.value)}
          title={o.label}
          aria-label={o.label}
          aria-pressed={value === o.value}
        >
          {o.icon}
        </button>
      ))}
    </>
  );
}

function DashedIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
      <path d="M1 8h3M6.5 8h3M12 8h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
