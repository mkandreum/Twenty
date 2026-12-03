import React, { useRef } from 'react';
import { useGlassButton } from './LiquidUI';
import type { GlassStyle } from './LiquidUI';

/** Botón redondo de cristal para poner encima de fotos (visor, galería). */
const GlassIconButton: React.FC<{
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  className?: string;
  tint?: string;
  glass?: GlassStyle;
  size?: number;
}> = ({ onClick, label, children, className = '', tint, glass, size = 44 }) => {
  const ref = useRef<HTMLButtonElement>(null);
  useGlassButton(ref, { tint, glass, radius: null });
  return (
    <div className={className}>
    <button
      ref={ref}
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      aria-label={label}
      title={label}
      className="flex items-center justify-center text-white rounded-full"
      style={{ width: size, height: size }}
    >
      {children}
    </button>
    </div>
  );
};

export default GlassIconButton;
