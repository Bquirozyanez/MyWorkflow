# MyWorkflow · guía para Claude

Gestor de proyectos local y personal con la experiencia de uso de un tracker ágil (board, backlog, issues, sprints…), con **diseño propio**: no se usan código, logos, iconos, nombres de marca ni assets de Atlassian/Jira. Paleta azul sobria, iconos de `lucide-react`.

## Stack
- **Monorepo npm workspaces**: `packages/shared`, `apps/server`, `apps/web`, `apps/desktop`.
- **Web**: React 19 + TypeScript + Vite 8, React Router 8 (`createBrowserRouter`), TanStack Query 5, dnd-kit (board, backlog, dashboards), `@xyflow/react` 13 (lienzo de las pizarras) y `html-to-image` (PNG), gráficos SVG propios (`components/charts`, sin librería), TipTap 3 (texto enriquecido, se guarda HTML y se muestra saneado con DOMPurify), CSS Modules + `styles/global.css` (tokens y primitivas: `.btn`, `.input`, `.lozenge`, `.table`…).
- **Servidor**: Node + TypeScript ejecutado con `tsx` (también en producción; no hay paso de compilación del servidor), Fastify 5, validación con zod 4 (esquemas en `shared`).
- **Base de datos**: SQLite con better-sqlite3 (síncrono, WAL, `foreign_keys = ON`). Migraciones SQL propias.
- **Escritorio**: Electron 45 + electron-builder 26 (`apps/desktop`), proceso principal empaquetado con esbuild.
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
| `npm run desktop` | Prepara y abre la app de escritorio sin empaquetar |
| `npm run dist:mac` / `dist:win` | Genera `release/*.dmg` (en macOS) / `release/*.exe` (en Windows) |

Variables (opcional, `.env` en la raíz; ver `.env.example`): `MYWORKFLOW_DATA_DIR` (def. `data/`), `MYWORKFLOW_PORT` (4000), `MYWORKFLOW_HOST` (127.0.0.1), `MYWORKFLOW_DB_FILE`, `SEED_DEMO` (true). **No usar `PORT`/`HOST` genéricos**: otras herramientas los inyectan (p. ej. la vista previa los fija al puerto de Vite).

