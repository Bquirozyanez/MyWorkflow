import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Dropdown.module.css';

export interface DropdownItem {
  key: string | number;
  label: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  title?: string;
}

interface Props {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items: DropdownItem[];
  align?: 'left' | 'right';
  header?: ReactNode;
  /** No cerrar al elegir (selección múltiple). */
  keepOpen?: boolean;
}

/** Menú desplegable simple; se cierra al hacer clic fuera o pulsar Escape. */
export function Dropdown({ trigger, items, align = 'left', header, keepOpen }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className={styles.wrap} ref={ref}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div className={`${styles.menu} ${align === 'right' ? styles.right : ''}`} role="menu">
          {header && <div className={styles.header}>{header}</div>}
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              className={`${styles.item} ${it.danger ? styles.danger : ''}`}
              disabled={it.disabled}
              title={it.title}
              onClick={() => {
                if (!keepOpen) setOpen(false);
                it.onSelect();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
