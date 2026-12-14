# MyWorkflow · guía para Claude

Gestor de proyectos local y personal con la experiencia de uso de un tracker ágil (board, backlog, issues, sprints…), con **diseño propio**: no se usan código, logos, iconos, nombres de marca ni assets de Atlassian/Jira. Paleta azul sobria, iconos de `lucide-react`.

## Stack
- **Monorepo npm workspaces**: `packages/shared`, `apps/server`, `apps/web`.
- **Web**: React 19 + TypeScript + Vite 8, React Router 8 (`createBrowserRouter`), TanStack Query 5, dnd-kit (board), TipTap 3 (texto enriquecido, se guarda HTML y se muestra saneado con DOMPurify), CSS Modules + `styles/global.css` (tokens y primitivas: `.btn`, `.input`, `.lozenge`, `.table`…).
- **Servidor**: Node + TypeScript ejecutado con `tsx` (también en producción; no hay paso de compilación del servidor), Fastify 5, validación con zod 4 (esquemas en `shared`).
- **Base de datos**: SQLite con better-sqlite3 (síncrono, WAL, `foreign_keys = ON`). Migraciones SQL propias.
- **Tests**: Vitest (servidor, BD en memoria).
- Node **22.12+ o 24** (`.nvmrc` = 24). `scripts/check-node.mjs` lo comprueba antes de `dev`/`start`.

## Comandos (raíz)
| Comando | Qué hace |
|---|---|
| `npm install` | Instala todo (workspaces). |
| `npm run dev` | Servidor (4000, `tsx watch`) + Vite (5173, proxy `/api`). Abrir http://127.0.0.1:5173 |
| `npm start` | Compila la web y sirve web + API en http://127.0.0.1:4000 |
| `npm test` | Tests (Vitest) |
| `npm run typecheck` | `tsc` en todos los paquetes |
| `npm run seed` | Añade el proyecto DEMO si no existe |
| `npm run db:reset` | **Borra** la BD y la recrea con datos demo |

Variables (opcional, `.env` en la raíz; ver `.env.example`): `MYWORKFLOW_DATA_DIR` (def. `data/`), `MYWORKFLOW_PORT` (4000), `MYWORKFLOW_HOST` (127.0.0.1), `MYWORKFLOW_DB_FILE`, `SEED_DEMO` (true). **No usar `PORT`/`HOST` genéricos**: otras herramientas los inyectan (p. ej. la vista previa los fija al puerto de Vite).

## Estructura
```
packages/shared/src   constants.ts (tipos, prioridades, categorías, etiquetas ES) · schemas.ts (zod) · types.ts (DTOs) · workflow.ts
apps/server/src       config.ts · app.ts (Fastify + errores) · routes.ts (toda la API REST) · index.ts
                      db/ (connection, migrate, migrations/NNN_*.sql) · lib/ (context, errors, rank, time, history, dates)
                      modules/{users,projects,workflow,issues,sprints,backlog,search,filters}/service.ts · seed/demo.ts · scripts/{seed,reset}.ts
apps/server/test      *.test.ts (+ helpers.ts)
apps/web/src          app/ (router, layouts, contexto "Crear") · api/ (client, hooks TanStack) · components/
                      features/{board,backlog,sprints,issues,projects,filters,home} · i18n/es.ts · lib/format.ts · styles/global.css
```

## Convenciones
- **Multiplataforma (macOS y Windows sin cambios)**:
  - Rutas siempre con `path.join`/`path.resolve`; la raíz se calcula con `fileURLToPath(import.meta.url)` (nunca `new URL().pathname`).
  - Scripts npm solo con `node`, `tsx`, `vite`, `vitest`, `cross-env`, `rimraf`, `concurrently`. Nada de `rm`, `cp`, `export`, `&` de bash ni **comillas simples** (cmd.exe no las entiende; usar `\"`).
  - Utilidades de scripts en Node (`scripts/*.mjs`), nunca `.sh`.
  - Escuchar en `127.0.0.1` y hacer proxy a `127.0.0.1` (no `localhost`, que puede resolver a `::1`).
  - `.gitattributes` fuerza LF.
  - Si falla un binario nativo (esbuild/rolldown/lightningcss "could not be found"): borrar `node_modules` **y** `package-lock.json` y reinstalar. El lockfile debe contener entradas `win32-x64` (comprobar con `grep win32-x64 package-lock.json`).
