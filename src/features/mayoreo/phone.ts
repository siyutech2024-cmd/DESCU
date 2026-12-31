import { phoneOf } from '../../../api/_lib/domain/contact';

export { phoneShown } from '../../../api/_lib/domain/contact';

/**
 * What a customer typed, as a WhatsApp number one can write to: digits with the country, or ''.
 * Mexico has ten digits; one more or less without a "+" is a slip, and then nobody could be answered.
 */
export const readPhone = (typed: string): string => {
    const said = typed.trim(), phone = phoneOf(said), digits = said.replace(/\D/g, '');
    if (!phone || /^(\d)\1+$/.test(digits)) return '';
    return /^[2-9]\d{9}$/.test(digits) || /^(521?[2-9]\d{9}|1[2-9]\d{9})$/.test(digits) || /^(\+|00)/.test(said) ? phone : '';
};

/** The number of whoever orders from this device: asked with the first list, used for the next ones. */
const KEY = 'descu.mayoreo.phone.v1';
export const savedPhone = (): string => { try { return phoneOf(localStorage.getItem(KEY) ?? '') ?? ''; } catch { return ''; } };
export const keepPhone = (phone: string): void => { try { localStorage.setItem(KEY, phone); } catch { /* asked again next time */ } };
