// Genera los iconos de la app de escritorio a partir del icono de la web (apps/web/public/favicon.svg):
// cuadrado azul redondeado con el trazo blanco de flujo.
//   build/icon-mac.png  1024×1024 con el margen de la rejilla de iconos de macOS (lo convierte a .icns electron-builder)
//   build/icon-win.png  1024×1024 a sangre (lo convierte a .ico electron-builder)
// Uso: npm run icons -w @myworkflow/desktop   (solo hace falta si cambia el diseño; los PNG se versionan)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const here = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.resolve(here, '..', 'build');
const favicon = fs.readFileSync(path.resolve(here, '..', '..', 'web', 'public', 'favicon.svg'), 'utf8');

// Del favicon (rejilla de 32): color de fondo, radio de las esquinas, trazo y su grosor.
const fill = /<rect[^>]*fill="([^"]+)"/.exec(favicon)[1];
const radius = Number(/<rect[^>]*rx="([\d.]+)"/.exec(favicon)[1]);
const glyph = /<path d="([^"]+)"/.exec(favicon)[1];
const strokeWidth = Number(/stroke-width="([\d.]+)"/.exec(favicon)[1]);

/** Icono en un lienzo de 1024 px: el cuadrado de 32 unidades escalado a `size` y desplazado `offset`. */
function iconSvg({ size, offset, shadow }) {
  const k = size / 32;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.10"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.10"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000000" flood-opacity="0.28"/>
    </filter>
  </defs>
  <g transform="translate(${offset} ${offset})">
    <rect width="${size}" height="${size}" rx="${radius * k}" fill="${fill}"${shadow ? ' filter="url(#shadow)"' : ''}/>
    <rect width="${size}" height="${size}" rx="${radius * k}" fill="url(#bg)"/>
    <g transform="scale(${k})">
      <path d="${glyph}" fill="none" stroke="#ffffff" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
    </g>
  </g>
</svg>`;
}

const variants = {
  // Rejilla de macOS: el cuadrado ocupa 824 de 1024 px, con sombra suave.
  'icon-mac': iconSvg({ size: 824, offset: 100, shadow: true }),
  // Windows: a sangre (el sistema no añade marco).
  'icon-win': iconSvg({ size: 1024, offset: 0, shadow: false }),
};

fs.mkdirSync(buildDir, { recursive: true });
for (const [name, svg] of Object.entries(variants)) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1024 } }).render().asPng();
  fs.writeFileSync(path.join(buildDir, `${name}.png`), png);
  console.log(`[icons] ${name}.png (${Math.round(png.length / 1024)} KB)`);
}
