/**
 * Local development API server.
 *
 * Runs the same Express app that Vercel serves from api/index.ts.
 *   npm run server
 * Vite proxies /api/* to this server (see vite.config.ts).
 */
import 'dotenv/config';
import type { Request, Response } from 'express';
import { createApp } from '../api/_lib/app';
// Standalone Vercel functions; vercel.json gives them their public addresses, repeated here.
import feed from '../api/feed';
import llms from '../api/llms-full';
import rss from '../api/rss';
import sitemap from '../api/sitemap';

const PORT = Number(process.env.PORT) || 3000;
type Handler = (req: any, res: any) => unknown;
/** What the address holds goes into the query, as a rewrite does it. */
const as = (handler: Handler, name?: string) => (req: Request, res: Response) => { void handler({ query: { ...req.query, ...(name ? { [name]: req.params[0] } : {}) } }, res); };

const app = createApp({
    extraRoutes: app => {
        app.get('/sitemap.xml', as(sitemap));
        app.get(/^\/sitemap-([a-z0-9-]+)\.xml$/, as(sitemap, 'part'));
        app.get('/llms.txt', (req, res) => { Object.defineProperty(req, 'query', { value: { de: 'llms' } }); return llms(req, res); });
        app.get('/llms-full.txt', as(llms));
        app.get(/^\/llms-(mayoreo[a-z0-9-]*)\.txt$/, as(llms, 'de'));
        app.get('/rss.xml', as(rss));
        app.get(/^\/rss-(guias|mayoreo[a-z0-9-]*)\.xml$/, as(rss, 'de'));
        app.get(/^\/feeds\/([^/]+)$/, as(feed, 'file'));
    },
});

app.listen(PORT, () => {
    console.log(`DESCU API listening on http://localhost:${PORT}`);
});
