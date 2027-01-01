import React, { useCallback, useEffect, useState } from 'react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { ChatGPTNumbers as Data } from '../types/admin';
import { Table, Tile, count, share, type Column } from './NumberTable';
import { Button, buttonClass } from '@/components/ui/primitives';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { sourceName } from '@/features/mayoreo/platforms';
import { CHATGPT_DESK } from '../../../api/_lib/domain/askChatGPT';

const Part: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => <section className="mt-7"><h3 className="text-base font-bold">{name}</h3>{children}</section>;
/** How often, by name: pages and short addresses. */
const Often: React.FC<{ rows: { name: string; times: number }[]; what: string; times: string; nothing: string; /** The names are pages. */ open?: boolean }> = ({ rows, what, times, nothing, open }) => (
    <Table slim rows={rows} nothing={nothing} columns={[{ name: what, wide: true, raw: true, of: r => (open ? <a href={r.name} target="_blank" rel="noopener noreferrer" className="hover:underline">{r.name}</a> : r.name) }, { name: times, of: r => count(r.times) }]} />
);

/** 数据分析, ChatGPT: who came from there and what it did for people before (api/_lib/services/chatgptService.ts). */
export const ChatGPTNumbers: React.FC<{ days: number }> = ({ days }) => {
    const lang = getAdminLang(), [data, setData] = useState<Data | null>(null), [failed, setFailed] = useState('');
    const load = useCallback(() => {
        let current = true;
        setFailed('');
        setData(null);
        adminApi.getChatGPTNumbers(days).then(r => { if (current) setData(r.data ?? null); }, err => { if (current) setFailed(getAdminErrorMessage(err, '数据没加载出来')); });
        return () => { current = false; };
    }, [days]);
    useEffect(load, [load]);

    if (failed) return <div role="alert"><p className="mt-4 text-[15px]">{failed}</p><Button size="sm" variant="secondary" className="mt-3" onClick={load}>重试</Button></div>;
    if (!data) return <div className="mt-4 h-40 animate-pulse rounded-2xl bg-gray-50" role="status" aria-label="加载中" />;
    if (!data.ready) return <p className="mt-4 text-[15px]">数据表还没有装好。</p>;
    const t = data.totals;
    type I = Data['items'][number];
    type W = Data['ways'][number];
    const ways: Column<W>[] = [
        { name: '来路', wide: true, of: w => (w.from.includes(' / ') ? <span data-no-translate>{sourceName(w.from, lang)}</span> : '回答里的链接') },
        { name: '访客', of: w => count(w.visitors) }, { name: '加入清单', of: w => count(w.adders) }, { name: 'WhatsApp', of: w => count(w.leaders) }, { name: '订单', of: w => count(w.orders) },
    ];
    const items: Column<I>[] = [
        { name: '商品', wide: true, raw: true, of: i => <span className="flex items-center gap-2.5">{i.picture && <span className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100"><SmallPicture src={i.picture} className="h-full w-full object-cover" /></span>}<a className="min-w-0 hover:underline" href={/^[A-Z]/.test(i.item) ? `/mayoreo/${i.item}` : `/product/${i.item}`} target="_blank" rel="noopener noreferrer">{(lang === 'zh' && i.title_zh) || i.title}</a></span> },
        { name: '点开', of: i => count(i.looked) }, { name: '加入清单', of: i => count(i.listed) }, { name: 'WhatsApp', of: i => count(i.asked) },
    ];
    return (
        <>
            <div className="mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <Tile name="ChatGPT 带来的访客" value={count(t.visitors)} />
                <Tile name="点开商品的人" value={count(t.lookers)} hint={`占访客 ${share(t.lookers, t.visitors)}`} />
                <Tile name="加入清单的人" value={count(t.adders)} hint={`占访客 ${share(t.adders, t.visitors)}`} />
                <Tile name="WhatsApp 咨询" value={count(t.leaders)} hint={`占访客 ${share(t.leaders, t.visitors)}`} />
                <Tile name="批发订单" value={count(t.orders)} hint={`已付款 ${count(t.paid)}`} />
                <Tile name="点了我们的短地址" value={count(t.opened)} hint="descu.ai/chatgpt" />
                <Tile name="ChatGPT 替客人看网页" value={count(t.read)} />
            </div>
            <p className="mt-3 text-[13px] leading-[19px] text-gray-500">看网页的次数只会少记：半小时内重复看同一页，只算一次。客人在 ChatGPT 里聊了几次、提到我们几次，只有它的商家后台有。</p>
            <a href={CHATGPT_DESK} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm', 'mt-3')}>打开商家后台</a>
            {data.ways.length > 0 && <Part name="怎么来的"><Table slim rows={data.ways} columns={ways} nothing="" /></Part>}
            {data.days.length > 1 && <Part name="每天"><Table slim rows={[...data.days].reverse()} nothing="还没有数据。" columns={[{ name: '日期', wide: true, raw: true, of: d => d.day.slice(5) }, { name: '访客', of: d => count(d.visitors) }, { name: '短地址', of: d => count(d.opened) }, { name: '看网页', of: d => count(d.read) }]} /></Part>}
            <Part name="从哪一页进来"><Often rows={data.landings} what="页面" times="次数" nothing="还没人点进来。" open /></Part>
            {data.items.length > 0 && <Part name="看了什么商品"><Table slim rows={data.items} columns={items} nothing="" /></Part>}
            <Part name="哪个短地址"><Often rows={data.opened} what="短地址" times="次数" nothing="还没有人点。" /></Part>
            <Part name="ChatGPT 看过的网页"><Often rows={data.read} what="页面" times="次数" nothing="还没有记录。" open /></Part>
        </>
    );
};
