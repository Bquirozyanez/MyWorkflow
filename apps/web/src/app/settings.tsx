import type { Language, Theme } from '@myworkflow/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSettings } from '../api/hooks';
import { getLanguage, setLanguage } from '../i18n';
import { applyTheme, storedTheme } from './theme';

interface AppSettings {
  language: Language;
  theme: Theme;
  /** Aplica en la interfaz (sin guardar). Cambiar el idioma vuelve a montar la app. */
  apply: (s: { language: Language; theme: Theme }) => void;
}

const Ctx = createContext<AppSettings | null>(null);
export const useAppSettings = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAppSettings fuera de SettingsProvider');
  return c;
};

/**
 * Idioma y tema de la interfaz. Arranca con lo recordado en el navegador y se corrige con lo
 * guardado en la BD en cuanto llega. Los hijos llevan `key={language}`: al cambiar de idioma se
 * vuelve a montar todo y cada `tr()` se pinta de nuevo (la caché de datos se conserva).
 */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [language, setLang] = useState<Language>(getLanguage);
  const [theme, setTheme] = useState<Theme>(storedTheme);
  const { data } = useSettings();

  const apply = useCallback((s: { language: Language; theme: Theme }) => {
    setLanguage(s.language);
    applyTheme(s.theme);
    setLang(s.language);
    setTheme(s.theme);
  }, []);

  useEffect(() => {
    if (data) apply(data);
  }, [data, apply]);

  const value = useMemo(() => ({ language, theme, apply }), [language, theme, apply]);
  return (
    <Ctx.Provider value={value}>
      <KeyedChildren key={language}>{children}</KeyedChildren>
    </Ctx.Provider>
  );
}

const KeyedChildren = ({ children }: { children: ReactNode }) => <>{children}</>;
