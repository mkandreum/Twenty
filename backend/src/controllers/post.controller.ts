import { Request, Response } from 'express';
import { prisma } from '../index';
import { AuthRequest } from '../middleware/auth';
import { canViewUserContent } from '../middleware/privacy';
import { deleteUploadedFile } from '../middleware/upload';
import { cleanText, cleanYoutubeUrl, pagination, toId } from '../utils';

// Get feed (posts from friends and own posts)
export const getFeed = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { page, limit, skip } = pagination(req.query);

        // Get user's friends
        const friendships = await prisma.friendship.findMany({
            where: {
                OR: [
                    { userId: req.userId!, status: 'accepted' },
                    { friendId: req.userId!, status: 'accepted' }
                ]
            }
        });

        // Extract friend IDs
        const friendIds = friendships.map(f =>
            f.userId === req.userId ? f.friendId : f.userId
        );

        // Include own posts and friends' posts
        const userIds = [req.userId!, ...friendIds];
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

        const posts = await prisma.post.findMany({
            where: {
                userId: {
                    in: userIds
                },
                OR: [
                    { type: { not: 'status' } },
                    {
                        type: 'status',
                        createdAt: { gte: oneDayAgo }
                    }
                ]
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        avatar: true
                    }
                },
                _count: {
                    select: {
                        comments: true,
                        likes: true
                    }
                },
                likes: {
                    where: { userId: req.userId! },
                    select: { id: true }
                }
            },
            orderBy: {
                createdAt: 'desc'
            },
            skip,
            take: limit
        });

        const total = await prisma.post.count({
            where: {
                userId: {
                    in: userIds
                },
                OR: [
                    { type: { not: 'status' } },
                    {
                        type: 'status',
                        createdAt: { gte: oneDayAgo }
                    }
                ]
            }
        });

        res.json({
            posts: posts.map((p: any) => ({
                ...p,
                likedByMe: p.likes.length > 0
            })),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Get feed error:', error);
        res.status(500).json({ error: 'Failed to get feed' });
    }
};

// Create post
export const createPost = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const content = cleanText(req.body.content, 5000);
        const rawVideo = req.body.videoUrl;
        const videoUrl = cleanYoutubeUrl(rawVideo);

        if (rawVideo && !videoUrl) {
            res.status(400).json({ error: 'Solo se admiten enlaces de YouTube' });
            return;
        }

        if (!content && !videoUrl && !req.file) {
            res.status(400).json({ error: 'Content, image or video is required' });
            return;
        }

        // El tipo se deduce del contenido (no se acepta uno arbitrario del cliente)
        const postType = videoUrl ? 'video' : (req.file ? 'photo' : 'status');
        const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

        const sanitizedContent = content || (videoUrl ? 'compartió un vídeo' : (req.file ? 'compartió una foto' : ''));

        const post = await prisma.post.create({
            data: {
                userId: req.userId!,
                content: sanitizedContent,
                type: postType,
                image: imageUrl,
                videoUrl: videoUrl
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        avatar: true
                    }
                },
                _count: {
                    select: {
                        comments: true
                    }
                }
            }
        });

        // Create notifications for friends
        const friendships = await prisma.friendship.findMany({
            where: {
                OR: [
                    { userId: req.userId!, status: 'accepted' },
                    { friendId: req.userId!, status: 'accepted' }
                ]
            }
        });

        const friendIds = friendships.map(f =>
            f.userId === req.userId ? f.friendId : f.userId
        );

        if (friendIds.length > 0) {
            // Get current user name for notification
            const currentUser = await prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true } });
            const senderName = currentUser?.name || 'Un amigo';

            await prisma.notification.createMany({
                data: friendIds.map(friendId => ({
                    userId: friendId,
                    type: postType === 'photo' ? 'photo_post' : postType === 'video' ? 'video_post' : 'status_post',
                    content: `${senderName} ha publicado ${postType === 'photo' ? 'una foto' : postType === 'video' ? 'un vídeo' : 'un estado'}`,
                    relatedId: post.id,
                    relatedUserId: req.userId!
                }))
            });
        }

        res.status(201).json({
            message: 'Post created successfully',
            post: {
                ...post,
                likedByMe: false
            }
        });
    } catch (error) {
        console.error('Create post error:', error);
        res.status(500).json({ error: 'Failed to create post' });
    }
};

