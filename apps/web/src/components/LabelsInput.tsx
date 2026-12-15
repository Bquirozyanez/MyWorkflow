import { X } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { useLabels } from '../api/hooks';
import styles from './LabelsInput.module.css';
import { tr } from '../i18n';

interface Props {
  value: string[];
  onChange: (labels: string[]) => void;
  autoFocus?: boolean;
  onBlur?: () => void;
}

/** Etiquetas como chips. Enter, coma o espacio añaden; Retroceso borra la última. */
export function LabelsInput({ value, onChange, autoFocus, onBlur }: Props) {
  const [text, setText] = useState('');
  const { data: all = [] } = useLabels();
  const listId = useId();

  const add = (raw: string) => {
    const label = raw.trim().replace(/\s+/g, '-');
    if (!label) return;
    if (!value.some((v) => v.toLowerCase() === label.toLowerCase())) onChange([...value, label]);
    setText('');
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
      e.preventDefault();
      add(text);
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div className={styles.box}>
      {value.map((l) => (
        <span key={l} className="chip">
          {l}
          <button type="button" className={styles.remove} onClick={() => onChange(value.filter((x) => x !== l))} aria-label={tr('Quitar {label}', { label: l })}>
            <X size={12} />
          </button>
        </span>
      ))}
      <input
        className={styles.input}
        value={text}
        list={listId}
        placeholder={value.length ? '' : tr('Añadir etiqueta…')}
        onChange={(e) => {
          const v = e.target.value;
          // Elegir una sugerencia del datalist (no teclear) la añade directamente.
          const inputType = (e.nativeEvent as InputEvent).inputType;
          if ((inputType === undefined || inputType === 'insertReplacementText') && all.includes(v)) add(v);
          else setText(v);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          add(text);
          onBlur?.();
        }}
        autoFocus={autoFocus}
      />
      <datalist id={listId}>
        {all.filter((l) => !value.includes(l)).map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
    </div>
  );
}
