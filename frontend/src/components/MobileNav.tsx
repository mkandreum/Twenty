import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { icons, BLUE } from '../liquid';
import { useTheme } from '../contexts/ThemeContext';

/**
 * Cristal esmerilado claro (u oscuro en modo oscuro) para que la pestaña
 * activa, en el azul de Twentty, destaque sobre él.
 */
const BAR_STYLE = {
  light: {
    glass: { surface: 'rgba(255,255,255,0.72)', fallback: 'rgba(250,251,253,0.96)', rim: 'rgba(0,85,153,0.18)' },
    colors: { accent: BLUE, onAccent: '#ffffff', content: '#4a6378' },
  },
  dark: {
    glass: { surface: 'rgba(17,17,17,0.68)', fallback: 'rgba(24,24,26,0.96)', rim: 'rgba(255,255,255,0.14)' },
    colors: { accent: BLUE, onAccent: '#ffffff', content: 'rgba(241,245,249,0.82)' },
  },
};

/**
 * Barra de cristal del móvil (píldora de LiquidUI). En el ordenador no aparece:
 * allí se queda la navegación clásica de la cabecera y la barra de chat de abajo.
 */
const TABS = [
  { id: 'home', label: 'Inicio', icon: icons.home, path: '/' },
  { id: 'photos', label: 'Fotos', icon: icons.photos, path: '/profile/photos' },
  { id: 'people', label: 'Gente', icon: icons.people, path: '/people' },
  { id: 'chat', label: 'Chat', icon: icons.chat, path: null },
  { id: 'profile', label: 'Perfil', icon: icons.user, path: '/profile' },
];

export const openMobileChat = () => window.dispatchEvent(new CustomEvent('twentty:open-chat'));

const indexForPath = (pathname: string) => {
  if (pathname.startsWith('/profile/photos')) return 1;
  if (pathname.startsWith('/people')) return 2;
  if (pathname === '/profile') return 4;
  if (pathname === '/') return 0;
  return -1;
};

const MobileNav: React.FC = () => {
  const host = useRef<HTMLDivElement>(null);
  const pill = useRef<any>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { theme } = useTheme();
  const latest = useRef({ navigate, pathname: location.pathname });
  latest.current = { navigate, pathname: location.pathname };

  useEffect(() => {
    const LB = (window as any).LiquidBar;
    if (!LB || !host.current) return;
    pill.current = LB.createPill(host.current, {
      items: TABS.map((t) => ({ label: t.label, icon: t.icon })),
      selectedIndex: Math.max(0, indexForPath(latest.current.pathname)),
      maxWidth: window.innerWidth - 24,
      colors: BAR_STYLE[theme].colors,
      glass: BAR_STYLE[theme].glass,
      onSelect: (i: number) => {
        const tab = TABS[i];
        if (!tab.path) {
          openMobileChat();
          // la lente vuelve a la pestaña de la página actual
          setTimeout(() => pill.current?.setSelected(indexForPath(latest.current.pathname)), 350);
          return;
        }
        if (tab.path !== latest.current.pathname) latest.current.navigate(tab.path);
      },
    });
    return () => { pill.current?.destroy(); pill.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]); // el cristal se elige al crear la barra: se rehace al cambiar de tema

  // La ruta manda: si se navega desde otro sitio, la lente se mueve sola
  useEffect(() => {
    pill.current?.setSelected(indexForPath(location.pathname));
  }, [location.pathname]);

  return (
    <div className="md:hidden fixed left-0 right-0 z-[60] flex justify-center pointer-events-none" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
      <nav ref={host} aria-label="Navegación principal" className="twentty-pill pointer-events-auto" />
    </div>
  );
};

export default MobileNav;
