export const defaultPalette = {
  primary: '#087f76', accent: '#34d1bf', background: '#f3f6f8', surface: '#ffffff',
  text: '#1b2b31', muted: '#526e78', border: '#d6e1e5', sidebar: '#10292c',
  sidebar_text: '#d5e2e6', success: '#176a46', warning: '#8c6117', danger: '#a13845', info: '#38659a',
};
export type Palette = typeof defaultPalette;

export function normalizePalette(value: unknown): Palette {
  const palette = { ...defaultPalette };
  if (!value || typeof value !== 'object') return palette;
  for (const key of Object.keys(palette) as (keyof Palette)[]) {
    const color = (value as Record<string, unknown>)[key];
    if (typeof color === 'string' && /^#[a-fA-F0-9]{6}$/.test(color)) palette[key] = color;
  }
  return palette;
}

export function foreground(background: string): '#ffffff' | '#10292c' {
  const channels = [1, 3, 5].map(offset => {
    const value = parseInt(background.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return luminance > 0.179 ? '#10292c' : '#ffffff';
}
