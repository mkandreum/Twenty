import { Response } from 'express';
import { prisma, io } from '../index';
import { AuthRequest } from '../middleware/auth';
import { areFriends, canViewUserContent } from '../middleware/privacy';
import { deleteUploadedFile } from '../middleware/upload';
import { cleanText, toId } from '../utils';

/** Lee la lista de etiquetas sin reventar si viene mal formada. */
const parseTagIds = (raw: unknown): number[] => {
    if (!raw) return [];
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!Array.isArray(parsed)) return [];
        return Array.from(new Set(parsed.map(toId).filter((id): id is number => !!id))).slice(0, 30);
    } catch {
        return [];
    }
};

// Upload a photo to gallery
export const uploadPhoto = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = req.userId!;

        if (!req.file) {
            res.status(400).json({ error: 'No image uploaded' });
            return;
        }

        const photoUrl = `/uploads/${req.file.filename}`;
        const caption = cleanText(req.body.caption, 500) || null;
        const initialComment = cleanText(req.body.initialComment, 2000);
        const tagIds = parseTagIds(req.body.tags);

        const photo = await prisma.photo.create({
            data: {
                userId,
                url: photoUrl,
                caption
            },
            include: {
                user: { select: { name: true } }
            }
        });

        // Etiquetas: solo a tus amigos (o a ti mismo)
        for (const taggedUid of tagIds) {
            if (taggedUid !== userId && !(await areFriends(userId, taggedUid))) continue;

            await prisma.photoTag.create({
                data: { photoId: photo.id, userId: taggedUid }
            });

            if (taggedUid === userId) continue;
            const notification = await prisma.notification.create({
                data: {
                    userId: taggedUid,
                    type: 'tag_photo',
                    content: `${photo.user.name} te ha etiquetado en una foto`,
                    relatedId: photo.id,
                    relatedUserId: userId
                }
            });
            io.to(`user_${taggedUid}`).emit('notification', notification);
        }

        // Add initial comment if provided
        if (initialComment) {
            await prisma.comment.create({
                data: {
                    photoId: photo.id,
                    userId,
                    content: initialComment
                }
            });
        }

        // --- NEW: Create a POST for this photo so it appears in the feed ---
        await prisma.post.create({
            data: {
                userId,
                content: caption || 'compartió una foto',
                type: 'photo',
                image: photoUrl // Use the same photo URL
            }
        });

        res.status(201).json({ photo });
    } catch (error: any) {
        console.error('Upload photo error:', error);
        res.status(500).json({
            error: 'Failed to upload photo',
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
};

// Get user photos
export const getUserPhotos = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = toId(req.params.userId);
        if (!userId) { res.status(400).json({ error: 'Invalid user id' }); return; }

        const photos = await prisma.photo.findMany({
            where: { userId },
            include: {
                photoTags: {
                    include: {
                        user: {
                            select: { id: true, name: true }
                        }
                    }
                },
                _count: {
                    select: {
                        likes: true
                    }
                },
                likes: {
                    where: { userId: (req as any).userId },
                    select: { id: true }
                }
            },
            orderBy: { createdAt: 'desc' }
        });

        res.json({
            photos: photos.map(p => ({
                ...p,
                likedByMe: p.likes.length > 0
            }))
        });
    } catch (error) {
        console.error('Get user photos error:', error);
        res.status(500).json({ error: 'Failed to get photos' });
    }
};

