import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { anySheetOpen } from '@/components/ui/openSheets';
import { canGoBack } from '@/lib/useBackNavigation';

/** What the phone's back button does: put away what is on top, else a page back, else leave the app. */
export const pressBack = (leave: () => void): void => {
    // Whatever closes with Escape on a computer closes with the back button on a phone.
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(escape);
    // Still open: it is saving or paying, and has to finish first.
    if (escape.defaultPrevented || anySheetOpen()) return;
    if (canGoBack()) window.history.back();
    else leave();
};

/** Android's back button (or gesture) inside the app. */
export const useBackButton = (): void => {
    useEffect(() => {
        if (!Capacitor.isNativePlatform()) return;
        const listener = CapacitorApp.addListener('backButton', () => pressBack(() => void CapacitorApp.minimizeApp()));
        return () => { void listener.then(handle => handle.remove()); };
    }, []);
};
