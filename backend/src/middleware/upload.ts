import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { Request, Response, NextFunction, RequestHandler } from 'express';

export const UPLOADS_DIR = path.join(__dirname, '../../uploads');

const MAX_SIZE_MB = 10;
const MAX_DIMENSION = 1600; // px, lado mayor
const ALLOWED_MIME = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];

// Los archivos se reciben en memoria y solo se escriben en disco después de
// comprobar con sharp que de verdad son imágenes. Así no se puede colar un
// HTML/SVG con extensión o tipo MIME falsos.
const multerUpload = multer({
    storage: multer.memoryStorage(),
    fileFilter: (_req, file, cb) => {
        if (ALLOWED_MIME.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new UploadError('Formato no válido. Solo se permiten JPG, PNG, GIF y WebP.'));
        }
    },
    limits: { fileSize: MAX_SIZE_MB * 1024 * 1024 }
});

export class UploadError extends Error {
    status = 400;
}

/** Guarda la imagen verificada y devuelve el nombre de archivo final. */
const saveImage = async (buffer: Buffer): Promise<string> => {
    let meta: sharp.Metadata;
    try {
        meta = await sharp(buffer).metadata();
    } catch {
        throw new UploadError('El archivo no es una imagen válida.');
    }

    if (!meta.format || !['jpeg', 'png', 'gif', 'webp'].includes(meta.format)) {
        throw new UploadError('El archivo no es una imagen válida.');
    }

    // GIF animados: se guardan tal cual (ya verificados) para no perder la animación
    if (meta.format === 'gif' && (meta.pages || 1) > 1) {
        const name = `${uuidv4()}.gif`;
        await fs.writeFile(path.join(UPLOADS_DIR, name), buffer);
        return name;
    }

    // Resto: se gira según EXIF, se reduce a 1600 px, se quitan los metadatos
    // (incluida la ubicación GPS de las fotos del móvil) y se recomprime a WebP.
    const name = `${uuidv4()}.webp`;
    await sharp(buffer)
        .rotate()
        .resize(MAX_DIMENSION, MAX_DIMENSION, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(path.join(UPLOADS_DIR, name));
    return name;
};

const processUploads: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
    try {
        const files: Express.Multer.File[] = req.file
            ? [req.file]
            : Array.isArray(req.files) ? req.files : [];

        for (const file of files) {
            file.filename = await saveImage(file.buffer);
            file.path = path.join(UPLOADS_DIR, file.filename);
            (file as any).buffer = undefined;
        }
        next();
    } catch (error) {
        next(error);
    }
};

/** Borra un archivo subido a partir de su URL (/uploads/xxx). Nunca falla. */
export const deleteUploadedFile = async (url?: string | null): Promise<void> => {
    if (!url || !url.startsWith('/uploads/')) return;
    const name = path.basename(url);
    try {
        await fs.unlink(path.join(UPLOADS_DIR, name));
    } catch {
        // ya no existe: no pasa nada
    }
};

// Genérico (un archivo en el campo "image")
export const upload = {
    single: (field: string): RequestHandler[] => [multerUpload.single(field), processUploads]
};

export const uploadAvatar = upload.single('avatar');
export const uploadPostImage = upload.single('image');
export const uploadPhotos: RequestHandler[] = [multerUpload.array('photos', 10), processUploads];
