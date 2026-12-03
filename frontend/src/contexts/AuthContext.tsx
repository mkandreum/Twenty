import React, { createContext, useState, useContext, useEffect, ReactNode } from 'react';
import api from '../api';
import { User } from '../types';

interface AuthContextType {
    user: User | null;
    token: string | null;
    isLoading: boolean;
    isAuthenticated: boolean;
    login: (token: string, user: User) => void;
    logout: () => void;
    updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
    const [isLoading, setIsLoading] = useState(true);
    const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    const resetTimeout = () => {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        if (user) {
            timeoutRef.current = setTimeout(() => {
                console.log('Inactivity timeout reached. Logging out...');
                logout();
            }, 2 * 60 * 60 * 1000); // 2 hours
        }
    };

    useEffect(() => {
        if (user) {
            const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];
            events.forEach(event => document.addEventListener(event, resetTimeout));
            resetTimeout();

            return () => {
                events.forEach(event => document.removeEventListener(event, resetTimeout));
                if (timeoutRef.current) clearTimeout(timeoutRef.current);
            };
        }
    }, [user]);

    useEffect(() => {
        const initAuth = async () => {
            const storedToken = localStorage.getItem('token');
            if (storedToken) {
                try {
                    // Verify token and get user data
                    const response = await api.get('/auth/me');
                    setUser(response.data.user);
                    // El servidor devuelve un token renovado: la sesión se alarga al usar la app
                    const freshToken = response.data.token || storedToken;
                    localStorage.setItem('token', freshToken);
                    setToken(freshToken);
                } catch (error) {
                    console.error('Failed to restore session:', error);
                    localStorage.removeItem('token');
                    setToken(null);
                    setUser(null);
                }
            }
            setIsLoading(false);
        };

        initAuth();
    }, []);

    // Renovar el token una vez al día si la app se queda abierta (PWA)
    useEffect(() => {
        if (!user) return;
        const interval = setInterval(async () => {
            try {
                const response = await api.get('/auth/me');
                if (response.data.token) {
                    localStorage.setItem('token', response.data.token);
                    setToken(response.data.token);
                }
            } catch {
                // un 401 ya lo gestiona el interceptor de api.ts
            }
        }, 24 * 60 * 60 * 1000);
        return () => clearInterval(interval);
    }, [user?.id]);

    const login = (newToken: string, newUser: User) => {
        localStorage.setItem('token', newToken);
        setToken(newToken);
        setUser(newUser);
    };

    const logout = () => {
        localStorage.removeItem('token');
        setToken(null);
        setUser(null);
    };

    const updateUser = (updatedUser: User) => {
        setUser(updatedUser);
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                token,
                isLoading,
                isAuthenticated: !!user,
                login,
                logout,
                updateUser
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = (): AuthContextType => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
