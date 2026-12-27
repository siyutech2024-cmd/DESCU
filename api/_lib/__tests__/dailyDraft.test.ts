import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale } from './helpers/wholesaleDb';
import { wholesaleGoods } from './helpers/wholesaleGoods';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));
const answers: any[] = [], asked: string[] = [];
jest.mock('../lib/gemini', () => ({ isAiConfigured: () => true, generateJson: async ({ contents }: { contents: string }) => { asked.push(contents); return answers.shift(); } }));

import { dailyDraft, forShops, holidaysAhead, typedIntoGoogle } from '../services/dailyDraft';
import { inChinese, soundLinks } from '../services/draftService';

jest.setTimeout(60_000);
afterAll(closeWholesale);
const now = new Date('2026-12-25T11:40:00Z');
const text = (over = {}) => ({ title: 'Qué vender el 14 de febrero', slug: 'que-vender-14-de-febrero', description: 'Detalles chicos.', body: 'Vende detalles.\n\n{{mayoreo: papeleria, 4}}', faq: [{ q: '¿Cuándo?', a: 'En enero.' }], category: 'papeleria', ...over });
beforeEach(() => {
    answers.length = asked.length = 0;
    jest.spyOn(global, 'fetch').mockImplementation(async () => new Response(JSON.stringify(['qué vender en', ['qué vender en enero', 'qué vender en la escuela']])));
    resetDb({ wholesale_products: wholesaleGoods(), site_pages: [], system_settings: [], hot_words: [{ day: '2026-12-24', word: 'termo de acero', traffic: 500, news: null, goods: 1, listings: 0 }], search_days: [] });
});

it('writes one draft a day, from what is searched, what comes up and what we have', async () => {
    answers.push({ kind: 'guia', subject: 'Qué vender el 14 de febrero', keyword: 'Que vender 14 de febrero' }, text());
    expect(await dailyDraft(now)).toEqual({ made: true, kind: 'guia', title: 'Qué vender el 14 de febrero' });
    expect(db.site_pages).toEqual([expect.objectContaining({ kind: 'guia', slug: 'que-vender-14-de-febrero', status: 'draft', keyword: 'que vender 14 de febrero', category: 'papeleria' })]);
    expect(asked[0]).toContain('14 de febrero in 51 days');
    expect(asked[0]).toContain('termo de acero | 500 | 1 | 0');
    expect(asked[0]).toContain('qué vender en la escuela');
    expect(await dailyDraft(now)).toEqual({ made: false, why: 'already written today' });
});
it('does not write about the same thing twice', async () => {
    db.site_pages.push({ kind: 'guia', slug: 'que-vender-el-14-de-febrero', title: 'Qué vender el 14 de febrero', keyword: null, status: 'published' });
    answers.push({ kind: 'guia', subject: 'Qué vender 14 de febrero', keyword: 'x y' }, { kind: 'busco', subject: 'Lavadora usada', keyword: 'lavadora usada' }, text({ title: 'Busco una lavadora usada', slug: 'lavadora-usada', q: undefined, words: [] }));
    // Every sixth day may be about something used.
    expect(await dailyDraft(new Date('2026-12-24T11:40:00Z'))).toMatchObject({ made: true, kind: 'busco' });
    expect(asked[0]).toContain('- "busco"');
    expect(db.site_pages[1]).toMatchObject({ q: 'lavadora', words: ['lavadora'], status: 'draft' });
});
it('writes for shops on five days of six', async () => {
    expect(Array.from({ length: 12 }, (_, i) => forShops(new Date(now.getTime() + i * 86_400_000))).filter(Boolean)).toHaveLength(10);
    answers.push({ kind: 'busco', subject: 'Lavadora usada', keyword: 'lavadora usada' }, { kind: 'guia', subject: 'Qué vender el 14 de febrero', keyword: 'que vender' }, text());
    expect(await dailyDraft(now)).toMatchObject({ made: true, kind: 'guia' });
    expect(asked[0]).not.toContain('- "busco"');
    expect(asked[0]).toContain('nothing about used things');
});
it('rests when it is switched off or nobody reads what it wrote', async () => {
    db.system_settings.push({ setting_key: 'daily_draft', setting_value: 'false' });
    expect(await dailyDraft(now)).toMatchObject({ made: false, why: 'switched off' });
    db.system_settings[0].setting_value = 'true';
    for (let i = 0; i < 12; i++) db.site_pages.push({ kind: 'guia', slug: `x-${i}`, title: `X ${i}`, keyword: null, status: 'draft' });
    expect(await dailyDraft(now)).toMatchObject({ made: false, why: 'enough drafts are waiting' });
    expect(asked).toEqual([]);
});
it('knows what comes in time to buy stock for it, and goes on without Google', async () => {
    expect(holidaysAhead(now).map(h => h.name)).toEqual(['Día de la Candelaria', '14 de febrero']);
    expect(holidaysAhead(new Date('2026-07-01T00:00:00Z')).map(h => h.name)).toEqual(['regreso a clases']);
    expect(await typedIntoGoogle(now, async () => { throw new Error('no'); })).toEqual([]);
});
it('links only to addresses that exist', () => {
    expect(soundLinks('Mira [mochilas](/mayoreo/mochilas), [globos](https://descu.ai/mayoreo/c/globos) y [todo](/mayoreo).')).toBe('Mira [mochilas](/mayoreo/c/mochilas), [globos](/mayoreo/c/globos) y [todo](/mayoreo).');
    expect(soundLinks('[Vende](/?sell=1), [gana](/mayoreo/socios), [pide](/busco), [un estudio](https://x.com/y) y [esto](/mayoreo/nada).')).toBe('[Vende](/?sell=1), [gana](/mayoreo/socios), [pide](/busco), un estudio y esto.');
});
it('says in Chinese what a text says, with its goods in their places', async () => {
    const page = { title: 'Qué vender', description: 'Detalles.', body: 'Vende.\n\n{{mayoreo: papeleria, 4}}\n\nY más.\n\n{{cuenta: M-0001, 35}}', faq: [{ q: '¿Cuándo?', a: 'En enero.' }] };
    answers.push({ title: '卖什么', description: '小礼物。', body: '卖小东西。\n\n{{0}}\n\n还有。\n\n{{1}}\n\n{{7}}', faq: [{ q: '什么时候？', a: '一月。' }] });
    expect(await inChinese(page)).toEqual({ title: '卖什么', description: '小礼物。', body: '卖小东西。\n\n{{mayoreo: papeleria, 4}}\n\n还有。\n\n{{cuenta: M-0001, 35}}', faq: [{ q: '什么时候？', a: '一月。' }] });
    expect(asked[0]).not.toContain('mayoreo: papeleria');
    answers.push({ title: '卖什么', body: '' });
    await expect(inChinese(page)).rejects.toThrow('nothing usable');
});
