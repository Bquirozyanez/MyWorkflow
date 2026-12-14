# MyWorkflow

Gestor de proyectos **local y personal** con la experiencia de un tracker ágil: proyectos, issues con claves tipo `WEB-12`, board con arrastrar y soltar, subtareas, enlaces, comentarios e historial. Funciona en tu equipo, sin cuentas ni nube: todo se guarda en un archivo SQLite.

> Estado: **Fase 1 (núcleo)** completada. Backlog, sprints, workflows editables, filtros, reports, roadmap, dashboards y releases llegan en las fases 2 y 3.

## Requisitos

- **Node.js 24 LTS** (recomendado) o **Node.js 22.12+**. No hace falta nada más: la base de datos usa binarios precompilados para macOS y Windows.
- Un navegador moderno (Chrome, Edge, Firefox o Safari).

## Instalación y uso en macOS

1. Instala Node.js 24 LTS desde <https://nodejs.org> (instalador `.pkg`) o con tu gestor de versiones (`nvm install 24`).
2. Abre **Terminal** en la carpeta del proyecto:
   ```bash
   cd ~/Documents/Coding/MyWorkflow
   ```
3. Instala las dependencias (solo la primera vez o tras actualizar):
   ```bash
   npm install
   ```
4. Arranca en modo desarrollo:
   ```bash
   npm run dev
   ```
   y abre <http://127.0.0.1:5173>.
5. O arranca en modo "producción local" (compila la web y la sirve junto a la API en un solo puerto):
   ```bash
   npm start
   ```
   y abre <http://127.0.0.1:4000>.

Para parar el servidor pulsa `Ctrl + C` en la Terminal.

## Instalación y uso en Windows

1. Instala Node.js 24 LTS desde <https://nodejs.org> (instalador `.msi`, opciones por defecto). No necesitas Visual Studio ni herramientas de compilación.
2. Abre **PowerShell** en la carpeta del proyecto, por ejemplo:
   ```powershell
   cd $HOME\Documents\Coding\MyWorkflow
   ```
3. Instala las dependencias:
   ```powershell
   npm install
   ```
4. Arranca en modo desarrollo:
   ```powershell
   npm run dev
   ```
   y abre <http://127.0.0.1:5173>.
5. O en modo producción local:
   ```powershell
   npm start
   ```
   y abre <http://127.0.0.1:4000>.

Para parar el servidor pulsa `Ctrl + C` (si pregunta "¿Desea terminar el trabajo por lotes (S/N)?", responde `S`).

> Si Windows Defender pregunta por el acceso a la red de Node.js, basta con permitir **redes privadas**: el servidor solo escucha en tu propio equipo (`127.0.0.1`).

## Datos

- La base de datos está en `data/myworkflow.db` (fuera del control de versiones). Para hacer una copia de seguridad, para el servidor y copia ese archivo.
- La primera vez que arranca con la base de datos vacía se crea el proyecto de ejemplo **DEMO** (y un pequeño proyecto **CASA**).
- Comandos útiles (iguales en macOS y Windows):

  | Comando | Qué hace |
  |---|---|
  | `npm run seed` | Añade el proyecto DEMO si no existe. |
  | `npm run db:reset` | **Borra todos los datos** y vuelve a crear los de ejemplo. |
  | `npm test` | Ejecuta los tests. |

### Configuración opcional

Copia `.env.example` como `.env` en la raíz y ajusta:

| Variable | Por defecto | Uso |
|---|---|---|
| `MYWORKFLOW_DATA_DIR` | `data` | Carpeta de la base de datos (relativa a la raíz o absoluta, p. ej. `D:\MisDatos\MyWorkflow`). |
| `MYWORKFLOW_PORT` | `4000` | Puerto de la API (y de la web con `npm start`). |
| `MYWORKFLOW_HOST` | `127.0.0.1` | Interfaz de escucha. |
| `SEED_DEMO` | `true` | `false` para empezar con la base de datos vacía. |

## Cómo se usa

- **Barra superior**: *Your work* (tus issues pendientes y accesos a proyectos), *Projects*, *Filters* y *Dashboards* (próximas fases), botón **Crear** (siempre visible) y buscador (escribe una clave como `DEMO-5` y pulsa Enter, o busca por texto).
- **Projects**: crea un proyecto con nombre y clave (la clave se sugiere a partir del nombre). Desde el menú `…` puedes archivarlo o restaurarlo.
- **Dentro de un proyecto**, la barra lateral lleva a *Board*, *Issues* y *Configuración* (Roadmap, Backlog, Reports y Releases llegan más adelante).
- **Board**: arrastra tarjetas entre columnas para cambiar su estado, o dentro de una columna para reordenarlas. Filtra por texto, tipo, etiqueta o "Solo mis issues". Haz clic en una tarjeta para abrir el panel de detalle.
- **Detalle de issue**: edita el resumen haciendo clic, la descripción con el editor de texto enriquecido, y los campos de la derecha (estado, responsable, prioridad, tipo, etiquetas, épica/padre, story points, fechas). Crea subtareas, enlaza issues ("bloquea a", "se relaciona con"…), comenta y consulta el historial de cambios.
- **Configuración**: renombra el proyecto o su clave (los enlaces antiguos siguen funcionando), y define columnas del board, límites WIP y estados (con su categoría *Por hacer / En curso / Hecho*).

## Solución de problemas

- **`could not be found … esbuild` / `rolldown` / `lightningcss`** al arrancar: npm no instaló el binario de tu sistema. Borra `node_modules` y `package-lock.json` y ejecuta `npm install` de nuevo.
- **"Node X no es compatible"**: instala Node 24 LTS (o 22.12+) y repite `npm install`.
- **Puerto ocupado**: cambia `MYWORKFLOW_PORT` en `.env`.

## Desarrollo

Consulta [`CLAUDE.md`](CLAUDE.md) para el stack, la estructura del código, las convenciones y el estado de las fases.
