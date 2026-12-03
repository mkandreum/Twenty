/**
 * Cristal líquido para Twentty: el look de 2010 se queda (cabecera azul, verde
 * "me mola", Arial, cantos rectos) y el cristal solo va en lo que flota o se toca.
 */
import type { GlassStyle } from './components/LiquidUI';
import { icons as baseIcons } from './components/LiquidUI';

export const BLUE = '#005599';
export const GREEN = '#59B200';
export const RED = '#cc0000';

/** Cristal teñido del azul de la cabecera (isla, abanico, barra del móvil). */
export const blueGlass: GlassStyle = {
  surface: 'rgba(0,85,153,0.58)',
  fallback: 'rgba(0,85,153,0.95)',
  rim: 'rgba(255,255,255,0.38)',
};

export const lightGlass: GlassStyle = {
  surface: 'rgba(251,251,251,0.45)',
  fallback: 'rgba(245,245,247,0.95)',
  rim: 'rgba(255,255,255,0.5)',
};

export const darkGlass: GlassStyle = {
  surface: 'rgba(18,18,18,0.45)',
  fallback: 'rgba(28,28,30,0.94)',
  rim: 'rgba(232,232,232,0.18)',
};

export const themeGlass = (theme: 'light' | 'dark') => (theme === 'dark' ? darkGlass : lightGlass);

/** La isla se coloca justo debajo de la cabecera azul (60 px). */
export const initLiquid = () => {
  const ui = (window as any).LiquidUI;
  if (!ui) return;
  ui.island({ top: 68, glass: blueGlass });
};

const svg = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const icons = {
  ...baseIcons,
  camera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  status: svg('<path d="M4 5h16v11H9l-5 4z"/>'),
  avatar: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M7 20c1-3 3-4.5 5-4.5s4 1.5 5 4.5"/>'),
  invite: svg('<path d="M3 7h18v12H3z"/><path d="m3 7 9 7 9-7"/>'),
  heart: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  comment: svg('<path d="M4 5h16v11H9l-5 4z"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  home: svg('<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>'),
  photos: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/>'),
  people: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.8 2.7 2.5 3 5.2"/>'),
  chat: svg('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="M9 5l7 7-7 7"/>'),
  tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>'),
};
