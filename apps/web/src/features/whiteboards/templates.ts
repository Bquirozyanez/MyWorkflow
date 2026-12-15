import type { WhiteboardContentInput } from '@myworkflow/shared';
import { layoutMindmaps } from './mindmap';
import type { BoardNode } from './model';

export interface WhiteboardTemplate {
  id: string;
  name: string;
  description: string;
  build: () => WhiteboardContentInput | undefined;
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
      { id: 'frame', type: 'frame' as const, position: { x: -40, y: -80 }, width: 1200, height: 440, zIndex: -1, data: { title: 'Proceso de solicitud' } },
      shape('start', 40, 104, 'terminal', 'Inicio', 'green', 144, 56),
      shape('receive', 248, 96, 'process', 'Recibir solicitud', 'blue'),
      shape('check', 472, 80, 'decision', '¿Está completa?', 'yellow', 176, 104),
      shape('fix', 472, 248, 'process', 'Pedir datos que faltan', 'orange'),
      shape('save', 712, 96, 'database', 'Registrar', 'teal', 144, 72),
      shape('end', 920, 104, 'terminal', 'Fin', 'red', 144, 56),
      {
        id: 'note',
        type: 'sticky' as const,
        position: { x: 712, y: 216 },
        width: 200,
        height: 120,
        data: { text: 'Doble clic para editar un texto. Arrastra desde un punto azul para conectar.', color: 'yellow', fontSize: 's' },
      },
    ].map((n) => (n.id === 'frame' ? n : { ...n, parentId: 'frame' })),
    edges: [
      edge('e1', 'start', 'receive'),
      edge('e2', 'receive', 'check'),
      edge('e3', 'check', 'save', 'r', 'l', 'Sí'),
      edge('e4', 'check', 'fix', 'b', 't', 'No'),
      edge('e5', 'fix', 'receive', 'l', 'b'),
      edge('e6', 'save', 'end'),
    ],
  };
}

/** Ideas sueltas: tres columnas de notas dentro de marcos. */
function brainstorm(): WhiteboardContentInput {
  const cols = [
    { id: 'c1', title: 'Qué funciona', color: 'green', notes: ['Reuniones cortas', 'Tablero visible'] },
    { id: 'c2', title: 'Qué mejorar', color: 'orange', notes: ['Estimaciones', 'Revisar bugs antes'] },
    { id: 'c3', title: 'Ideas', color: 'blue', notes: ['Plantillas de issues'] },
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
    ['Objetivos', ['Lanzar la beta', 'Medir el uso']],
    ['Tareas', ['Diseño', 'Desarrollo', 'Pruebas']],
    ['Riesgos', ['Plazos ajustados']],
    ['Ideas', ['Plantillas', 'Integraciones']],
  ];
  const nodes: BoardNode[] = [{ id: 'root', type: 'mindmap', position: { x: 0, y: 0 }, data: { text: 'Proyecto' } }];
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

export const TEMPLATES: WhiteboardTemplate[] = [
  { id: 'blank', name: 'En blanco', description: 'Un lienzo vacío.', build: () => undefined },
  { id: 'flowchart', name: 'Diagrama de flujo', description: 'Formas conectadas con una decisión.', build: flowchart },
  { id: 'brainstorm', name: 'Lluvia de ideas', description: 'Marcos con notas adhesivas.', build: brainstorm },
  { id: 'mindmap', name: 'Mapa mental', description: 'Tema central con ramas (Tab y Enter).', build: mindmap },
];
