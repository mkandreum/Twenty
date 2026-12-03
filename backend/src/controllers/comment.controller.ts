import { Response } from 'express';
import { prisma, io } from '../index';
import { AuthRequest } from '../middleware/auth';
import { canViewUserContent } from '../middleware/privacy';
import { cleanText, toId } from '../utils';

type Target = { type: 'post' | 'photo'; id: number; ownerId: number };

/** Busca el post/foto y comprueba que el usuario puede verlo. */
const resolveTarget = async (
    req: AuthRequest,
    res: Response,
    type: 'post' | 'photo',
    rawId: unknown
): Promise<Target | null> => {
    const id = toId(rawId);
    if (!id) {
        res.status(400).json({ error: 'Target ID is required' });
        return null;
    }

    const owner = type === 'post'
        ? await prisma.post.findUnique({ where: { id }, select: { userId: true } })
        : await prisma.photo.findUnique({ where: { id }, select: { userId: true } });

    if (!owner) {
        res.status(404).json({ error: type === 'post' ? 'Post not found' : 'Photo not found' });
        return null;
    }

    const access = await canViewUserContent(req.userId, owner.userId);
    if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return null;
    }

    return { type, id, ownerId: owner.userId };
};

const listComments = async (req: AuthRequest, res: Response, type: 'post' | 'photo', rawId: unknown) => {
    const target = await resolveTarget(req, res, type, rawId);
    if (!target) return;

    const userId = req.userId!;
    const comments = await prisma.comment.findMany({
        where: type === 'post' ? { postId: target.id } : { photoId: target.id },
        include: {
            user: { select: { id: true, name: true, avatar: true } },
            _count: { select: { likes: true } },
            likes: { where: { userId }, select: { id: true } }
        },
        orderBy: { createdAt: 'asc' }
    });

    res.json({
        comments: comments.map(c => ({
            ...c,
            likeCount: c._count.likes,
            isLiked: c.likes.length > 0
        }))
    });
};

// Get comments for a post
export const getPostComments = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        await listComments(req, res, 'post', req.params.postId);
    } catch (error) {
        console.error('Get comments error:', error);
        res.status(500).json({ error: 'Failed to get comments' });
    }
};

// Get comments for a photo
export const getPhotoComments = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        await listComments(req, res, 'photo', req.params.photoId);
    } catch (error) {
        console.error('Get photo comments error:', error);
        res.status(500).json({ error: 'Failed to get comments' });
    }
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Amigos mencionados con @Nombre o @Nombre Apellido.
 * Antes se cogía todo el texto tras la @ ("@Ana qué tal" → "Ana qué tal")
 * y la mención casi nunca coincidía.
 */
const findMentionedFriends = async (userId: number, content: string) => {
    if (!content.includes('@')) return [];

    const friendships = await prisma.friendship.findMany({
        where: {
            status: 'accepted',
            OR: [{ userId }, { friendId: userId }]
        },
        include: {
            user: { select: { id: true, name: true, lastName: true } },
            friend: { select: { id: true, name: true, lastName: true } }
        }
    });
    const friends = friendships.map(f => (f.userId === userId ? f.friend : f.user));

    return friends.filter(friend => {
        const names = [friend.name, `${friend.name} ${friend.lastName}`.trim()].filter(Boolean);
        return names.some(n =>
            new RegExp(`@${escapeRegex(n)}(?![\\p{L}\\p{N}])`, 'iu').test(content)
        );
    });
};

// Create comment
export const createComment = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { postId, photoId } = req.params;
        const userId = req.userId!;
        const content = cleanText(req.body.content, 2000);

        if (!content) {
            res.status(400).json({ error: 'Content is required' });
            return;
        }

        const target = postId
            ? await resolveTarget(req, res, 'post', postId)
            : await resolveTarget(req, res, 'photo', photoId);
        if (!target) return;

        const comment = await prisma.comment.create({
            data: {
                userId,
                content,
                ...(target.type === 'post' ? { postId: target.id } : { photoId: target.id })
            },
            include: { user: { select: { id: true, name: true, avatar: true } } }
        });

        // Notificar al dueño del contenido
        if (target.ownerId !== userId) {
            const notification = await prisma.notification.create({
                data: {
                    userId: target.ownerId,
                    type: target.type === 'post' ? 'comment_post' : 'comment_photo',
                    content: target.type === 'post'
                        ? `${comment.user.name} ha comentado en tu publicación`
                        : `${comment.user.name} ha comentado en tu foto`,
                    relatedId: target.id,
                    relatedUserId: userId
                }
            });
            io.to(`user_${target.ownerId}`).emit('notification', notification);
        }

        // Menciones (@Nombre)
        const mentioned = await findMentionedFriends(userId, content);
        for (const friend of mentioned) {
            if (friend.id === userId || friend.id === target.ownerId) continue;
            const notification = await prisma.notification.create({
                data: {
                    userId: friend.id,
                    type: target.type === 'post' ? 'tag_post' : 'tag_photo',
                    content: `${comment.user.name} te ha mencionado en un comentario`,
                    relatedId: target.id,
                    relatedUserId: userId
                }
            });
            io.to(`user_${friend.id}`).emit('notification', notification);
        }

        res.status(201).json({
            message: 'Comment created successfully',
            comment: { ...comment, likeCount: 0, isLiked: false }
        });
    } catch (error) {
        console.error('Create comment error:', error);
        res.status(500).json({ error: 'Failed to create comment' });
    }
};

// Delete comment (el autor, o el dueño del post/foto donde está)
export const deleteComment = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const commentId = toId(req.params.id);
        if (!commentId) {
            res.status(400).json({ error: 'Invalid comment id' });
            return;
        }

        const comment = await prisma.comment.findUnique({
            where: { id: commentId },
            include: {
                post: { select: { userId: true } },
                photo: { select: { userId: true } }
            }
        });

        if (!comment) {
            res.status(404).json({ error: 'Comment not found' });
            return;
        }

        const contentOwnerId = comment.post?.userId ?? comment.photo?.userId;
        if (comment.userId !== req.userId && contentOwnerId !== req.userId) {
            res.status(403).json({ error: 'You can only delete your own comments' });
            return;
        }

        await prisma.comment.delete({
            where: { id: commentId }
        });

        res.json({ message: 'Comment deleted successfully' });
    } catch (error) {
        console.error('Delete comment error:', error);
        res.status(500).json({ error: 'Failed to delete comment' });
    }
};
