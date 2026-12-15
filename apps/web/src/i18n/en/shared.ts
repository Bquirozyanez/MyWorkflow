/** Etiquetas de @myworkflow/shared (constants.ts): tipos, prioridades, categorías, enlaces… */
export default {
  // Enlaces
  'bloquea a': 'blocks',
  'está bloqueada por': 'is blocked by',
  'se relaciona con': 'relates to',
  'duplica a': 'duplicates',
  'está duplicada por': 'is duplicated by',
  'clona a': 'clones',
  'es clonada por': 'is cloned by',
  // Tipos
  Épica: 'Epic',
  Historia: 'Story',
  Tarea: 'Task',
  Bug: 'Bug',
  Subtarea: 'Subtask',
  // Prioridades
  Máxima: 'Highest',
  Alta: 'High',
  Media: 'Medium',
  Baja: 'Low',
  Mínima: 'Lowest',
  // Categorías de estado
  'Por hacer': 'To do',
  'En curso': 'In progress',
  Hecho: 'Done',
  // Sprints
  Futuro: 'Future',
  Activo: 'Active',
  Cerrado: 'Closed',
  // Versiones
  'Sin publicar': 'Unreleased',
  Publicada: 'Released',
  Archivada: 'Archived',
  // Widgets de dashboard
  'Resultados de un filtro': 'Filter results',
  Distribución: 'Distribution',
  Contador: 'Counter',
  'Creadas vs resueltas': 'Created vs resolved',
  'Burndown del sprint activo': 'Active sprint burndown',
  // Agrupar por
  Estado: 'Status',
  'Categoría de estado': 'Status category',
  Tipo: 'Type',
  Prioridad: 'Priority',
  Responsable: 'Assignee',
  Etiqueta: 'Label',
  Versión: 'Version',
  Sprint: 'Sprint',
} satisfies Record<string, string>;
