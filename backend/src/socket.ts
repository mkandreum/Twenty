import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { prisma } from './index';
import { areFriends } from './middleware/privacy';
import { toId } from './utils';

export const MAX_MESSAGE_LENGTH = 2000;

// userId -> nº de conexiones abiertas (móvil + ordenador cuentan como una persona)
const onlineCounts = new Map<number, number>();

export const isOnline = (userId: number) => (onlineCounts.get(userId) || 0) > 0;

/**
 * Se puede escribir a un amigo, o contestar a alguien que te ha escrito
 * antes (para no dejar conversaciones a medias si se deja de ser amigos).
 */
export const canMessage = async (senderId: number, recipientId: number): Promise<boolean> => {
    if (senderId === recipientId) return false;
    if (await areFriends(senderId, recipientId)) return true;
    const previous = await prisma.message.findFirst({
        where: { senderId: recipientId, receiverId: senderId },
        select: { id: true }
    });
    return !!previous;
};

type Ack = (response: { ok: boolean; error?: string; message?: unknown }) => void;

export const initSocketHandlers = (io: Server) => {
    // Middleware to verify JWT token
    io.use((socket, next) => {
        const token = socket.handshake.auth?.token;
        if (!token) {
            return next(new Error('Authentication error'));
        }

        jwt.verify(token, process.env.JWT_SECRET!, (err: any, decoded: any) => {
            if (err) return next(new Error('Authentication error'));
            (socket as any).userId = (decoded as { userId: number }).userId;
            next();
        });
    });

    const onlineIds = () => Array.from(onlineCounts.keys());
    const broadcastOnlineUsers = () => io.emit('online_users', onlineIds());

    io.on('connection', (socket: Socket) => {
        const userId: number = (socket as any).userId;
        if (!userId) {
            socket.disconnect();
            return;
        }

        socket.join(`user_${userId}`);

        const wasOnline = isOnline(userId);
        onlineCounts.set(userId, (onlineCounts.get(userId) || 0) + 1);
        if (!wasOnline) broadcastOnlineUsers();
        else socket.emit('online_users', onlineIds());

        socket.on('get_online_users', () => {
            socket.emit('online_users', onlineIds());
        });

        // Chat. El remitente SIEMPRE es el del token; el cliente recibe un ack
        // para saber si el mensaje se guardó (antes se perdía sin avisar).
        socket.on('send_message', async (data: { recipientId: unknown; content: unknown }, ack?: Ack) => {
            const reply: Ack = typeof ack === 'function' ? ack : () => undefined;
            try {
                const recipientId = toId(data?.recipientId);
                const content = typeof data?.content === 'string' ? data.content.trim() : '';

                if (!recipientId || !content) {
                    reply({ ok: false, error: 'Mensaje vacío' });
                    return;
                }
                if (content.length > MAX_MESSAGE_LENGTH) {
                    reply({ ok: false, error: 'Mensaje demasiado largo' });
                    return;
                }
                if (!(await canMessage(userId, recipientId))) {
                    reply({ ok: false, error: 'Solo puedes escribir a tus amigos' });
                    return;
                }

                const message = await prisma.message.create({
                    data: { senderId: userId, receiverId: recipientId, content },
                    include: { sender: { select: { id: true, name: true, avatar: true } } }
                });

                io.to(`user_${recipientId}`).emit('new_message', message);
                // A todas las conexiones del remitente (multi-dispositivo)
                io.to(`user_${userId}`).emit('message_sent', message);
                reply({ ok: true, message });

                const notification = await prisma.notification.create({
                    data: {
                        userId: recipientId,
                        type: 'message',
                        content: `${message.sender.name} te ha enviado un mensaje`,
                        relatedId: message.id,
                        relatedUserId: userId
                    }
                });
                io.to(`user_${recipientId}`).emit('notification', notification);
            } catch (error) {
                console.error('Error handling send_message:', error);
                reply({ ok: false, error: 'No se pudo enviar el mensaje' });
            }
        });

        // Typing indicators
        socket.on('typing', (data: { recipientId: unknown }) => {
            const recipientId = toId(data?.recipientId);
            if (recipientId) io.to(`user_${recipientId}`).emit('user_typing', { senderId: userId });
        });

        socket.on('stop_typing', (data: { recipientId: unknown }) => {
            const recipientId = toId(data?.recipientId);
            if (recipientId) io.to(`user_${recipientId}`).emit('user_stop_typing', { senderId: userId });
        });

        socket.on('mark_messages_read', async (data: { senderId: unknown }) => {
            const partnerId = toId(data?.senderId);
            if (!partnerId) return;
            try {
                const result = await prisma.message.updateMany({
                    where: { senderId: partnerId, receiverId: userId, read: false },
                    data: { read: true }
                });

                // Quitar también las notificaciones de "nuevo mensaje" de esa persona
                await prisma.notification.updateMany({
                    where: { userId, type: 'message', relatedUserId: partnerId, read: false },
                    data: { read: true }
                });

                if (result.count > 0) {
                    io.to(`user_${partnerId}`).emit('messages_read', { readerId: userId });
                }
            } catch (error) {
                console.error('Error handling mark_messages_read:', error);
            }
        });

        socket.on('disconnect', () => {
            const remaining = (onlineCounts.get(userId) || 1) - 1;
            if (remaining <= 0) {
                onlineCounts.delete(userId);
                broadcastOnlineUsers();
            } else {
                onlineCounts.set(userId, remaining);
            }
        });
    });
};
