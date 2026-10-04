/**
 * Toast notification utilities
 *
 * Simple toast system for user feedback (undo/redo, save/load, etc.)
 */

import { useState, useEffect } from 'react';

type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface ToastOptions {
  type?: ToastType;
  duration?: number; // milliseconds
}

export const showToast = (
  message: string,
  type: ToastType = 'info',
  duration: number = 3000
): void => {
  // Dispatch a custom event that the UI layer can listen to
  const event = new CustomEvent('cosmic-toast', {
    detail: { message, type, duration },
  });
  window.dispatchEvent(event);

  // Also log to console for debugging
  const prefix = `[${type.toUpperCase()}]`;
  if (type === 'error') {
    console.error(prefix, message);
  } else {
    console.log(prefix, message);
  }
};

/**
 * React hook to listen for toast events and display them
 */
export const useToasts = () => {
  const [toasts, setToasts] = useState<
    { id: number; message: string; type: ToastType }[]
  >([]);

  useEffect(() => {
    let counter = 0;
    const handler = (e: CustomEvent) => {
      const { message, type } = e.detail;
      const id = ++counter;
      setToasts((prev) => [...prev, { id, message, type }]);

      const duration = e.detail.duration || 3000;
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    };

    window.addEventListener('cosmic-toast', handler as EventListener);
    return () => window.removeEventListener('cosmic-toast', handler as EventListener);
  }, []);

  return { toasts, showToast };
};
