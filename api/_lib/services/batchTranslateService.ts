import { asyncHandler } from '../lib/http.js';
import { countMissingTranslations, fillMissingTranslations } from './productTranslation.js';

/** Small enough to finish well inside one request; the back office calls it until nothing is left. */
const BATCH = 12;

/** GET /api/admin/batch-translate → how many live listings are missing a language. */
export const missingTranslations = asyncHandler(async (_req, res) => {
    res.json({ remaining: await countMissingTranslations() });
});

/** POST /api/admin/batch-translate → translates one batch. */
export const batchTranslateProducts = asyncHandler(async (_req, res) => {
    const done = await fillMissingTranslations(BATCH);
    res.json({ ...done, remaining: await countMissingTranslations() });
});
