import { Handle, NodeResizer, Position } from '@xyflow/react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useBoard } from '../BoardContext';
import { snap } from '../model';

/** Cuatro puntos de anclaje (modo de conexión libre: cualquiera sirve de origen o destino). */
export function Handles() {
  return (
    <>
      <Handle id="t" type="source" position={Position.Top} className="wb-handle" />
      <Handle id="r" type="source" position={Position.Right} className="wb-handle" />
      <Handle id="b" type="source" position={Position.Bottom} className="wb-handle" />
      <Handle id="l" type="source" position={Position.Left} className="wb-handle" />
    </>
  );
}

/** Tiradores de tamaño con el estilo de la app; el tamaño final se ajusta a la rejilla. */
export function Resizer({ selected, minWidth, minHeight, keepAspectRatio }: { selected: boolean; minWidth: number; minHeight: number; keepAspectRatio?: boolean }) {
  return (
    <NodeResizer
      isVisible={selected}
      minWidth={minWidth}
      minHeight={minHeight}
      keepAspectRatio={keepAspectRatio}
      lineClassName="wb-resize-line"
      handleClassName="wb-resize-handle"
      shouldResize={() => true}
    />
  );
}

interface EditableTextProps {
  nodeId: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
  /** Una sola línea (títulos de marco): Enter confirma. */
  singleLine?: boolean;
}

/**
 * Texto de un elemento. Se edita con doble clic (o Enter con el elemento seleccionado): aparece un
 * textarea que confirma al perder el foco; Escape también confirma (Miro hace lo mismo).
 */
export function EditableText({ nodeId, value, onCommit, placeholder, className, style, singleLine }: EditableTextProps) {
  const { editingId, setEditingId } = useBoard();
  const editing = editingId === nodeId;
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) setDraft(value);
    // Solo al entrar en edición.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  useLayoutEffect(() => {
    if (!editing) return;
    // React Flow oculta un nodo hasta medirlo (el texto suelto no tiene alto fijo): se reintenta
    // el foco unos fotogramas hasta que sea visible.
    let tries = 0;
    let raf = 0;
    const focus = () => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      if (document.activeElement === el) el.select();
      else if (tries++ < 10) raf = requestAnimationFrame(focus);
    };
    focus();
    return () => cancelAnimationFrame(raf);
  }, [editing]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, editing]);

  const finish = () => {
    if (draft !== value) onCommit(draft);
    setEditingId(null);
  };

  if (editing) {
    return (
      <textarea
        ref={ref}
        className={`wb-text wb-text-editing nodrag nopan nowheel ${className ?? ''}`}
        style={style}
        value={draft}
        rows={1}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape' || (e.key === 'Enter' && (singleLine || e.metaKey || e.ctrlKey))) {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
        }}
        aria-label="Texto del elemento"
      />
    );
  }
  return (
    <div className={`wb-text ${className ?? ''} ${value ? '' : 'wb-text-empty'}`} style={style}>
      {value || placeholder}
    </div>
  );
}

export const snapSize = (w: number, h: number) => ({ width: Math.max(snap(w), 8), height: Math.max(snap(h), 8) });
