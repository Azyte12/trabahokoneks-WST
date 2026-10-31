import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { api } from '../lib/api';
import { defaultPalette, normalizePalette, type Palette } from '../lib/theme';

const ThemeContext = createContext<Palette>(defaultPalette);

export function ThemeProvider({ children }: PropsWithChildren) {
  const [colors, setColors] = useState(defaultPalette);
  useEffect(() => {
    let version = 0;
    const controller = new AbortController();
    const load = async () => {
      const current = ++version;
      try {
        const response = await api.publicRequest<{ palette: unknown }>('/api/appearance', controller.signal);
        if (!controller.signal.aborted && current === version) setColors(normalizePalette(response.palette));
      } catch { /* Keep the last readable theme when a connection is unavailable. */ }
    };
    void load();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void load(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void load(); }, 60000);
    return () => { controller.abort(); subscription.remove(); clearInterval(timer); };
  }, []);
  return <ThemeContext.Provider value={colors}>{children}</ThemeContext.Provider>;
}

export const useColors = () => useContext(ThemeContext);
