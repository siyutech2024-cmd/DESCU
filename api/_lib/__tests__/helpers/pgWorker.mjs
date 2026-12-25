// A real PostgreSQL for the tests, in a thread of its own: it needs dynamic imports, which the test runner does not allow.
import { parentPort } from 'node:worker_threads';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';

const db = await PGlite.create({ extensions: { pg_trgm, unaccent } });
parentPort.on('message', async ({ id, sql, params }) => {
    try {
        const rows = params ? (await db.query(sql, params)).rows : (await db.exec(sql), []);
        parentPort.postMessage({ id, rows });
    } catch (err) {
        parentPort.postMessage({ id, error: { code: err.code, message: err.message } });
    }
});
parentPort.postMessage({ ready: true });