// Add tag to photo
export const tagPhoto = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const photoId = toId(req.params.id);
        const taggedUserId = toId(req.body.userId);
        const x = typeof req.body.x === 'number' ? req.body.x : null;
        const y = typeof req.body.y === 'number' ? req.body.y : null;

        if (!photoId || !taggedUserId) {
            res.status(400).json({ error: 'Invalid photo or user id' });
            return;
        }

        // Check if current user has permission to tag this photo
        const photo = await prisma.photo.findUnique({
            where: { id: photoId },
            select: { userId: true }
        });

        if (!photo) {
            res.status(404).json({ error: 'Photo not found' });
            return;
        }

        // Only owner or owner's friend can tag
        if (photo.userId !== req.userId) {
            const friendship = await prisma.friendship.findFirst({
                where: {
                    OR: [
                        { userId: req.userId!, friendId: photo.userId, status: 'accepted' },
                        { userId: photo.userId, friendId: req.userId!, status: 'accepted' }
                    ]
                }
            });

            if (!friendship) {
                res.status(403).json({ error: 'Only the owner or their friends can tag this photo' });
                return;
            }
        }

        // Solo se puede etiquetar a amigos de quien etiqueta (o a uno mismo)
        if (taggedUserId !== req.userId && !(await areFriends(req.userId!, taggedUserId))) {
            res.status(403).json({ error: 'Solo puedes etiquetar a tus amigos' });
            return;
        }

        const existingTag = await prisma.photoTag.findUnique({
            where: { photoId_userId: { photoId, userId: taggedUserId } }
        });
        if (existingTag) {
            res.status(409).json({ error: 'Ya está etiquetado en esta foto' });
            return;
        }

        const tag = await prisma.photoTag.create({
            data: {
                photoId,
                userId: taggedUserId,
                x,
                y
            },
            include: {
                user: { select: { name: true } }
            }
        });

        // Get current user name for notification
        const currentUser = await prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true } });
        const senderName = currentUser?.name || 'Un amigo';

        if (taggedUserId === req.userId) {
            res.status(201).json({ tag });
            return;
        }

        // Notify tagged user
        const notification = await prisma.notification.create({
            data: {
                userId: taggedUserId,
                type: 'tag_photo',
                content: `${senderName} te ha etiquetado en una foto`,
                relatedId: photoId,
                relatedUserId: req.userId!
            }
        });
        // Emit real-time notification
        io.to(`user_${taggedUserId}`).emit('notification', notification);

        res.status(201).json({ tag });
    } catch (error) {
        console.error('Tag photo error:', error);
        res.status(500).json({ error: 'Failed to tag photo' });
    }
};

// Delete photo from gallery
export const deletePhoto = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const photoId = toId(req.params.id);
        if (!photoId) { res.status(400).json({ error: 'Invalid photo id' }); return; }

        const photo = await prisma.photo.findUnique({
            where: { id: photoId }
        });

        if (!photo) {
            res.status(404).json({ error: 'Photo not found' });
            return;
        }

        if (photo.userId !== req.userId) {
            res.status(403).json({ error: 'You can only delete your own photos' });
            return;
        }

        await prisma.photo.delete({
            where: { id: photoId }
        });

        // El post del muro creado con esta foto también desaparece
        await prisma.post.deleteMany({
            where: { userId: photo.userId, image: photo.url }
        });

        const stillUsed = await prisma.photo.count({ where: { url: photo.url } })
            + await prisma.post.count({ where: { image: photo.url } })
            + await prisma.user.count({ where: { avatar: photo.url } });
        if (!stillUsed) await deleteUploadedFile(photo.url);

        res.json({ message: 'Photo deleted successfully' });
    } catch (error) {
        console.error('Delete photo error:', error);
        res.status(500).json({ error: 'Failed to delete photo' });
    }
};

// Get a single photo (con privacidad); devuelve también el id del dueño
export const getPhoto = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const photoId = toId(req.params.id);
        if (!photoId) { res.status(400).json({ error: 'Invalid photo id' }); return; }

        const photo = await prisma.photo.findUnique({
            where: { id: photoId },
            include: {
                photoTags: { include: { user: { select: { id: true, name: true } } } },
                _count: { select: { likes: true } },
                likes: { where: { userId: req.userId! }, select: { id: true } }
            }
        });

        if (!photo) {
            res.status(404).json({ error: 'Photo not found' });
            return;
        }

        const access = await canViewUserContent(req.userId, photo.userId);
        if (!access.ok) {
            res.status(access.status).json({ error: access.error });
            return;
        }

        res.json({ photo: { ...photo, likedByMe: photo.likes.length > 0 } });
    } catch (error) {
        console.error('Get photo error:', error);
        res.status(500).json({ error: 'Failed to get photo' });
    }
};
