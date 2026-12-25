import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, FileUp, Plus, Trash2 } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { SitePage, SitePageInput } from '../types/admin';
import { Button, Chip, ChoiceChip, Field, IconButton, Segmented, Switch, inputClass } from '@/components/ui/primitives';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { RegionProvider } from '@/contexts/RegionContext';
import { LanguageProvider } from '@/i18n';
import { Goods, Listings } from '@/features/pages/Cards';
import { PageBody } from '@/features/pages/PageBody';
import { pagePath, type PageView } from '../../../api/_lib/domain/pages';
import { slugOf } from '../../../api/_lib/domain/pageText';
import { ALL_CATEGORIES } from '../../../api/_lib/domain/wholesaleGroups';

type Kind = SitePage['kind'];
const KIND: Record<Kind, string> = { guia: '文章', busco: '求购页', tema: '批发选品' };
const KINDS: Kind[] = ['guia', 'busco', 'tema'];
const card = 'mt-4 rounded-3xl bg-white p-4 md:p-5';
const EMPTY = (kind: Kind): SitePageInput => ({ kind, slug: '', title: '', description: '', body: '', faq: [], q: null, words: [], max_price: null, goods: [], category: null, keyword: null, status: 'draft', publish_at: null });
const inputOf = ({ id: _i, created_at: _c, updated_at: _u, ...p }: SitePage): SitePageInput => ({ ...p, max_price: p.max_price === null ? null : Number(p.max_price) });
const waits = (p: Pick<SitePage, 'status' | 'publish_at'>) => p.status === 'published' && !!p.publish_at && Date.parse(p.publish_at) > Date.now();
/** The day as the field for days writes it, in the time of whoever sits here; at nine in the morning. */
const dayOf = (iso: string | null) => (iso ? new Date(Date.parse(iso) - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 10) : '');
const atNine = (day: string) => (day ? new Date(`${day}T09:00:00`).toISOString() : null);
const INSERTS: { name: string; text: string }[] = [
    { name: '批发商品', text: '{{mayoreo: peluches, 8}}' }, { name: '指定商品', text: '{{codigos: M-0001 M-0002, calcetines}}' }, { name: '算一笔账', text: '{{cuenta: M-0001, 35}}' },
    { name: '一份清单', text: '{{lista: papeleria, 3000}}' }, { name: '自己配的清单', text: '{{surtido: M-0001.12 M-0002.24}}' }, { name: '二手商品', text: '{{usado: "iphone 13", 6}}' }, { name: '去求购页', text: '{{busco: iphone-13-usado}}' },
];

/**
 * Several texts at once, from a file somebody or an assistant wrote: a list of pages with the fields of `SitePageInput`. All of them
 * become drafts. A draft at the same address is replaced; what is published already stays as it is.
 */
const Import: React.FC<{ pages: SitePage[]; onDone: () => void }> = ({ pages, onDone }) => {
    const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
    const read = async (chosen: File) => {
        setBusy(true);
        let done = 0, left = 0;
        try {
            const list = JSON.parse(await chosen.text()) as Partial<SitePageInput>[];
            if (!Array.isArray(list)) throw new Error('[]');
            for (const p of list) {
                const kind = p.kind ?? 'guia', slug = p.slug || slugOf(p.title ?? ''), there = pages.find(x => x.kind === kind && x.slug === slug);
                if (there?.status === 'published') { left++; continue; }
                try { await adminApi.savePage({ ...EMPTY(kind), ...p, slug, status: 'draft' }, there?.id); done++; } catch (err) { toast.error(`${p.title ?? slug}: ${getAdminErrorMessage(err, '没有保存成功')}`, { duration: 8000 }); }
            }
            toast.success([`草稿 ${done}`, ...(left > 0 ? [`已发布，没有动 ${left}`] : [])].join(' · '), { duration: 6000 });
            onDone();
        } catch { toast.error('这个文件读不了'); } finally { setBusy(false); }
    };
    return (
        <>
            <input ref={file} type="file" accept=".json,application/json" className="hidden" aria-label="导入文件" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
            <Button variant="secondary" loading={busy} icon={<FileUp size={18} />} onClick={() => file.current?.click()}>导入</Button>
        </>
    );
};

