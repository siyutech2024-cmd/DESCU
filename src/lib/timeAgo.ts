const MINUTE = 60, HOUR = 3600, DAY = 86_400;

/** "hace 3 horas", "3 days ago", "3个月前", in the reader's language. */
export const timeAgo = (at: number | string, language: string, now = Date.now()): string => {
    const seconds = Math.max(0, (now - new Date(at).getTime()) / 1000);
    if (!Number.isFinite(seconds)) return '';
    const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
    if (seconds < HOUR) return format.format(-Math.max(1, Math.round(seconds / MINUTE)), 'minute');
    if (seconds < DAY) return format.format(-Math.round(seconds / HOUR), 'hour');
    if (seconds < 30 * DAY) return format.format(-Math.round(seconds / DAY), 'day');
    if (seconds < 365 * DAY) return format.format(-Math.round(seconds / (30 * DAY)), 'month');
    return format.format(-Math.floor(seconds / (365 * DAY)), 'year');
};