// Get single post
export const getPost = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const postId = toId(req.params.id);
        if (!postId) { res.status(400).json({ error: 'Invalid post id' }); return; }

        const post = await prisma.post.findUnique({
            where: { id: postId },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        avatar: true
                    }
                },
                comments: {
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                avatar: true
                            }
                        }
                    },
                    orderBy: {
                        createdAt: 'asc'
                    }
                },
                _count: {
                    select: {
                        comments: true,
                        likes: true
                    }
                },
                likes: {
                    where: { userId: req.userId! },
                    select: { id: true }
                }
            }
        });

        if (!post) {
            res.status(404).json({ error: 'Post not found' });
            return;
        }

        const access = await canViewUserContent(req.userId, post.userId);
        if (!access.ok) {
            res.status(access.status).json({ error: access.error });
            return;
        }

        res.json({
            post: {
                ...post,
                likedByMe: post.likes.length > 0
            }
        });
    } catch (error) {
        console.error('Get post error:', error);
        res.status(500).json({ error: 'Failed to get post' });
    }
};

// Delete post
export const deletePost = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const postId = toId(req.params.id);
        if (!postId) { res.status(400).json({ error: 'Invalid post id' }); return; }

        const post = await prisma.post.findUnique({
            where: { id: postId }
        });

        if (!post) {
            res.status(404).json({ error: 'Post not found' });
            return;
        }

        if (post.userId !== req.userId) {
            res.status(403).json({ error: 'You can only delete your own posts' });
            return;
        }

        if (post.image) {
            await prisma.photo.deleteMany({
                where: {
                    userId: req.userId!,
                    url: post.image
                }
            });
        }

        await prisma.post.delete({
            where: { id: postId }
        });

        // Borrar el archivo del disco si ya no lo usa nada más
        if (post.image) {
            const stillUsed = await prisma.post.count({ where: { image: post.image } })
                + await prisma.photo.count({ where: { url: post.image } });
            if (!stillUsed) await deleteUploadedFile(post.image);
        }

        res.json({ message: 'Post deleted successfully' });
    } catch (error) {
        console.error('Delete post error:', error);
        res.status(500).json({ error: 'Failed to delete post' });
    }
};

// Get user posts
export const getUserPosts = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = toId(req.params.userId);
        if (!userId) { res.status(400).json({ error: 'Invalid user id' }); return; }
        const { page, limit, skip } = pagination(req.query);

        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

        const posts = await prisma.post.findMany({
            where: {
                userId,
                OR: [
                    { type: { not: 'status' } },
                    {
                        type: 'status',
                        createdAt: { gte: oneDayAgo }
                    }
                ]
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        avatar: true
                    }
                },
                _count: {
                    select: {
                        comments: true,
                        likes: true
                    }
                },
                likes: {
                    where: { userId: req.userId! },
                    select: { id: true }
                }
            },
            orderBy: {
                createdAt: 'desc'
            },
            skip,
            take: limit
        });

        const total = await prisma.post.count({
            where: {
                userId,
                OR: [
                    { type: { not: 'status' } },
                    {
                        type: 'status',
                        createdAt: { gte: oneDayAgo }
                    }
                ]
            }
        });

        res.json({
            posts: posts.map((p: any) => ({
                ...p,
                likedByMe: p.likes.length > 0
            })),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Get user posts error:', error);
        res.status(500).json({ error: 'Failed to get user posts' });
    }
};
