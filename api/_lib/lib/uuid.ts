const SHAPE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export const isUuid = (value: unknown): value is string => typeof value === 'string' && SHAPE.test(value);

/**
 * The distinct ids that Postgres accepts for a uuid column.
 *
 * Some tables keep ids as text (`conversations.product_id`, `user1_id`, `user2_id`, `reports.target_id`),
 * and rows from the first test version hold things like "mock-270". One such value in `.in('id', …)`
 * makes Postgres refuse the whole lookup, so every list built from text ids goes through here.
 */
export const uuidsOf = (values: Iterable<unknown>): string[] => [...new Set(values)].filter(isUuid);
