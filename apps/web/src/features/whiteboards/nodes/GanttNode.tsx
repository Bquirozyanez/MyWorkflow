import { useViewportStore, type NodeProps } from '@xyflow/react';
import { memo, useCallback, useContext } from 'react';
import { useBoard } from '../BoardContext';
import { GanttChart } from '../gantt/GanttChart';
import { emptyGantt, isGanttData, type GanttData } from '../gantt/ganttModel';
import type { BoardNode } from '../model';
import { Handles, Resizer } from './common';
import { BoardIssuesContext } from './IssueCardNode';

/** Carta Gantt dentro del lienzo: editable en el sitio; «Abrir» la lleva a pantalla completa. */
export const GanttNode = memo(function GanttNode({ id, data, selected }: NodeProps<BoardNode>) {
  const { mapNodeData, openGantt } = useBoard();
  const { issues } = useContext(BoardIssuesContext);
  // Solo el zoom (no el desplazamiento): los arrastres de barras se miden en píxeles de pantalla.
  const zoom = useViewportStore((s) => s.transform[2]);
  const gantt = isGanttData(data) ? data : emptyGantt();
  const onChange = useCallback(
    (fn: (d: GanttData) => GanttData) => mapNodeData(id, (d) => fn(isGanttData(d) ? d : emptyGantt())),
    [id, mapNodeData]
  );
  return (
    <div className="wb-gantt-node">
      <Resizer selected={selected} minWidth={560} minHeight={220} />
      <Handles />
      <GanttChart data={gantt} onChange={onChange} issues={issues} mode="compact" zoom={zoom} onOpen={() => openGantt(id)} />
    </div>
  );
});
