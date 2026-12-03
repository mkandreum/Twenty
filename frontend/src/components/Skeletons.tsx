import React from 'react';

/** Bloques grises con la forma de las tarjetas, al estilo 2010 (en vez de "Cargando..."). */
const bar = 'bg-[var(--border-color)] rounded-[2px] skeleton-pulse';

export const FeedSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="flex flex-col gap-4 p-1" aria-busy="true" aria-label="Cargando novedades">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="flex gap-2">
        <div className={`w-[50px] h-[50px] shrink-0 ${bar}`} />
        <div className="flex-1 flex flex-col gap-2 pt-1">
          <div className={`h-3 w-1/3 ${bar}`} />
          <div className={`h-3 w-5/6 ${bar}`} />
          <div className={`h-2.5 w-1/4 ${bar}`} />
          {i === 0 && <div className={`h-[180px] w-[70%] mt-1 ${bar}`} />}
        </div>
      </div>
    ))}
  </div>
);

export const GallerySkeleton: React.FC = () => (
  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-4 p-3" aria-busy="true" aria-label="Cargando galería">
    {Array.from({ length: 10 }).map((_, i) => (
      <div key={i} className="p-1 border border-[var(--border-color)] bg-[var(--card-bg)]">
        <div className={`w-full aspect-square ${bar}`} />
      </div>
    ))}
  </div>
);

export const ProfileSkeleton: React.FC = () => (
  <div className="flex flex-col md:flex-row gap-4 p-3" aria-busy="true" aria-label="Cargando perfil">
    <div className="w-full md:w-[200px] flex flex-col gap-2">
      <div className={`w-full aspect-square ${bar}`} />
      <div className={`h-3 w-2/3 ${bar}`} />
      <div className={`h-3 w-1/2 ${bar}`} />
    </div>
    <div className="flex-1"><FeedSkeleton /></div>
  </div>
);
