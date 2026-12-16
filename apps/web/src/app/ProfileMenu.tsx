import { developerCredit, type Language, type Theme, type User } from '@myworkflow/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Moon, Pencil, Sun } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSettings, useUpdateSettings } from '../api/hooks';
import { Avatar } from '../components/Avatar';
import { useToast } from '../components/Toasts';
import { tr } from '../i18n';
import { useAppSettings } from './settings';
import styles from './AppLayout.module.css';

/** Avatar de la barra superior: abre el menú con el idioma y el tema. Los cambios se aplican al momento. */
export function ProfileMenu({ user }: { user: User | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { language, theme, apply } = useAppSettings();
  const { data: saved } = useSettings();
  const update = useUpdateSettings();
  const toast = useToast();
  const qc = useQueryClient();
  const [editingName, setEditingName] = useState(false);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');

  useEffect(() => {
    if (!open) setEditingName(false);
  }, [open]);

  const startEditName = () => {
    setFirst(saved?.firstName ?? user?.name ?? '');
    setLast(saved?.lastName ?? '');
    setEditingName(true);
  };
  const saveName = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      { firstName: first.trim(), lastName: last.trim() },
      {
        // El nombre sale en responsables, comentarios, historial…: se refresca todo.
        onSuccess: () => {
          setEditingName(false);
          void qc.invalidateQueries();
        },
        onError: (err) => toast.error(err.message),
      }
    );
  };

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

  const choose = (patch: { language?: Language; theme?: Theme }) => {
    const before = { language, theme };
    apply({ language, theme, ...patch });
    update.mutate(patch, {
      onError: () => {
        apply(saved ?? before);
        toast.error(tr('No se pudo guardar el ajuste'));
      },
    });
  };

  const languages: { value: Language; label: string; hint?: string }[] = [
    { value: 'default', label: tr('Predeterminado'), hint: tr('Español con términos en inglés') },
    { value: 'es', label: 'Español' },
    { value: 'en', label: 'English' },
  ];
  const themes: { value: Theme; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: tr('Claro'), icon: Sun },
    { value: 'dark', label: tr('Oscuro'), icon: Moon },
  ];

  return (
    <div className={styles.profile} ref={ref}>
      <button
        type="button"
        className={styles.profileButton}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={tr('Ajustes de {name}', { name: user?.name ?? '' })}
        title={tr('Ajustes de {name}', { name: user?.name ?? '' })}
      >
        <Avatar user={user} size={28} />
      </button>
      {open && (
        <div className={styles.profileMenu} role="menu">
          {user && !editingName && (
            <div className={styles.profileHead}>
              <Avatar user={user} size={32} />
              <div className="truncate spacer">
                <div style={{ fontWeight: 600 }} className="truncate">
                  {user.name}
                </div>
                {user.email && <div className="small muted truncate">{user.email}</div>}
              </div>
              <button type="button" className="btn btn-subtle btn-icon btn-sm" onClick={startEditName} title={tr('Editar nombre')} aria-label={tr('Editar nombre')}>
                <Pencil size={14} />
              </button>
            </div>
          )}
          {editingName && (
            <form className={styles.profileName} onSubmit={saveName}>
              <label className="small muted" htmlFor="profile-first">
                {tr('Nombre')}
              </label>
              <input id="profile-first" className="input input-sm" value={first} onChange={(e) => setFirst(e.target.value)} maxLength={60} autoFocus required />
              <label className="small muted" htmlFor="profile-last">
                {tr('Apellido')}
              </label>
              <input id="profile-last" className="input input-sm" value={last} onChange={(e) => setLast(e.target.value)} maxLength={60} />
              <div className={styles.profileNameActions}>
                <button type="button" className="btn btn-subtle btn-sm" onClick={() => setEditingName(false)}>
                  {tr('Cancelar')}
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={!first.trim() || update.isPending}>
                  {tr('Guardar')}
                </button>
              </div>
            </form>
          )}
          <div className={styles.profileSection}>{tr('Idioma')}</div>
          {languages.map((l) => (
            <button
              key={l.value}
              type="button"
              role="menuitemradio"
              aria-checked={language === l.value}
              className={styles.profileItem}
              onClick={() => language !== l.value && choose({ language: l.value })}
            >
              <span className={styles.profileCheck}>{language === l.value && <Check size={15} />}</span>
              <span className="spacer">
                {l.label}
                {l.hint && <span className={styles.profileHint}>{l.hint}</span>}
              </span>
            </button>
          ))}
          <div className={styles.profileSection}>{tr('Tema')}</div>
          {themes.map((t) => (
            <button
              key={t.value}
              type="button"
              role="menuitemradio"
              aria-checked={theme === t.value}
              className={styles.profileItem}
              onClick={() => theme !== t.value && choose({ theme: t.value })}
            >
              <span className={styles.profileCheck}>{theme === t.value && <Check size={15} />}</span>
              <t.icon size={15} className="muted" />
              <span className="spacer">{t.label}</span>
            </button>
          ))}
          <div className={styles.profileCredit}>{developerCredit(language)}</div>
        </div>
      )}
    </div>
  );
}
