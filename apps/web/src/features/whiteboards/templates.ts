import type { WhiteboardContentInput } from '@myworkflow/shared';
import { tr } from '../../i18n';
import { layoutMindmaps } from './mindmap';
import { todayDateOnly } from '../../lib/format';
import { shiftDate } from '../../lib/timeline';
import type { GanttData, GanttRow } from './gantt/ganttModel';
import type { BoardNode } from './model';

export interface WhiteboardTemplate {
  id: string;
  name: string;
  description: string;
  build: () => WhiteboardContentInput | undefined;
  /** Nodo Gantt que se abre a pantalla completa al crear la pizarra. */
  openGantt?: string;
}

const shape = (id: string, x: number, y: number, shape: string, label: string, color = 'white', w = 160, h = 72) => ({
  id,
  type: 'shape' as const,
  position: { x, y },
  width: w,
  height: h,
  data: { shape, label, color, fontSize: 'm' },
});
const edge = (id: string, source: string, target: string, sh = 'r', th = 'l', label?: string) => ({
  id,
  source,
  target,
  sourceHandle: sh,
  targetHandle: th,
  data: label ? { label } : {},
});

/** Diagrama de flujo de ejemplo: alta de una solicitud con una decisión y un bucle. */
function flowchart(): WhiteboardContentInput {
  return {
    version: 1,
    nodes: [
      { id: 'frame', type: 'frame' as const, position: { x: -40, y: -80 }, width: 1200, height: 440, zIndex: -1, data: { title: tr('Proceso de solicitud') } },
      shape('start', 40, 104, 'terminal', tr('Inicio'), 'green', 144, 56),
      shape('receive', 248, 96, 'process', tr('Recibir solicitud'), 'blue'),
      shape('check', 472, 80, 'decision', tr('¿Está completa?'), 'yellow', 176, 104),
      shape('fix', 472, 248, 'process', tr('Pedir datos que faltan'), 'orange'),
      shape('save', 712, 96, 'database', tr('Registrar'), 'teal', 144, 72),
      shape('end', 920, 104, 'terminal', tr('Fin'), 'red', 144, 56),
      {
        id: 'note',
        type: 'sticky' as const,
        position: { x: 712, y: 216 },
        width: 200,
        height: 120,
        data: { text: tr('Doble clic para editar un texto. Arrastra desde un punto azul para conectar.'), color: 'yellow', fontSize: 's' },
      },
    ].map((n) => (n.id === 'frame' ? n : { ...n, parentId: 'frame' })),
    edges: [
      edge('e1', 'start', 'receive'),
      edge('e2', 'receive', 'check'),
      edge('e3', 'check', 'save', 'r', 'l', tr('Sí')),
      edge('e4', 'check', 'fix', 'b', 't', tr('No')),
      edge('e5', 'fix', 'receive', 'l', 'b'),
      edge('e6', 'save', 'end'),
    ],
  };
}

/** Ideas sueltas: tres columnas de notas dentro de marcos. */
function brainstorm(): WhiteboardContentInput {
  const cols = [
    { id: 'c1', title: tr('Qué funciona'), color: 'green', notes: [tr('Reuniones cortas'), tr('Tablero visible')] },
    { id: 'c2', title: tr('Qué mejorar'), color: 'orange', notes: [tr('Estimaciones'), tr('Revisar bugs antes')] },
    { id: 'c3', title: tr('Ideas'), color: 'blue', notes: [tr('Plantillas de issues')] },
  ];
  const nodes: WhiteboardContentInput['nodes'] = [];
  cols.forEach((c, i) => {
    nodes.push({ id: c.id, type: 'frame', position: { x: i * 320, y: 0 }, width: 288, height: 520, zIndex: -1, data: { title: c.title } });
  });
  cols.forEach((c) => {
    c.notes.forEach((text, j) => {
      nodes.push({
        id: `${c.id}n${j}`,
        type: 'sticky',
        position: { x: 32, y: 40 + j * 224 },
        width: 224,
        height: 200,
        parentId: c.id,
        data: { text, color: c.color, fontSize: 'l' },
      });
    });
  });
  return { version: 1, nodes, edges: [] };
}

