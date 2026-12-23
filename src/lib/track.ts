/**
 * Events for Google Analytics (the tag is in index.html), under its own names where it has them: add_to_cart,
 * generate_lead… They say which goods and which promotion bring orders. Nothing that names a person is sent.
 */
type Tag = (command: 'event', name: string, values?: Record<string, unknown>) => void;

export const track = (name: string, values?: Record<string, unknown>): void => {
    try {
        (window as unknown as { gtag?: Tag }).gtag?.('event', name, values);
    } catch { /* never in the way */ }
};
