import { isRouteErrorResponse, useRouteError } from 'react-router';
import { EmptyState } from '../components/Misc';

export function NotFound() {
  return (
    <div className="page">
      <EmptyState title="Página no encontrada">
        <p>La dirección no existe.</p>
      </EmptyState>
    </div>
  );
}

/** Se muestra si una vista falla al renderizar (en vez de una página en blanco). */
export function RouteError() {
  const err = useRouteError();
  const msg = isRouteErrorResponse(err) ? `${err.status} ${err.statusText}` : err instanceof Error ? err.message : String(err);
  return (
    <div className="page">
      <EmptyState title="Algo salió mal">
        <p className="mono small">{msg}</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>
          Recargar
        </button>
      </EmptyState>
    </div>
  );
}
