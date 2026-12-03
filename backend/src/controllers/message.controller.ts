import { Response } from 'express';
import { prisma } from '../index';
import { AuthRequest } from '../middleware/auth';
import { toId } from '../utils';
import { canMessage, MAX_MESSAGE_LENGTH } from '../socket';

// Get all conversations (último mensaje con cada persona + no leídos).
// Antes se cargaba el historial entero del usuario en memoria en cada petición.
export const getConversations = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const me = req.userId!;

        const lastIds = await prisma.$queryRaw<{ lastId: number | bigint }[]>`
            SELECT MAX(id) AS lastId
            FROM messages
            WHERE senderId = ${me} OR receiverId = ${me}
            GROUP BY CASE WHEN senderId = ${me} THEN receiverId ELSE senderId END
            ORDER BY lastId DESC
            LIMIT 100`;

        const userSelect = { select: { id: true, name: true, avatar: true } };
        const [lastMessages, unread] = await Promise.all([
            prisma.message.findMany({
                where: { id: { in: lastIds.map(r => Number(r.lastId)) } },
                include: { sender: userSelect, receiver: userSelect },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.message.groupBy({
                by: ['senderId'],
                where: { receiverId: me, read: false },
                _count: { _all: true }
            })
        ]);

        const unreadBySender = new Map(unread.map(u => [u.senderId, u._count._all]));

        const conversations = lastMessages.map(msg => {
            const partnerId = msg.senderId === me ? msg.receiverId : msg.senderId;
            return {
                user: msg.senderId === me ? msg.receiver : msg.sender,
                lastMessage: msg,
                unreadCount: unreadBySender.get(partnerId) || 0
            };
        });

        res.json({ conversations });
    } catch (error) {
        console.error('Get conversations error:', error);
        res.status(500).json({ error: 'Failed to get conversations' });
    }
};

// Get messages with a specific user
export const getMessages = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const otherUserId = toId(req.params.userId);
        if (!otherUserId) {
            res.status(400).json({ error: 'Invalid user id' });
            return;
        }

        const messages = await prisma.message.findMany({
            where: {
                OR: [
                    { senderId: req.userId!, receiverId: otherUserId },
                    { senderId: otherUserId, receiverId: req.userId! }
                ]
            },
            include: {
                sender: {
                    select: {
                        id: true,
                        name: true,
                        avatar: true
                    }
                },
                receiver: {
                    select: {
                        id: true,
                        name: true,
                        avatar: true
                    }
                }
            },
            orderBy: {
                createdAt: 'desc'
            },
            take: 200 // últimos 200 mensajes
        });
        messages.reverse();

        // Mark messages as read
        await prisma.message.updateMany({
            where: {
                senderId: otherUserId,
                receiverId: req.userId!,
                read: false
            },
            data: {
                read: true
            }
        });

        res.json({ messages });
    } catch (error) {
        console.error('Get messages error:', error);
        res.status(500).json({ error: 'Failed to get messages' });
    }
};

// Send message
export const sendMessage = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const receiverId = toId(req.body.receiverId);
        const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';

        if (!receiverId || !content) {
            res.status(400).json({ error: 'Receiver ID and content are required' });
            return;
        }

        if (receiverId === req.userId) {
            res.status(400).json({ error: 'You cannot send a message to yourself' });
            return;
        }

        if (content.length > MAX_MESSAGE_LENGTH) {
            res.status(400).json({ error: 'Mensaje demasiado largo' });
            return;
        }

        if (!(await canMessage(req.userId!, receiverId))) {
            res.status(403).json({ error: 'Solo puedes escribir a tus amigos' });
            return;
        }

        const message = await prisma.message.create({
            data: {
                senderId: req.userId!,
                receiverId,
                content
            },
            include: {
                sender: {
                    select: {
                        id: true,
                        name: true,
                        avatar: true
                    }
                },
                receiver: {
                    select: {
                        id: true,
                        name: true,
                        avatar: true
                    }
                }
            }
        });

        // Create notification
        await prisma.notification.create({
            data: {
                userId: receiverId,
                type: 'message',
                content: `${message.sender.name} te ha enviado un mensaje`,
                relatedId: message.id,
                relatedUserId: req.userId!
            }
        });

        res.status(201).json({
            message: 'Message sent successfully',
            data: message
        });
    } catch (error) {
        console.error('Send message error:', error);
        res.status(500).json({ error: 'Failed to send message' });
    }
};

// Mark message as read
export const markAsRead = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const messageId = toId(req.params.id);
        if (!messageId) {
            res.status(400).json({ error: 'Invalid message id' });
            return;
        }

        const message = await prisma.message.findUnique({
            where: { id: messageId }
        });

        if (!message) {
            res.status(404).json({ error: 'Message not found' });
            return;
        }

        if (message.receiverId !== req.userId) {
            res.status(403).json({ error: 'You can only mark your own messages as read' });
            return;
        }

        const updatedMessage = await prisma.message.update({
            where: { id: messageId },
            data: { read: true }
        });

        res.json({
            message: 'Message marked as read',
            data: updatedMessage
        });
    } catch (error) {
        console.error('Mark as read error:', error);
        res.status(500).json({ error: 'Failed to mark message as read' });
    }
};
