import type { ApiError } from '@myworkflow/shared';
import { tr } from '../../i18n';

/** Descarga la respuesta de la API como archivo (nombre tomado de Content-Disposition). */
export async function downloadFromApi(url: string, init: RequestInit, fallbackName: string): Promise<void> {
  const res = await fetch(`/api${url}`, init);
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as ApiError | null;
    throw new Error(err?.message ?? tr('Error {status}', { status: res.status }));
  }
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/**
 * Lee un archivo de texto: UTF-8 si es válido (con o sin BOM); si no, Windows-1252 (lo que suele
 * guardar Excel en Windows con "CSV (delimitado por comas)").
 */
export async function readTextFile(file: File): Promise<{ text: string; encoding: 'UTF-8' | 'Windows-1252' }> {
  const buf = await file.arrayBuffer();
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), encoding: 'UTF-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(buf), encoding: 'Windows-1252' };
  }
}
