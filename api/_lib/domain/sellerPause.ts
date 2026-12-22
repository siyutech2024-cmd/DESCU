/**
 * A listing the seller paused is `inactive` with this marker in review_note (the note it had
 * before is kept behind the marker). Only the marker lets it come back without a new review:
 * a listing an admin took down has none, and an admin's status change removes it.
 */
export const PAUSE_MARK = '[Vendedor-pausa]';

export const pausedNote = (note: string | null | undefined): string => `${PAUSE_MARK}${note ?? ''}`;

export const isPausedBySeller = (p: { status?: string | null; review_note?: string | null }): boolean =>
    p.status === 'inactive' && !!p.review_note?.startsWith(PAUSE_MARK);

export const noteBeforePause = (note: string): string | null => note.slice(PAUSE_MARK.length) || null;
