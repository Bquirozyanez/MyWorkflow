/**
 * Cobertura de la traducción de la web: cada frase literal que pasa por `tr('…')` en apps/web/src
 * debe tener su versión en inglés (i18n/en/*.ts) con las mismas variables {x}. Vive aquí porque los
 * tests del proyecto corren en el servidor.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/src');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'i18n' ? [] : walk(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

async function loadDict(lang: 'en' | 'es'): Promise<Record<string, string>> {
  const dir = path.join(root, 'i18n', lang);
  const out: Record<string, string> = {};
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
    const mod = (await import(pathToFileURL(path.join(dir, f)).href)) as { default: Record<string, string> };
    Object.assign(out, mod.default);
  }
  return out;
}

/** Primer argumento literal de cada tr('…') / tr("…") (con comillas escapadas). */
function literalKeys(src: string): string[] {
  const keys: string[] = [];
  const re = /\btr\(\s*(['"])((?:\\.|(?!\1).)*)\1/g;
  for (const m of src.matchAll(re)) keys.push(m[2]!.replace(/\\(['"\\])/g, '$1'));
  return keys;
}

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('traducción de la web', () => {
  it('toda frase de tr() tiene traducción al inglés con las mismas variables', async () => {
    const en = await loadDict('en');
    const used = new Map<string, string>();
    for (const file of walk(root)) for (const k of literalKeys(fs.readFileSync(file, 'utf8'))) used.set(k, path.relative(root, file));
    expect(used.size).toBeGreaterThan(300);
    const missing = [...used].filter(([k]) => !(k in en)).map(([k, f]) => `${f}: ${k}`);
    expect(missing).toEqual([]);
    const badVars = [...used.keys()].filter((k) => k in en && vars(k).join() !== vars(en[k]!).join());
    expect(badVars).toEqual([]);
  });

  it('el modo Español traduce los términos del tracker y respeta las variables', async () => {
    const es = await loadDict('es');
    expect(es.Board).toBe('Tablero');
    expect(es.Whiteboards).toBe('Pizarras');
    const badVars = Object.entries(es).filter(([k, v]) => vars(k).join() !== vars(v).join());
    expect(badVars).toEqual([]);
  });
});