/** Mapa mental de ejemplo: raíz con cuatro ramas repartidas a ambos lados. */
function mindmap(): WhiteboardContentInput {
  const branches: [string, string[]][] = [
    [tr('Objetivos'), [tr('Lanzar la beta'), tr('Medir el uso')]],
    [tr('Tareas'), [tr('Diseño'), tr('Desarrollo'), tr('Pruebas')]],
    [tr('Riesgos'), [tr('Plazos ajustados')]],
    [tr('Ideas'), [tr('Plantillas'), tr('Integraciones')]],
  ];
  const nodes: BoardNode[] = [{ id: 'root', type: 'mindmap', position: { x: 0, y: 0 }, data: { text: tr('Proyecto') } }];
  branches.forEach(([text, kids], i) => {
    const id = `b${i}`;
    nodes.push({ id, type: 'mindmap', position: { x: 0, y: 0 }, data: { text, mmParent: 'root', side: i % 2 ? 'left' : 'right', order: i } });
    kids.forEach((k, j) => nodes.push({ id: `${id}k${j}`, type: 'mindmap', position: { x: 0, y: 0 }, data: { text: k, mmParent: id, order: j } }));
  });
  // Tamaños aproximados para la primera disposición (el lienzo la recalcula al medir).
  const sized = nodes.map((n) => {
    const d = n.data as { text: string; mmParent?: string };
    const depth = !d.mmParent ? 0 : d.mmParent === 'root' ? 1 : 2;
    const w = Math.min(260, d.text.length * (depth === 0 ? 10 : 8) + (depth === 2 ? 14 : 34));
    return { ...n, measured: { width: w, height: depth === 0 ? 48 : depth === 1 ? 36 : 26 } };
  });
  return {
    version: 1,
    nodes: layoutMindmaps(sized).map((n) => ({
      id: n.id,
      type: 'mindmap' as const,
      position: n.position,
      width: n.measured!.width,
      height: n.measured!.height,
      data: n.data,
    })),
    edges: [],
  };
}

/** Lunes de la semana en curso (las plantillas Gantt empiezan ahí). */
function thisMonday(): string {
  const today = todayDateOnly();
  const dow = new Date(`${today}T00:00:00`).getDay();
  return shiftDate(today, dow === 0 ? -6 : 1 - dow);
}

/** Plan de ejemplo: dos fases con tareas encadenadas, un hito y una entrega. */
function samplePlan(title: string): GanttData {
  const m = thisMonday();
  const d = (n: number) => shiftDate(m, n);
  const rows: GanttRow[] = [
    { id: 'g1', kind: 'group', name: tr('Descubrimiento') },
    { id: 't1', kind: 'task', group: 'g1', name: tr('Entrevistas'), start: d(0), end: d(4), progress: 100, color: 'blue', assignee: 'Ana' },
    { id: 't2', kind: 'task', group: 'g1', name: tr('Requisitos'), start: d(5), end: d(11), progress: 60, color: 'blue', assignee: 'Luis' },
    { id: 'h1', kind: 'milestone', group: 'g1', name: tr('Alcance aprobado'), date: d(11), color: 'purple' },
    { id: 'g2', kind: 'group', name: tr('Construcción') },
    { id: 't3', kind: 'task', group: 'g2', name: tr('Diseño'), start: d(12), end: d(20), progress: 20, color: 'teal' },
    { id: 't4', kind: 'task', group: 'g2', name: tr('Desarrollo'), start: d(19), end: d(39), progress: 0, color: 'green' },
    { id: 't5', kind: 'task', group: 'g2', name: tr('Pruebas'), start: d(40), end: d(46), progress: 0, color: 'orange' },
    { id: 'h2', kind: 'milestone', name: tr('Lanzamiento'), date: d(47), color: 'red' },
  ];
  return {
    title,
    scale: 'weeks',
    rows,
    deps: [
      { id: 'd1', from: 't1', to: 't2' },
      { id: 'd2', from: 'h1', to: 't3' },
      { id: 'd3', from: 't4', to: 't5' },
      { id: 'd4', from: 't5', to: 'h2' },
    ],
  };
}

function gantt(): WhiteboardContentInput {
  return {
    version: 1,
    nodes: [{ id: 'gantt', type: 'gantt', position: { x: 0, y: 0 }, width: 1040, height: 460, data: samplePlan(tr('Plan del proyecto')) }],
    edges: [],
  };
}

/** Plan de proyecto: el flujo de trabajo, las notas y la carta Gantt en el mismo lienzo. */
function projectPlan(): WhiteboardContentInput {
  const flow = flowchart();
  return {
    version: 1,
    nodes: [
      ...flow.nodes,
      {
        id: 'frame-plan',
        type: 'frame',
        position: { x: -40, y: 440 },
        width: 1200,
        height: 560,
        zIndex: -1,
        data: { title: tr('Planificación') },
      },
      { id: 'gantt', type: 'gantt', parentId: 'frame-plan', position: { x: 40, y: 48 }, width: 1120, height: 472, data: samplePlan(tr('Calendario')) },
    ],
    edges: flow.edges,
  };
}

/** Nombre y descripción en español: se traducen al mostrarlos con `tr()`. */
export const TEMPLATES: WhiteboardTemplate[] = [
  { id: 'blank', name: 'En blanco', description: 'Un lienzo vacío.', build: () => undefined },
  { id: 'flowchart', name: 'Diagrama de flujo', description: 'Formas conectadas con una decisión.', build: flowchart },
  { id: 'brainstorm', name: 'Lluvia de ideas', description: 'Marcos con notas adhesivas.', build: brainstorm },
  { id: 'mindmap', name: 'Mapa mental', description: 'Tema central con ramas (Tab y Enter).', build: mindmap },
  { id: 'gantt', name: 'Carta Gantt', description: 'Fases, tareas, hitos y dependencias.', build: gantt, openGantt: 'gantt' },
  { id: 'plan', name: 'Plan de proyecto', description: 'Diagrama de flujo y carta Gantt juntos.', build: projectPlan },
];
