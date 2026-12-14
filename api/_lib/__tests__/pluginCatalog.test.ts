import { handleMcpMessage } from '../routes/agents';
import { supabase } from '../db/supabase';

jest.mock('../db/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));
const id = '1134fd06-6138-4c03-8bdf-de62726269b8';
const item = {
    id,
    title: 'Mochila azul',
    category: 'Clothing',
    price: 100,
    currency: 'MXN',
    status: 'active',
    country: 'MX',
    seller_name: 'Private',
    seller_email: 'private@example.com',
    location_name: 'Street',
    latitude: 19.54,
    longitude: -99.19,
};
const call = async (name: string, args: object): Promise<any> =>
    handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }, true);
beforeEach(() => jest.clearAllMocks());

test('plugin exposes only two bounded read-only tools', async () => {
    const m: any = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, true);
    expect(m.result.tools.map((t: any) => t.name)).toEqual(['search_listings', 'get_listing']);
    for (const t of m.result.tools) {
        expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
        expect(t.inputSchema.additionalProperties).toBe(false);
    }
    expect((await call('buy', {})).error.code).toEqual(-32602);
});
test.each([
    { lat: 1, lng: 2 },
    { radius_km: 1 },
    { sort: 'nearest' },
    { max_price: 1, min_price: 5 },
    { q: 'me@example.com' },
    { limit: 11 },
])('rejects invalid or private inputs %j', async (args) => {
    expect((await call('search_listings', { q: 'bolsa', ...args })).result.isError).toBe(true);
    expect(supabase.rpc).not.toHaveBeenCalled();
});
test('applies visibility checks and returns rounded distances without personal fields', async () => {
    const blocked = [
        { status: 'sold' },
        { deleted_at: 'today' },
        { currency: 'USD' },
        { country: 'US' },
        { is_promoted: true },
        { category: 'Services' },
        { title: 'Libro digital' },
        { description_es: 'test@example.com' },
        { description: 'WhatsApp 123456789' },
        { title: 'Mochila con tabaco' },
        { title: 'Libro pirata' },
    ];
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({ data: [...blocked.map((v) => ({ ...item, ...v })), item] });
    const r = await call('search_listings', {
        q: 'mochila',
        near_city: 'Ciudad de México',
        radius_km: 30,
        max_price: 120,
        delivery: 'shipping',
    });
    expect(supabase.rpc).toHaveBeenCalledWith(
        'search_products',
        expect.objectContaining({ p_country: 'MX', p_radius_km: 30, p_max_price: 120, p_delivery: 'shipping' }),
    );
    expect(r.result.structuredContent.results).toHaveLength(1);
    expect(r.result.structuredContent.results[0]).toMatchObject({ id, price: 100, approx_distance_km: 14 });
    expect(JSON.stringify(r)).not.toMatch(/seller|Private|Street|latitude|longitude|19.54|99.19/);
});
test('direct IDs use the same eligibility checks and suppress upstream errors', async () => {
    const query = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        is: jest.fn().mockReturnThis(),
        maybeSingle: jest
            .fn()
            .mockResolvedValueOnce({ data: { ...item, is_promoted: true } })
            .mockResolvedValueOnce({ data: item })
            .mockResolvedValueOnce({ error: new Error('private details') }),
    };
    (supabase.from as jest.Mock).mockReturnValue(query);
    expect((await call('get_listing', { id })).result.isError).toBe(true);
    expect((await call('get_listing', { id })).result.structuredContent.id).toBe(id);
    expect(JSON.stringify(await call('get_listing', { id }))).not.toContain('private details');
});
