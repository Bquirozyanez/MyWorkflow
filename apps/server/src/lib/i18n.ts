/**
 * Traducción al inglés de los mensajes que el servidor devuelve al cliente.
 *
 * Los mensajes se escriben en español en el código (AppError, esquemas zod de `shared`, errores de
 * fila de la importación CSV). La web envía `X-MW-Lang: default | es | en` en cada petición; con `en`
 * se traducen aquí, por coincidencia exacta o con patrones para los mensajes con partes variables.
 * Sin traducción conocida se devuelve el mensaje original.
 */

export type Lang = 'default' | 'es' | 'en';

const LANGS: readonly Lang[] = ['default', 'es', 'en'];

/** Idioma de la petición (cabecera `x-mw-lang`); cualquier otro valor → 'default'. */
export function langOf(req: { headers: Record<string, string | string[] | undefined> }): Lang {
  const raw = req.headers['x-mw-lang'];
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase();
  return LANGS.includes(value as Lang) ? (value as Lang) : 'default';
}

/** Mensajes fijos: español → inglés. */
export const EN_MESSAGES: Record<string, string> = {
  // Genéricos (manejador de errores)
  'Datos no válidos': 'Invalid data',
  'Error interno del servidor': 'Internal server error',
  'Ruta no encontrada': 'Route not found',

  // Proyectos
  'El proyecto está archivado': 'The project is archived',
  'El proyecto no tiene estados': 'The project has no statuses',

  // Sprints
  'La fecha de fin no puede ser anterior a la de inicio': 'The end date cannot be before the start date',
  'No se pueden cambiar las fechas de un sprint cerrado': 'The dates of a closed sprint cannot be changed',
  'Un sprint activo necesita fechas de inicio y fin': 'An active sprint needs a start and end date',
  'Las épicas no se añaden a sprints': 'Epics cannot be added to sprints',
  'Las subtareas siguen el sprint de su issue padre': 'Subtasks follow the sprint of their parent issue',
  'El sprint no pertenece al proyecto de la issue': "The sprint doesn't belong to the issue's project",
  'No se pueden añadir issues a un sprint cerrado': 'Issues cannot be added to a closed sprint',
  'Solo se puede iniciar un sprint futuro': 'Only a future sprint can be started',
  'Solo se puede completar el sprint activo': 'Only the active sprint can be completed',
  'Solo se pueden eliminar sprints que no han empezado': "Only sprints that haven't started can be deleted",

  // Issues
  'Una épica no puede tener padre': 'An epic cannot have a parent',
  'Una subtarea necesita una issue padre': 'A subtask needs a parent issue',
  'Una issue no puede ser su propio padre': 'An issue cannot be its own parent',
  'El padre debe pertenecer al mismo proyecto': 'The parent must belong to the same project',
  'El padre de una subtarea debe ser una Historia, Tarea o Bug': "A subtask's parent must be a Story, Task or Bug",
  'Solo una épica puede ser padre de una Historia, Tarea o Bug': 'Only an epic can be the parent of a Story, Task or Bug',
  'Esta épica tiene issues hijas: quítalas antes de cambiar el tipo':
    'This epic has child issues: remove them before changing the type',
  'Esta issue tiene subtareas: solo puede ser Historia, Tarea o Bug':
    'This issue has subtasks: it can only be a Story, Task or Bug',
  'El responsable no existe': "The assignee doesn't exist",
  'El estado no pertenece al proyecto': "The status doesn't belong to the project",
  'La versión no pertenece al proyecto': "The version doesn't belong to the project",
  'No se pueden asignar issues a una versión archivada': 'Issues cannot be assigned to an archived version',
  'Una issue no puede ser su propia vecina': 'An issue cannot be its own neighbor',
  'Las vecinas deben ser del mismo proyecto': 'Neighbor issues must belong to the same project',
  'Una issue no puede enlazarse consigo misma': 'An issue cannot be linked to itself',
  'Ese enlace ya existe': 'That link already exists',

  // Workflow y board
  'El board necesita al menos una columna': 'The board needs at least one column',
  'La lista de columnas no coincide con las del proyecto': "The column list doesn't match the project's columns",
  'La columna no pertenece al proyecto': "The column doesn't belong to the project",
  'El proyecto necesita al menos un estado': 'The project needs at least one status',
  'El estado destino no pertenece al proyecto': "The target status doesn't belong to the project",
  'Todas las transiciones deben usar estados del proyecto': "All transitions must use the project's statuses",

  // Versiones (releases)
  'La fecha de entrega no puede ser anterior a la de inicio': 'The release date cannot be before the start date',
  'Solo se pueden publicar versiones sin publicar': 'Only unreleased versions can be released',
  'Elige otra versión': 'Choose a different version',
  'La versión destino no pertenece al proyecto': "The target version doesn't belong to the project",
  'La versión destino debe estar sin publicar': 'The target version must be unreleased',

  // Dashboards
  'Este widget necesita un filtro guardado': 'This widget needs a saved filter',
  'Elige el proyecto del burndown': 'Choose the project for the burndown',
  'Hay más columnas que las del dashboard': 'There are more columns than the dashboard has',
  'La disposición no coincide con los widgets del dashboard': "The layout doesn't match the dashboard's widgets",

  // Whiteboards
  'El whiteboard es demasiado grande (máximo 5 MB)': 'The whiteboard is too large (5 MB max)',
  'El whiteboard se modificó en otra ventana': 'The whiteboard was modified in another window',

  // Usuarios
  'El nombre es obligatorio': 'Name is required',

  // Importar / exportar
  'El archivo no es una exportación JSON de MyWorkflow': 'The file is not a MyWorkflow JSON export',
  'Falta el resumen': 'Summary is missing',
  'El resumen supera los 255 caracteres': 'Summary exceeds 255 characters',

  // Esquemas zod (packages/shared/src/schemas.ts)
  'La clave debe empezar por letra y tener 2–10 caracteres (A-Z, 0-9)':
    'The key must start with a letter and have 2–10 characters (A-Z, 0-9)',
  'Formato de fecha YYYY-MM-DD': 'Date format: YYYY-MM-DD',
  'El resumen es obligatorio': 'Summary is required',
  'Las etiquetas no llevan espacios': 'Labels cannot contain spaces',
  'El comentario está vacío': 'The comment is empty',
  'Fecha de inicio obligatoria (YYYY-MM-DD)': 'Start date is required (YYYY-MM-DD)',
  'Fecha de fin obligatoria (YYYY-MM-DD)': 'End date is required (YYYY-MM-DD)',
  'El archivo no tiene filas': 'The file has no rows',
};

