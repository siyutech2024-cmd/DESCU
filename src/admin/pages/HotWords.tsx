import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { HotWords as Data } from '../types/admin';
import { Button, Segmented } from '@/components/ui/primitives';

const card = 'mt-4 rounded-3xl bg-white p-4 md:p-5';
const count = (n: number | null) => (n === null ? '–' : `${n.toLocaleString('en-US')}+`);

/** 热词: what Mexico searches today and what our visitors did not find, each one step away from a page about it. */
export const HotWords: React.FC = () => {
    const navigate = useNavigate();
    const [data, setData] = useState<Data | null>(null), [failed, setFailed] = useState(''), [show, setShow] = useState<'ours' | 'all'>('ours');
    useEffect(() => { adminApi.getHotWords().then(r => setData(r.data ?? null), err => setFailed(getAdminErrorMessage(err, '数据没加载出来'))); }, []);
    const write = (kind: 'guia' | 'busco' | 'tema', word: string) => navigate(`/admin/pages?nuevo=${kind}&tema=${encodeURIComponent(word)}`);
    const words = data?.google.filter(w => show === 'all' || w.goods + w.listings > 0) ?? [];
    return (
        <div className="mx-auto max-w-4xl pb-10">
            <h1 className="text-2xl font-bold text-gray-900">热词</h1>
            <p className="mt-2 max-w-2xl text-[15px] leading-[22px] text-gray-600">每四小时读一次谷歌的墨西哥热搜。多数是新闻和球赛，先看我们有货的。</p>
            {failed ? <section className={card} role="alert"><p className="text-[15px]">{failed}</p></section> : !data ? <div className="mt-4 h-64 animate-pulse rounded-3xl bg-white" role="status" aria-label="加载中" /> : (
                <>
                    <section className={card}>
                        <Segmented<'ours' | 'all'> className="max-w-sm" label="看什么" value={show} onChange={setShow} options={[{ value: 'ours', label: '我们有货的' }, { value: 'all', label: '全部热搜' }]} />
                        {words.length === 0 ? <p className="mt-4 text-[15px] text-gray-600">{data.google.length === 0 ? '还没有数据，过几个小时再看。' : '最近十天的热搜里，没有我们有货的。'}</p> : (
                            <ul className="mt-2 divide-y divide-gray-200">
                                {words.slice(0, 120).map(w => (
                                    <li key={w.word} className="flex flex-col gap-2 py-3.5 md:flex-row md:items-center md:justify-between">
                                        <div className="min-w-0">
                                            <p className="text-[15px] font-bold"><span data-no-translate>{w.word}</span></p>
                                            <p className="mt-0.5 text-[13px] text-gray-600">{[`搜索 ${count(w.traffic)}`, `批发 ${w.goods}`, `二手 ${w.listings}`, w.since].join(' · ')}</p>
                                            {w.news && <p data-no-translate className="mt-0.5 truncate text-[13px] text-gray-500">{w.news}</p>}
                                        </div>
                                        <div className="flex flex-shrink-0 gap-2"><Button size="sm" variant="secondary" onClick={() => write('guia', w.word)}>写文章</Button><Button size="sm" variant="secondary" onClick={() => write(w.goods > 0 ? 'tema' : 'busco', w.word)}>{w.goods > 0 ? '做选品页' : '做求购页'}</Button></div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                    <section className={card}>
                        <h2 className="text-base font-bold">客人搜了没找到的</h2>
                        {data.missing.length === 0 ? <p className="mt-2 text-[15px] text-gray-600">最近十天没有。</p> : (
                            <ul className="mt-1 divide-y divide-gray-200">
                                {data.missing.map(m => <li key={`${m.side}${m.q}`} className="flex items-center justify-between gap-3 py-2.5"><p className="min-w-0 text-[15px]"><b data-no-translate className="break-words">{m.q}</b><span className="ml-2 text-[13px] text-gray-600">{[m.side === 'mayoreo' ? '批发' : '二手', `没找到 ${m.empty}`].join(' · ')}</span></p><Button size="sm" variant="ghost" className="flex-shrink-0" onClick={() => write(m.side === 'mayoreo' ? 'guia' : 'busco', m.q)}>{m.side === 'mayoreo' ? '写文章' : '做求购页'}</Button></li>)}
                            </ul>
                        )}
                    </section>
                </>
            )}
        </div>
    );
};
