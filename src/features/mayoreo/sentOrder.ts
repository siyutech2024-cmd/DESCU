import { API_BASE_URL } from '@/services/apiConfig';
import { cameFrom } from '@/lib/cameFrom';
import { broughtBy } from './partner';
import type { Language } from '@/types';
import { newOrderNumber } from '../../../api/_lib/domain/wholesaleOrders';

/**
 * The list that goes out by WhatsApp is also recorded for the sales team, under the number the message carries.
 * WhatsApp opens at once either way; what could not be recorded (no signal) is tried again at the next visit.
 */
const KEY = 'descu.mayoreo.sent.v1';
const DAY = 86_400_000;
/** The same list pressed again within this time is the same order. */
const SAME = 7 * DAY;
/** A changed list within this time corrects the last one; later it is another order. */
const CORRECTS = DAY;

interface Sent { number: string; list: string; shop: string | null; city: string; /** Digits, with the country. Not there in lists sent before it was asked. */ phone?: string; language: Language; replaces: string | null; at: number; recorded: boolean }

export const lastSent = (): Sent | null => {
    try {
        const sent = JSON.parse(localStorage.getItem(KEY) || 'null');
        return sent && typeof sent.number === 'string' && typeof sent.list === 'string' && typeof sent.at === 'number' && Date.now() - sent.at < SAME ? sent : null;
    } catch {
        return null;
    }
};
const remember = (sent: Sent) => { try { localStorage.setItem(KEY, JSON.stringify(sent)); } catch { /* it still goes out by WhatsApp */ } };

/** The number for a list: the same one while the list and the telephone stay the same. */
export const numberFor = (list: string, phone = ''): string => {
    const last = lastSent();
    return last?.list === list && (last.phone ?? '') === phone ? last.number : newOrderNumber();
};

const record = async (sent: Sent) => {
    try {
        const { number, list, shop, city, phone, language, replaces } = sent;
        const res = await fetch(`${API_BASE_URL}/api/mayoreo/orders`, {
            method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ number, list, shop, city, phone, language, replaces, from: cameFrom(), partner: broughtBy() }),
        });
        // Refused for good (nothing on sale any more) is settled as well; only a failure is worth another try.
        if ((res.ok || res.status === 400) && lastSent()?.number === number) remember({ ...sent, recorded: true });
    } catch { /* tried again at the next visit */ }
};

/** Call when WhatsApp is opened with the list. */
export const sendOrder = (order: { number: string; list: string; shop: string | null; city: string; phone?: string; language: Language }) => {
    const last = lastSent();
    if (last?.number === order.number && last.recorded) return;
    const corrected = last && last.number !== order.number && Date.now() - last.at < CORRECTS ? last.number : null;
    const sent: Sent = { ...order, replaces: last?.number === order.number ? last.replaces : corrected, at: Date.now(), recorded: false };
    remember(sent);
    void record(sent);
};

export const recordAgain = () => {
    const last = lastSent();
    if (last && !last.recorded) void record(last);
};
