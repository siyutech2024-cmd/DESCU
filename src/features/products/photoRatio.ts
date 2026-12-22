/**
 * Width / height of a listing photo, read from its file name (uploads since December 2026 end in
 * `_1200x900.jpg`). Knowing it before the photo loads lets the feed keep each photo's proportions
 * without jumping. Older photos are shown square. Extremes are capped so one tall photo cannot
 * take over the page.
 */
export const photoRatio = (url: string | null | undefined): number => {
    const size = url?.match(/_(\d{2,5})x(\d{2,5})\.[a-z]{3,4}(?:$|\?)/i);
    if (!size) return 1;
    const ratio = Number(size[1]) / Number(size[2]);
    return Number.isFinite(ratio) && ratio > 0 ? Math.min(4 / 3, Math.max(3 / 4, ratio)) : 1;
};

/** Fills columns in reading order, always the shortest next, so adding a page never moves what is already there. */
export const splitColumns = <T,>(items: T[], columns: number, heightOf: (item: T) => number): T[][] => {
    const out: T[][] = Array.from({ length: Math.max(1, columns) }, () => []);
    const heights = out.map(() => 0);
    for (const item of items) {
        const shortest = heights.indexOf(Math.min(...heights));
        out[shortest].push(item);
        heights[shortest] += heightOf(item);
    }
    return out;
};
