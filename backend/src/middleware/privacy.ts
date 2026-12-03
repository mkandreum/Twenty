import { Response, NextFunction } from 'express';
import { prisma } from '../index';
import { AuthRequest } from './auth';

export const areFriends = async (a: number, b: number): Promise<boolean> => {
    const friendship = await prisma.friendship.findFirst({
        where: {
            status: 'accepted',
            OR: [
                { userId: a, friendId: b },
                { userId: b, friendId: a }
            ]
        },
        select: { id: true }
    });
    return !!friendship;
};

export type AccessResult = { ok: true } | { ok: false; status: number; error: string };

/**
 * ¿Puede `viewerId` ver el contenido de `ownerId`?
 * Respeta la privacidad del perfil: public / friends / private.
 */
export const canViewUserContent = async (viewerId: number | undefined, ownerId: number): Promise<AccessResult> => {
    if (viewerId === ownerId) return { ok: true };

    const owner = await prisma.user.findUnique({
        where: { id: ownerId },
        select: { privacy: true }
    });

    if (!owner) return { ok: false, status: 404, error: 'User not found' };

    const privacy = owner.privacy || 'public';
    if (privacy === 'public') return { ok: true };
    if (privacy === 'private') return { ok: false, status: 403, error: 'This profile is private' };

    if (!viewerId) return { ok: false, status: 401, error: 'Authentication required' };
    if (await areFriends(viewerId, ownerId)) return { ok: true };
    return { ok: false, status: 403, error: 'You must be friends to view this content' };
};

/** Middleware para rutas con :userId o :id de usuario. */
export const checkPrivacy = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const idParam = req.params.userId || req.params.id;
        const targetUserId = idParam ? parseInt(idParam as string) : NaN;

        if (!targetUserId) {
            return next();
        }

        const access = await canViewUserContent(req.userId, targetUserId);
        if (!access.ok) {
            res.status(access.status).json({ error: access.error });
            return;
        }
        next();
    } catch (error) {
        console.error('Privacy middleware error:', error);
        res.status(500).json({ error: 'Internal server error checking privacy' });
    }
};
