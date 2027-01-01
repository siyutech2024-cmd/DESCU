process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import type { AddressInfo } from 'node:net';
import type express from 'express';
// What it notes about these visits is tested in chatgptNumbers.test.ts.
jest.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }) }));

import { createApp } from '../app';
import { CHATGPT_CHAT, chatgptLink } from '../domain/askChatGPT';
import { SHOP_TYPES } from '../domain/shops';

describe('the short addresses that lead to ChatGPT', () => {
    it('every kind of shop has its question, with the page where its order is put together and one parcel on top', () => {
        for (const shop of SHOP_TYPES) {
            const link = new URL(chatgptLink(shop)), question = link.searchParams.get('q')!;
            expect(link.origin + link.pathname).toBe('https://chatgpt.com/');
            expect([...link.searchParams.keys()]).toEqual(['q']);
            expect(question).toMatch(/^Tengo una? [a-záéíóú ]+ en México y 3,000 pesos para surtir\. /);
            // Followed by a space: with a comma at its end the address would not open.
            expect(question).toContain(`https://descu.ai/mayoreo?tienda=${shop}&monto=2700 `);
            expect(question).toContain('suma 300 pesos de envío');
        }
        for (const other of [undefined, '', 'nada', 'constructor', ['papeleria']]) expect(chatgptLink(other)).toBe(CHATGPT_CHAT);
    });
    it('/chatgpt opens the chat of DESCU, /chatgpt/{shop} the question', async () => {
        const server = (createApp() as express.Express).listen(0);
        try {
            await new Promise(on => server.once('listening', on));
            const to = async (path: string) => { const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { redirect: 'manual' }); return [res.status, res.headers.get('location'), res.headers.get('x-robots-tag')]; };
            expect(await to('/chatgpt')).toEqual([302, CHATGPT_CHAT, 'noindex']);
            expect(await to('/chatgpt/papeleria')).toEqual([302, chatgptLink('papeleria'), 'noindex']);
            expect(await to('/chatgpt/otra')).toEqual([302, CHATGPT_CHAT, 'noindex']);
        } finally { server.close(); }
    });
});
