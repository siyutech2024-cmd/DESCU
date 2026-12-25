import { createElement, type ReactElement } from 'react';
import toast, { ToastOptions } from 'react-hot-toast';
import { explainError } from './errors';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

const BASE: ToastOptions['style'] = {
    padding: '13px 18px',
    borderRadius: '22px',
    fontWeight: 600,
    fontSize: '15px',
    lineHeight: '20px',
    boxShadow: '0 12px 32px -12px rgba(22,19,26,0.45)',
    maxWidth: 'min(92vw, 460px)',
    background: '#16131a',
    color: '#ffffff',
};

/** One message at a time: a new one replaces whatever is still showing. */
const show = (type: ToastType, message: string | ReactElement, options?: ToastOptions) => {
    toast.remove();
    return toast(message, {
        duration: type === 'error' || type === 'warning' ? 4500 : 3000,
        position: 'top-center',
        style: type === 'error' ? { ...BASE, background: '#991b1b' } : BASE,
        ariaProps: { role: type === 'error' ? 'alert' : 'status', 'aria-live': type === 'error' ? 'assertive' : 'polite' } as ToastOptions['ariaProps'],
        ...options,
    });
};

/**
 * Single notification API for the marketplace app.
 * Rendered by the `<Toaster />` mounted in `AppProviders`.
 */
export const notify = {
    success: (message: string, options?: ToastOptions) => show('success', message, options),
    error: (message: string, options?: ToastOptions) => show('error', message, options),
    warning: (message: string, options?: ToastOptions) => show('warning', message, options),
    info: (message: string, options?: ToastOptions) => show('info', message, options),
    /** What failed, then why (when the reason can be said in the reader's language). */
    fromError: (error: unknown, what: string) => {
        const why = explainError(error);
        return show('error', why ? `${what.replace(/[.\s]+$/, '')}. ${why}` : what);
    },
    /** Something that was done and can be taken back for a few seconds. */
    undo: (message: string, label: string, onUndo: () => void) => show('info', createElement('span', { className: 'flex items-center gap-3' },
        message,
        createElement('button', {
            type: 'button',
            className: '-my-2 -mr-2 h-11 flex-shrink-0 rounded-full px-3 font-bold text-brand-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200',
            onClick: () => { toast.remove(); onUndo(); },
        }, label)), { duration: 6000 }),
    dismiss: toast.dismiss,
};
