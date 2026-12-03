import { Response } from 'express';
import { prisma, io } from '../index';
import { AuthRequest } from '../middleware/auth';
import { canViewUserContent } from '../middleware/privacy';
import { NOTIFICATION_DEDUPE_MS, toId } from '../utils';

type LikeTarget = 'post' | 'photo' | 'comment';

const findTarget = async (type: LikeTarget, id: number) => {
    if (type === 'post') {
        const p = await prisma.post.findUnique({ where: { id }, select: { userId: true } });
        return p && { ownerId: p.userId, relatedId: id };
    }
    if (type === 'photo') {
        const p = await prisma.photo.findUnique({ where: { id }, select: { userId: true } });
        return p && { ownerId: p.userId, relatedId: id };
    }
    const c = await prisma.comment.findUnique({
        where: { id },
        select: {
            userId: true,
            postId: true,
            photoId: true,
            post: { select: { userId: true } },
            photo: { select: { userId: true } }
        }
    });
    return c && {
        ownerId: c.userId,
        // La privacidad la decide el dueño del post/foto donde está el comentario
        contentOwnerId: c.post?.userId ?? c.photo?.userId ?? c.userId,
        relatedId: c.postId || c.photoId || id
    };
};

const LABEL: Record<LikeTarget, string> = {
    post: 'tu publicación',
    photo: 'tu foto',
    comment: 'tu comentario'
};

const toggleLike = async (req: AuthRequest, res: Response, type: LikeTarget) => {
    const userId = req.userId!;
    const id = toId(req.params.id);
    if (!id) {
        res.status(400).json({ error: 'Invalid id' });
        return;
    }

    const target = await findTarget(type, id);
    if (!target) {
        res.status(404).json({ error: 'Not found' });
        return;
    }

    const access = await canViewUserContent(userId, (target as any).contentOwnerId ?? target.ownerId);
    if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
    }

    const key = type === 'post' ? { postId: id } : type === 'photo' ? { photoId: id } : { commentId: id };
    const existingLike = await prisma.like.findFirst({ where: { userId, ...key } });

    if (existingLike) {
        await prisma.like.delete({ where: { id: existingLike.id } });
        res.json({ liked: false });
        return;
    }

    await prisma.like.create({ data: { userId, ...key } });
    res.status(201).json({ liked: true });

    if (target.ownerId === userId) return;

    // No repetir la notificación si ya se dio "me mola" hace poco (dar/quitar/dar)
    const content = `le mola ${LABEL[type]}`;
    const recent = await prisma.notification.findFirst({
        where: {
            userId: target.ownerId,
            type: 'like',
            relatedId: target.relatedId,
            relatedUserId: userId,
            content: { endsWith: content },
            createdAt: { gte: new Date(Date.now() - NOTIFICATION_DEDUPE_MS) }
        },
        select: { id: true }
    });
    if (recent) return;

    const currentUser = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    const notification = await prisma.notification.create({
        data: {
            userId: target.ownerId,
            type: 'like',
            content: `${currentUser?.name} ${content}`,
            relatedId: target.relatedId,
            relatedUserId: userId
        }
    });
    io.to(`user_${target.ownerId}`).emit('notification', notification);
};

const handler = (type: LikeTarget) => async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        await toggleLike(req, res, type);
    } catch (error) {
        console.error(`Toggle ${type} like error:`, error);
        if (!res.headersSent) res.status(500).json({ error: 'Failed to toggle like' });
    }
};

export const togglePostLike = handler('post');
export const togglePhotoLike = handler('photo');
export const toggleCommentLike = handler('comment');