const DAILY = 'daily_draft';
/** One draft every morning (api/_lib/services/dailyDraft.ts); on unless somebody switched it off. */
const Daily: React.FC = () => {
    const [on, setOn] = useState<boolean | null>(null);
    useEffect(() => { adminApi.getSettings().then(r => setOn(r.data?.settings.find(s => s.setting_key === DAILY)?.setting_value !== 'false'), () => undefined); }, []);
    if (on === null) return null;
    const change = async (next: boolean) => {
        setOn(next);
        try { await adminApi.batchUpdateSettings([{ setting_key: DAILY, setting_value: String(next), description: '每天自动写一稿' }]); toast.success('已保存'); } catch (err) { setOn(!next); toast.error(getAdminErrorMessage(err, '没有保存成功')); }
    };
    return (
        <section className={`${card} flex items-start justify-between gap-4`}>
            <div className="min-w-0"><h2 id="daily-draft" className="text-base font-bold">每天自动写一稿</h2><p className="mt-1 max-w-xl text-[15px] leading-[22px] text-gray-600">每天早上按热搜、节日和我们的货选一个题目写好，放在草稿里等你看，不会自己发布。没看的草稿满十二篇就先停。</p></div>
            <Switch on={on} onChange={change} labelledBy="daily-draft" />
        </section>
    );
};

const Status: React.FC<{ page: SitePage }> = ({ page }) => (page.status === 'draft' ? <Chip>草稿</Chip> : waits(page) ? <Chip tone="info">定时发布</Chip> : <Chip tone="success">已发布</Chip>);

