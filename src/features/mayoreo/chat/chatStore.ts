import { API_BASE_URL } from '@/services/apiConfig';
import { ApiError } from '@/lib/api/client';
import { CHAT_KEY, type ChatMessage, type ChatNews } from '../../../../api/_lib/domain/wholesaleChat';

/**
 * What this browser keeps of its conversation with the wholesale team: the key that opens it. The conversation itself is on
 * the server. Whoever empties the browser begins a new one, or comes back through a link the team sends.
 */
const KEY = 'descu.mayoreo.chat.v1';
export interface Kept {
    key?: string;
    /** The key for the next one, see `spare`. */ spare?: string;
    /** The last order that is in the conversation. */ order?: string;
    /** What the note beside the button said when it was put away: only something new shows it again. */ quiet?: string;
    /** Said no to leaving a number. */ asked?: boolean;
}
const kept = (): Kept => {
    try {
        const k = JSON.parse(localStorage.getItem(KEY) || 'null') as Kept | null;
        const good = (key: unknown) => (typeof key === 'string' && CHAT_KEY.test(key) ? key : undefined);
        return k && typeof k === 'object' ? { ...k, key: good(k.key), spare: good(k.spare) } : {};
    } catch {
        return {};
    }
};
/** For browsers that keep nothing it lasts as long as the page. */
let here: Kept | null = null;
/** Read each time: the same conversation may be open in another tab. */
export const now = (): Kept => here ?? kept();
export const keep = (change: Kept): Kept => {
    const next = { ...now(), ...change };
    try { localStorage.setItem(KEY, JSON.stringify(next)); here = null; } catch { here = next; }
    return next;
};
/** The key for the conversation that may begin now. It is kept before it is sent, so that an answer that gets lost takes nothing with it. */
export const spare = (): string => {
    const has = now().spare;
    if (has) return has;
    const made = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    keep({ spare: made });
    return made;
};

/** Tells a message from every other one: the same one sent again is there once. */
export const newMark = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');

/** `leaving`: the page goes away, and the request has to arrive all the same. */
export const post = async <T>(path: string, body: object, leaving = false): Promise<T> => {
    const res = await fetch(`${API_BASE_URL}/api/mayoreo/chat${path}`, { method: 'POST', keepalive: leaving, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const said = await res.json().catch(() => null) as (T & { error?: string }) | null;
    if (!res.ok || !said) throw new ApiError(res.status, said?.error ?? `HTTP ${res.status}`, said);
    return said;
};
export type Sent = { message: ChatMessage; key?: string };
export type { ChatNews };

/** Two lists of the same conversation as one, in order; what came later counts. */
export const joined = (a: ChatMessage[], b: ChatMessage[]): ChatMessage[] => [...new Map([...a, ...b].map(m => [m.id, m])).values()].sort((x, y) => x.id - y.id);

/** A photo small enough to send from anywhere, as base64. */
export const smallPhoto = async (file: File, most = 1600): Promise<string> => {
    const address = URL.createObjectURL(file);
    try {
        const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('not a photo')); i.src = address; });
        const scale = Math.min(1, most / Math.max(img.naturalWidth, img.naturalHeight, 1)), canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const on = canvas.getContext('2d')!;
        on.fillStyle = '#fff';
        on.fillRect(0, 0, canvas.width, canvas.height);
        on.drawImage(img, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.8, 0.65, 0.5]) {
            const data = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
            // The server takes 4.5 MB in one piece; most photos are a tenth of that.
            if (data.length < 3_500_000) return data;
        }
        throw new Error('too large');
    } finally {
        URL.revokeObjectURL(address);
    }
};
