import { Capacitor } from '@capacitor/core';
import { useCopy } from '@/i18n/useCopy';
import { notify } from './toast';

/** Opens the camera through a file field that has `capture`. The photo arrives in the field's onChange. */
export const useCamera = () => {
    const c = useCopy();
    return (field: HTMLInputElement | null): void => {
        if (!field) return;
        const asked = Date.now();
        // In the app, a field that gives up at once means the camera is switched off for DESCU:
        // Android stops asking after the second no.
        if (Capacitor.isNativePlatform()) {
            field.addEventListener('cancel', () => {
                if (Date.now() - asked < 500) notify.error(c('Permite la cámara a DESCU en los ajustes de tu teléfono.', "Allow DESCU to use the camera in your phone's settings.", '请在手机设置里允许 DESCU 使用相机。'));
            }, { once: true });
        }
        field.click();
    };
};
