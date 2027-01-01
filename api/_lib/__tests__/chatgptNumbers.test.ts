process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import type { AddressInfo } from 'node:net';
import type express from 'express';
import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale } from './helpers/wholesaleDb';
import { wholesaleGoods } from './helpers/wholesaleGoods';

jest.mock('@supabase/supabase-js', () => ({ createClient: () => jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import llms from '../../llms-full';
import prerender from '../../prerender';
import { createApp } from '../app';
import { chatgptReport } from '../services/chatgptService';

jest.setTimeout(60_000);
afterAll(closeWholesale);

const PERSON = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', READER = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
const settled = () => new Promise(on => setTimeout(on, 20));
const signs = () => db.site_events.filter(e => e.side === 'gpt').map(e => [e.name, e.path, e.extra]);
/** Calls a page function the way Vercel does. */
const read = (handler: (req: any, res: any) => unknown, query: Record<string, unknown>, ua: string) => {
    const res: any = { setHeader: () => res, status: () => res, send: () => res, write: () => true, end: () => res, on: () => res, once: () => res, emit: () => true, removeListener: () => res };
    return handler({ query, headers: { 'user-agent': ua } }, res);
};
let server: ReturnType<express.Express['listen']>;
const call = (path: string, init: RequestInit = {}) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { redirect: 'manual', ...init });
beforeAll(async () => { server = (createApp() as express.Express).listen(0); await new Promise(on => server.once('listening', on)); });
afterAll(() => { server.close(); });
beforeEach(() => { resetDb({ site_events: [], wholesale_orders: [], wholesale_products: wholesaleGoods(), products: [], site_pages: [], system_settings: [] }); });

describe('what ChatGPT does before somebody comes', () => {
    it('a short address that a person takes is noted with the site it stood on; previews of the link are not', async () => {
        await call('/chatgpt/papeleria', { headers: { 'user-agent': PERSON, referer: 'https://l.facebook.com/l.php?u=x' } });
        await call('/chatgpt', { headers: { 'user-agent': PERSON } });
        for (const ua of ['WhatsApp/2.23.20.0', 'facebookexternalhit/1.1', READER]) await call('/chatgpt', { headers: { 'user-agent': ua } });
        await settled();
        expect(signs()).toEqual([['open', '/chatgpt/papeleria', { from: 'facebook.com' }], ['open', '/chatgpt', {}]]);
        // Without a visitor: no other number of the back office counts them.
        for (const e of db.site_events) { expect(e.visitor ?? null).toBeNull(); expect(e.source ?? null).toBeNull(); }
    });
    it('a page it reads for somebody is noted, a page for other readers is not', async () => {
        await read(prerender, { path: '/mayoreo/M-0001' }, READER);
        await read(prerender, { path: '/mayoreo', tienda: 'papeleria', monto: '2700' }, READER);
        await read(prerender, { path: '/mayoreo', tienda: 'x"><b>' }, READER);
        await read(llms, { de: 'mayoreo' }, READER);
        for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1)', 'OAI-SearchBot/1.0', 'GPTBot/1.2', PERSON]) await read(prerender, { path: '/mayoreo/M-0001' }, ua);
        await settled();
        expect(signs().map(s => s[1])).toEqual(['/mayoreo/M-0001', '/mayoreo?tienda=papeleria', '/mayoreo', '/llms-mayoreo.txt']);
    });
    it('the plugin keeps its promise to store nothing', async () => {
        await call('/api/chatgpt/mcp', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'openai-mcp/1.0.0' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_wholesale', arguments: { query: 'secreto' } } }) });
        await settled();
        expect(db.site_events).toEqual([]);
    });
});

it('the report: who came, by which page, what they looked at and ordered, day by day', async () => {
    const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString(), from = 'chatgpt.com';
    const event = (name: string, visitor: string, minutes: number, more: object = {}) => ({ id: db.site_events.length + 1, name, side: 'mayoreo', visitor, visit: `visit-${visitor}`, at: at(minutes), path: '/mayoreo/M-0001', items: null, source: from, extra: null, ...more });
    db.site_events.push(event('page', 'a', 9));
    db.site_events.push(event('view', 'a', 8, { items: ['M-0001'] }), event('page', 'a', 7, { path: '/mayoreo' }), event('add', 'a', 6, { items: ['M-0001'] }), event('lead', 'a', 5, { items: ['M-0001', 'M-0002'] }));
    db.site_events.push(event('page', 'b', 4, { source: 'chatgpt.com / catalogo / cuadernos' }), event('click', 'b', 3, { source: 'chatgpt.com / catalogo / cuadernos', items: ['M-0002'] }), event('page', 'c', 3, { source: 'google.com' }), event('page', 'd', 60 * 24 * 40));
    db.site_events.push({ id: 90, name: 'open', side: 'gpt', visitor: null, at: at(2), path: '/chatgpt/papeleria', extra: {} }, { id: 91, name: 'read', side: 'gpt', visitor: null, at: at(2), path: '/mayoreo', extra: {} }, { id: 92, name: 'read', side: 'gpt', visitor: null, at: at(1), path: '/mayoreo', extra: {} });
    // Two advertisements, one way.
    db.site_events.push(event('page', 'e', 2, { source: 'chatgpt.com / anuncio / 777 / 1', path: '/mayoreo' }), event('lead', 'e', 1, { source: 'chatgpt.com / anuncio / 777 / 2' }));
    const order = (n: number, status: string, came: string | undefined) => ({ id: `o-${n}`, number: `0101-AAA${n}`, status, total: 100 * n, created_at: at(2), history: [{ status: 'new', at: at(2), ...(came ? { from: came } : {}) }] });
    db.wholesale_orders.push(order(1, 'paid', from), order(2, 'new', `${from} / catalogo / cuadernos`), order(3, 'paid', 'facebook / grupo'), order(4, 'replaced', from), order(5, 'new', undefined));
    const r = (await chatgptReport(7))!;
    expect(r.totals).toEqual({ visitors: 3, lookers: 2, adders: 1, leaders: 2, orders: 2, value: 300, paid: 1, opened: 1, read: 2 });
    expect(r.ways).toEqual([
        { from: 'chatgpt.com', visitors: 1, adders: 1, leaders: 1, orders: 1 },
        { from: 'chatgpt.com / catalogo', visitors: 1, adders: 0, leaders: 0, orders: 1 },
        { from: 'chatgpt.com / anuncio', visitors: 1, adders: 0, leaders: 1, orders: 0 },
    ]);
    expect(r.days).toHaveLength(7);
    expect(r.days.reduce((n, d) => n + d.read, 0)).toBe(2);
    expect(r.landings).toEqual([{ name: '/mayoreo/M-0001', times: 2 }, { name: '/mayoreo', times: 1 }]);
    expect(r.items).toMatchObject([{ item: 'M-0001', title: 'Libreta pasta dura A5', looked: 1, listed: 1, asked: 1 }, { item: 'M-0002', looked: 1, listed: 0, asked: 1 }]);
    expect(r.opened).toEqual([{ name: '/chatgpt/papeleria', times: 1 }]);
    expect(r.read).toEqual([{ name: '/mayoreo', times: 2 }]);
});
