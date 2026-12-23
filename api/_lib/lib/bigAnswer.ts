import { gzipSync } from 'node:zlib';

/** One answer of a Vercel function may have 4.5 MB; what is bigger goes out compressed, which everybody who reads catalogues understands. */
const MOST = 4_000_000;

export const sendText = (res: any, type: string, body: string): void => {
    res.setHeader('Content-Type', type);
    if (Buffer.byteLength(body) <= MOST) { res.status(200).send(body); return; }
    res.setHeader('Content-Encoding', 'gzip');
    res.status(200).send(gzipSync(body));
};
