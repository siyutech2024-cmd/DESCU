import React, { useCallback, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from './primitives';

/**
 * The one modal shell.
 *
 * Every dialog and bottom sheet in the app renders inside <Sheet>: it owns the backdrop,
 * the layer (z-modal / z-modal-top), Escape-to-close, body scroll lock (nesting-safe),
 * focus management (initial focus, Tab trap, focus restore), safe-area padding and the
 * dialog ARIA wiring. Components only provide their content.
 *
 *   <Sheet open={isOpen} onClose={onClose} title={sellTitle} variant="bottom" size="lg">
 *       …content…
 *   </Sheet>
 */

export type SheetVariant = 'center' | 'bottom' | 'full';
export type SheetSize = 'sm' | 'md' | 'lg';
export type SheetLayer = 'modal' | 'modal-top';

export interface SheetProps {
    open: boolean;
    onClose: () => void;
    children: React.ReactNode;
    /** `center`: dialog on every size. `bottom`: bottom sheet on mobile, dialog from md up. `full`: the whole screen. */
    variant?: SheetVariant;
    size?: SheetSize;
    /** Stack above another open sheet. */
    layer?: SheetLayer;
    /** Header title; renders the standard header with a close button. Omit for a custom header. */
    title?: React.ReactNode;
    /** Optional element rendered left of the close button in the standard header. */
    headerExtra?: React.ReactNode;
    /** Stays above the scrolling body; for flows that bring their own header. */
    header?: React.ReactNode;
    /** Sticky footer (buttons); gets safe-area padding on mobile. */
    footer?: React.ReactNode;
    /** Backdrop click / Escape close the sheet (default true). Set false for mandatory flows. */
    dismissible?: boolean;
    /** Hide the close button of the standard header. */
    hideClose?: boolean;
    /** Extra classes for the panel. */
    className?: string;
    /** Extra classes for the scrolling body. */
    bodyClassName?: string;
    /** Id of the element that labels the dialog when `title` is not used. */
    labelledBy?: string;
    /** Focus this element first instead of the first focusable one. */
    initialFocusRef?: React.RefObject<HTMLElement>;
    /** Close button accessible label. */
    closeLabel?: string;
}

// Centered dialogs cap their width everywhere; bottom sheets are edge-to-edge on mobile.
const SIZE_CLASS: Record<SheetVariant, Record<SheetSize, string>> = {
    center: { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg' },
    bottom: { sm: 'md:max-w-sm', md: 'md:max-w-md', lg: 'md:max-w-lg' },
    full: { sm: '', md: '', lg: '' },
};

const LAYER_CLASS: Record<SheetLayer, string> = {
    modal: 'z-modal',
    'modal-top': 'z-modal-top',
};

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

// Open sheets, bottom → top. Escape on the document closes only the topmost one — even when
// focus never made it into the panel (e.g. the user clicked the page or the tab was inactive).
const openSheets: { close: () => void; dismissible: () => boolean }[] = [];
let escapeListenerInstalled = false;
const ensureEscapeListener = () => {
    if (escapeListenerInstalled || typeof document === 'undefined') return;
    escapeListenerInstalled = true;
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        const top = openSheets[openSheets.length - 1];
        if (!top || !top.dismissible()) return;
        e.preventDefault();
        top.close();
    });
};

// Body scroll lock shared by every open sheet (nested sheets must not unlock early).
let lockCount = 0;
let savedOverflow = '';
let savedPaddingRight = '';
const lockBody = () => {
    if (typeof document === 'undefined') return;
    if (lockCount++ === 0) {
        const scrollbar = window.innerWidth - document.documentElement.clientWidth;
        savedOverflow = document.body.style.overflow;
        savedPaddingRight = document.body.style.paddingRight;
        document.body.style.overflow = 'hidden';
        if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    }
};
const unlockBody = () => {
    if (typeof document === 'undefined') return;
    if (--lockCount <= 0) {
        lockCount = 0;
        document.body.style.overflow = savedOverflow;
        document.body.style.paddingRight = savedPaddingRight;
    }
};