## Estructura
```
packages/shared/src   constants.ts (tipos, prioridades, categorías, etiquetas ES) · schemas.ts (zod) · types.ts (DTOs) · workflow.ts · csv.ts (parser/escritor CSV)
apps/server/src       config.ts · app.ts (Fastify + errores) · routes.ts (toda la API REST) · server.ts (startServer) · index.ts
                      db/ (connection, migrate, backup, migrations/NNN_*.sql) · lib/ (context, errors, rank, time, history, dates, html)
                      modules/{users,projects,workflow,issues,sprints,backlog,search,filters,versions,reports,dashboards,whiteboards}/service.ts
                      modules/transfer/{csv,json}.ts · seed/demo.ts · scripts/{seed,reset}.ts
apps/server/test      *.test.ts (+ helpers.ts)
apps/web/src          app/ (router, layouts, contexto "Crear") · api/ (client, hooks TanStack) · components/ (+ charts/)
                      features/{board,backlog,sprints,issues,projects,filters,home,releases,reports,roadmap,dashboards,transfer,whiteboards}
                      lib/ (format.ts, timeline.ts: escalas y ticks de Roadmap y Gantt)
                      i18n/ (index.ts: tr(); en/*.ts y es/*.ts: diccionarios) · lib/format.ts · styles/global.css
apps/desktop          src/ (main.ts, menu.ts, windowState.ts) · scripts/build.mjs (stage + electron-builder) · scripts/make-icons.mjs · build/icon-*.png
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
- **Historial**: `issue_history` guarda valores legibles (nombres, no ids). Campos: `created, status, type, title, description, priority, assignee, parent, sprint, version, storyPoints, startDate, dueDate, labels, link`.
- **Jerarquía**: Épica sin padre; Historia/Tarea/Bug → padre opcional y solo Épica; Subtarea → padre obligatorio Historia/Tarea/Bug; mismo proyecto. Borrar una issue borra sus subtareas.
- **Workflows**: sin filas en `transitions` = todo permitido. `from_status_id NULL` = desde cualquiera. `allowedStatusIds` (shared, web) debe coincidir con `isTransitionAllowed` (servidor); hay un test que lo garantiza.
- **Sprints**: estados `future → active → closed`; como mucho **un sprint activo por proyecto** (índice único parcial). Iniciar exige fechas. Al completar, las issues hechas se quedan y las pendientes van al backlog, al siguiente sprint futuro o a uno nuevo. Solo se borran sprints futuros (sus issues vuelven al backlog).
  - Cambiar el sprint de una issue **siempre** vía `setIssueSprint` (servicio de sprints): las épicas no van a sprints; las subtareas siguen a su padre (se propagan y no se mueven por separado); escribe historial (`sprint`) y `sprint_events`.
  - `sprint_events` (`committed`, `added`, `removed`, `estimate_changed`, `completed`, `carried_over`) registra el alcance con story points para el burndown de la fase 3; solo se registran eventos de alcance mientras el sprint está activo.
  - El servicio de sprints no importa el de issues (evita ciclos); lo compartido va en `lib/` (`history.ts`).
  - Las subtareas no generan `sprint_events` (no cuentan en burndown ni velocidad).
- **Búsqueda** (`POST /api/search`, `search/service.ts`): `buildSearchSql` traduce una `SearchQuery` (shared) a SQL; OR dentro de un criterio, AND entre criterios. `assignee: 'me'` se resuelve con el usuario actual; `duePreset` usa la fecha local (`today` inyectable en tests); semana de lunes a domingo (`weekRange`). Los proyectos archivados se excluyen salvo que se nombren. Los filtros guardados almacenan la `SearchQuery` como JSON.
- **Releases** (`versions/service.ts`): una versión por issue (`issues.fix_version_id`, `ON DELETE SET NULL`); nombre único por proyecto sin distinguir mayúsculas; estados `unreleased → released` (solo con `releaseVersion`, que puede mover las abiertas a otra versión) y `archived`. Las versiones archivadas no se asignan. Borrar una versión anota `version` en el historial de sus issues.
- **Reports** (`reports/service.ts`): funciones puras (`computeBurndown`, `computeVelocity`, `completedPerWeek`, `createdResolvedSeries`, `groupIssues`) y cargadores que leen la BD. Burndown = `sprint_events` (alcance) + `status_changes` a/desde categoría hecho; lo anterior al inicio se aplica sin generar puntos. Velocidad = `committed` vs `completed`. Completadas/semana excluye épicas y subtareas y usa semanas locales lunes–domingo (la semana en curso no cuenta en la media).
- **Dashboards** (`dashboards/service.ts`): widgets `filterResults, distribution, counter, createdResolved, sprintBurndown` con `config_json`; los de filtro exigen un filtro propio (`filter_id ON DELETE SET NULL` → la web pide otro). `PUT /dashboards/:id/layout` recibe todos los ids por columna. Reducir columnas pasa los widgets sobrantes a la última. La web dibuja la distribución como barras horizontales, no como tarta.
- **Whiteboards / pizarras** (`whiteboards/service.ts`, web `features/whiteboards/`): una fila por pizarra con el documento entero en `content_json` = `{ version: 1, nodes, edges, viewport? }` (esquema `whiteboardContentSchema`: ids únicos, conectores con extremos existentes, `parentId` = marco existente; máx. 5 MB → 413). Guardar = `PUT /whiteboards/:id/content { content, revision, force? }`: si `revision` no es la actual → 409 `REVISION_CONFLICT` (la web ofrece recargar o sobrescribir). Renombrar/favorito no cambia la revisión. La lista devuelve una miniatura (`preview`) calculada en el servidor. Son del usuario (`owner_id`).
  - Lienzo React Flow 13 (`WhiteboardPage.tsx`): `onNodesChange` recibe un `NodeChangeset` (`getByType`, `applyTo`); no hay prop `colorMode` (se fuerza `color-scheme: light` en CSS). Deshacer = instantáneas (`useHistory`), autoguardado con espera (`useAutosave`). Los nodos se comunican con la página por `BoardContext` (no por props).
  - Tipos de nodo: `shape, sticky, text, frame, mindmap, issueCard, gantt`. Marcos con `parentId` de React Flow (padres antes que hijos: `sortForFlow`); al soltar se recalcula el marco (`reparent`). Los marcos viven en `zIndex` −1 y el resto nunca baja de 0 (`reorder` sube a los demás al enviar al fondo); la barra flotante (`NodeToolbar`) lleva `zIndex` fijo porque la de React Flow hereda el del nodo y quedaría bajo el lienzo. Mapas mentales con `data.mmParent` (no `parentId`), `side`, `order`, `collapsed`; `layoutMindmaps` recoloca todo tras cada cambio (`settle`); sus conectores se derivan (`mm-<id>`) y no se guardan. Tamaño automático (`autoSized`): mapa mental en ancho y alto, texto y tarjeta en alto.
  - Tarjetas de issue: `data.issueId` (+ `issueKey` de respaldo). La página carga todas las issues de la pizarra (tarjetas y filas de Gantt) con `POST /api/search { issueIds }` (incluye proyectos archivados) y las reparte por `BoardIssuesContext`; se refrescan solas porque `invalidateIssues` invalida `search`. `issueId` 0 = no encontrada (p. ej. tras importar).
  - Carta Gantt (`gantt/ganttModel.ts`, `GanttChart.tsx`): todo en `data` del nodo (`rows`, `deps`, `scale`, `calendarProject`, `sync`). Filas `task | milestone | group | issue`; las de un grupo van justo detrás (`normalizeRows`). Las filas de issue usan las fechas reales (mover = `PATCH` de la issue). Dependencias fin→inicio: entre dos issues son enlaces «bloquea a» (`POST /api/links/blocks { issueIds }` los lista), el resto van en `deps`. `sync` añade solo las issues nuevas de un proyecto o filtro (`excluded` guarda las quitadas a mano). Pantalla completa = ruta hija `/whiteboards/:id/gantt/:nodeId` pintada sobre el mismo lienzo (comparte deshacer y autoguardado). Las teclas dentro de la carta no llegan al lienzo salvo con Cmd/Ctrl.
  - Exportar/importar JSON incluye las pizarras (solo «exportar todo»); al importar se traducen ids de issue, claves, filtro sincronizado y proyecto del calendario (`remapWhiteboardContent`).
- **Gráficos** (web): `components/charts/Charts.tsx` (`TimeChart`, `ColumnChart`, `BarList`, `CategoryProgress`). Colores de serie `--series-1` (azul) y `--series-2` (naranja), validados para daltonismo; el texto nunca usa el color de la serie; cada gráfico tiene tooltip y una tabla de datos o etiquetas.
- **Importar/exportar** (`transfer/`): CSV con BOM, CRLF y `;` por defecto (decimales con coma si el separador es `;`). La importación CSV valida cada fila en un savepoint y hace todo o nada (centinela `Rollback`; `dryRun` siempre revierte); orden épicas → historias/tareas/bugs → subtareas; padres por la columna `key` del archivo o por clave existente. JSON (`format: 'myworkflow-export', version: 1`) con ids locales al archivo; importar crea proyectos nuevos y falla con `KEY_CONFLICT` (409) si la clave existe y no viene en `keyMap`; traduce claves, sprints y versiones de filtros y widgets. `bodyLimit` de Fastify = 50 MB.
- **Eliminar proyecto** (`deleteProject`): irreversible; el servidor exige `?confirm=CLAVE`. Borra primero las issues (cascada a comentarios, historial, enlaces, eventos…) y luego el proyecto (cascada a estados, columnas, sprints, versiones, alias). Los filtros que lo nombraban dejan de devolver sus issues.
- **Seed del demo**: solo en el primer arranque de una BD nueva (`PRAGMA user_version` 0 → 1 en `index.ts`); borrar todos los proyectos no lo recrea. `npm run seed` lo añade a mano.
- **Vistos recientemente**: `recent_views` (upsert al abrir una issue, se conservan las 50 últimas por usuario).
- **Usuario actual**: un único usuario (id 1, "Yo"). Solo `routes.ts` (`ctx(req)`) decide el usuario: ahí se conectará el login.
- **Servicios** reciben `Ctx { db, userId }` para escrituras y validan con los esquemas zod de `shared`. Errores: `AppError` (`notFound`, `badRequest`, `conflict`) → JSON `{ error, message }`; ZodError → 400.
- **Migraciones**: añadir `apps/server/src/db/migrations/NNN_nombre.sql` (nunca editar una ya aplicada).
  - **Copia automática previa**: `openDatabaseWithBackup` (`connection.ts`, asíncrona; la usan `startServer` y `npm run seed`) llama a `migrateWithBackup`: si la BD es un archivo con alguna migración aplicada y hay pendientes, guarda antes `backups/<nombre-bd>.pre-<última-migración>.<YYYYMMDD-HHmmss>.bak` (hora local, junto al `.db`) con la API de backup de SQLite. Si la copia falla, lanza `DatabaseFileError` (ruta y causa) y no migra.
  - Retención: las `AUTO_BACKUPS_KEPT` (5, en `backup.ts`) más recientes de esa BD; las demás se borran solo tras migrar bien y nunca se tocan archivos con otro nombre.
  - `openDatabase` y `migrate` (síncronas) no hacen copia: solo para `:memory:` (tests) o archivos nuevos (`db:reset`).
- **App de escritorio** (`apps/desktop`):
  - `main.ts` llama a `startServer` (el mismo arranque que `index.ts`) en `127.0.0.1` y puerto libre, y abre una `BrowserWindow` (contextIsolation + sandbox; enlaces externos → navegador del sistema). Una sola instancia. Datos en `userData/data/myworkflow.db` (o `MYWORKFLOW_DATA_DIR`); `SEED_DEMO=true|false` y `MYWORKFLOW_PORT` sirven para pruebas sin el diálogo del primer arranque. Menú Archivo: exportar copia / importar BD (`db/backup.ts`: API de backup de SQLite, `inspectDatabaseFile` rechaza BD ajenas o de versiones más nuevas) / mostrar carpeta / mostrar copias automáticas (`backups/`).
  - Si al arrancar o importar se migró la BD, `RunningServer.migrationBackup` trae la ruta de la copia previa y `backupNotice.ts` muestra un aviso en una ventana pequeña no modal con «Mostrar carpeta». Para volver atrás, «Importar base de datos…» acepta esos `.bak`.
  - `scripts/build.mjs`: compila la web, empaqueta `main.ts` + servidor en un solo `main.cjs` (esbuild, CJS; `import.meta.url` se sustituye) y copia a `resources/` la web, las migraciones y el binario N-API de better-sqlite3 (`prebuilds/<plataforma>-<arch>.node`; un plugin sustituye `lib/binding.js` para cargarlo desde ahí). La app no lleva `node_modules`. No hace falta recompilar nada para Electron.
  - electron-builder: solo idiomas es/en, ad-hoc signing en macOS (sin certificado), `.dmg` recomprimido a ULMO con `hdiutil`, NSIS en Windows. Trabaja en una carpeta temporal del sistema porque iCloud (Documentos) añade atributos que impiden firmar. Cachés de descarga en `.cache/` (con `package.json` `type: commonjs`).
  - Iconos: `npm run icons -w @myworkflow/desktop` los genera desde `apps/web/public/favicon.svg` (se versionan los PNG).
- **`.npmrc` (`legacy-peer-deps=true`)**: sin él, npm 11 quita del lockfile los binarios `@esbuild/*` (Vite declara esbuild como peer opcional) y `tsx`/Vite fallan con "could not be found". No quitarlo.
- **Idioma** (menú del perfil, `app/ProfileMenu.tsx`): `default` (español con los términos del tracker en inglés: Your work, Board, Backlog, Sprint, Whiteboards…), `es` (todo en español) y `en`. Los textos se escriben en español en el código y pasan por `tr('frase', { var })` (`i18n/index.ts`); la frase es la clave. `i18n/en/*.ts` = frase → inglés (obligatorio para toda frase nueva: lo comprueba `apps/server/test/web-i18n.test.ts`); `i18n/es/*.ts` = solo las frases con un término en inglés (glosario en `es/core.ts`). `tr()` se llama al pintar, nunca al cargar un módulo (al cambiar de idioma se vuelve a montar la app: `app/settings.tsx`); las etiquetas de `shared/constants.ts` se traducen donde se muestran (`tr(ISSUE_TYPE_LABELS[t])`). Fechas con `dtf()`/helpers de `lib/format.ts` (nunca `Intl` con `'es'` fijo). El cliente envía `X-MW-Lang` y el servidor traduce sus mensajes de error. Los datos del usuario (nombres de estados, issues…) no se traducen.
- **Tema** claro/oscuro: `data-theme` en `<html>` (`app/theme.ts`); todos los colores de la interfaz salen de variables de `styles/global.css` (bloque `[data-theme='dark']`), nunca colores fijos en los CSS. Excepción: el contenido con color propio de las pizarras (formas, notas, paleta) mantiene sus colores con tinta oscura.
- **Ajustes del usuario**: `users.language`, `users.theme`, `first_name`, `last_name` (`GET/PATCH /api/me/settings`); se guardan en la BD (la app de escritorio cambia de puerto y de localStorage en cada arranque) y se recuerdan en `localStorage` para aplicarlos antes de pintar. Nombre y apellido recalculan `users.name`.
- **UI**: etiquetas de dominio en `shared/constants.ts`. Panel de issue abierto con `?selectedIssue=KEY` (hook `useSelectIssue`); página completa en `/browse/KEY`.
- Hacer commit al final de cada fase.

## Fases
- [x] **Fase 1 · Núcleo**: proyectos (crear/editar/archivar, renombrar clave con alias), issues (5 tipos, texto enriquecido, prioridad, estado, etiquetas, fechas, story points, responsable, subtareas, enlaces), detalle en panel lateral y página completa con comentarios e historial, board con columnas configurables, drag & drop y filtros rápidos (texto, tipo, etiqueta, "solo mis issues"), lista de issues, "Your work" básico, búsqueda global por clave/texto, seed demo, tests.
- [x] **Fase 2 · Planificación**: backlog priorizable con DnD (filtros rápidos + épica, creación en línea), sprints (crear/editar/iniciar/completar/eliminar) con eventos de alcance, board en modo Scrum con el sprint activo, campo Sprint en detalle y creación, editor de transiciones (matriz) por proyecto, Your work con pestañas (asignado, visto recientemente, vence esta semana), Filters (buscador con criterios combinables, filtros guardados con favoritos), lista de issues vía búsqueda, tests.
- [x] **Fase 3 · Extras**: Releases (versiones, publicar, campo Versión y criterio de búsqueda), Reports (burndown, velocidad, completadas/semana), Roadmap (épicas con arrastrar/redimensionar, escalas, sprints), Dashboards con widgets y DnD entre columnas, importar/exportar CSV (asistente con mapeo y validación) y JSON (proyectos completos + filtros y dashboards), seed con historial, tests.
- [x] **Fase 4 · Pizarras**: lienzo con diagramas de flujo, conectores, notas, texto y marcos (4a); mapas mentales y tarjetas de issues vivas con «Convertir en issue» (4b); carta Gantt libre, de issues o mixta, con hitos, grupos, dependencias, sincronización y pantalla completa, también combinada con diagramas en el mismo lienzo (4c); plantillas, PNG, exportar/importar JSON, tests.
- [x] **Escritorio · macOS**: Electron, `.dmg` arm64, primer arranque (ejemplo / vacío / importar), copias de seguridad desde el menú.
- [ ] **Escritorio · Windows**: `npm run dist:win` en un PC con Windows (o GitHub Actions), probar el instalador.
- Fuera de alcance: Teams, Plans, marketplace de Apps, Security.
