import type { WhiteboardContent } from '@myworkflow/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, HttpError } from '../../api/client';

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

interface Options {
  id: number;
  revision: number;
  /** Firma del contenido: cuando cambia hay algo que guardar. */
  signature: string;
  /** Contador que sube al mover/zoom: se guarda la vista, sin prisa. */
  viewportTick: number;
  getContent: () => WhiteboardContent;
  busy: boolean;
}

const CONTENT_DELAY = 800;
const VIEWPORT_DELAY = 2500;

/**
 * Autoguardado con control de revisión. Si otra ventana guardó antes, el servidor responde 409 y
 * se detiene hasta que el usuario elija recargar o sobrescribir.
 */
export function useAutosave({ id, revision, signature, viewportTick, getContent, busy }: Options) {
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [lastError, setLastError] = useState<string | null>(null);
  const rev = useRef(revision);
  const savedSig = useRef(signature);
  const savedTick = useRef(viewportTick);
  const inFlight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const conflict = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ signature, viewportTick, getContent });
  latest.current = { signature, viewportTick, getContent };

  const save = useCallback(
    async (force = false): Promise<void> => {
      clearTimeout(timer.current);
      if (conflict.current && !force) return;
      if (inFlight.current) {
        again.current = true;
        return inFlight.current;
      }
      const { signature: sig, viewportTick: tick, getContent: get } = latest.current;
      if (!force && sig === savedSig.current && tick === savedTick.current) {
        setStatus('saved');
        return;
      }
      setStatus('saving');
      const run = (async () => {
        try {
          const res = await api.put<{ revision: number }>(`/whiteboards/${id}/content`, { content: get(), revision: rev.current, force });
          rev.current = res.revision;
          savedSig.current = sig;
          savedTick.current = tick;
          conflict.current = false;
          setLastError(null);
          setStatus(latest.current.signature === sig ? 'saved' : 'dirty');
        } catch (e) {
          if (e instanceof HttpError && e.code === 'REVISION_CONFLICT') {
            conflict.current = true;
            setStatus('conflict');
          } else {
            setLastError((e as Error).message);
            setStatus('error');
          }
        }
      })();
      inFlight.current = run;
      await run;
      inFlight.current = null;
      if (again.current) {
        again.current = false;
        void save();
      }
    },
    [id]
  );

  // Programa el guardado al cambiar el contenido o la vista.
  useEffect(() => {
    if (conflict.current || busy) return;
    const contentChanged = signature !== savedSig.current;
    const viewChanged = viewportTick !== savedTick.current;
    if (!contentChanged && !viewChanged) return;
    if (contentChanged) setStatus((s) => (s === 'saving' ? s : 'dirty'));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), contentChanged ? CONTENT_DELAY : VIEWPORT_DELAY);
  }, [signature, viewportTick, busy, save]);

  // Al salir de la página (o cerrar la ventana) se guarda lo pendiente sin esperar respuesta.
  useEffect(() => {
    const flush = () => {
      const { signature: sig, viewportTick: tick, getContent: get } = latest.current;
      if (conflict.current || (sig === savedSig.current && tick === savedTick.current)) return;
      savedSig.current = sig;
      savedTick.current = tick;
      const body = JSON.stringify({ content: get(), revision: rev.current });
      void fetch(`/api/whiteboards/${id}/content`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
        // keepalive solo admite cuerpos pequeños (64 KB); al navegar dentro de la app no hace falta.
        keepalive: body.length < 60_000,
      }).catch(() => undefined);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      clearTimeout(timer.current);
      flush();
    };
  }, [id]);

  /** Tras recargar el lienzo desde el servidor. */
  const resetTo = useCallback((revision: number, signature: string, tick: number) => {
    clearTimeout(timer.current);
    rev.current = revision;
    savedSig.current = signature;
    savedTick.current = tick;
    conflict.current = false;
    setStatus('saved');
  }, []);

  return { status, lastError, save, resetTo };
}
