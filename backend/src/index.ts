import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { createServer } from 'http';
import { Server } from 'socket.io';

// Import routes
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/user.routes';
import postRoutes from './routes/post.routes';
import commentRoutes from './routes/comment.routes';
import friendshipRoutes from './routes/friendship.routes';
import messageRoutes from './routes/message.routes';
import notificationRoutes from './routes/notification.routes';
import extraRoutes from './routes/extra.routes';
import pageRoutes from './routes/page.routes';
import invitationRoutes from './routes/invitation.routes';
import { initSocketHandlers } from './socket';
import { UploadError } from './middleware/upload';
import multer from 'multer';

dotenv.config();

// --- Comprobación de secretos ---
// Nunca arrancar en producción con la clave de los tokens vacía o de ejemplo:
// con una clave conocida cualquiera podría fabricarse un token de otro usuario.
const WEAK_SECRETS = ['', 'supersecretkey', 'tu_secreto_super_seguro', 'secret', 'changeme'];
if (WEAK_SECRETS.includes(process.env.JWT_SECRET || '')) {
    if (process.env.NODE_ENV === 'production') {
        console.error('❌ JWT_SECRET no está definido o es una clave de ejemplo. Defínelo con un valor largo y aleatorio (p. ej. `openssl rand -hex 32`).');
        process.exit(1);
    }
    console.warn('⚠️ JWT_SECRET débil: solo aceptable en desarrollo.');
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret';
}

export const prisma = new PrismaClient();

const app: Express = express();
app.set('trust proxy', 1);
const httpServer = createServer(app);
const io = new Server(httpServer, {
    cors: {
        origin: process.env.FRONTEND_URL || 'http://localhost:5173',
        credentials: true
    }
});
const PORT = process.env.PORT || 5000;

// Middleware
const corsOptions = {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
    optionsSuccessStatus: 200
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Security Headers
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "https://ui-avatars.com", "*"], // Allow all images for now to fix user issues
            connectSrc: ["'self'", (process.env.FRONTEND_URL || 'http://localhost:5173'), "ws:", "wss:"],
            fontSrc: ["'self'", "https:", "data:"],
            objectSrc: ["'none'"],
            mediaSrc: ["'self'"],
            frameSrc: ["'self'", "https://www.youtube.com", "https://www.youtube-nocookie.com"],
        },
    },
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Healthcheck (para Docker/Coolify)
app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
});

// Global Rate Limiting
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 500, // Increased from 100 to allow more headroom
    message: { error: 'Demasiadas peticiones, por favor inténtalo más tarde.' }
});
app.use('/api', globalLimiter);

// Stricter Rate Limiting for Auth
const authLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 100, // Increased from 10 to prevent login loop lockouts
    message: { error: 'Demasiados intentos de acceso, por favor inténtalo en una hora.' }
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// Recuperar contraseña: límite bajo para que no se pueda usar para enviar spam
const passwordResetLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    message: { error: 'Demasiadas solicitudes, inténtalo en una hora.' }
});
app.use('/api/auth/forgot-password', passwordResetLimiter);
app.use('/api/auth/reset-password', passwordResetLimiter);

// Basic Request Logging
app.use((req: Request, _res: Response, next: NextFunction) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
});

// Serve static files (uploads)
// Solo se sirven imágenes, y con una CSP que impide ejecutar nada aunque
// alguien hubiera conseguido subir otra cosa en el pasado.
const IMAGE_EXT = /\.(jpe?g|png|gif|webp)$/i;
app.use('/uploads', (req: Request, res: Response, next: NextFunction) => {
    if (!IMAGE_EXT.test(req.path)) {
        res.status(404).end();
        return;
    }
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
}, express.static(path.join(__dirname, '../uploads'), { maxAge: '30d', immutable: true }),
    // Si el archivo no existe: 404 (antes caía en la SPA y devolvía index.html)
    (_req: Request, res: Response) => { res.status(404).end(); });

// Serve frontend static files
app.use(express.static(path.join(__dirname, '../public'), {
    setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            // Los archivos de /assets llevan hash en el nombre: se pueden cachear para siempre
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
}));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/friendships', friendshipRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/pages', pageRoutes);
app.use('/api/invitations', invitationRoutes);

app.use('/api', extraRoutes);

// Error handling middleware
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    // Errores de subida de archivos: mensaje claro en vez de un 500 genérico
    if (err instanceof UploadError) {
        res.status(400).json({ error: err.message });
        return;
    }
    if (err instanceof multer.MulterError) {
        const message = err.code === 'LIMIT_FILE_SIZE'
            ? 'La imagen es demasiado grande (máximo 10 MB).'
            : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
                ? 'Demasiados archivos o campo no válido.'
                : 'No se pudo subir el archivo.';
        res.status(400).json({ error: message });
        return;
    }
    if ((err as any).type === 'entity.too.large') {
        res.status(413).json({ error: 'Petición demasiado grande' });
        return;
    }
    console.error('Error:', err);
    res.status(500).json({
        error: 'Internal Server Error',
        message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
    });
});

// Handle SPA routing: return index.html for any unknown non-API route
app.get('*', (req: Request, res: Response) => {
    // If it's an API call that wasn't handled, return 404 JSON
    if (req.path.startsWith('/api')) {
        res.status(404).json({ error: 'Not Found', message: 'API Route not found' });
        return;
    }
    const indexPath = path.join(__dirname, '../public/index.html');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexPath);
});

// Start server
async function startServer() {
    try {
        await prisma.$connect();
        console.log('✅ Connected to database');

        httpServer.listen(PORT, () => {
            console.log(`🚀 Server running on http://localhost:${PORT}`);
            console.log(`📁 Uploads directory: ${path.join(__dirname, '../uploads')}`);
        });
    } catch (error) {
        console.error('❌ Failed to start server:', error);
        process.exit(1);
    }
}

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n⏹️  Shutting down gracefully...');
    await prisma.$disconnect();
    process.exit(0);
});

process.on('SIGTERM', async () => {
    console.log('\n⏹️  Shutting down gracefully...');
    await prisma.$disconnect();
    process.exit(0);
});

// Initialize Socket.io handlers
initSocketHandlers(io);

startServer();

export { app, io };
export default httpServer;