- **Fechas**: fecha-hora en ISO 8601 UTC (`nowIso()`); fechas sin hora como `'YYYY-MM-DD'` (`start_date`, `due_date`), parsear en la web con `parseDateOnly`.
- **Claves de issue** (`WEB-12`): no se guardan; se calculan como `project.key + '-' + number`. `projects.issue_counter` se incrementa en la misma transacción que el INSERT; los números nunca se reutilizan. Al renombrar la clave de un proyecto, la antigua se guarda en `project_key_aliases`.
- **Orden manual** (`issues.rank`): índices fraccionarios (`fractional-indexing`), comparación binaria. En JS comparar con `<`/`compareRank`, nunca `localeCompare`. Mover = `POST /api/issues/:key/move { statusId?, sprintId?, prevIssueId, nextIssueId }` (el backlog y el board comparten el mismo rank).
- **Cambios de estado**: siempre vía `applyStatusChange` (servicio de issues): valida transiciones, fija/limpia `resolved_at`, escribe `issue_history` y `status_changes` (esta última alimenta los reports de la fase 3).
- **Historial**: `issue_history` guarda valores legibles (nombres, no ids). Campos: `created, status, type, title, description, priority, assignee, parent, sprint, storyPoints, startDate, dueDate, labels, link`.
- **Jerarquía**: Épica sin padre; Historia/Tarea/Bug → padre opcional y solo Épica; Subtarea → padre obligatorio Historia/Tarea/Bug; mismo proyecto. Borrar una issue borra sus subtareas.
- **Workflows**: sin filas en `transitions` = todo permitido. `from_status_id NULL` = desde cualquiera. `allowedStatusIds` (shared, web) debe coincidir con `isTransitionAllowed` (servidor); hay un test que lo garantiza.
- **Sprints**: estados `future → active → closed`; como mucho **un sprint activo por proyecto** (índice único parcial). Iniciar exige fechas. Al completar, las issues hechas se quedan y las pendientes van al backlog, al siguiente sprint futuro o a uno nuevo. Solo se borran sprints futuros (sus issues vuelven al backlog).
  - Cambiar el sprint de una issue **siempre** vía `setIssueSprint` (servicio de sprints): las épicas no van a sprints; las subtareas siguen a su padre (se propagan y no se mueven por separado); escribe historial (`sprint`) y `sprint_events`.
  - `sprint_events` (`committed`, `added`, `removed`, `estimate_changed`, `completed`, `carried_over`) registra el alcance con story points para el burndown de la fase 3; solo se registran eventos de alcance mientras el sprint está activo.
  - El servicio de sprints no importa el de issues (evita ciclos); lo compartido va en `lib/` (`history.ts`).
- **Búsqueda** (`POST /api/search`, `search/service.ts`): `buildSearchSql` traduce una `SearchQuery` (shared) a SQL; OR dentro de un criterio, AND entre criterios. `assignee: 'me'` se resuelve con el usuario actual; `duePreset` usa la fecha local (`today` inyectable en tests); semana de lunes a domingo (`weekRange`). Los proyectos archivados se excluyen salvo que se nombren. Los filtros guardados almacenan la `SearchQuery` como JSON.
- **Vistos recientemente**: `recent_views` (upsert al abrir una issue, se conservan las 50 últimas por usuario).
- **Usuario actual**: un único usuario (id 1, "Yo"). Solo `routes.ts` (`ctx(req)`) decide el usuario: ahí se conectará el login.
- **Servicios** reciben `Ctx { db, userId }` para escrituras y validan con los esquemas zod de `shared`. Errores: `AppError` (`notFound`, `badRequest`, `conflict`) → JSON `{ error, message }`; ZodError → 400.
- **Migraciones**: añadir `apps/server/src/db/migrations/NNN_nombre.sql` (nunca editar una ya aplicada).
- **UI**: textos en español; navegación y acciones comunes en `i18n/es.ts`, etiquetas de dominio en `shared/constants.ts`. Los términos tomados del tracker (Your work, Board, Backlog, Sprint…) se mantienen en inglés. Panel de issue abierto con `?selectedIssue=KEY` (hook `useSelectIssue`); página completa en `/browse/KEY`.
- Hacer commit al final de cada fase.

## Fases
- [x] **Fase 1 · Núcleo**: proyectos (crear/editar/archivar, renombrar clave con alias), issues (5 tipos, texto enriquecido, prioridad, estado, etiquetas, fechas, story points, responsable, subtareas, enlaces), detalle en panel lateral y página completa con comentarios e historial, board con columnas configurables, drag & drop y filtros rápidos (texto, tipo, etiqueta, "solo mis issues"), lista de issues, "Your work" básico, búsqueda global por clave/texto, seed demo, tests.
- [x] **Fase 2 · Planificación**: backlog priorizable con DnD (filtros rápidos + épica, creación en línea), sprints (crear/editar/iniciar/completar/eliminar) con eventos de alcance, board en modo Scrum con el sprint activo, campo Sprint en detalle y creación, editor de transiciones (matriz) por proyecto, Your work con pestañas (asignado, visto recientemente, vence esta semana), Filters (buscador con criterios combinables, filtros guardados con favoritos), lista de issues vía búsqueda, tests.
- [ ] **Fase 3 · Extras**: Reports (burndown, velocidad, completadas/semana), Roadmap, Dashboards con widgets, Releases, importar/exportar CSV y JSON.
- Fuera de alcance: Teams, Plans, marketplace de Apps, Security.
