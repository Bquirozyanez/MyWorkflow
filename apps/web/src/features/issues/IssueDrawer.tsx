import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { tr } from '../../i18n';
import { IssueDetail } from './IssueDetail';
import styles from './IssueDrawer.module.css';

/** Panel lateral de issue controlado por ?selectedIssue=KEY (como en el board de un tracker ágil). */
export function IssueDrawer() {
  const [params, setParams] = useSearchParams();
  const key = params.get('selectedIssue');

  useEffect(() => {
    if (!key) return;
    const onKey = (e: KeyboardEvent) => {
      // No cerrar si se está escribiendo o hay un modal encima.
      const el = e.target as HTMLElement;
      if (e.key !== 'Escape' || el.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return;
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const close = () =>
    setParams(
      (p) => {
        p.delete('selectedIssue');
        return p;
      },
      { replace: true }
    );

  if (!key) return null;
  return (
    <aside className={styles.drawer} aria-label={tr('Issue {key}', { key })}>
      <IssueDetail issueKey={key} mode="drawer" onClose={close} />
    </aside>
  );
}

/** Hook para abrir el panel de una issue desde cualquier vista del proyecto. */
export function useSelectIssue() {
  const [, setParams] = useSearchParams();
  return (key: string) =>
    setParams(
      (p) => {
        p.set('selectedIssue', key);
        return p;
      },
      { replace: true }
    );
}
