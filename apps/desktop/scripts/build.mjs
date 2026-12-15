// Prepara y empaqueta la app de escritorio (Electron). Multiplataforma: solo Node, sin comandos de shell.
//
//   node scripts/build.mjs run              Prepara y abre la app sin empaquetar (para probar).
//   node scripts/build.mjs dist [--mac|--win] [--arm64|--x64]
//                                           Genera el instalador en release/ (.dmg en macOS, .exe en Windows).
//
// Qué hace:
//  1. Compila la web (Vite) → .stage/resources/web
//  2. Empaqueta el proceso principal + el servidor (Fastify, rutas, servicios, zod…) en un único
//     .stage/app/main.cjs con esbuild: la app no lleva node_modules ni herramientas de desarrollo.
//  3. Copia las migraciones SQL y el binario de SQLite (better-sqlite3 trae binarios N-API
//     precompilados para cada sistema, compatibles con Electron sin recompilar).
//  4. dist: electron-builder con solo los idiomas español e inglés y compresión máxima.
//
// Las descargas de Electron y electron-builder se guardan en .cache/ (dentro del proyecto).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(here, '..');
const repoRoot = path.resolve(desktopDir, '..', '..');
const stageDir = path.join(desktopDir, '.stage');
const appDir = path.join(stageDir, 'app');
const resDir = path.join(stageDir, 'resources');
const cacheDir = path.join(repoRoot, '.cache');
const outputDir = path.join(repoRoot, 'release');
// electron-builder trabaja fuera del proyecto: si Documentos está sincronizado con iCloud, los atributos
// extendidos que añade impiden firmar la app ("resource fork, Finder information… not allowed").
const workDir = path.join(os.tmpdir(), 'myworkflow-desktop-build');

// Antes de cargar electron / electron-builder: sus cachés de descarga, dentro del proyecto.
process.env.electron_config_cache ??= path.join(cacheDir, 'electron');
process.env.ELECTRON_CACHE ??= path.join(cacheDir, 'electron');
process.env.ELECTRON_BUILDER_CACHE ??= path.join(cacheDir, 'electron-builder');
// Las herramientas que descarga electron-builder son CommonJS: que no hereden "type": "module" de la raíz.
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(cacheDir, 'package.json'), '{ "type": "commonjs" }\n');

const require = createRequire(import.meta.url);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

const [command = 'run', ...flags] = process.argv.slice(2);
const platform = flags.includes('--mac') ? 'darwin' : flags.includes('--win') ? 'win32' : process.platform;
const arch = flags.includes('--x64') ? 'x64' : flags.includes('--arm64') ? 'arm64' : platform === process.platform ? process.arch : 'x64';

if (!['darwin', 'win32'].includes(platform)) fail(`Plataforma no soportada: ${platform} (usa --mac o --win)`);
if (!['run', 'dist'].includes(command)) fail(`Comando desconocido: ${command} (usa run o dist)`);
if (command === 'run' && (platform !== process.platform || arch !== process.arch)) fail('"run" solo funciona para este equipo.');

await stage();
if (command === 'run') await runApp();
else await dist();

// ─── 1–3. Preparar la carpeta .stage ─────────────────────────────────────────

