# MyWorkflow

Gestor de proyectos **local y personal** con la experiencia de un tracker ágil: proyectos, issues con claves tipo `WEB-12`, board con arrastrar y soltar, subtareas, enlaces, comentarios e historial. Funciona en tu equipo, sin cuentas ni nube: todo se guarda en un archivo SQLite.

> Estado: las cuatro fases están completadas: **núcleo** (proyectos, issues, board), **planificación** (backlog, sprints, workflows, Your work, Filters), **extras** (Releases, Reports, Roadmap, Dashboards e importación/exportación CSV y JSON) y **Whiteboards** (diagramas de flujo, notas, mapas mentales, tarjetas de issues y cartas Gantt). También hay [app de escritorio](#app-de-escritorio-macos-y-windows) para macOS (Windows, próximamente).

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

## App de escritorio (macOS y Windows)

MyWorkflow también se puede usar como aplicación normal (`MyWorkflow.app` / `MyWorkflow.exe`): ventana propia, icono en el Dock o en el menú Inicio, sin terminal ni navegador y sin necesidad de tener Node instalado en el equipo donde se usa. Por dentro es la misma web y el mismo servidor, empaquetados con Electron.

### Generar el instalador

| Sistema | Comando (en la raíz del proyecto) | Resultado |
|---|---|---|
| macOS (Apple Silicon) | `npm run dist:mac` | `release/MyWorkflow-<versión>-arm64.dmg` (~87 MB) |
| Windows | `npm run dist:win` (en un PC con Windows) | `release/MyWorkflow-Setup-<versión>.exe` |

- La primera vez descarga Electron (~100 MB) a la carpeta `.cache/` del proyecto; las siguientes tarda unos 20 segundos.
- Para probar la app sin empaquetar: `npm run desktop` (usa la misma carpeta de datos que la app instalada).
- La versión que se muestra es la de `package.json` (raíz). Súbela antes de generar una versión nueva para distribuir.

### Instalar y abrir

- **macOS**: abre el `.dmg` y arrastra **MyWorkflow** a **Aplicaciones**. La app no está firmada con un certificado de Apple: si la descargaste de internet (por ejemplo, si te la envió otra persona), la primera vez macOS la bloqueará; ve a **Ajustes del Sistema → Privacidad y seguridad** y pulsa **Abrir igualmente**. Después se abre con normalidad.
- **Windows**: ejecuta el instalador. Si SmartScreen avisa, pulsa **Más información → Ejecutar de todas formas**.
- Para actualizar, instala la versión nueva encima: los datos se conservan y la base de datos se migra sola (antes se guarda una copia automática; ver abajo).

### Datos de la app de escritorio

- La primera vez pregunta cómo empezar: **con un proyecto de ejemplo**, **vacío** o **importando una base de datos** existente (por ejemplo `data/myworkflow.db` de este proyecto).
- La base de datos se guarda en:
  - macOS: `~/Library/Application Support/MyWorkflow/data/myworkflow.db`
  - Windows: `%APPDATA%\MyWorkflow\data\myworkflow.db`
- Es **independiente** de la de `npm run dev` / `npm start` (`data/`): los cambios en una no aparecen en la otra.
- Menú **Archivo**:
  - **Exportar copia de seguridad…**: guarda una copia completa (`.db`) donde elijas.
  - **Importar base de datos…**: reemplaza los datos de la app por los de un archivo `.db` o de una copia automática `.bak`; antes guarda una copia de los actuales en la subcarpeta `copias`.
  - **Mostrar carpeta de datos**: abre la carpeta en Finder o en el Explorador.
  - **Mostrar copias automáticas**: abre la subcarpeta `backups`, con las copias guardadas antes de cada actualización de la base de datos (se conservan las 5 más recientes).

## Datos

- La base de datos está en `data/myworkflow.db` (fuera del control de versiones). Para hacer una copia de seguridad, para el servidor y copia ese archivo.
- La primera vez que arranca, con una base de datos nueva, se crea el proyecto de ejemplo **DEMO** (tres sprints cerrados con historial, uno activo y uno futuro; versiones v1.0 publicada, v1.1 y v1.2; filtros guardados y el dashboard «Mi dashboard») y un pequeño proyecto **CASA**.
- Al actualizar a una versión nueva, la base de datos se migra sola al arrancar y **conserva tus datos**; antes guarda una copia en la subcarpeta `backups` de la carpeta de datos (las 5 más recientes). Si quieres ver los datos de ejemplo nuevos (por ejemplo el historial de sprints, las versiones o el dashboard), usa `npm run db:reset`, que **borra todo lo demás**.
- Para una copia de seguridad completa en un solo archivo también puedes usar **Projects → Importar / exportar → Exportar todo a JSON**.
- Comandos útiles (iguales en macOS y Windows):

  | Comando | Qué hace |
  |---|---|
  | `npm run seed` | Añade el proyecto DEMO si no existe (por ejemplo, si lo borraste y quieres recuperarlo). |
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

- **Barra superior**: *Your work* (pestañas *Asignado a mí*, *Visto recientemente* y *Vence esta semana*), *Projects*, *Filters* (búsquedas de issues y filtros guardados), *Dashboards*, *Whiteboards*, botón **Crear** (siempre visible) y buscador (escribe una clave como `DEMO-5` y pulsa Enter, o busca por texto).
- **Menú del perfil** (tu avatar, arriba a la derecha): cambia tu nombre y apellido, el **idioma** (*Predeterminado*: español con los términos del tracker en inglés, como Board o Backlog; *Español*: todo en español, p. ej. Tablero, Hoja de ruta, Pizarras; *English*) y el **tema** claro u oscuro. Los cambios se aplican al momento y se guardan en la base de datos. Lo que escribes tú (nombres de estados, issues, pizarras…) no cambia de idioma; los estados de los proyectos nuevos se crean en el idioma elegido.
- **Projects**: crea un proyecto con nombre y clave (la clave se sugiere a partir del nombre). Desde el menú `…` (o en su *Configuración*) puedes archivarlo, restaurarlo o **eliminarlo**. Eliminar borra el proyecto con todas sus issues, sprints y versiones y no se puede deshacer: hay que escribir su clave para confirmar (exporta antes a JSON si quieres una copia).
- **Dentro de un proyecto**, la barra lateral lleva a *Roadmap*, *Backlog*, *Board*, *Reports*, *Issues*, *Releases* y *Configuración*.
- **Backlog**: los sprints abiertos arriba y el backlog debajo. Arrastra issues para priorizarlas o para moverlas entre sprints y backlog; crea issues en línea con «Crear issue». Cada sección muestra sus story points por categoría (por hacer / en curso / hecho). «Crear sprint» añade uno nuevo; «Iniciar sprint» (en el primero de la lista) pide fechas y objetivo; solo puede haber un sprint activo.
- **Board**: si hay un sprint activo muestra solo sus issues, con los días que quedan y el botón «Completar sprint» (las pendientes pasan al backlog, al siguiente sprint o a uno nuevo). Sin sprint activo muestra todas las issues. Arrastra tarjetas entre columnas para cambiar su estado, o dentro de una columna para reordenarlas. Filtra por texto, tipo, etiqueta o "Solo mis issues". Haz clic en una tarjeta para abrir el panel de detalle.
- **Detalle de issue**: edita el resumen haciendo clic, la descripción con el editor de texto enriquecido, y los campos de la derecha (estado, responsable, prioridad, tipo, etiquetas, épica/padre, sprint, versión, story points, fechas). Crea subtareas, enlaza issues ("bloquea a", "se relaciona con"…), comenta y consulta el historial de cambios.
- **Configuración**: renombra el proyecto o su clave (los enlaces antiguos siguen funcionando), y define columnas del board, límites WIP y estados (con su categoría *Por hacer / En curso / Hecho*). En **Workflow**, activa «Restringir transiciones» y marca en la matriz a qué estados se puede pasar desde cada uno.
- **Filters**: «Buscar issues» combina proyecto, tipo, estado, prioridad, responsable, sprint, versión, etiquetas, story points, fechas (creada, actualizada, vence; atajos *vencidas*, *esta semana*, *sin fecha*) y texto. Ordena haciendo clic en las cabeceras. «Guardar como…» la guarda como filtro; márcalo con estrella para tenerlo arriba. «Exportar CSV» descarga los resultados.
- **Releases**: crea versiones (nombre, fechas, descripción) y asígnalas a las issues con el campo «Versión». La lista muestra el progreso de cada una y avisa si la fecha de publicación ha pasado con trabajo pendiente. «Publicar» marca la versión como publicada y puede mover las issues sin terminar a otra versión; también puedes archivarla, deshacer la publicación o eliminarla (las issues se quedan sin versión).
- **Reports**: *Burndown del sprint* (elige el sprint; pendiente frente a la línea ideal, en días naturales con los fines de semana sombreados, más la lista de cambios de alcance y de issues completadas y no completadas), *Velocidad* (comprometido frente a completado en los últimos 7 sprints cerrados, con la media) y *Completadas por semana* (últimas 12 semanas, de lunes a domingo). Todos se pueden ver en story points o en número de issues, y «Ver datos» muestra la tabla.
- **Roadmap**: línea de tiempo de las épicas del proyecto (de la fecha de inicio a la fecha límite), con la franja de cada sprint y una línea roja en hoy. Arrastra una barra para moverla o sus extremos para cambiar las fechas; haz clic para abrir el detalle. La barra inferior de cada épica indica qué parte de sus hijas está hecha; despliégala para ver y planificar las hijas. «Planificar» da dos semanas a partir de hoy a lo que no tiene fechas. Cambia la escala entre semanas, meses y trimestres, y crea épicas en la última fila.
- **Dashboards**: crea paneles de 1 a 3 columnas y añade widgets: resultados de un filtro, contador, distribución (por estado, tipo, prioridad, responsable, proyecto, etiqueta, versión o sprint), creadas frente a resueltas y burndown del sprint activo de un proyecto. Arrastra un widget por su asa (⋮⋮) para reordenarlo o cambiarlo de columna. Si borras un filtro que usa un widget, el widget te pide elegir otro.

### Whiteboards

*Whiteboards* (barra superior) son lienzos libres para diagramar y planificar, con issues de cualquier proyecto. Se guardan solas (el indicador «Guardado» lo confirma) y avisan si el mismo whiteboard se cambió en otra pestaña.

- **Crear**: «Crear whiteboard» y elige una plantilla: en blanco, diagrama de flujo, lluvia de ideas, mapa mental, carta Gantt o plan de proyecto (flujo + Gantt). Desde la lista puedes marcarlas con estrella, renombrarlas, duplicarlas o eliminarlas.
- **Herramientas** (barra izquierda, con atajo): seleccionar `V`, mano `H`, formas `R` (proceso, decisión, inicio/fin, base de datos…), nota adhesiva `N`, texto `T`, marco `F`, mapa mental `M`, carta Gantt `G` e issues `I`. Elige una y haz clic en el lienzo.
- **Diagramas**: arrastra desde un punto azul de una forma hasta otra para conectarlas; si sueltas en vacío se crea la siguiente forma ya conectada. Selecciona un conector para cambiar su trazado (en ángulo, recto o curvo), sus flechas, hacerlo discontinuo o ponerle texto. Doble clic (o Enter) edita el texto de un elemento. Un **marco** arrastra consigo lo que contiene.
- **Selección**: la barra flotante cambia forma, color, tamaño de letra, alineación, orden y duplica o borra. Funcionan `Cmd/Ctrl+Z` (deshacer), `Mayús+Cmd/Ctrl+Z` (rehacer), copiar/pegar, `Cmd/Ctrl+D` (duplicar) y Supr/Retroceso (borrar). La rueda desplaza; con `Cmd/Ctrl` o pellizcando hace zoom.
- **Mapas mentales**: con una idea seleccionada, `Tab` añade una idea hija y `Enter` una hermana (ya en edición; una idea que dejas vacía desaparece). El botón junto a cada rama la pliega. Arrastra el tema central para mover todo el mapa.
- **Tarjetas de issues**: abre el panel *Issues* y arrastra una issue al lienzo (o haz clic para ponerla en el centro). La tarjeta muestra tipo, clave, título, estado, prioridad, puntos, fecha límite y responsable, y se actualiza sola cuando cambia la issue. Doble clic abre su detalle al lado. «Convertir en issue» (en la barra de una forma, nota o texto) crea la issue en el proyecto que elijas y deja su tarjeta en el mismo sitio.
- **Carta Gantt**: se edita en el propio lienzo o a pantalla completa (botón ⤢). Añade *tareas* (nombre, inicio, fin, duración, % de progreso, responsable y color), *hitos*, *grupos* (resumen con sus fechas y su progreso; pliégalos) e *issues* (una a una, todas las de un proyecto o las de un filtro guardado; «Mantener sincronizada» añade sola las nuevas). Arrastra una barra para moverla o sus extremos para cambiar las fechas: en una issue se cambian sus fechas reales. Para crear una **dependencia**, arrastra el círculo del final de una barra hasta otra fila; entre dos issues se guarda como enlace «bloquea a». Si una tarea empieza antes de que termine la que la bloquea, la flecha se vuelve roja y la fila muestra un aviso. Haz clic en una flecha para quitarla. Cambia la escala (días, semanas, meses, trimestres) y, con el botón del calendario, muestra los sprints y las versiones de un proyecto. El menú `…` de cada fila la sube o baja, la mueve a un grupo, cambia su color o la elimina.
- **Exportar PNG** descarga el whiteboard completo como imagen.

### Importar y exportar

- **CSV de issues**: botón «Exportar CSV» en la lista de issues de un proyecto, en Filters y en el widget de resultados. Elige el separador: «;» para Excel en español (por defecto) o «,» para Excel en inglés, Google Sheets o Numbers. El archivo va en UTF-8 con BOM, así que los acentos se ven bien.
  - **Excel en Windows o macOS**: abre el archivo con doble clic. Si ves todo en una sola columna, usa el otro separador o, en Excel, *Datos → Desde texto/CSV*, elige *65001: Unicode (UTF-8)* y el delimitador correcto.
  - **Numbers (macOS)**: ábrelo directamente; si las columnas no se separan, exporta con «,».
- **Importar CSV**: en *Configuración* del proyecto → «Importar CSV…». Se aceptan archivos con «;», «,» o tabulador, en UTF-8 o en la codificación de Excel para Windows. Asigna cada columna a un campo (las cabeceras conocidas se reconocen solas, también las de nuestra exportación), pulsa «Comprobar» para ver los errores por fila y, si no hay ninguno, «Importar». Se importa todo o nada. Si el archivo trae la columna *Clave*, los padres que apuntan a otras filas del mismo archivo se respetan; las versiones que no existan se crean.
- **JSON**: *Projects → Importar / exportar* exporta todos los proyectos con sus filtros, dashboards y whiteboards; *Configuración* del proyecto exporta solo ese proyecto. Al importar un JSON los proyectos se crean como **nuevos** (conservan números de issue, fechas, historial, sprints y versiones); si una clave ya existe se te pide otra. Los whiteboards importados apuntan a las issues importadas.

## Solución de problemas

- **`could not be found … esbuild` / `rolldown` / `lightningcss`** al arrancar: npm no instaló el binario de tu sistema. Comprueba que existe el archivo `.npmrc` del proyecto (evita un fallo de npm 11 con esbuild), borra `node_modules` y ejecuta `npm install` de nuevo; si sigue fallando, borra también `package-lock.json`.
- **"Node X no es compatible"**: instala Node 24 LTS (o 22.12+) y repite `npm install`.
- **Puerto ocupado**: cambia `MYWORKFLOW_PORT` en `.env`.

## Desarrollo

Consulta [`CLAUDE.md`](CLAUDE.md) para el stack, la estructura del código, las convenciones y el estado de las fases.