/** 文章和页面: guides, wanted pages and wholesale selections; written here or by the assistant, looked at, and published now or on a day. */
export const ContentPages: React.FC = () => {
    const [params, setParams] = useSearchParams(), lang = getAdminLang();
    const [pages, setPages] = useState<SitePage[] | null>(null), [ready, setReady] = useState(true), [failed, setFailed] = useState('');
    const [show, setShow] = useState<'draft' | 'published' | 'all'>('all'), [kind, setKind] = useState<Kind | null>(null);
    const [editing, setEditing] = useState<{ id?: string; page: SitePageInput } | null>(null), [starting, setStarting] = useState<{ kind: Kind; subject: string } | null>(null), [drafting, setDrafting] = useState(false), [all, setAll] = useState(false), [busy, setBusy] = useState(false);
    const load = useCallback(() => { adminApi.getPages().then(r => { setPages(r.data?.pages ?? []); setReady(r.data?.ready ?? false); }, err => setFailed(getAdminErrorMessage(err, '数据没加载出来'))); }, []);
    useEffect(load, [load]);
    // From 热词: ?nuevo=guia&tema=…
    useEffect(() => { const k = KINDS.find(x => x === params.get('nuevo')); if (k) { setStarting({ kind: k, subject: params.get('tema') ?? '' }); setParams({}, { replace: true }); } }, [params, setParams]);

    const fits = (pages ?? []).filter(p => (kind === null || p.kind === kind) && (show === 'all' || (show === 'draft' ? p.status === 'draft' : p.status === 'published')));
    // Drafts in the order in which they are due; those without a day after them.
    const shown = show === 'draft' ? [...fits].sort((a, b) => (a.publish_at ?? '9').localeCompare(b.publish_at ?? '9')) : fits;
    const drafts = useMemo(() => (pages ?? []).filter(p => p.status === 'draft'), [pages]);
    const publish = async (p: SitePage) => {
        try { await adminApi.savePage({ ...inputOf(p), status: 'published', publish_at: p.publish_at }, p.id); toast.success(p.publish_at && Date.parse(p.publish_at) > Date.now() ? '到日子自动发布' : '已发布'); load(); } catch (err) { toast.error(getAdminErrorMessage(err, '没有保存成功')); }
    };
    const publishAll = async () => {
        setBusy(true);
        let done = 0;
        try { for (const p of drafts) { await adminApi.savePage({ ...inputOf(p), status: 'published', publish_at: p.publish_at }, p.id); done++; } toast.success('全部发布好了'); } catch (err) { toast.error(`${done} / ${drafts.length}. ${getAdminErrorMessage(err, '没有保存成功')}`); }
        setBusy(false);
        setAll(false);
        load();
    };
    const draft = async () => {
        if (!starting) return;
        setDrafting(true);
        try {
            const r = await adminApi.draftPage(starting.kind, starting.subject), d = r.data!.draft;
            setEditing({ page: { ...EMPTY(starting.kind), ...d, q: d.q ?? null, category: d.category ?? null, max_price: d.max_price ?? null, keyword: starting.subject.trim() || null } as SitePageInput });
            setStarting(null);
        } catch (err) { toast.error(getAdminErrorMessage(err, '没写出来，请再试一次')); } finally { setDrafting(false); }
    };

    if (editing) return <Editor key={editing.id ?? 'new'} id={editing.id} start={editing.page} onClose={() => { setEditing(null); load(); }} />;
    return (
        <div className="mx-auto max-w-4xl pb-10">
            <div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-bold text-gray-900">文章和页面</h1><div className="flex gap-2">{pages !== null && ready && <Import pages={pages} onDone={load} />}<Button icon={<Plus size={18} />} onClick={() => setStarting({ kind: kind ?? 'guia', subject: '' })}>新建</Button></div></div>
            {failed ? <section className={card} role="alert"><p className="text-[15px]">{failed}</p></section> : pages === null ? <div className="mt-4 h-64 animate-pulse rounded-3xl bg-white" role="status" aria-label="加载中" /> : !ready ? <section className={card}><p className="text-[15px]">数据表还没有装好。</p></section> : (
                <section className={card}>
                    <Segmented<typeof show> className="max-w-md" label="看什么" value={show} onChange={setShow} options={[{ value: 'all', label: '全部' }, { value: 'draft', label: '草稿', badge: drafts.length }, { value: 'published', label: '已发布' }]} />
                    <div className="mt-3 flex flex-wrap gap-2">{KINDS.map(k => <ChoiceChip key={k} selected={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND[k]}</ChoiceChip>)}</div>
                    {show === 'draft' && drafts.length > 1 && <Button className="mt-4" loading={busy} onClick={() => setAll(true)}>发布全部草稿</Button>}
                    {shown.length === 0 ? <p className="mt-5 text-[15px] text-gray-600">这里还没有内容。</p> : (
                        <ul className="mt-3 divide-y divide-gray-200">
                            {shown.map(p => (
                                <li key={p.id} className="flex flex-col gap-2 py-3.5 md:flex-row md:items-center md:justify-between">
                                    <button type="button" onClick={() => setEditing({ id: p.id, page: inputOf(p) })} className="min-w-0 rounded-xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                        <span data-no-translate className="block text-[15px] font-bold leading-snug">{p.title}</span>
                                        <span className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-gray-600"><Status page={p} /><span>{KIND[p.kind]}</span>{p.publish_at && <span data-no-translate>{dayOf(p.publish_at)}</span>}</span>
                                    </button>
                                    <span className="flex flex-shrink-0 gap-2">
                                        {p.status === 'draft' ? <Button size="sm" onClick={() => publish(p)}>发布</Button> : !waits(p) && <a href={pagePath(p)} target="_blank" rel="noopener noreferrer" aria-label={lang === 'es' ? 'Abrir' : '打开网页'} className="grid h-11 w-11 place-items-center rounded-full hover:bg-gray-100"><ExternalLink size={18} /></a>}
                                        <Button size="sm" variant="secondary" onClick={() => setEditing({ id: p.id, page: inputOf(p) })}>修改</Button>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}
            {pages !== null && ready && <Daily />}
            <Sheet open={!!starting} onClose={() => setStarting(null)} variant="bottom" size="md" title="新建" closeLabel="关闭">
                {starting && (
                    <div className="space-y-4">
                        <div className="flex flex-wrap gap-2">{KINDS.map(k => <ChoiceChip key={k} selected={starting.kind === k} onClick={() => setStarting({ ...starting, kind: k })}>{KIND[k]}</ChoiceChip>)}</div>
                        <Field label="写什么" htmlFor="page-subject" hint="热词、题目或商品名，西语最好"><input id="page-subject" className={inputClass} value={starting.subject} maxLength={200} onChange={e => setStarting({ ...starting, subject: e.target.value })} /></Field>
                        <div className="flex flex-wrap gap-2.5"><Button loading={drafting} disabled={starting.subject.trim().length < 3} onClick={draft}>让助手先写一稿</Button><Button variant="secondary" disabled={drafting} onClick={() => { setEditing({ page: { ...EMPTY(starting.kind), title: starting.subject.trim(), slug: slugOf(starting.subject) } }); setStarting(null); }}>自己写</Button></div>
                        <p className="text-[13px] leading-[19px] text-gray-500">助手会用我们现有的商品来写，大约要一分钟。写完先存成草稿，看过再发布。</p>
                    </div>
                )}
            </Sheet>
            <ConfirmSheet open={all} onClose={() => setAll(false)} onConfirm={publishAll} title="发布全部草稿？" description="定了日期的会等到那天，其他的马上能看到。" confirmLabel="发布" cancelLabel="取消" />
        </div>
    );
};

const Editor: React.FC<{ id?: string; start: SitePageInput; onClose: () => void }> = ({ id: first, start, onClose }) => {
    const [id, setId] = useState(first), [page, setPage] = useState(start), [view, setView] = useState<'write' | 'look' | 'zh'>(first ? 'look' : 'write'), [seen, setSeen] = useState<PageView | null>(null), [busy, setBusy] = useState(false), [removing, setRemoving] = useState(false);
    const text = useRef<HTMLTextAreaElement>(null), set = (change: Partial<SitePageInput>) => setPage(p => ({ ...p, ...change }));
    const named = { ...page, slug: page.slug || slugOf(page.title) };
    // In Chinese: what the text says, for whoever reads it before it goes out. Asked for once as long as nothing changes.
    const said = useRef<{ of: string; page: PageView } | null>(null), content = JSON.stringify([page.title, page.description, page.body, page.faq, page.goods]);
    useEffect(() => {
        if (view === 'write') return;
        if (view === 'zh' && said.current?.of === content) { setSeen(said.current.page); return; }
        let here = true;
        setSeen(null);
        const full = { ...named, title: named.title.length < 3 ? '…' : named.title, slug: named.slug || 'x' };
        (view === 'zh' ? adminApi.chinesePage(full) : adminApi.previewPage(full)).then(r => {
            if (view === 'zh' && r.data) said.current = { of: content, page: r.data };
            if (here) setSeen(r.data ?? null);
        }, err => { if (!here) return; toast.error(getAdminErrorMessage(err, view === 'zh' ? '没翻出来，请再试一次' : '预览没打开')); setView(view === 'zh' ? 'look' : 'write'); });
        return () => { here = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view]);
    const save = async (status: SitePageInput['status']) => {
        if (page.kind === 'busco' && !page.q) { toast.error('求购页要填商品名'); setView('write'); return; }
        setBusy(true);
        try {
            const r = await adminApi.savePage({ ...named, status }, id), p = r.data!.page;
            setId(p.id);
            setPage(inputOf(p));
            toast.success(status === 'draft' ? '草稿已保存' : waits(p) ? '到日子自动发布' : '已发布');
            if (status === 'published') onClose();
        } catch (err) { toast.error(getAdminErrorMessage(err, '没有保存成功')); } finally { setBusy(false); }
    };
    const insert = (piece: string) => { const el = text.current, at = el?.selectionEnd ?? page.body.length; set({ body: `${page.body.slice(0, at).replace(/\n*$/, '')}\n\n${piece}\n\n${page.body.slice(at).replace(/^\n*/, '')}` }); el?.focus(); };
    const lines = (list: string[]) => list.join(', ');
    return (
        <div className="mx-auto max-w-4xl pb-28">
            <div className="flex items-center gap-1"><IconButton onClick={onClose} aria-label="返回"><ArrowLeft size={22} /></IconButton><h1 className="min-w-0 flex-1 truncate text-xl font-bold">{KIND[page.kind]}</h1>{id && <IconButton onClick={() => setRemoving(true)} aria-label="删除"><Trash2 size={19} /></IconButton>}</div>
            <Segmented<typeof view> className="mt-3 max-w-sm bg-white" label="看什么" value={view} onChange={setView} options={[{ value: 'look', label: '预览' }, { value: 'zh', label: '看中文' }, { value: 'write', label: '修改' }]} />
            {view !== 'write' ? (
                <section className={`${card} md:!p-8`} data-no-translate>
                    {!seen ? <div className="h-72 animate-pulse rounded-2xl bg-gray-100" role="status" aria-label="加载中" /> : (
                        <LanguageProvider key={view} fixed={view === 'zh' ? 'zh' : 'es'}><RegionProvider><article lang={view === 'zh' ? 'zh' : 'es-MX'}>
                            <h1 className="max-w-3xl text-[28px] font-semibold leading-9 tracking-[-0.02em]">{seen.title}</h1>
                            <p className="mt-2 max-w-3xl text-[15px] leading-[22px] text-gray-500">{seen.description}</p>
                            <PageBody body={seen.body} parts={seen.parts} surface="" />
                            {seen.goods.length > 0 && <div className="mt-8"><Goods goods={seen.goods} surface="" /></div>}
                            {seen.listings.length > 0 && <div className="mt-8"><Listings listings={seen.listings} surface="" /></div>}
                            {seen.faq.map(f => <div key={f.q} className="mt-5 max-w-3xl"><h3 className="text-base font-bold">{f.q}</h3><p className="mt-1 text-[15px] leading-[23px] text-gray-700">{f.a}</p></div>)}
                        </article></RegionProvider></LanguageProvider>
                    )}
                </section>
            ) : (
                <section className={`${card} grid gap-4 md:grid-cols-2`}>
                    <Field label="标题" htmlFor="p-title" className="md:col-span-2"><input id="p-title" className={inputClass} value={page.title} maxLength={160} onChange={e => set({ title: e.target.value })} /></Field>
                    <Field label="网址" htmlFor="p-slug" hint={<span data-no-translate>{pagePath(named)}</span>}><input id="p-slug" className={inputClass} value={page.slug} placeholder={slugOf(page.title)} maxLength={80} onChange={e => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-') })} /></Field>
                    <Field label="哪天发布" htmlFor="p-day" hint="空着就是马上发布"><input id="p-day" type="date" className={inputClass} value={dayOf(page.publish_at)} onChange={e => set({ publish_at: atNine(e.target.value) })} /></Field>
                    <Field label="搜索结果里的简介" htmlFor="p-desc" className="md:col-span-2" hint={`${page.description.length} / 155`}><textarea id="p-desc" rows={2} className={inputClass} value={page.description} maxLength={320} onChange={e => set({ description: e.target.value })} /></Field>
                    {page.kind === 'busco' && <>
                        <Field label="商品名" htmlFor="p-q" hint="客人平时说的叫法"><input id="p-q" className={inputClass} value={page.q ?? ''} maxLength={80} onChange={e => set({ q: e.target.value || null })} /></Field>
                        <Field label="预算默认填多少" htmlFor="p-max"><input id="p-max" className={inputClass} inputMode="numeric" value={page.max_price ?? ''} onChange={e => set({ max_price: Number(e.target.value.replace(/[^\d.]/g, '')) || null })} /></Field>
                        <Field label="卖家可能写的叫法" htmlFor="p-words" className="md:col-span-2" hint="用逗号分开，对上一个就算有货"><input id="p-words" className={inputClass} defaultValue={lines(page.words)} onBlur={e => set({ words: e.target.value.split(/[,，]/).map(w => w.trim().toLowerCase()).filter(Boolean) })} /></Field>
                    </>}
                    {page.kind === 'tema' && <Field label="选中的批发商品" htmlFor="p-goods" className="md:col-span-2" hint="编号用空格分开，按这个顺序显示"><textarea id="p-goods" rows={3} className={inputClass} defaultValue={page.goods.join(' ')} onBlur={e => set({ goods: [...new Set(e.target.value.toUpperCase().split(/[\s,，]+/).filter(c => /^[A-Z]{1,3}-\d{1,8}$/.test(c)))].slice(0, 60) })} /></Field>}
                    {page.kind !== 'busco' && <Field label="关于哪个批发分类" htmlFor="p-cat" hint="这个分类的页面会链接过来"><select id="p-cat" className={inputClass} value={page.category ?? ''} onChange={e => set({ category: e.target.value || null })}><option value="">不选</option>{ALL_CATEGORIES.map(c => <optgroup key={c.id} label={c.name[getAdminLang()]}><option value={c.id}>{c.name[getAdminLang()]}</option>{c.groups.filter(g => g.id !== c.id).map(g => <option key={g.id} value={g.id}>{g.name[getAdminLang()]}</option>)}</optgroup>)}</select></Field>}
                    <Field label="正文" htmlFor="p-body" className="md:col-span-2" hint="两个井号是小标题，短横是列表，两个星号中间是加粗。按钮插入的一行，会换成当天的商品和价格。">
                        <div className="mb-2 flex flex-wrap gap-2">{INSERTS.map(x => <Button key={x.name} size="sm" variant="subtle" onClick={() => insert(x.text)}>{x.name}</Button>)}</div>
                        <textarea ref={text} id="p-body" rows={22} className={`${inputClass} font-mono !text-sm leading-6`} value={page.body} onChange={e => set({ body: e.target.value })} />
                    </Field>
                    <div className="md:col-span-2">
                        <p className="mb-1.5 text-sm font-semibold text-gray-900">常见问题</p>
                        <div className="space-y-3">{page.faq.map((f, i) => <div key={i} className="flex gap-2"><div className="min-w-0 flex-1 space-y-2"><input aria-label="问题" className={inputClass} value={f.q} maxLength={200} onChange={e => set({ faq: page.faq.map((x, n) => (n === i ? { ...x, q: e.target.value } : x)) })} /><textarea aria-label="回答" rows={2} className={inputClass} value={f.a} maxLength={900} onChange={e => set({ faq: page.faq.map((x, n) => (n === i ? { ...x, a: e.target.value } : x)) })} /></div><IconButton aria-label="删除" onClick={() => set({ faq: page.faq.filter((_, n) => n !== i) })}><Trash2 size={18} /></IconButton></div>)}</div>
                        {page.faq.length < 12 && <Button size="sm" variant="secondary" className="mt-3" onClick={() => set({ faq: [...page.faq, { q: '', a: '' }] })}>加一个问题</Button>}
                    </div>
                </section>
            )}
            <div className="mt-5 flex flex-wrap gap-2.5"><Button loading={busy} disabled={named.title.length < 3} onClick={() => save('published')}>{page.publish_at && Date.parse(page.publish_at) > Date.now() ? '到日子发布' : '发布'}</Button><Button variant="secondary" disabled={busy || named.title.length < 3} onClick={() => save('draft')}>存成草稿</Button></div>
            <ConfirmSheet open={removing} onClose={() => setRemoving(false)} onConfirm={() => { adminApi.deletePage(id!).then(() => { toast.success('已删除'); onClose(); }, err => toast.error(getAdminErrorMessage(err, '没有删掉'))); }} title="删除这个页面？" description="网址会打不开，不能恢复。" confirmLabel="删除" cancelLabel="取消" />
        </div>
    );
};