/** Sustantivos que se pasan a `notFound(what)` (y a «Referencia rota»). */
const EN_NOUNS: Record<string, string> = {
  Proyecto: 'Project',
  Issue: 'Issue',
  issue: 'issue',
  Sprint: 'Sprint',
  sprint: 'sprint',
  Filtro: 'Filter',
  Whiteboard: 'Whiteboard',
  Usuario: 'User',
  Versión: 'Version',
  Dashboard: 'Dashboard',
  Widget: 'Widget',
  Estado: 'Status',
  estado: 'status',
  Columna: 'Column',
  Enlace: 'Link',
  Comentario: 'Comment',
};

/** «Proyecto» → «Project»; «Issue WEB-12» → «Issue WEB-12» (traduce la primera palabra). */
function noun(what: string): string {
  if (EN_NOUNS[what]) return EN_NOUNS[what]!;
  const sp = what.indexOf(' ');
  if (sp > 0 && EN_NOUNS[what.slice(0, sp)]) return EN_NOUNS[what.slice(0, sp)]! + what.slice(sp);
  return what;
}

type Rule = [RegExp, (m: RegExpExecArray, t: (s: string) => string) => string];

/** Mensajes con partes variables. Se prueban en orden; el primero que encaja gana. */
const EN_PATTERNS: Rule[] = [
  [/^(.+) no encontrad[oa]$/, (m) => `${noun(m[1]!)} not found`],

  // Proyectos
  [/^La clave (.+) ya está en uso$/, (m) => `Key ${m[1]} is already in use`],
  [/^Para eliminar el proyecto escribe su clave \((.+)\)$/, (m) => `To delete the project, type its key (${m[1]})`],

  // Sprints
  [
    /^Ya hay un sprint activo: (.+)\. Complétalo antes de iniciar otro\.$/s,
    (m) => `There is already an active sprint: ${m[1]}. Complete it before starting another one.`,
  ],

  // Issues
  [/^Clave de issue no válida: (.*)$/s, (m) => `Invalid issue key: ${m[1]}`],
  [/^No se permite pasar de "(.*)" a "(.*)"$/s, (m) => `Transition from "${m[1]}" to "${m[2]}" is not allowed`],

  // Workflow
  [/^Ya existe el estado "(.*)"$/s, (m) => `A status named "${m[1]}" already exists`],
  [
    /^Hay (\d+) issues en este estado: elige a qué estado moverlas$/,
    (m) => `There ${m[1] === '1' ? 'is 1 issue' : `are ${m[1]} issues`} in this status: choose a status to move them to`,
  ],

  // Versiones
  [/^Ya existe una versión llamada "(.*)"$/s, (m) => `A version named "${m[1]}" already exists`],

  // Importar JSON
  [
    /^Ya existen proyectos con la clave (.+)\. Elige otra clave\.$/s,
    (m) => `Projects with key ${m[1]} already exist. Choose another key.`,
  ],
  [/^El archivo JSON no es válido: (\S*) (.*)$/s, (m, t) => `Invalid JSON file: ${m[1]} ${t(m[2]!)}`],
  [/^Referencia rota en (\S+): (\S+) (.+)$/, (m) => `Broken reference in ${m[1]}: ${noun(m[2]!)} ${m[3]}`],
  [/^El proyecto (\S+) no tiene estados$/, (m) => `Project ${m[1]} has no statuses`],
  [/^El proyecto (\S+) tiene más de un sprint activo$/, (m) => `Project ${m[1]} has more than one active sprint`],

  // Importar CSV (errores por fila)
  [
    /^Fecha no válida: "(.*)" \(usa AAAA-MM-DD o DD\/MM\/AAAA\)$/s,
    (m) => `Invalid date: "${m[1]}" (use YYYY-MM-DD or DD/MM/YYYY)`,
  ],
  [/^Fecha no válida: "(.*)"$/s, (m) => `Invalid date: "${m[1]}"`],
  [/^Story points no válidos: "(.*)"$/s, (m) => `Invalid story points: "${m[1]}"`],
  [/^Tipo desconocido: "(.*)"$/s, (m) => `Unknown issue type: "${m[1]}"`],
  [/^Estado desconocido en este proyecto: "(.*)"$/s, (m) => `Unknown status in this project: "${m[1]}"`],
  [/^Prioridad desconocida: "(.*)"$/s, (m) => `Unknown priority: "${m[1]}"`],
  [/^Padre no válido: "(.*)" \(usa una clave como (.+)\)$/s, (m) => `Invalid parent: "${m[1]}" (use a key like ${m[2]})`],
  [/^No existe la issue padre (.+)$/, (m) => `Parent issue ${m[1]} doesn't exist`],
  [/^No hay ningún sprint abierto llamado "(.*)"$/s, (m) => `There is no open sprint named "${m[1]}"`],
  [/^La versión "(.*)" está archivada$/s, (m) => `Version "${m[1]}" is archived`],

  // Esquemas zod (contenido de los whiteboards)
  [/^Elemento repetido: (.+)$/s, (m) => `Duplicate element: ${m[1]}`],
  [/^Marco inexistente: (.+)$/s, (m) => `Frame doesn't exist: ${m[1]}`],
  [/^Conector sin extremo: (.+)$/s, (m) => `Connector without an endpoint: ${m[1]}`],

  // «ruta.del.campo: mensaje» (errores de validación con prefijo, p. ej. en la importación CSV)
  [/^([\w.]+): (.+)$/s, (m, t) => `${m[1]}: ${t(m[2]!)}`],
];

function toEnglish(msg: string): string {
  const exact = EN_MESSAGES[msg];
  if (exact !== undefined) return exact;
  for (const [re, fn] of EN_PATTERNS) {
    const m = re.exec(msg);
    if (m) return fn(m, toEnglish);
  }
  return msg;
}

/** Mensaje en el idioma de la petición: inglés si `lang === 'en'` y hay traducción; si no, el original. */
export function translateMessage(msg: string, lang: Lang | undefined): string {
  if (lang !== 'en' || typeof msg !== 'string') return msg;
  return toEnglish(msg);
}
