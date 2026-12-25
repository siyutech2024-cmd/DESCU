import { migration, openPostgres, type Rows } from './helpers/postgres';

/** The migration on tables as they are in production (columns, types and checks read there on 2026-12-24). */
const TABLES = `
create role anon; create role authenticated; create role service_role;
create table public.orders (id uuid primary key default gen_random_uuid(), buyer_id uuid, seller_id uuid, product_id uuid, status varchar, order_type varchar, payment_method varchar, meetup_time timestamptz, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.price_negotiations (id uuid primary key default gen_random_uuid(), status varchar check (status in ('pending','accepted','rejected','countered')), expires_at timestamptz);
create table public.disputes (id uuid primary key default gen_random_uuid(), order_id uuid not null, created_by uuid not null, reason varchar not null, description text, status varchar);
create table public.products (id uuid primary key default gen_random_uuid(), title text, delivery_type text);
create table public.conversations (id uuid primary key default gen_random_uuid(), product_id text not null, user1_id text not null, user2_id text not null, updated_at timestamptz default now(), deleted_at timestamptz, deleted_by text[]);
create table public.messages (id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.conversations(id) on delete cascade, sender_id text not null, text text not null, is_read bool, created_at timestamptz default now(), deleted_at timestamptz,
  message_type varchar check (message_type::text = any (array['text','system','order_status','location','images','meetup_time','price_negotiation','price_negotiation_response']::text[])), content text);
create table public.system_settings (setting_key text primary key, setting_value text not null, description text, updated_at timestamptz default now(), created_at timestamptz default now());
insert into public.orders (id, buyer_id, product_id, status) values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-00000000000c', 'paid'), ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-00000000000c', 'paid');
`;
const NAME = '2026-12-25_deals_end.sql';
const ME = '00000000-0000-4000-8000-000000000001', ANA = '00000000-0000-4000-8000-000000000002';
const chat = (n: number) => `00000000-0000-4000-8000-0000000000c${n}`;
let pg: Awaited<ReturnType<typeof openPostgres>>;
beforeAll(async () => {
    pg = await openPostgres();
    await pg.sql(TABLES);
    await pg.sql(migration(NAME));
}, 60_000);
afterAll(() => pg.close());

it('can be run twice, and changes no row that was there', async () => {
    await pg.sql("update public.system_settings set setting_value = '290' where setting_key = 'shipping_fee_l'");
    await pg.sql(migration(NAME));
    expect(await pg.sql("select setting_key, setting_value from public.system_settings order by 1")).toEqual([
        { setting_key: 'shipping_fee_l', setting_value: '290' }, { setting_key: 'shipping_fee_m', setting_value: '50' }, { setting_key: 'shipping_fee_s', setting_value: '50' },
    ]);
    expect(await pg.sql('select status, closes_at, more_time, closed_reason from public.orders')).toEqual(Array(2).fill({ status: 'paid', closes_at: null, more_time: 0, closed_reason: null }));
});

it('allows one open order for each person and thing, and leaves the doubles from before', async () => {
    const place = (status: string, buyer = 'd', closes = 'now()') => pg.sql(`insert into public.orders (buyer_id, product_id, status, closes_at) values ('00000000-0000-4000-8000-00000000000${buyer}', '00000000-0000-4000-8000-00000000000c', $1, ${closes}) returning id`, [status]);
    await place('pending_payment');
    await expect(place('paid')).rejects.toMatchObject({ code: '23505' });
    await place('paid', 'e');
    await pg.sql("update public.orders set status = 'cancelled', closes_at = null where buyer_id = '00000000-0000-4000-8000-00000000000d'");
    await place('paid');
});

it('a dispute that nobody opened can be stored', async () => {
    await pg.sql("insert into public.disputes (order_id, reason, status) values (gen_random_uuid(), 'no_confirmation', 'open')");
    expect(await pg.sql('select created_by, photos from public.disputes')).toEqual([{ created_by: null, photos: [] }]);
});

it('keeps the new tables to the server', async () => {
    const rows = await pg.sql(`select t, r, has_table_privilege(r, 'public.' || t, 'select') as reads from unnest(array['message_flags','chat_marks','notice_settings','push_devices','notice_log']) t cross join unnest(array['anon','authenticated','service_role']) r`);
    for (const { r, reads } of rows) expect(reads).toBe(r === 'service_role');
    expect(await pg.sql("select has_function_privilege('authenticated', 'public.chat_overview(text, uuid[], timestamptz[], timestamptz[])', 'execute') as runs")).toEqual([{ runs: false }]);
});

describe('chat_overview', () => {
    const t = (minute: number) => `2026-12-24T10:${String(minute).padStart(2, '0')}:00Z`;
    const look = async (user: string, ids: string[], cleared: (string | null)[] = [], read: (string | null)[] = []): Promise<Rows> =>
        (await pg.sql('select conversation_id, text, sender_id, message_type, content, unread from public.chat_overview($1, $2::uuid[], $3::timestamptz[], $4::timestamptz[])', [user, ids, ids.map((_, i) => cleared[i] ?? null), ids.map((_, i) => read[i] ?? null)]));
    beforeAll(async () => {
        for (let n = 1; n <= 3; n++) await pg.sql('insert into public.conversations (id, product_id, user1_id, user2_id) values ($1, $2, $3, $4)', [chat(n), 'p', ME, ANA]);
        const say = (n: number, who: string, text: string, minute: number, read = false, more: { type?: string; content?: string; gone?: boolean } = {}) =>
            pg.sql('insert into public.messages (conversation_id, sender_id, text, created_at, is_read, message_type, content, deleted_at) values ($1, $2, $3, $4, $5, $6, $7, $8)', [chat(n), who, text, t(minute), read, more.type ?? 'text', more.content ?? null, more.gone ? t(minute) : null]);
        await say(1, ANA, 'Hola', 1, true);
        await say(1, ANA, '¿Sigue?', 2);
        await say(1, ME, 'Sí', 3);
        await say(1, ANA, 'Grosería', 4, false, { gone: true });
        await say(2, 'system', 'Trato cerrado', 5, false, { type: 'order_status', content: '{"eventType":"completed"}' });
    });
    it('gives the newest message of each chat and what waits for the one who asks', async () => {
        expect(await look(ME, [chat(1), chat(2), chat(3)])).toEqual([
            { conversation_id: chat(1), text: 'Sí', sender_id: ME, message_type: 'text', content: null, unread: 1 },
            { conversation_id: chat(2), text: 'Trato cerrado', sender_id: 'system', message_type: 'order_status', content: '{"eventType":"completed"}', unread: 1 },
            { conversation_id: chat(3), text: null, sender_id: null, message_type: null, content: null, unread: 0 },
        ]);
        expect((await look(ANA, [chat(1), chat(2)])).map(r => r.unread)).toEqual([1, 1]);
    });
    it('what the system wrote is read by each person for themselves', async () => {
        expect((await look(ME, [chat(2)], [], [t(6)]))[0].unread).toBe(0);
        expect((await look(ANA, [chat(2)], [], [t(4)]))[0].unread).toBe(1);
    });
    it('what was deleted is gone for that person', async () => {
        expect((await look(ME, [chat(1), chat(2)], [t(2), t(9)])).map(r => [r.text, r.unread])).toEqual([['Sí', 0], [null, 0]]);
    });
});
