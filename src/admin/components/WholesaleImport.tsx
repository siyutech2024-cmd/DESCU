import React, { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FileUp } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { KnownWholesale } from '../types/admin';
import { AgentLine, Button, Switch } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { compressImage } from '@/services/utils';
import { uploadWholesalePicture } from '@/services/smallPicture';
import { unzip } from '../utils/unzip';
import { inParallel, joinFiles, readImport, type ImportFile, type ImportItem } from '../utils/wholesaleImport';

const BATCH = 40;
const UPLOADS = 6;
/** Numbers asked about in one request. */
const ASK = 1000;
const KEEP_AS_IS = 220 * 1024;
const isPicture = (f: File) => /\.(jpe?g|png|webp)$/i.test(f.name);

const measure = (file: File) => new Promise<{ width: number; height: number } | undefined>(done => {
    const src = URL.createObjectURL(file), img = new Image();
    const end = (size?: { width: number; height: number }) => { URL.revokeObjectURL(src); done(size); };
    img.onload = () => end({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => end();
    img.src = src;
});
const upload = async (file: File): Promise<string> => {
    const size = await measure(file);
    if (!size) throw new Error('图片打不开');
    // Pictures prepared for the catalogue go up untouched; a second compression would only blur them.
    const ready = file.size <= KEEP_AS_IS && Math.max(size.width, size.height) <= 1200;
    const small = ready ? file : await compressImage(file, 1200, 0.82, 220);
    const url = await uploadWholesalePicture(small, ready ? size : await measure(small));
    if (!url) throw new Error('图片没有上传成功');
    return url;
};
const findKnown = async (items: ImportItem[]): Promise<Map<string, KnownWholesale>> => {
    const found = new Map<string, KnownWholesale>(), refs = items.map(i => i.ref);
    for (let i = 0; i < refs.length; i += ASK) for (const k of (await adminApi.findKnownWholesale(refs.slice(i, i + ASK))).data?.found ?? []) found.set(k.ref, k);
    return found;
};

/** 批量导入: data files and their pictures, chosen together, in .zip files or one after the other. Interrupted, it goes on where it was. */
export const WholesaleImport: React.FC<{ onClose: () => void; onChanged: () => void }> = ({ onClose, onChanged }) => {
    const input = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<ImportFile | null>(null);
    const [have, setHave] = useState<ReadonlyMap<string, KnownWholesale>>(new Map());
    const [pictures, setPictures] = useState<ReadonlyMap<string, File>>(new Map());
    const [reading, setReading] = useState(false);
    const [problem, setProblem] = useState('');
    const [visible, setVisible] = useState(true);
    const [renew, setRenew] = useState(false);
    const [run, setRun] = useState<{ total: number; done: number; failed: { ref: string; why: string }[]; going: boolean } | null>(null);
    const stop = useRef(false);

    const fresh = useMemo(() => file?.items.filter(i => !have.has(i.ref)) ?? [], [file, have]);
    const todo = renew ? file?.items ?? [] : fresh;
    const without = todo.filter(i => i.input.images.length === 0 && !pictures.has(i.picture) && !(have.get(i.ref)?.images.length));
    const doubtful = fresh.filter(i => i.doubt), loose = fresh.filter(i => !i.input.grp), forbidden = file?.refused.filter(r => r.why.startsWith('不能卖')) ?? [], broken = file?.refused.filter(r => !r.why.startsWith('不能卖')) ?? [];

    const choose = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const chosen = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (chosen.length === 0) return;
        setReading(true);
        setProblem('');
        try {
            const files = (await Promise.all(chosen.map(f => (/\.zip$/i.test(f.name) ? unzip(f) : [f])))).flat();
            const added = files.filter(isPicture);
            if (added.length > 0) setPictures(now => new Map([...now, ...added.map(f => [f.name, f] as const)]));
            const data = files.filter(f => /\.json$/i.test(f.name));
            if (data.length > 0) {
                let next = run ? null : file;
                for (const f of data) next = joinFiles(next, readImport(await f.text()));
                setHave(await findKnown(next!.items));
                setFile(next);
                setVisible(next!.items.some(i => i.input.status === 'active'));
                setRun(null);
            } else if (added.length === 0) setProblem('请选数据文件（.json）、图片，或者装着它们的压缩包（.zip）');
        } catch (err) {
            setProblem(getAdminErrorMessage(err, '文件读不出来'));
        } finally {
            setReading(false);
        }
    };

    const start = async (list: ImportItem[], known: ReadonlyMap<string, KnownWholesale> = have) => {
        stop.current = false;
        const failed: { ref: string; why: string }[] = [];
        let done = 0;
        const report = (going: boolean) => setRun({ total: list.length, done, failed: [...failed], going });
        const fail = (ref: string, err: unknown) => { failed.push({ ref, why: getAdminErrorMessage(err, '没有保存成功') }); };
        report(true);
        const pictured = async (i: ImportItem) => (i.input.images.length > 0 ? i.input.images : pictures.has(i.picture) ? [await upload(pictures.get(i.picture)!)] : null);

        // Those of the catalogue: texts, prices and packing are renewed; its group, whether it is in stock and shown stay as they are.
        const old = list.filter(i => known.has(i.ref));
        await inParallel(old, 4, async i => {
            const p = known.get(i.ref)!;
            try {
                await adminApi.saveWholesale(p.id, { ...i.input, images: (await pictured(i)) ?? p.images, in_stock: p.in_stock, status: p.status, grp: p.grp ?? i.input.grp });
                done++;
            } catch (err) { fail(i.ref, err); }
            report(true);
        }, () => stop.current);

        // New ones in batches, the last batch first: the newest is shown first, so the file's order is the page's order.
        const added = list.filter(i => !known.has(i.ref));
        for (let to = added.length; to > 0 && !stop.current; to -= Math.min(BATCH, to)) {
            const batch = added.slice(Math.max(0, to - BATCH), to);
            const images = new Map<string, string[]>();
            await inParallel(batch, UPLOADS, async i => {
                try { images.set(i.ref, (await pictured(i)) ?? []); } catch (err) { fail(i.ref, err); report(true); }
            });
            const ready = batch.filter(i => images.has(i.ref));
            if (ready.length === 0) continue;
            try {
                await adminApi.importWholesale(ready.map(i => ({ ...i.input, images: images.get(i.ref)!, status: visible && !i.doubt ? 'active' : 'hidden' })));
                done += ready.length;
            } catch (err) { ready.forEach(i => fail(i.ref, err)); }
            report(true);
        }
        report(false);
        onChanged();
    };
    /** After a stop: what is saved by now is not done again. */
    const goOn = async () => {
        setReading(true);
        try {
            const known = await findKnown(file!.items);
            setHave(known);
            await start(file!.items.filter(i => !known.has(i.ref)), known);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '没有接上，再点一次'));
        } finally {
            setReading(false);
        }
    };

    const line = (text: string, n: number, tone = '') => <li className="flex items-baseline justify-between border-t border-gray-200 py-2.5 text-[15px]"><span className="text-gray-600">{text}</span><span className={`font-bold ${tone}`}>{n}</span></li>;
    const list = (title: string, items: string[]) => (
        <details className="mt-3 rounded-2xl bg-gray-100 px-4 py-3 text-sm">
            <summary className="cursor-pointer font-semibold">{title}</summary>
            <ul data-no-translate className="mt-2 max-h-48 space-y-1 overflow-y-auto text-[13px] text-gray-600">{items.slice(0, 500).map((x, i) => <li key={i} className="break-words">{x}</li>)}</ul>
        </details>
    );
    const halted = !!run && !run.going && run.done + run.failed.length < run.total;
    const share = run ? Math.round(((run.done + run.failed.length) / Math.max(1, run.total)) * 100) : 0;
    const named = (i: ImportItem) => `${i.ref} ${i.input.title_zh || i.input.title_es}`;

    return (
        <Sheet
            open
            variant="bottom"
            size="md"
            onClose={onClose}
            dismissible={!run?.going}
            title="批量导入"
            closeLabel="关闭"
            footer={run?.going
                ? <Button block size="lg" variant="secondary" onClick={() => { stop.current = true; }}>停止</Button>
                : run
                    ? halted ? <Button block size="lg" loading={reading} onClick={goOn}>{`接着导入剩下的 ${run.total - run.done - run.failed.length} 款`}</Button> : <div className="flex gap-2.5">{run.failed.length > 0 && <Button size="lg" variant="secondary" className="flex-1" onClick={() => start(file!.items.filter(i => run.failed.some(f => f.ref === i.ref)))}>重试失败的</Button>}<Button size="lg" className="flex-1" onClick={onClose}>完成</Button></div>
                    : file && todo.length > 0
                        ? <Button block size="lg" disabled={reading} onClick={() => start(todo)}>{`导入 ${todo.length} 款`}</Button>
                        : undefined}
        >
            <input ref={input} type="file" multiple accept=".zip,.json,image/*" className="hidden" aria-label="导入文件" onChange={choose} />
            {run ? (
                <div className="pb-4">
                    <AgentLine className={run.going ? 'animate-pulse motion-reduce:animate-none' : ''}>{run.going ? '正在上传图片和保存' : halted ? '停下了，已经导入的都保存好了' : run.failed.length > 0 ? '有几款没有成功' : '导入完成'}</AgentLine>
                    <p aria-live="polite" className="mt-2 text-3xl font-bold tracking-[-0.02em]">{run.done} <span className="text-lg font-medium text-gray-500">/ {run.total}</span></p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuenow={share} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-gray-900 transition-[width]" style={{ width: `${share}%` }} /></div>
                    <p className="mt-3 text-sm text-gray-500">{run.going ? '完成之前不要关掉这个页面。中断了也没关系，再选一次同样的文件会接着导入。' : '搜索引擎已经自动收到通知，不用另外提交。'}</p>
                    {run.failed.length > 0 && list(`没有成功：${run.failed.length} 款`, run.failed.map(f => `${f.ref}：${f.why}`))}
                </div>
            ) : (
                <div className="pb-4">
                    <p className="text-[15px] leading-[22px] text-gray-600">选数据文件（.json）和图片，或者装着它们的压缩包（.zip）。可以分几次选，图片按文件名对应商品。几千款也可以，建议一个仓库一个仓库地导入。</p>
                    <Button className="mt-4" variant={file ? 'secondary' : 'primary'} loading={reading} icon={<FileUp size={18} />} onClick={() => input.current?.click()}>{file || pictures.size > 0 ? '再选文件' : '选文件'}</Button>
                    {problem && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{problem}</p>}
                    {(file || pictures.size > 0) && (
                        <ul className="mt-5 border-b border-gray-200">
                            {file && line('文件里的商品', file.items.length)}
                            {line('已选图片', pictures.size)}
                            {file && line('目录里已经有的', have.size)}
                            {file && line('没有图片的', without.length, without.length > 0 ? 'text-amber-800' : '')}
                            {doubtful.length > 0 && line('疑似品牌或卡通形象，先藏着', doubtful.length, 'text-amber-800')}
                            {loose.length > 0 && line('认不出分类的，导入后让 AI 来分', loose.length)}
                            {forbidden.length > 0 && line('不能卖的，不会导入', forbidden.length, 'text-red-700')}
                            {broken.length > 0 && line('数据有问题，不会导入的', broken.length, 'text-red-700')}
                        </ul>
                    )}
                    {without.length > 0 && list('看哪些没有图片', without.map(i => `${i.ref}：${i.picture || '没有写图片名'}`))}
                    {doubtful.length > 0 && list('看哪些疑似品牌', doubtful.map(i => `${named(i)}：${i.doubt}`))}
                    {forbidden.length > 0 && list('看哪些不能卖', forbidden.map(f => `${f.ref}：${f.why}`))}
                    {broken.length > 0 && list('看哪些数据有问题', broken.map(f => `${f.ref}：${f.why}`))}
                    {file && (
                        <div className="mt-5 border-b border-gray-200">
                            <div className="flex min-h-[58px] items-center gap-3 border-t border-gray-200 py-1.5"><span className="min-w-0 flex-1"><span id="wi-visible" className="block text-[15px] font-semibold">导入后顾客马上能看到</span><span className="block text-[13px] text-gray-500">关掉就先藏着，之后再一起显示</span></span><Switch on={visible} onChange={setVisible} labelledBy="wi-visible" /></div>
                            {have.size > 0 && <div className="flex min-h-[58px] items-center gap-3 border-t border-gray-200 py-1.5"><span className="min-w-0 flex-1"><span id="wi-renew" className="block text-[15px] font-semibold">已经有的也更新</span><span className="block text-[13px] text-gray-500">名称、介绍、价格、包装和图片按文件更新</span></span><Switch on={renew} onChange={setRenew} labelledBy="wi-renew" /></div>}
                        </div>
                    )}
                    {file && todo.length === 0 && <p className="mt-4 text-[15px] font-semibold">{file.items.length > 0 ? '这些商品都已经在目录里了。' : '没有可以导入的商品。'}</p>}
                </div>
            )}
        </Sheet>
    );
};
