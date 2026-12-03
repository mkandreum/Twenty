import { Response } from 'express';
import { prisma } from '../index';
import { AuthRequest } from '../middleware/auth';
import { deleteUploadedFile } from '../middleware/upload';
import { cleanText, toId } from '../utils';

const PRIVACY_VALUES = ['public', 'friends', 'private'];
const optionalText = (value: unknown, max: number) => (value === undefined ? undefined : cleanText(value, max));

// Get user profile
export const getUserProfile = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = toId(req.params.id);
        if (!userId) { res.status(400).json({ error: 'Invalid user id' }); return; }

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                name: true,
                lastName: true,
                avatar: true,
                bio: true,
                status: true,
                gender: true,
                age: true,
                relationshipStatus: true,
                location: true,
                occupation: true,
                privacy: true,
                createdAt: true,
                _count: {
                    select: {
                        friendships: {
                            where: { status: 'accepted' }
                        },
                        posts: true,
                        photos: true
                    }
                }
            }
        });

        if (!user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        res.json({ user });
    } catch (error) {
        console.error('Get user profile error:', error);
        res.status(500).json({ error: 'Failed to get user profile' });
    }
};

// Update user profile
export const updateUserProfile = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = toId(req.params.id);
        if (!userId) { res.status(400).json({ error: 'Invalid user id' }); return; }

        // Check if user can update this profile
        if (req.userId !== userId) {
            res.status(403).json({ error: 'You can only update your own profile' });
            return;
        }

        const name = optionalText(req.body.name, 50);
        const lastName = optionalText(req.body.lastName, 80);
        const bio = optionalText(req.body.bio, 1000);
        const status = optionalText(req.body.status, 280);
        const gender = optionalText(req.body.gender, 30);
        const relationshipStatus = optionalText(req.body.relationshipStatus, 50);
        const location = optionalText(req.body.location, 100);
        const occupation = optionalText(req.body.occupation, 100);
        const privacy = req.body.privacy;
        const age = req.body.age === undefined || req.body.age === '' || req.body.age === null
            ? undefined
            : parseInt(req.body.age);

        if (privacy !== undefined && !PRIVACY_VALUES.includes(privacy)) {
            res.status(400).json({ error: 'Valor de privacidad no válido' });
            return;
        }
        if (age !== undefined && (isNaN(age) || age < 13 || age > 120)) {
            res.status(400).json({ error: 'Edad no válida' });
            return;
        }

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: {
                ...(name && { name }),
                ...(lastName !== undefined && { lastName }),
                ...(bio !== undefined && { bio }),
                ...(status !== undefined && { status }),
                ...(gender && { gender }),
                ...(age !== undefined && { age }),
                ...(relationshipStatus && { relationshipStatus }),
                ...(location !== undefined && { location }),
                ...(occupation !== undefined && { occupation }),
                ...(privacy && { privacy })
            },
            select: {
                id: true,
                email: true,
                name: true,
                lastName: true,
                avatar: true,
                bio: true,
                status: true,
                gender: true,
                age: true,
                relationshipStatus: true,
                location: true,
                occupation: true,
                privacy: true,
                createdAt: true,
                updatedAt: true
            }
        });

        res.json({
            message: 'Profile updated successfully',
            user: updatedUser
        });
    } catch (error) {
        console.error('Update user profile error:', error);
        res.status(500).json({ error: 'Failed to update profile' });
    }
};

// Upload user avatar
export const uploadUserAvatar = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = toId(req.params.id);
        if (!userId) { res.status(400).json({ error: 'Invalid user id' }); return; }

        // Check if user can update this profile
        if (req.userId !== userId) {
            res.status(403).json({ error: 'You can only update your own avatar' });
            return;
        }

        if (!req.file) {
            res.status(400).json({ error: 'No file uploaded' });
            return;
        }

        const avatarUrl = `/uploads/${req.file.filename}`;
        const previous = await prisma.user.findUnique({ where: { id: userId }, select: { avatar: true } });

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: { avatar: avatarUrl },
            select: {
                id: true,
                name: true,
                avatar: true
            }
        });

        // Borrar el avatar anterior si no se usa en la galería ni en el muro
        if (previous?.avatar && previous.avatar !== avatarUrl) {
            const stillUsed = await prisma.photo.count({ where: { url: previous.avatar } })
                + await prisma.post.count({ where: { image: previous.avatar } });
            if (!stillUsed) await deleteUploadedFile(previous.avatar);
        }

        res.json({
            message: 'Avatar uploaded successfully',
            user: updatedUser
        });
    } catch (error) {
        console.error('Upload avatar error:', error);
        res.status(500).json({ error: 'Failed to upload avatar' });
    }
};