async function stage() {
  const rootPkg = readJson(path.join(repoRoot, 'package.json'));
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(appDir, { recursive: true });

  log('Compilando la web…');
  exec('npm', ['run', 'build', '-w', '@myworkflow/web'], repoRoot);
  copyDir(path.join(repoRoot, 'apps', 'web', 'dist'), path.join(resDir, 'web'), (f) => !f.endsWith('.map'));
  copyDir(path.join(repoRoot, 'apps', 'server', 'src', 'db', 'migrations'), path.join(resDir, 'migrations'));

  const sqlitePkg = path.dirname(require.resolve('better-sqlite3/package.json'));
  const native = path.join(sqlitePkg, 'prebuilds', `${platform}-${arch}.node`);
  if (!fs.existsSync(native)) fail(`better-sqlite3 no trae binario para ${platform}-${arch}`);
  fs.mkdirSync(path.join(resDir, 'native'), { recursive: true });
  fs.copyFileSync(native, path.join(resDir, 'native', 'better_sqlite3.node'));

  log('Empaquetando el proceso principal y el servidor…');
  const esbuild = await import('esbuild');
  await esbuild.build({
    entryPoints: [path.join(desktopDir, 'src', 'main.ts')],
    outfile: path.join(appDir, 'main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    minify: true,
    keepNames: true,
    legalComments: 'none',
    external: ['electron'],
    // config.ts usa import.meta.url (ESM); en el bundle CommonJS se calcula desde __filename.
    define: { 'import.meta.url': '__mwImportMetaUrl' },
    banner: { js: "const __mwImportMetaUrl = require('node:url').pathToFileURL(__filename).href;" },
    plugins: [sqliteBindingPlugin()],
    logLevel: 'warning',
  });

  fs.writeFileSync(
    path.join(appDir, 'package.json'),
    JSON.stringify(
      {
        name: 'myworkflow',
        productName: 'MyWorkflow',
        version: rootPkg.version,
        description: rootPkg.description,
        author: 'MyWorkflow',
        license: 'UNLICENSED',
        private: true,
        main: 'main.cjs',
      },
      null,
      2,
    ),
  );
}

/** better-sqlite3 busca su binario junto a su código; en la app está en resources/native. */
function sqliteBindingPlugin() {
  return {
    name: 'better-sqlite3-binding',
    setup(build) {
      build.onLoad({ filter: /better-sqlite3[\\/]lib[\\/]binding\.js$/ }, () => ({
        loader: 'js',
        contents: `
          const path = require('node:path');
          const { app } = require('electron');
          let addon;
          exports.getBinding = (nativeBinding) => {
            if (typeof nativeBinding === 'object' && nativeBinding !== null) return nativeBinding;
            if (!addon) {
              const resources = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), '..', 'resources');
              addon = require(path.join(resources, 'native', 'better_sqlite3.node'));
            }
            return addon;
          };
        `,
      }));
    },
  };
}

// ─── run: abrir sin empaquetar ───────────────────────────────────────────────

async function runApp() {
  const electronPath = require('electron'); // descarga el binario la primera vez (a .cache/electron)
  log('Abriendo la app…');
  const child = spawn(electronPath, [appDir], { stdio: 'inherit', env: process.env });
  child.on('exit', (code) => process.exit(code ?? 0));
}

// ─── 4. dist: instalador con electron-builder ────────────────────────────────

async function dist() {
  const { build, Platform, Arch } = await import('electron-builder');
  const electronVersion = readJson(require.resolve('electron/package.json')).version;
  const buildRes = path.join(desktopDir, 'build');

  // Reutiliza el Electron ya descargado si el destino es este mismo equipo.
  let electronDist;
  if (platform === process.platform && arch === process.arch) {
    require('electron');
    electronDist = path.join(path.dirname(require.resolve('electron/package.json')), 'dist');
  }

  const target = platform === 'darwin' ? Platform.MAC.createTarget(['dmg'], Arch[arch]) : Platform.WINDOWS.createTarget(['nsis'], Arch[arch]);
  log(`Generando el instalador (${platform}-${arch})…`);
  fs.rmSync(workDir, { recursive: true, force: true });
  const built = await build({
    projectDir: appDir,
    targets: target,
    publish: 'never',
    config: {
      appId: 'app.myworkflow.desktop',
      productName: 'MyWorkflow',
      copyright: 'MyWorkflow',
      electronVersion,
      electronDist,
      directories: { output: workDir, buildResources: buildRes },
      // macOS: quitar atributos extendidos (iCloud, cuarentena…) antes de firmar.
      afterPack: async ({ electronPlatformName, appOutDir, packager }) => {
        if (electronPlatformName !== 'darwin') return;
        // La app de ejemplo de Electron no se usa.
        const resources = path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents', 'Resources');
        fs.rmSync(path.join(resources, 'default_app.asar'), { force: true });
        if (process.platform === 'darwin') spawnSync('xattr', ['-cr', appOutDir]);
      },
      files: ['main.cjs', 'package.json'],
      extraResources: ['web', 'migrations', 'native'].map((dir) => ({ from: path.join(resDir, dir), to: dir })),
      asar: true,
      compression: 'maximum',
      // Solo los idiomas de Chromium que se usan: español (España y Latinoamérica) e inglés.
      electronLanguages: ['es', 'es-419', 'es_419', 'en', 'en-US', 'en_US'],
      npmRebuild: false,
      nodeGypRebuild: false,
      mac: {
        target: [{ target: 'dmg', arch: [arch] }],
        icon: path.join(buildRes, 'icon-mac.png'),
        category: 'public.app-category.productivity',
        // Sin certificado de Apple Developer: firma ad-hoc (necesaria para que arranque en Apple Silicon).
        identity: '-',
        hardenedRuntime: false,
        gatekeeperAssess: false,
      },
      dmg: {
        artifactName: '${productName}-${version}-${arch}.${ext}',
        title: '${productName} ${version}',
      },
      win: {
        target: [{ target: 'nsis', arch: [arch] }],
        icon: path.join(buildRes, 'icon-win.png'),
      },
      nsis: {
        oneClick: false,
        perMachine: false,
        allowToChangeInstallationDirectory: true,
        createDesktopShortcut: true,
        createStartMenuShortcut: true,
        shortcutName: 'MyWorkflow',
        installerLanguages: ['es_ES'],
        artifactName: '${productName}-Setup-${version}.${ext}',
      },
    },
  });
  fs.mkdirSync(outputDir, { recursive: true });
  const artifacts = built
    .filter((f) => /\.(dmg|exe)$/.test(f))
    .map((f) => {
      const dest = path.join(outputDir, path.basename(f));
      fs.rmSync(dest, { force: true });
      if (f.endsWith('.dmg') && process.platform === 'darwin') {
        // Recomprimir con LZMA (ULMO): ~20 % menos que el bzip2 de electron-builder, que no admite este
        // formato. Requiere macOS 10.15+ (Electron ya exige macOS 12+).
        const r = spawnSync('hdiutil', ['convert', f, '-format', 'ULMO', '-o', dest], { stdio: 'ignore' });
        if (r.status === 0) return dest;
      }
      fs.copyFileSync(f, dest);
      return dest;
    });
  fs.rmSync(workDir, { recursive: true, force: true });
  log('Listo:');
  for (const file of artifacts) {
    console.log(`  ${path.relative(repoRoot, file)}  (${(fs.statSync(file).size / 1024 / 1024).toFixed(1)} MB)`);
  }
}

// ─── Utilidades ──────────────────────────────────────────────────────────────

function exec(cmd, args, cwd) {
  // En Windows npm es npm.cmd: hace falta shell.
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) fail(`Falló: ${cmd} ${args.join(' ')}`);
}

function copyDir(from, to, filter = () => true) {
  fs.cpSync(from, to, { recursive: true, filter: (src) => fs.statSync(src).isDirectory() || filter(src) });
}

function log(msg) {
  console.log(`[desktop] ${msg}`);
}

function fail(msg) {
  console.error(`[desktop] ${msg}`);
  process.exit(1);
}