export const Sheet: React.FC<SheetProps> = ({
    open,
    onClose,
    children,
    variant = 'center',
    size = 'md',
    layer = 'modal',
    title,
    headerExtra,
    header,
    footer,
    dismissible = true,
    hideClose = false,
    className = '',
    bodyClassName = '',
    labelledBy,
    initialFocusRef,
    closeLabel = 'Close',
}) => {
    const panelRef = useRef<HTMLDivElement>(null);
    const previouslyFocused = useRef<HTMLElement | null>(null);
    const titleId = useId();
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const dismissibleRef = useRef(dismissible);
    dismissibleRef.current = dismissible;

    // Scroll lock + focus restore + registration in the open-sheet stack (for Escape)
    useLayoutEffect(() => {
        if (!open) return;
        previouslyFocused.current = (document.activeElement as HTMLElement) ?? null;
        lockBody();
        ensureEscapeListener();
        const entry = { close: () => onCloseRef.current(), dismissible: () => dismissibleRef.current };
        openSheets.push(entry);
        return () => {
            const i = openSheets.indexOf(entry);
            if (i >= 0) openSheets.splice(i, 1);
            unlockBody();
            previouslyFocused.current?.focus?.();
        };
    }, [open]);

    // Initial focus
    useEffect(() => {
        if (!open) return;
        const frame = requestAnimationFrame(() => {
            const target = initialFocusRef?.current
                ?? panelRef.current?.querySelector<HTMLElement>('[data-autofocus]')
                ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)
                ?? panelRef.current;
            target?.focus?.({ preventScroll: true });
        });
        return () => cancelAnimationFrame(frame);
    }, [open, initialFocusRef]);

    // Tab trap (Escape: see ensureEscapeListener)
    const onKeyDown = useCallback((e: React.KeyboardEvent) => {
        // Events from a sheet nested inside this one (layer="modal-top") are its business.
        if (!panelRef.current || !panelRef.current.contains(e.target as Node)) return;
        if (e.key !== 'Tab') return; // Escape is handled once, at document level, for the topmost sheet
        const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
            .filter(el => el.offsetParent !== null || el === document.activeElement);
        if (nodes.length === 0) { e.preventDefault(); return; }
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && (document.activeElement === first || !panelRef.current.contains(document.activeElement))) {
            e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault(); first.focus();
        }
    }, []);

    if (!open || typeof document === 'undefined') return null;

    const isBottom = variant === 'bottom';
    const isFull = variant === 'full';
    const panelShape = isFull ? 'h-[100dvh] w-full'
        : isBottom
        ? 'w-full rounded-t-[28px] md:rounded-[28px] max-h-[92dvh] md:max-h-[85dvh] shadow-xl animate-sheet-up md:animate-scale-in'
        : 'w-full rounded-[28px] max-h-[90dvh] shadow-xl animate-scale-in';

    return createPortal(
        <div
            className={`fixed inset-0 ${LAYER_CLASS[layer]} flex justify-center ${isFull ? '' : isBottom ? 'items-end md:items-center md:p-4' : 'items-center p-4'}`}
            onKeyDown={onKeyDown}
        >
            <div
                className="absolute inset-0 bg-gray-900/45 animate-fade-in"
                onClick={dismissible ? onClose : undefined}
                aria-hidden="true"
            />
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : labelledBy}
                tabIndex={-1}
                className={`relative bg-white flex flex-col overflow-hidden outline-none ${panelShape} ${SIZE_CLASS[variant][size]} ${className}`}
            >
                {header && <div className="flex-shrink-0 pt-safe">{header}</div>}
                {title !== undefined && (
                    <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 flex-shrink-0">
                        <h2 id={titleId} className="min-w-0 text-xl font-bold leading-snug tracking-[-0.01em] text-gray-900">{title}</h2>
                        <div className="flex items-center gap-2">
                            {headerExtra}
                            {!hideClose && (
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label={closeLabel}
                                    className="grid h-11 w-11 -mr-2 place-items-center rounded-full text-gray-900 hover:bg-gray-100 transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
                                >
                                    <X size={20} />
                                </button>
                            )}
                        </div>
                    </div>
                )}
                <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${title !== undefined ? 'px-5' : ''} ${/\bp[by]?-/.test(bodyClassName) ? '' : footer ? 'pb-5' : 'pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] md:pb-5'} ${bodyClassName}`}>
                    {children}
                </div>
                {footer && (
                    <div className="flex-shrink-0 px-5 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] md:pb-4 border-t border-gray-200 bg-white">
                        {footer}
                    </div>
                )}
            </div>
        </div>,
        document.body,
    );
};

/** Small confirm dialog stacked above whatever is open. */
export interface ConfirmSheetProps {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: React.ReactNode;
    description?: React.ReactNode;
    confirmLabel: string;
    cancelLabel: string;
    destructive?: boolean;
    busy?: boolean;
    icon?: React.ReactNode;
}

export const ConfirmSheet: React.FC<ConfirmSheetProps> = ({
    open, onClose, onConfirm, title, description, confirmLabel, cancelLabel, destructive = false, busy = false, icon,
}) => (
    <Sheet open={open} onClose={onClose} size="sm" layer="modal-top" labelledBy="confirm-sheet-title" bodyClassName="p-6">
        <h3 id="confirm-sheet-title" className="flex items-start gap-2.5 text-xl font-bold leading-snug tracking-[-0.01em] text-gray-900">
            {icon && <span className={`mt-0.5 flex-shrink-0 ${destructive ? 'text-red-600' : 'text-gray-900'}`}>{icon}</span>}
            <span className="min-w-0">{title}</span>
        </h3>
        {description && <p className="mt-2 text-[15px] leading-snug text-gray-600">{description}</p>}
        {/* Side by side when both fit, one under the other when the words are long. */}
        <div className="mt-6 flex flex-wrap-reverse gap-2.5">
            <Button variant="secondary" className="flex-[1_0_auto] !px-4" onClick={onClose}>{cancelLabel}</Button>
            <Button variant={destructive ? 'danger' : 'primary'} className="flex-[1_0_auto] !px-4" onClick={onConfirm} loading={busy} data-autofocus>{confirmLabel}</Button>
        </div>
    </Sheet>
);
