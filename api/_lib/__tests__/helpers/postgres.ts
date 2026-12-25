import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

/** A real PostgreSQL in a thread of its own, for what only a database can say. Close it after the tests. */
export type Rows = Record<string, any>[];
export const migration = (name: string): string => readFileSync(join(__dirname, '../../../../database/migrations', name), 'utf8');

export const openPostgres = async () => {
    const worker = new Worker(join(__dirname, 'pgWorker.mjs')), waiting = new Map<number, { ok: (rows: Rows) => void; no: (err: unknown) => void }>();
    let turn = 0;
    await new Promise<void>((ok, no) => {
        worker.on('error', no);
        worker.on('message', (m: { ready?: boolean; id: number; rows: Rows; error?: { code?: string; message: string } }) => {
            if (m.ready) return ok();
            const one = waiting.get(m.id);
            waiting.delete(m.id);
            if (m.error) one?.no(Object.assign(new Error(m.error.message), { code: m.error.code })); else one?.ok(m.rows);
        });
    });
    /** Several statements at once answer nothing; a question does. */
    const sql = (text: string, params: unknown[] | undefined = /^\s*select/i.test(text) ? [] : undefined) => new Promise<Rows>((ok, no) => { const id = ++turn; waiting.set(id, { ok, no }); worker.postMessage({ id, sql: text, params }); });
    return { sql, close: () => worker.terminate() };
};
