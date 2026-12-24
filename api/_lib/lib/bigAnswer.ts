import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip, gzipSync } from 'node:zlib';

/** One answer of a Vercel function may have 4.5 MB; what is bigger goes out compressed, which everybody who reads catalogues understands. */
const MOST = 4_000_000;

export const sendText = (res: any, type: string, body: string): void => {
    res.setHeader('Content-Type', type);
    if (Buffer.byteLength(body) <= MOST) { res.status(200).send(body); return; }
    res.setHeader('Content-Encoding', 'gzip');
    res.status(200).send(gzipSync(body));
};

/**
 * The same for a text that is still being written, a catalogue read piece by piece: a short one goes out as it is, a long one
 * compressed and little by little, so that however long it gets it never has to fit into the memory or into one answer. When
 * reading fails before anything was sent, the error is the caller's; later the connection breaks, so that nobody takes half a
 * catalogue for a whole one.
 */
export const streamText = async (res: any, type: string, pieces: AsyncIterable<string>): Promise<void> => {
    const rest = pieces[Symbol.asyncIterator]();
    let held = '', done = false;
    while (!done && held.length < MOST / 2) {
        const next = await rest.next();
        done = !!next.done;
        if (!next.done) held += next.value;
    }
    if (done) { sendText(res, type, held); return; }
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Encoding', 'gzip');
    res.status(200);
    const all = async function* () { yield held; for (;;) { const next = await rest.next(); if (next.done) return; yield next.value; } };
    try { await pipeline(Readable.from(all(), { objectMode: false }), createGzip(), res); } catch (err) { console.error('[catalogue] sending stopped:', (err as Error).message); }
};
