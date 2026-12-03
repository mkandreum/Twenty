import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { showIsland } from '../components/LiquidUI';
import { icons, GREEN, RED, BLUE } from '../liquid';

type ToastType = 'success' | 'error' | 'info';

interface Toast {
    id: number;
    message: string;
    type: ToastType;
}

interface ToastContextType {
    showToast: (message: string, type?: ToastType) => void;
    toasts: Toast[];
    removeToast: (id: number) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [toasts, setToasts] = useState<Toast[]>([]);

    const showToast = useCallback((message: string, type: ToastType = 'info') => {
        // Con la librería de cristal cargada, los avisos salen en la isla
        const accent = type === 'success' ? GREEN : type === 'error' ? RED : BLUE;
        const title = type === 'success' ? '¡Hecho!' : type === 'error' ? 'Vaya…' : 'Twentty';
        if (showIsland({ title, text: message, icon: type === 'error' ? icons.alert : type === 'success' ? icons.check : icons.info, accent: type === 'info' ? '#ffffff' : accent })) return;

        const id = Date.now();
        setToasts(prev => [...prev, { id, message, type }]);

        // Auto remove after 5 seconds
        setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== id));
        }, 5000);
    }, []);

    const removeToast = useCallback((id: number) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    return (
        <ToastContext.Provider value={{ showToast, toasts, removeToast }}>
            {children}
        </ToastContext.Provider>
    );
};

export const useToast = () => {
    const context = useContext(ToastContext);
    if (!context) {
        throw new Error('useToast must be used within a ToastProvider');
    }
    return context;
};
