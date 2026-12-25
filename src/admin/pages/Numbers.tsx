import React, { useCallback, useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { Numbers as Data, NumbersSide } from '../types/admin';
import { Button, Segmented } from '@/components/ui/primitives';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { sourceName } from '@/features/mayoreo/platforms';
import { categoryById, groupById } from '../../../api/_lib/domain/wholesaleGroups';
import { categoryLabel } from '../../../api/_lib/seo/site';

const card = 'mt-4 rounded-3xl bg-white p-4 md:p-5';
const count = (n: number | null | undefined) => Number(n ?? 0).toLocaleString('en-US');
/** "3.2%"; a dash where there is nothing to compare with. */
const share = (part: number, of: number) => (of > 0 ? `${(part / of * 100).toFixed(part / of < 0.1 ? 1 : 0)}%` : '–');

interface Column<T> { name: string; of: (row: T) => React.ReactNode; wide?: boolean; raw?: boolean }
/** The first twenty, then all of them. */
function Table<T>({ rows, columns, nothing }: { rows: T[]; columns: Column<T>[]; nothing: string }) {
    const [all, setAll] = useState(false);
    if (rows.length === 0) return <p className="mt-4 text-[15px] text-gray-600">{nothing}</p>;
    return (
        <>
            <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-sm">
                    <thead><tr className="border-b border-gray-200 text-[13px] text-gray-600">{columns.map(c => <th key={c.name} scope="col" className={`px-2 py-2 font-semibold first:pl-0 last:pr-0 ${c.wide ? '' : 'text-right'}`}>{c.name}</th>)}</tr></thead>
                    <tbody>{rows.slice(0, all ? undefined : 20).map((r, i) => <tr key={i} className="border-b border-gray-100 last:border-0">{columns.map(c => <td key={c.name} data-no-translate={c.raw || undefined} className={`px-2 py-2.5 first:pl-0 last:pr-0 ${c.wide ? 'max-w-[320px] break-words font-semibold' : 'whitespace-nowrap text-right'}`}>{c.of(r)}</td>)}</tr>)}</tbody>
                </table>
            </div>
            {rows.length > 20 && !all && <Button size="sm" variant="secondary" className="mt-3" onClick={() => setAll(true)}>{`看全部 ${rows.length} 条`}</Button>}
        </>
    );
}

type Tab = 'searches' | 'empty' | 'ignored' | 'best' | 'weak' | 'groups' | 'places' | 'sources' | 'cities' | 'devices' | 'pages' | 'taps';
const TABS: { id: Tab; name: string; hint: string }[] = [
    { id: 'searches', name: '热搜词', hint: '客户搜得最多的词，和搜完之后做了什么。' },
    { id: 'empty', name: '搜不到的词', hint: '没有结果，或者只有相近的。可以照着进货。' },
    { id: 'ignored', name: '搜了没人点', hint: '有结果，但没有一款被点开：价格、图片或名称可能不合适。' },
    { id: 'best', name: '商品表现', hint: '按成交、咨询、加入清单和点击排。' },
    { id: 'weak', name: '看了不点', hint: '被看到 20 次以上，一次都没点。可以换图片、改名称或改价。' },
    { id: 'groups', name: '分类', hint: '每个分类从看到到成交。' },
    { id: 'places', name: '排位', hint: '排在第几位的商品被看到和点开多少次。' },
    { id: 'sources', name: '来源', hint: '访客从哪里来，哪里来的会下单。' },
    { id: 'cities', name: '城市', hint: '按网络位置估计，不一定准。' },
    { id: 'devices', name: '设备和语言', hint: '用什么打开，看哪种语言。' },
    { id: 'pages', name: '页面', hint: '每页被打开多少次，停留多久，看到多深。' },
    { id: 'taps', name: '按钮', hint: '每个按钮和链接被按了多少次。' },
];

const Tile: React.FC<{ name: string; value: string; hint?: string }> = ({ name, value, hint }) => (
    <div className="rounded-2xl bg-gray-50 p-3.5">
        <p className="text-[13px] font-medium text-gray-600">{name}</p>
        <p data-no-translate className="mt-0.5 text-2xl font-bold tracking-[-0.01em]">{value}</p>
        {hint && <p className="mt-0.5 text-[13px] text-gray-500">{hint}</p>}
    </div>
);

/** 数据分析: what people look for, see, press and order, from src/lib/events.ts by way of events_report(). */
export const Numbers: React.FC = () => {
    const lang = getAdminLang();
    const [side, setSide] = useState<NumbersSide>('mayoreo');
    const [days, setDays] = useState<'1' | '7' | '30' | '90'>('7');
    const [tab, setTab] = useState<Tab>('searches');
    const [data, setData] = useState<Data | null>(null);
    const [failed, setFailed] = useState('');
    const load = useCallback(() => {
        let current = true;
        setFailed('');
        setData(null);
        adminApi.getNumbers(Number(days), side).then(r => { if (current) setData(r.data ?? null); }, err => { if (current) setFailed(getAdminErrorMessage(err, '数据没加载出来')); });
        return () => { current = false; };
    }, [days, side]);
    useEffect(load, [load]);

    const placeName = (id: string) => (side === 'usado' ? categoryLabel(id, lang) : (groupById(id) ?? categoryById(id))?.name[lang] ?? id);
    const t = data?.ready ? data.totals : null, shown = TABS.find(x => x.id === tab)!;
    const list = side === 'usado' ? '收藏' : '加入清单', sent = side === 'usado' ? '联系卖家' : 'WhatsApp';
    const nothing = '还没有数据。上线后有人访问，这里就会有。';
    type S = Data['searches'][number]; type I = Data['best'][number];
    const searchColumns: Column<S>[] = [
        { name: '搜索词', of: s => s.q, wide: true, raw: true }, { name: '搜索', of: s => count(s.searches) }, { name: '人数', of: s => count(s.visitors) }, { name: '结果款数', of: s => count(s.results) },
        { name: '点开', of: s => count(s.clicks) }, { name: list, of: s => count(s.adds) }, { name: sent, of: s => count(s.leads) },
    ];
    const itemColumns: Column<I>[] = [
        { name: '商品', wide: true, raw: true, of: i => <span className="flex items-center gap-2.5">{i.picture && <span className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100"><SmallPicture src={i.picture} className="h-full w-full object-cover" /></span>}<a className="min-w-0 hover:underline" href={side === 'usado' ? `/product/${i.item}` : `/mayoreo/${i.item}`} target="_blank" rel="noopener noreferrer">{(lang === 'zh' && i.title_zh) || i.title}<span className="block text-[13px] font-normal text-gray-500">{side === 'usado' ? '' : i.item}</span></a></span> },
        { name: '看到', of: i => count(i.seen) }, { name: '点开', of: i => count(i.clicks) }, { name: '点击率', of: i => share(i.clicks, i.seen) }, { name: '平均停留', of: i => (i.views > 0 ? `${Math.round(i.seconds / i.views)} s` : '–') },
        { name: list, of: i => count(i.adds) }, { name: sent, of: i => count(i.leads) }, ...(side === 'usado' ? [] : [{ name: '成交', of: (i: I) => count(i.sales) }]),
    ];

    const table = (d: Data) => {
        switch (tab) {
            case 'searches': return <Table rows={d.searches} columns={searchColumns} nothing={nothing} />;
            case 'empty': return <Table rows={d.empty} columns={[{ name: '搜索词', of: s => s.q, wide: true, raw: true }, { name: '搜索', of: s => count(s.searches) }, { name: '人数', of: s => count(s.visitors) }, { name: '没有结果', of: s => count(s.empty) }, { name: '只有相近的', of: s => count(s.near) }]} nothing="没有搜不到的词。" />;
            case 'ignored': return <Table rows={d.ignored} columns={searchColumns.slice(0, 4)} nothing="没有这样的词。" />;
            case 'best': return <Table rows={d.best} columns={itemColumns} nothing={nothing} />;
            case 'weak': return <Table rows={d.weak} columns={[itemColumns[0], itemColumns[1], { name: '价格', raw: true, of: i => `$${count(i.price)}` }]} nothing="没有这样的商品。" />;
            case 'groups': return <Table rows={d.groups} columns={[{ name: '分类', of: g => placeName(g.grp), wide: true, raw: true }, { name: '看到', of: g => count(g.seen) }, { name: '点开', of: g => count(g.clicks) }, { name: '点击率', of: g => share(g.clicks, g.seen) }, { name: list, of: g => count(g.adds) }, { name: sent, of: g => count(g.leads) }, { name: '成交', of: g => count(g.sales) }]} nothing={nothing} />;
            case 'places': return <Table rows={d.places} columns={[{ name: '第几位', of: p => (p.pos >= 9 ? '55+' : `${p.pos * 6 + 1}–${p.pos * 6 + 6}`), wide: true, raw: true }, { name: '看到', of: p => count(p.seen) }, { name: '点开', of: p => count(p.clicks) }, { name: '点击率', of: p => share(p.clicks, p.seen) }]} nothing={nothing} />;
            case 'sources': return <Table rows={d.sources} columns={[{ name: '来源', of: s => (s.source ? <span data-no-translate>{sourceName(s.source, lang)}</span> : '直接打开，或没有记录'), wide: true }, { name: '访客', of: s => count(s.visitors) }, { name: list, of: s => count(s.adders) }, { name: sent, of: s => count(s.leaders) }, { name: '转化率', of: s => share(s.leaders, s.visitors) }]} nothing={nothing} />;
            case 'cities': return <Table rows={d.cities} columns={[{ name: '城市', of: c => [c.city, c.region, c.country].filter(Boolean).join(', ') || '–', wide: true, raw: true }, { name: '访客', of: c => count(c.visitors) }, { name: sent, of: c => count(c.leaders) }]} nothing={nothing} />;
            case 'devices': return <Table rows={d.devices} columns={[{ name: '设备', of: x => ({ phone: '手机', tablet: '平板', computer: '电脑', app: '安卓应用' }[x.device] ?? '–'), wide: true }, { name: '网页语言', of: x => ({ es: '西班牙语', en: '英语', zh: '中文' }[x.lang] ?? '–') }, { name: '访客', of: x => count(x.visitors) }, { name: sent, of: x => count(x.leaders) }]} nothing={nothing} />;
            case 'pages': return <Table rows={d.pages} columns={[{ name: '页面', of: p => p.path || '–', wide: true, raw: true }, { name: '打开', of: p => count(p.pages) }, { name: '访客', of: p => count(p.visitors) }, { name: '平均停留', of: p => (p.seconds === null ? '–' : `${count(p.seconds)} s`) }, { name: '看到多深', of: p => (p.depth === null ? '–' : `${count(p.depth)}%`) }]} nothing={nothing} />;
            case 'taps': return <Table rows={d.taps} columns={[{ name: '按钮或链接', of: x => x.label, wide: true, raw: true }, { name: '页面', raw: true, of: x => x.path }, { name: '按了', of: x => count(x.taps) }, { name: '人数', of: x => count(x.visitors) }]} nothing={nothing} />;
        }
    };

    return (
        <div className="mx-auto max-w-5xl pb-10">
            <h1 className="text-2xl font-bold text-gray-900">数据分析</h1>
            <div className="mt-4 flex flex-col gap-2.5 md:flex-row">
                <Segmented<NumbersSide> className="bg-white md:w-[330px]" label="哪一边" value={side} onChange={setSide} options={[{ value: 'mayoreo', label: '批发' }, { value: 'usado', label: '二手' }, { value: 'all', label: '全站' }]} />
                <Segmented<typeof days> className="bg-white md:w-[400px]" label="多少天" value={days} onChange={setDays} options={[{ value: '1', label: '今天' }, { value: '7', label: '7 天' }, { value: '30', label: '30 天' }, { value: '90', label: '90 天' }]} />
            </div>

            {failed ? (
                <section className={card} role="alert"><p className="text-[15px]">{failed}</p><Button size="sm" variant="secondary" className="mt-3" onClick={load}>重试</Button></section>
            ) : !data ? (
                <div className="mt-4 h-64 animate-pulse rounded-3xl bg-white" role="status" aria-label="加载中" />
            ) : !t ? (
                <section className={card}><p className="text-[15px]">数据表还没有装好。</p></section>
            ) : (
                <>
                    <section className={card}>
                        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                            <Tile name="访客" value={count(t.visitors)} hint={`平均停留 ${count(t.seconds)} s`} />
                            <Tile name="点开商品的人" value={count(t.clickers)} hint={`占访客 ${share(t.clickers, t.visitors)}`} />
                            <Tile name={side === 'usado' ? '收藏的人' : '加入清单的人'} value={count(t.adders)} hint={`占访客 ${share(t.adders, t.visitors)}`} />
                            <Tile name={side === 'usado' ? '联系卖家的人' : 'WhatsApp 咨询'} value={count(t.leaders)} hint={`占访客 ${share(t.leaders, t.visitors)}`} />
                            <Tile name="搜索" value={count(t.searches)} hint={`没有结果 ${share(t.empty, t.searches)}`} />
                            <Tile name="点击率" value={share(t.clicks, t.seen)} hint={`看到 ${count(t.seen)} 次`} />
                            {side !== 'usado' && <Tile name="批发订单" value={count(t.orders)} hint={`已付款 ${count(t.paid)}`} />}
                            {side !== 'usado' && <Tile name="订单金额" value={`$${count(Math.round(t.asked))}`} hint={`已付款 $${count(Math.round(t.paid_value))}`} />}
                            <Tile name="语音输入" value={count(t.voice)} />
                            {data.speed?.median != null && <Tile name="搜索速度" value={`${(data.speed.median / 1000).toFixed(1)} s`} hint={`最慢的 5% 超过 ${((data.speed.slow ?? 0) / 1000).toFixed(1)} s`} />}
                        </div>
                        {data.days.length > 1 && (
                            <div data-no-translate className="mt-5 h-56" role="img" aria-label="每天的访客和点击">
                                <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={data.days} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                                        <CartesianGrid vertical={false} stroke="#ececf0" />
                                        <XAxis dataKey="day" tickFormatter={(d: string) => d.slice(5)} tick={{ fontSize: 12, fill: '#6b7280' }} axisLine={false} tickLine={false} minTickGap={24} />
                                        <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                                        <Tooltip contentStyle={{ borderRadius: 14, border: '1px solid #e5e7eb', fontSize: 13 }} />
                                        <Line type="monotone" dataKey="visitors" name={lang === 'es' ? 'Visitantes' : '访客'} stroke="#111827" strokeWidth={2} dot={false} />
                                        <Line type="monotone" dataKey="clicks" name={lang === 'es' ? 'Clics' : '点开'} stroke="#c0267a" strokeWidth={2} dot={false} />
                                        <Line type="monotone" dataKey="leads" name={side === 'usado' ? (lang === 'es' ? 'Contactos' : '联系卖家') : 'WhatsApp'} stroke="#15803d" strokeWidth={2} dot={false} />
                                    </LineChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                        {data.days.length > 1 && <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-gray-600"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-gray-900" />访客</span><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#c0267a]" />点开</span><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#15803d]" />{sent}</span></p>}
                    </section>

                    <section className={card}>
                        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="看什么">
                            {TABS.map(x => <button key={x.id} type="button" aria-pressed={tab === x.id} onClick={() => setTab(x.id)} className={`h-11 flex-shrink-0 rounded-full px-4 text-sm font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${tab === x.id ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700 hover:text-gray-900'}`}>{x.name}</button>)}
                        </div>
                        <p className="mt-3 text-[15px] leading-[22px] text-gray-600">{shown.hint}</p>
                        <React.Fragment key={`${tab}${side}${days}`}>{table(data)}</React.Fragment>
                    </section>
                    <p className="mt-4 text-[13px] leading-[19px] text-gray-500">搜索词和商品每小时汇总一次，其他数字是现在的。打开过后台的浏览器不计入。不记录姓名、电话和网络地址。</p>
                </>
            )}
        </div>
    );
};
