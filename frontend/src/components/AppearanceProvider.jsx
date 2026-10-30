import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import './Theme.css';

export const defaultPalette = {
  primary: '#087f76', accent: '#34d1bf', background: '#f3f6f8', surface: '#ffffff',
  text: '#1b2b31', muted: '#526e78', border: '#d6e1e5', sidebar: '#10292c',
  sidebar_text: '#d5e2e6', success: '#176a46', warning: '#8c6117', danger: '#a13845', info: '#38659a',
};
const channels = hex => hex.slice(1).match(/../g).map(value => parseInt(value, 16));
const mix = (first, second, ratio) => '#' + channels(first).map((value, index) => Math.round(value * (1 - ratio) + channels(second)[index] * ratio).toString(16).padStart(2, '0')).join('');
const luminance = hex => channels(hex).map(value => { const v = value / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
export const contrast = (first, second) => (Math.max(luminance(first), luminance(second)) + .05) / (Math.min(luminance(first), luminance(second)) + .05);
const onColor = color => contrast(color, '#ffffff') >= contrast(color, '#000000') ? '#ffffff' : '#000000';
const readable = (color, background) => {
  const target = onColor(background);
  for (let step = 0; step <= 20; step++) { const next = mix(color, target, step / 20); if (contrast(next, background) >= 4.5) return next; }
  return target;
};
export function themeVariables(palette) {
  const p = { ...defaultPalette, ...palette }, values = { ...p };
  values.on_primary = onColor(p.primary);
  values.primary_hover = mix(p.primary, values.on_primary === '#ffffff' ? '#000000' : '#ffffff', .12);
  values.primary_ink = readable(p.primary, p.surface);
  values.primary_soft = mix(p.surface, p.primary, .09);
  if (contrast(p.text, values.primary_soft) < 4.5) values.primary_soft = p.surface;
  values.primary_border = mix(p.border, p.primary, .4);
  values.surface_subtle = mix(p.surface, p.background, .6);
  values.surface_hover = mix(p.surface, p.primary, .045);
  values.sidebar_active = mix(p.sidebar, p.primary, .25);
  if (contrast(p.sidebar_text, values.sidebar_active) < 4.5) values.sidebar_active = p.sidebar;
  values.sidebar_muted = readable(mix(p.sidebar_text, p.sidebar, .2), p.sidebar);
  values.sidebar_accent = readable(p.accent, p.sidebar);
  for (const key of ['success', 'warning', 'danger', 'info']) {
    values[`${key}_soft`] = mix(p.surface, p[key], .08);
    values[`${key}_border`] = mix(p.border, p[key], .3);
    values[`${key}_ink`] = readable(p[key], values[`${key}_soft`]);
    values[`on_${key}`] = onColor(p[key]);
  }
  const variables = Object.fromEntries(Object.entries(values).map(([key, value]) => [`--theme-${key.replaceAll('_', '-')}`, value]));
  variables['--theme-primary-rgb'] = channels(p.primary).join(', ');
  variables['--theme-text-rgb'] = channels(p.text).join(', ');
  variables['--theme-sidebar-rgb'] = channels(p.sidebar).join(', ');
  return variables;
}
const valid = data => data && Number.isInteger(data.revision) && data.revision >= 0 && Object.keys(defaultPalette).every(key => /^#[0-9a-f]{6}$/i.test(data.palette?.[key] || ''));
const AppearanceContext = createContext({ palette: defaultPalette, revision: 0, apply: () => {} });
export const useAppearance = () => useContext(AppearanceContext);
export default function AppearanceProvider({ children }) {
  const [appearance, setAppearance] = useState({ palette: defaultPalette, revision: 0 });
  const revision = useRef(-1), requestVersion = useRef(0);
  const apply = useCallback(data => {
    if (!valid(data) || data.revision < revision.current) return;
    revision.current = data.revision;
    setAppearance(previous => previous.revision === data.revision && JSON.stringify(previous.palette) === JSON.stringify(data.palette) ? previous : { palette: data.palette, revision: data.revision });
    try { localStorage.setItem('hanaply-appearance', JSON.stringify(data)); } catch {}
  }, []);
  useEffect(() => {
    Object.entries(themeVariables(appearance.palette)).forEach(([key, value]) => document.documentElement.style.setProperty(key, value));
  }, [appearance.palette]);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      const version = ++requestVersion.current;
      try { const { data } = await api.get('/api/appearance', { signal: controller.signal }); if (!controller.signal.aborted && version === requestVersion.current) apply(data); } catch {}
    };
    const focus = () => { if (document.visibilityState === 'visible') refresh(); };
    const storage = event => { if (event.key === 'hanaply-appearance') { try { apply(JSON.parse(event.newValue)); } catch {} } };
    refresh();
    const interval = setInterval(focus, 30000);
    window.addEventListener('focus', focus); window.addEventListener('storage', storage);
    return () => { controller.abort(); clearInterval(interval); window.removeEventListener('focus', focus); window.removeEventListener('storage', storage); };
  }, [apply]);
  return <AppearanceContext.Provider value={{ ...appearance, apply }}>{children}</AppearanceContext.Provider>;
}
