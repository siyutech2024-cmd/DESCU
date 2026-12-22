import type { Request } from 'express';

/**
 * Soft limits kept in memory by each server instance: plenty for a person, dull for a bot.
 * They protect the AI budget, not data; anything sensitive is checked elsewhere.
 */
const seen = new Map<string, number[]>();
const MAX_KEYS = 10_000;

export const withinLimit = (key: string, limit: number, windowMs: number, now = Date.now()): boolean => {
    const recent = (seen.get(key) ?? []).filter(at => now - at < windowMs);
    if (recent.length >= limit) return false;
    if (seen.size > MAX_KEYS) seen.clear();
    seen.set(key, [...recent, now]);
    return true;
};

/** Address of the caller as the platform reports it. */
export const callerAddress = (req: Pick<Request, 'headers' | 'socket'>): string => {
    const forwarded = req.headers['x-forwarded-for'];
    return (Array.isArray(forwarded) ? forwarded[0] : forwarded ?? '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
};

/** Rejects after `ms`, so a slow model never keeps somebody waiting. */
export const withTimeout = async <T>(work: Promise<T>, ms: number, what: string): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms} ms`)), ms); })]);
    } finally {
        clearTimeout(timer);
    }
};