// Search users
export const searchUsers = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { q, gender, location, ageMin, ageMax } = req.query;
        const query = q as string;

        const where: any = {
            NOT: {
                id: req.userId
            }
        };

        if (query && query.trim().length >= 2) {
            where.OR = [
                { name: { contains: query } },
                { lastName: { contains: query } }
            ];
        }

        if (gender) {
            where.gender = gender as string;
        }

        if (location) {
            where.location = { contains: location as string };
        }

        const min = parseInt(ageMin as string);
        const max = parseInt(ageMax as string);
        if (!isNaN(min) || !isNaN(max)) {
            where.age = {};
            if (!isNaN(min)) where.age.gte = min;
            if (!isNaN(max)) where.age.lte = max;
        }

        const users = await prisma.user.findMany({
            where,
            select: {
                id: true,
                name: true,
                lastName: true,
                avatar: true,
                location: true,
                occupation: true,
                gender: true,
                age: true
            },
            take: 50
        });

        res.json({ users });
    } catch (error) {
        console.error('Search users error:', error);
        res.status(500).json({ error: 'Failed to search users' });
    }
};

// Get user friends
export const getUserFriends = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = toId(req.params.id);
        if (!userId) { res.status(400).json({ error: 'Invalid user id' }); return; }

        const friendships = await prisma.friendship.findMany({
            where: {
                OR: [
                    { userId: userId, status: 'accepted' },
                    { friendId: userId, status: 'accepted' }
                ]
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        lastName: true,
                        avatar: true,
                        location: true,
                        bio: true,
                        status: true
                    }
                },
                friend: {
                    select: {
                        id: true,
                        name: true,
                        lastName: true,
                        avatar: true,
                        location: true,
                        bio: true,
                        status: true
                    }
                }
            }
        });

        // Map to get the friend user object (not the requesting user)
        const friends = friendships.map((f: any) => {
            return f.userId === userId ? f.friend : f.user;
        });

        res.json({ friends });
    } catch (error) {
        console.error('Get user friends error:', error);
        res.status(500).json({ error: 'Failed to get friends' });
    }
};

// Delete user account
export const deleteUserAccount = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = toId(req.params.id);
        if (!userId) { res.status(400).json({ error: 'Invalid user id' }); return; }

        // Check if user can delete this account
        if (req.userId !== userId) {
            res.status(403).json({ error: 'You can only delete your own account' });
            return;
        }

        // Archivos del usuario, para borrarlos del disco después
        const [photos, posts, me] = await Promise.all([
            prisma.photo.findMany({ where: { userId }, select: { url: true } }),
            prisma.post.findMany({ where: { userId, image: { not: null } }, select: { image: true } }),
            prisma.user.findUnique({ where: { id: userId }, select: { avatar: true } })
        ]);

        // Invitaciones y páginas no se borraban en cascada y hacían fallar el borrado
        await prisma.$transaction([
            prisma.invitation.updateMany({ where: { usedById: userId }, data: { usedById: null } }),
            prisma.invitation.deleteMany({ where: { inviterId: userId } }),
            prisma.page.deleteMany({ where: { creatorId: userId } }),
            prisma.notification.deleteMany({ where: { relatedUserId: userId } }),
            prisma.user.delete({ where: { id: userId } })
        ]);

        const files = new Set([...photos.map(p => p.url), ...posts.map(p => p.image), me?.avatar]);
        for (const file of files) await deleteUploadedFile(file);

        res.json({ message: 'Account deleted successfully' });
    } catch (error) {
        console.error('Delete account error:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
};
