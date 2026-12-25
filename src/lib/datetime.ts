/** A Date as the value of a `datetime-local` input, in the device's own time zone. */
export const toLocalInputValue = (date: Date): string => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** The time zone of this device, e.g. "America/Cancun". */
export const deviceZone = (): string | undefined => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; }
};
