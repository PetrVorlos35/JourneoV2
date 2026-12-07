import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import i18n from '../i18n';
import api from '../services/api';
import { useAuth } from './AuthContext';

const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  const { user } = useAuth();
  const [theme, setThemeState] = useState(() => {
    return localStorage.getItem('journeo_theme') || 'light';
  });
  // Public pages (landing, auth, legal) force light mode while mounted via
  // useForceLightTheme; a counter so nested/overlapping locks compose.
  const [lightLocks, setLightLocks] = useState(0);

  // Apply theme to DOM
  useEffect(() => {
    const root = document.documentElement;
    const resolvedDark =
      lightLocks === 0 &&
      (theme === 'dark' ||
        (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches));

    root.classList.toggle('dark', resolvedDark);
    localStorage.setItem('journeo_theme', theme);
  }, [theme, lightLocks]);

  // Listen for system preference changes when in 'system' mode
  useEffect(() => {
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e) => {
      document.documentElement.classList.toggle('dark', lightLocks === 0 && e.matches);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme, lightLocks]);

  const lockLightTheme = useCallback(() => setLightLocks((n) => n + 1), []);
  const unlockLightTheme = useCallback(() => setLightLocks((n) => Math.max(0, n - 1)), []);

  // Sync theme with backend (fire-and-forget)
  const setTheme = useCallback((newTheme) => {
    setThemeState(newTheme);
    // Try to persist to backend, but don't block on it
    const token = localStorage.getItem('journeo_token');
    if (token) {
      api.settings.update({ theme: newTheme }).catch(() => {
        // Silently fail – localStorage is the fallback
      });
    }
  }, []);

  // Load theme from backend whenever a user signs in — not only on mount,
  // otherwise logging in mid-session (e.g. from an email link) keeps the
  // default theme until the next full reload.
  useEffect(() => {
    if (user?.id) {
      api.settings.get()
        .then(data => {
          if (data?.settings?.theme) {
            setThemeState(data.settings.theme);
          }
          // Jazyk je nastavení účtu: po přihlášení platí ten uložený, ne
          // jazyk prohlížeče (detektor i18n ho pak drží v localStorage).
          const language = data?.settings?.language;
          if ((language === 'cs' || language === 'en') && i18n.resolvedLanguage !== language) {
            i18n.changeLanguage(language);
          }
        })
        .catch(() => {
          // Silently fail – use localStorage value
        });
    }
  }, [user?.id]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, lockLightTheme, unlockLightTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
