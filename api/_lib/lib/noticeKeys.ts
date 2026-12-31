import { createECDH, createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

/**
 * Keys for telling people things, worked out from the secret the server already has, so there is nothing else to set up.
 * They stay the same as long as that secret does. VAPID_PRIVATE_KEY takes its place when somebody wants a key of their own.
 */
const secret = (): string => process.env.NOTICE_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const derive = (what: string): Buffer => Buffer.from(hkdfSync('sha256', secret(), 'descu', what, 32));

export interface PushKeys { publicKey: string; privateKey: string }
/** The pair browsers know this server by (P-256), or null without a secret. */
export const pushKeys = (): PushKeys | null => {
    const own = process.env.VAPID_PRIVATE_KEY?.trim();
    if (!own && !secret()) return null;
    const curve = createECDH('prime256v1');
    for (let turn = 0; turn < 5; turn++) {
        const d = own ? Buffer.from(own, 'base64url') : derive(`web push ${turn}`);
        // A handful of the 2^256 numbers are no key; then the next one is taken.
        try { curve.setPrivateKey(d); } catch { if (own) return null; continue; }
        return { publicKey: curve.getPublicKey().toString('base64url'), privateKey: d.toString('base64url') };
    }
    return null;
};

/** Signs the "no more e-mails" link, which works without signing in. */
export const stopKey = (userId: string): string => createHmac('sha256', derive('stop mail')).update(userId).digest('base64url').slice(0, 24);
export const isStopKey = (userId: string, key: string): boolean => {
    const right = Buffer.from(stopKey(userId)), said = Buffer.from(key);
    return !!secret() && right.length === said.length && timingSafeEqual(right, said);
};

/** Signs something this server gave out itself, so that it knows it again: `what` says what for. */
export const signatureOf = (what: string, text: string): string => createHmac('sha256', derive(what)).update(text).digest('base64url').slice(0, 20);
export const isSignature = (what: string, text: string, key: string): boolean => {
    const right = Buffer.from(signatureOf(what, text)), said = Buffer.from(key);
    return !!secret() && right.length === said.length && timingSafeEqual(right, said);
};
