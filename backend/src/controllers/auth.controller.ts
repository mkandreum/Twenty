import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma } from '../index';
import { sendResetPasswordEmail } from '../services/email.service';
import { AuthRequest } from '../middleware/auth';

const TOKEN_TTL = '7d';
const MIN_PASSWORD = 6;

export const signToken = (userId: number): string =>
    jwt.sign({ userId }, process.env.JWT_SECRET!, { expiresIn: TOKEN_TTL });

export const normalizeEmail = (email: unknown): string =>
    typeof email === 'string' ? email.trim().toLowerCase() : '';

const userSelect = {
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
    invitationsCount: true,
    createdAt: true,
    updatedAt: true
} as const;

/** Busca un usuario por email sin distinguir mayúsculas (cuentas antiguas pueden tenerlas). */
const findUserByEmail = async (email: string) => {
    const exact = await prisma.user.findUnique({ where: { email } });
    if (exact) return exact;
    const rows = await prisma.$queryRaw<{ id: number }[]>`SELECT id FROM users WHERE lower(email) = ${email} LIMIT 1`;
    return rows.length ? prisma.user.findUnique({ where: { id: rows[0].id } }) : null;
};

class RegisterError extends Error {
    constructor(public status: number, message: string) { super(message); }
}

// Register new user
export const register = async (req: Request, res: Response): Promise<void> => {
    try {
        const { password, lastName } = req.body;
        const email = normalizeEmail(req.body.email);
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        const inviteCode = typeof req.body.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';

        // Validation
        if (!email || !password || !name || !inviteCode) {
            res.status(400).json({ error: 'Email, contraseña, nombre y código de invitación son obligatorios' });
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            res.status(400).json({ error: 'El email no es válido' });
            return;
        }
        if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
            res.status(400).json({ error: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres` });
            return;
        }
        if (name.length > 50 || (typeof lastName === 'string' && lastName.length > 80)) {
            res.status(400).json({ error: 'El nombre es demasiado largo' });
            return;
        }

        // Código maestro: solo existe si se define MASTER_INVITE_CODE (ya no hay uno por defecto)
        const masterCode = process.env.MASTER_INVITE_CODE?.trim().toUpperCase();
        const isMaster = !!masterCode && inviteCode === masterCode;

        if (await findUserByEmail(email)) {
            res.status(409).json({ error: 'Este email ya está registrado' });
            return;
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const cleanLastName = typeof lastName === 'string' ? lastName.trim() : '';

        // Todo en una transacción: la invitación se marca como usada solo si
        // seguía libre, así dos personas no pueden usar el mismo código a la vez.
        const user = await prisma.$transaction(async (tx) => {
            let invitationId: number | null = null;
            if (!isMaster) {
                const invitation = await tx.invitation.findUnique({ where: { code: inviteCode } });
                if (!invitation) throw new RegisterError(400, 'Código de invitación inválido o ya usado');
                const claimed = await tx.invitation.updateMany({
                    where: { id: invitation.id, used: false },
                    data: { used: true }
                });
                if (claimed.count === 0) throw new RegisterError(400, 'Código de invitación inválido o ya usado');
                invitationId = invitation.id;
            }

            const created = await tx.user.create({
                data: {
                    email,
                    password: hashedPassword,
                    name,
                    lastName: cleanLastName,
                    avatar: `/api/proxy/avatar?name=${encodeURIComponent(name + ' ' + cleanLastName)}&background=005599&color=fff&size=200`,
                    invitationsCount: 10 // Give some initial invitations
                },
                select: userSelect
            });

            if (invitationId) {
                await tx.invitation.update({ where: { id: invitationId }, data: { usedById: created.id } });
            }
            return created;
        });

        res.status(201).json({
            message: 'User registered successfully',
            user,
            token: signToken(user.id)
        });
    } catch (error) {
        if (error instanceof RegisterError) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        console.error('Register error:', error);
        res.status(500).json({ error: 'Failed to register user' });
    }
};

// Login
export const login = async (req: Request, res: Response): Promise<void> => {
    try {
        const email = normalizeEmail(req.body.email);
        const { password } = req.body;

        if (!email || !password || typeof password !== 'string') {
            res.status(400).json({ error: 'Email and password are required' });
            return;
        }

        const user = await findUserByEmail(email);
        if (!user || !(await bcrypt.compare(password, user.password))) {
            res.status(401).json({ error: 'Invalid credentials' });
            return;
        }

        const userData = await prisma.user.findUnique({ where: { id: user.id }, select: userSelect });

        res.json({
            message: 'Login successful',
            user: userData,
            token: signToken(user.id)
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Failed to login' });
    }
};

// Get current user (y renueva el token: la sesión dura mientras se use la app)
export const getCurrentUser = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const user = await prisma.user.findUnique({
            where: { id: req.userId },
            select: userSelect
        });

        if (!user) {
            res.status(401).json({ error: 'User not found' });
            return;
        }

        res.json({ user, token: signToken(user.id) });
    } catch (error) {
        console.error('Get current user error:', error);
        res.status(500).json({ error: 'Failed to fetch user data' });
    }
};

// Forgot Password - Send Reset Token
export const forgotPassword = async (req: Request, res: Response): Promise<void> => {
    try {
        const email = normalizeEmail(req.body.email);

        if (!email) {
            res.status(400).json({ error: 'Email is required' });
            return;
        }

        const user = await findUserByEmail(email);

        if (!user) {
            // Don't reveal if user exists for security
            res.json({ message: 'Si el email está registrado, recibirás un enlace de recuperación pronto.' });
            return;
        }

        // Generate token
        const resetToken = crypto.randomBytes(32).toString('hex');
        const resetTokenExpires = new Date(Date.now() + 3600000); // 1 hour

        // Save to DB
        await prisma.user.update({
            where: { id: user.id },
            data: {
                resetPasswordToken: resetToken,
                resetPasswordExpires: resetTokenExpires
            }
        });

        // Send Email
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        const resetUrl = `${frontendUrl}/reset-password/${resetToken}`;

        await sendResetPasswordEmail(user.email, resetUrl);

        res.json({ message: 'Si el email está registrado, recibirás un enlace de recuperación pronto.' });
    } catch (error) {
        console.error('Forgot password error:', error);
        res.status(500).json({ error: 'Failed to process forgot password request' });
    }
};

// Reset Password - Verify Token and Update Password
export const resetPassword = async (req: Request, res: Response): Promise<void> => {
    try {
        const { token, password } = req.body;

        if (!token || !password || typeof token !== 'string') {
            res.status(400).json({ error: 'Token and new password are required' });
            return;
        }
        if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
            res.status(400).json({ error: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres` });
            return;
        }

        const user = await prisma.user.findFirst({
            where: {
                resetPasswordToken: token,
                resetPasswordExpires: {
                    gt: new Date()
                }
            }
        });

        if (!user) {
            res.status(400).json({ error: 'Token inválido o expirado' });
            return;
        }

        // Hash new password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Update user
        await prisma.user.update({
            where: { id: user.id },
            data: {
                password: hashedPassword,
                resetPasswordToken: null,
                resetPasswordExpires: null
            }
        });

        res.json({ message: 'Contraseña actualizada con éxito' });
    } catch (error) {
        console.error('Reset password error:', error);
        res.status(500).json({ error: 'Failed to reset password' });
    }
};
