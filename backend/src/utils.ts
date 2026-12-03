/** Convierte un parámetro a entero positivo, o null si no es válido. */
export const toId = (value: unknown): number | null => {
    const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
    return Number.isInteger(n) && n > 0 ? n : null;
};

/** Paginación con límites razonables. */
export const pagination = (query: any, defaultLimit = 20, maxLimit = 50) => {
    const page = Math.max(1, parseInt(query.page as string) || 1);
    const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit as string) || defaultLimit));
    return { page, limit, skip: (page - 1) * limit };
};

/** Quita etiquetas HTML y recorta. */
export const cleanText = (value: unknown, maxLength: number): string =>
    (typeof value === 'string' ? value : '').replace(/<[^>]*>?/gm, '').trim().slice(0, maxLength);

/** Solo enlaces http(s) de YouTube; cualquier otra cosa se descarta. */
export const cleanYoutubeUrl = (value: unknown): string | null => {
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
        const url = new URL(value.trim());
        if (!['http:', 'https:'].includes(url.protocol)) return null;
        const host = url.hostname.replace(/^www\.|^m\./, '');
        if (!['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) return null;
        return url.toString();
    } catch {
        return null;
    }
};

/** Evita notificaciones repetidas (p. ej. dar y quitar "me mola" varias veces). */
export const NOTIFICATION_DEDUPE_MS = 24 * 60 * 60 * 1000;
