import { ISSUE_KEY_REGEX, type Issue } from '@myworkflow/shared';
import { Plus, Search, Workflow } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useMatch, useNavigate } from 'react-router';
import { api, qs } from '../api/client';
import { useMe } from '../api/hooks';
import { Avatar } from '../components/Avatar';
import { IssueTypeIcon } from '../components/icons';
import { ToastProvider } from '../components/Toasts';
import { t } from '../i18n/es';
import { CreateIssueProvider, useOpenCreateIssue } from './CreateIssueContext';
import styles from './AppLayout.module.css';

export function AppLayout() {
  // Los avisos van dentro del router: pueden contener <Link>.
  return (
    <ToastProvider>
      <CreateIssueProvider>
        <div className={styles.shell}>
          <TopNav />
          <main className={styles.main}>
            <Outlet />
          </main>
        </div>
      </CreateIssueProvider>
    </ToastProvider>
  );
}

function TopNav() {
  const openCreate = useOpenCreateIssue();
  const projectMatch = useMatch('/projects/:projectKey/*');
  const { data: me } = useMe();
  const links = [
    { to: '/your-work', label: t.nav.yourWork },
    { to: '/projects', label: t.nav.projects },
    { to: '/filters', label: t.nav.filters },
    { to: '/dashboards', label: t.nav.dashboards },
    { to: '/whiteboards', label: t.nav.whiteboards },
  ];
  return (
    <header className={styles.topnav}>
      <NavLink to="/your-work" className={styles.logo}>
        <span className={styles.logoMark}>
          <Workflow size={16} strokeWidth={2.4} />
        </span>
        {t.appName}
      </NavLink>
      <nav className={styles.links}>
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}>
            {l.label}
          </NavLink>
        ))}
      </nav>
      <button className="btn btn-primary" onClick={() => openCreate({ projectKey: projectMatch?.params.projectKey })}>
        <Plus size={16} /> {t.nav.create}
      </button>
      <div className="spacer" />
      <SearchBox />
      <Avatar user={me ?? null} size={28} />
    </header>
  );
}

/** Búsqueda rápida: escribe una clave (DEMO-5) o texto; Enter abre el primer resultado. */
function SearchBox() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Issue[]>([]);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResults([]);
      return;
    }
    const h = setTimeout(() => {
      api.get<Issue[]>(`/issues${qs({ q: term, limit: 8 })}`).then(setResults, () => setResults([]));
    }, 180);
    return () => clearTimeout(h);
  }, [q]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const go = (key: string) => {
    navigate(`/browse/${key}`);
    setQ('');
    setOpen(false);
  };

  return (
    <div className={styles.search} ref={ref}>
      <Search size={15} className={styles.searchIcon} />
      <input
        className={`input input-sm ${styles.searchInput}`}
        placeholder={t.common.search}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const term = q.trim().toUpperCase();
            if (ISSUE_KEY_REGEX.test(term)) go(term);
            else if (results[0]) go(results[0].key);
          } else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && q.trim() && (
        <div className={styles.results}>
          {results.length === 0 && <div className={styles.noResults}>Sin resultados</div>}
          {results.map((r) => (
            <button key={r.id} className={styles.result} onClick={() => go(r.key)}>
              <IssueTypeIcon type={r.type} />
              <span className="issue-key">{r.key}</span>
              <span className="truncate">{r.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
