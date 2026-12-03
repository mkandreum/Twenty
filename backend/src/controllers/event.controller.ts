import { Response } from 'express';
import { prisma } from '../index';
import { AuthRequest } from '../middleware/auth';
import { cleanText, toId } from '../utils';

// Create a new event
export const createEvent = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const creatorId = req.userId!;
        const title = cleanText(req.body.title, 120);
        const description = cleanText(req.body.description, 2000) || null;
        const location = cleanText(req.body.location, 200) || null;
        const date = new Date(req.body.date);
        const image = req.file ? `/uploads/${req.file.filename}` : null;

        if (!title || isNaN(date.getTime())) {
            res.status(400).json({ error: 'Título y fecha válidos son obligatorios' });
            return;
        }

        const event = await prisma.event.create({
            data: {
                creatorId,
                title,
                description,
                location,
                date,
                image
            }
        });

        // Creator automatically joins as attendee
        await prisma.eventAttendee.create({
            data: {
                eventId: event.id,
                userId: creatorId,
                status: 'going'
            }
        });

        res.status(201).json({ event });
    } catch (error) {
        console.error('Create event error:', error);
        res.status(500).json({ error: 'Failed to create event' });
    }
};

// List upcoming events
export const getEvents = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const events = await prisma.event.findMany({
            where: { date: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }, // solo próximos
            include: {
                _count: {
                    select: { attendees: true }
                },
                creator: {
                    select: { name: true }
                }
            },
            orderBy: { date: 'asc' },
            take: 10
        });

        res.json({ events });
    } catch (error) {
        console.error('List events error:', error);
        res.status(500).json({ error: 'Failed to list events' });
    }
};

// Join an event
export const joinEvent = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const userId = req.userId!;
        const eventId = toId(req.params.id);
        const status = ['going', 'interested'].includes(req.body.status) ? req.body.status : 'interested';
        if (!eventId) {
            res.status(400).json({ error: 'Invalid event id' });
            return;
        }

        const attendee = await prisma.eventAttendee.upsert({
            where: {
                eventId_userId: { eventId, userId }
            },
            update: { status },
            create: {
                eventId,
                userId,
                status
            }
        });

        res.json({ attendee });
    } catch (error) {
        console.error('Join event error:', error);
        res.status(500).json({ error: 'Failed to join event' });
    }
};
