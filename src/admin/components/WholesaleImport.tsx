import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FileUp, FolderOpen } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { ImportProduct, KnownWholesale } from '../types/admin';
import { AgentLine, Button, ChoiceChip, Switch } from '@/components/ui/primitives';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { patiently } from '@/lib/patiently';
import { storeImported } from '@/services/smallPicture';
import { unzip } from '../utils/unzip';
import { canOpenFolders, listedFolder, openFolder, type FolderSource } from '../utils/folderSource';
import { atPace, inParallel, joinFiles, readImport, type ImportFile } from '../utils/wholesaleImport';
import { isSheet, mixed, readSheet, storedName, type SheetRow } from '../utils/wholesaleSheet';

/** Products saved in one request, how many such pieces are on the way at once, and pictures at a time in each. */
const PIECE = 60, PIECES = 4, PICTURES = 5;
/** At most so many pieces at once when the server fetches the pictures itself: nothing goes over the line here. */
const FETCHED = 6;
/** Numbers asked about in one request. */
const ASK = 2000;
/** So many failures in a row are not the fault of the products: better to stop and look. */
const ENOUGH = 300;
/** Nothing went through for so long: the person is told that it waits. */
const QUIET = 30_000;
const isPicture = (f: File) => /\.(jpe?g|png|webp)$/i.test(f.name);
const count = (n: number) => n.toLocaleString('en-US');

/** What was chosen: products, and where the picture of each is. */
interface Chosen { from: string; rows: SheetRow[]; refused: { ref: string; why: string }[]; picture: (row: SheetRow) => Promise<File | null>; /** Somebody has gone through this list: its own doubts count. */ checked: boolean; /** A whole table says what a warehouse has; a few files do not. */ whole: boolean; /** The table gives addresses, and there is no folder: the server fetches the pictures. */ fetched?: boolean }

const findKnown = async (rows: SheetRow[], told: (n: number) => void): Promise<Map<string, KnownWholesale>> => {
    const found = new Map<string, KnownWholesale>(), refs = rows.map(r => r.product.ref), parts = Array.from({ length: Math.ceil(refs.length / ASK) }, (_, i) => refs.slice(i * ASK, (i + 1) * ASK));
    let done = 0;
    await inParallel(parts, 4, async part => { for (const k of (await adminApi.findKnownWholesale(part)).data?.found ?? []) found.set(k.ref, k); told(done += part.length); });
    return found;
};
/** The older kind of file: { products: [{ local_id, image_file, form }] }. */
const fromJson = (file: ImportFile, pictures: ReadonlyMap<string, File>): Chosen => ({
    from: '', checked: false, whole: false, refused: file.refused, picture: async row => pictures.get(row.picture) ?? null,
    rows: file.items.map(i => ({ house: i.input.depot ?? '', picture: i.picture, product: { ...i.input, ref: i.ref, doubt: i.doubt } as ImportProduct })),
});

/** The computer stays awake while it works. */
const useAwake = (on: boolean) => {
    useEffect(() => {
        if (!on) return;
        const wake = (navigator as unknown as { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        let lock: { release: () => Promise<void> } | null = null, over = false;
        const hold = () => { if (document.visibilityState === 'visible') wake?.request('screen').then(l => { if (over) void l.release(); else lock = l; }, () => undefined); };
        const stay = (e: BeforeUnloadEvent) => { e.preventDefault(); };
        hold();
        document.addEventListener('visibilitychange', hold);
        window.addEventListener('beforeunload', stay);
        return () => { over = true; void lock?.release(); document.removeEventListener('visibilitychange', hold); window.removeEventListener('beforeunload', stay); };
    }, [on]);
};
const minutes = (ms: number) => { const m = Math.max(1, Math.round(ms / 60_000)); return m < 60 ? `${m} 分钟` : `${Math.floor(m / 60)} 小时 ${m % 60} 分钟`; };

/**
 * 批量导入: a supplier's table with its folder of pictures, a hundred thousand products if need be; or a few files chosen by hand.
 * Interrupted, it goes on where it was: what is saved is recognised by its number.
 */
export const WholesaleImport: React.FC<{ onClose: () => void; onChanged: () => void }> = ({ onClose, onChanged }) => {
    const input = useRef<HTMLInputElement>(null), folderInput = useRef<HTMLInputElement>(null);
    const [chosen, setChosen] = useState<Chosen | null>(null);
    const [known, setKnown] = useState<ReadonlyMap<string, KnownWholesale>>(new Map());
    const [json, setJson] = useState<ImportFile | null>(null);
    const pictures = useRef(new Map<string, File>());
    const [reading, setReading] = useState('');
    const [problem, setProblem] = useState('');
    const [houses, setHouses] = useState<string[]>([]);
    const [visible, setVisible] = useState(true);
    const [renew, setRenew] = useState(false);
    const [repicture, setRepicture] = useState(false);
    const [run, setRun] = useState<{ total: number; done: number; failed: { row: SheetRow; why: string }[]; going: boolean; since: number; gaveUp?: boolean } | null>(null);
    const [absent, setAbsent] = useState<{ house: string; count: number }[] | null>(null);
    const [selling, setSelling] = useState(false);
    const stop = useRef(false), lastSent = useRef(0);
    const [quiet, setQuiet] = useState(false);
    useAwake(!!run?.going);
    useEffect(() => {
        if (!run?.going) { setQuiet(false); return; }
        const look = setInterval(() => setQuiet(!navigator.onLine || Date.now() - lastSent.current > QUIET), 3000);
        return () => clearInterval(look);
    }, [run?.going]);

    const byHouse = useMemo(() => {
        const all = new Map<string, { n: number; have: number }>();
        for (const r of chosen?.rows ?? []) { const h = all.get(r.house) ?? { n: 0, have: 0 }; h.n++; if (known.has(r.product.ref)) h.have++; all.set(r.house, h); }
        return [...all].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
    }, [chosen, known]);
    const picked = useMemo(() => (houses.length === 0 ? chosen?.rows ?? [] : (chosen?.rows ?? []).filter(r => houses.includes(r.house))), [chosen, houses]);
    const todo = useMemo(() => mixed(renew ? picked : picked.filter(r => !known.has(r.product.ref))), [picked, renew, known]);
    const doubtful = useMemo(() => todo.filter(r => r.product.doubt).length, [todo]);

    const take = async (next: Chosen) => {
        setReading('看哪些已经有了');
        setKnown(await findKnown(next.rows, n => setReading(`看哪些已经有了：${count(n)} / ${count(next.rows.length)}`)));
        setChosen(next);
        setHouses([]);
        setRun(null);
        setAbsent(null);
    };
    const working = async (work: () => Promise<void>) => {
        setProblem('');
        setReading('正在打开');
        try { await work(); } catch (err) { setProblem(getAdminErrorMessage(err, '文件读不出来')); } finally { setReading(''); }
    };
    const takeFolder = async (source: FolderSource) => {
        const tables = [];
        for (const t of await source.tables()) if (isSheet((await t.file.slice(0, 8000).text()).split(/\r?\n/)[0])) tables.push(t);
        // Of several tables the one that says it is ready.
        const table = tables.find(t => /可上传|上传|importar/i.test(t.name)) ?? tables.sort((a, b) => b.file.size - a.file.size)[0];
        if (!table) throw new Error('这个文件夹里没有商品表，请选里面有商品表和图片的文件夹');
        setReading('正在读商品表');
        const { rows, refused } = readSheet(await table.file.text());
        if (rows.length === 0) throw new Error('表里没有可以导入的商品');
        await take({ from: table.name, rows, refused, checked: true, whole: true, picture: async row => (row.picture ? (await source.file(`图片/${row.picture}`)) ?? source.file(row.picture) : null) });
    };
    /** Tables by themselves, one or several: they say where the pictures are. */
    const takeTables = async (files: File[]) => {
        const rows = new Map<string, SheetRow>(), refused: Chosen['refused'] = [];
        for (const [i, file] of files.entries()) {
            setReading(files.length > 1 ? `正在读商品表 ${i + 1} / ${files.length}` : '正在读商品表');
            const sheet = readSheet(await file.text());
            for (const row of sheet.rows) rows.set(row.product.ref, row);
            refused.push(...sheet.refused);
        }
        if (rows.size === 0) throw new Error('表里没有可以导入的商品');
        await take({ from: files.length > 1 ? `${files.length} 份商品表` : files[0].name, rows: [...rows.values()], refused, checked: true, whole: false, fetched: true, picture: async row => pictures.current.get(row.picture.split('/').pop() ?? '') ?? null });
    };
    const chooseFolder = () => {
        if (!canOpenFolders()) { folderInput.current?.click(); return; }
        void working(async () => { const source = await openFolder(); if (source) await takeFolder(source); });
    };
    const chooseFiles = (files: File[]) => working(async () => {
        const all = (await Promise.all(files.map(f => (/\.zip$/i.test(f.name) ? unzip(f) : [f])))).flat();
        for (const f of all.filter(isPicture)) pictures.current.set(f.name, f);
        const tables = all.filter(f => /\.csv$/i.test(f.name));
        if (tables.length > 0) { await takeTables(tables); return; }
        const data = all.filter(f => /\.json$/i.test(f.name));
        let next = json;
        for (const f of data) next = joinFiles(next, readImport(await f.text()));
        if (!next) throw new Error(pictures.current.size > 0 ? '图片收到了，再选数据文件（.json）' : '请选数据文件（.json）、图片，或者装着它们的压缩包（.zip）');
        setJson(next);
        await take(fromJson(next, pictures.current));
    });

    const start = async (rows: SheetRow[]) => {
        if (!chosen || rows.length === 0) return;
        stop.current = false;
        setAbsent(null);
        const failed: { row: SheetRow; why: string }[] = [], since = Date.now();
        let done = 0, said = 0, inARow = 0, gaveUp = false;
        lastSent.current = Date.now();
        const report = (going: boolean, now = false) => { if (now || Date.now() - said > 250) { said = Date.now(); setRun({ total: rows.length, done, failed: [...failed], going, since, gaveUp }); } };
        const fail = (row: SheetRow, err: unknown) => {
            // Interrupted by the person: not a failure, it is simply still to do.
            if (stop.current) return;
            failed.push({ row, why: getAdminErrorMessage(err, '没有保存成功') });
            if (++inARow >= ENOUGH) { gaveUp = true; stop.current = true; }
        };
        report(true, true);
        const pictured = async (row: SheetRow): Promise<string[]> => {
            // What is there keeps its picture unless new ones are wanted.
            if (known.has(row.product.ref) && !repicture) return [];
            const file = await chosen.picture(row);
            // An address in the table: the server copies the picture from there.
            if (!file && row.product.images?.length) return row.product.images;
            if (!file) throw new Error('没有找到图片');
            const url = await storeImported(file, (bytes, size) => storedName(row.product.ref, bytes, size), () => stop.current);
            lastSent.current = Date.now();
            return [url];
        };
        const parts = Array.from({ length: Math.ceil(rows.length / PIECE) }, (_, i) => rows.slice(i * PIECE, (i + 1) * PIECE));
        await atPace(parts, chosen.fetched ? FETCHED : PIECES, async part => {
            const ready: ImportProduct[] = [], of = new Map<string, SheetRow>();
            await inParallel(part, PICTURES, async row => {
                try {
                    const images = await pictured(row);
                    ready.push({ ...row.product, images, status: visible && !row.product.doubt ? 'active' : 'hidden' });
                    of.set(row.product.ref, row);
                } catch (err) { fail(row, err); }
            });
            if (ready.length === 0) return;
            try {
                const { data } = await patiently(() => adminApi.importWholesale(ready, { renew: true, checked: chosen.checked }), () => stop.current), without = data?.failed ?? [];
                lastSent.current = Date.now();
                done += ready.length - without.length;
                if (without.length < ready.length) inARow = 0;
                for (const { ref, why } of without) fail(of.get(ref)!, new Error(why));
            } catch (err) { for (const p of ready) fail(of.get(p.ref)!, err); }
            report(true);
        }, () => stop.current);
        report(false, true);
        onChanged();
        setKnown(await findKnown(chosen.rows, () => undefined).catch(() => known));
        if (!stop.current && failed.length === 0 && chosen.whole) await lookForAbsent();
    };
    /** After the complete table of a warehouse: goods of ours that are not in it. */
    const refsOf = (house: string) => (chosen?.rows ?? []).filter(r => r.house === house).map(r => r.product.ref);
    const depotOf = (house: string) => house.replace(/^WH-?0*/, '');
    const lookForAbsent = async () => {
        const found: { house: string; count: number }[] = [];
        for (const [house] of byHouse) if (houses.length === 0 || houses.includes(house)) { const { data } = await adminApi.absentWholesale(depotOf(house), refsOf(house)).catch(() => ({ data: null })); if (data?.count) found.push({ house, count: data.count }); }
        setAbsent(found);
    };
    const sellOut = async () => {
        setSelling(true);
        try {
            for (const { house } of absent ?? []) await adminApi.absentWholesale(depotOf(house), refsOf(house), true);
            toast.success('已经标成缺货');
            setAbsent([]);
            onChanged();
        } catch (err) { toast.error(getAdminErrorMessage(err, '操作失败')); } finally { setSelling(false); setAsking(false); }
    };
    const [asking, setAsking] = useState(false);

    const line = (text: string, n: number, tone = '') => <li className="flex items-baseline justify-between border-t border-gray-200 py-2.5 text-[15px]"><span className="text-gray-600">{text}</span><span className={`font-bold ${tone}`}>{count(n)}</span></li>;
    const list = (title: string, items: string[]) => (
        <details className="mt-3 rounded-2xl bg-gray-100 px-4 py-3 text-sm">
            <summary className="cursor-pointer font-semibold">{title}</summary>
            <ul data-no-translate className="mt-2 max-h-48 space-y-1 overflow-y-auto text-[13px] text-gray-600">{items.slice(0, 500).map((x, i) => <li key={i} className="break-words">{x}</li>)}</ul>
        </details>
    );
    const toggle = (id: string, title: string, note: string, on: boolean, set: (on: boolean) => void) => (
        <div className="flex min-h-[58px] items-center gap-3 border-t border-gray-200 py-1.5"><span className="min-w-0 flex-1"><span id={id} className="block text-[15px] font-semibold">{title}</span><span className="block text-[13px] text-gray-500">{note}</span></span><Switch on={on} onChange={set} labelledBy={id} /></div>
    );
    const over = run ? run.done + run.failed.length : 0, halted = !!run && !run.going && over < run.total;
    const share = run ? Math.floor((over / Math.max(1, run.total)) * 100) : 0;
    const left = run?.going && over > PIECE ? ((Date.now() - run.since) / over) * (run.total - over) : null;
    const gone = (absent ?? []).reduce((n, a) => n + a.count, 0);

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
                    ? halted ? <Button block size="lg" loading={!!reading} onClick={() => start(todo)}>接着导入</Button>
                        : <div className="flex gap-2.5">{run.failed.length > 0 && <Button size="lg" variant="secondary" className="flex-1" onClick={() => start(run.failed.map(f => f.row))}>重试失败的</Button>}<Button size="lg" className="flex-1" onClick={() => (chosen?.whole && todo.length > 0 ? setRun(null) : onClose())}>{chosen?.whole && todo.length > 0 ? '继续导入别的' : '完成'}</Button></div>
                    : chosen && todo.length > 0
                        ? <Button block size="lg" disabled={!!reading} onClick={() => start(todo)}>{`导入 ${count(todo.length)} 款`}</Button>
                        : undefined}
        >
            <input ref={input} type="file" multiple accept=".zip,.json,.csv,image/*" className="hidden" aria-label="导入文件" onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length > 0) void chooseFiles(files); }} />
            <input ref={folderInput} type="file" multiple {...{ webkitdirectory: '' }} className="hidden" aria-label="导入文件夹" onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length > 0) void working(() => takeFolder(listedFolder(files))); }} />
            {run ? (
                <div className="pb-4">
                    <AgentLine className={run.going ? 'animate-pulse motion-reduce:animate-none' : ''}>{run.going ? '正在上传图片和保存' : run.gaveUp ? '连续很多款没有成功，先停下了' : halted ? '停下了，已经导入的都保存好了' : run.failed.length > 0 ? '有几款没有成功' : '导入完成'}</AgentLine>
                    <p aria-live="polite" className="mt-2 text-3xl font-bold tracking-[-0.02em]">{count(run.done)} <span className="text-lg font-medium text-gray-500">/ {count(run.total)}</span></p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuenow={share} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-gray-900 transition-[width]" style={{ width: `${share}%` }} /></div>
                    {quiet ? <p role="status" className="mt-2 text-[15px] font-semibold text-amber-800">网络断了或者很慢。恢复以后会自动接着传，不用重来。</p>
                        : left !== null && <p className="mt-2 text-[15px] font-semibold">还要大约 {minutes(left)}</p>}
                    <p className="mt-3 text-sm text-gray-500">{run.going ? '完成之前不要关掉这个页面，电脑不要合上。中断了也没关系，再选一次同样的文件夹会接着导入。' : '搜索引擎一小时内会自动收到通知，不用另外提交。'}</p>
                    {run.failed.length > 0 && list(`没有成功：${count(run.failed.length)} 款`, run.failed.map(f => `${f.row.product.ref} ${f.row.product.title_zh || f.row.product.title_es}：${f.why}`))}
                    {gone > 0 && (
                        <div className="mt-4 rounded-2xl bg-amber-50 px-4 py-3">
                            <p className="text-sm font-semibold leading-5 text-amber-900">目录里有 {count(gone)} 款不在这张新表里，供应商可能已经不卖了。</p>
                            <p data-no-translate className="mt-1 text-[13px] text-amber-900">{absent!.map(a => `${a.house}: ${count(a.count)}`).join(' · ')}</p>
                            <Button size="sm" variant="secondary" className="mt-2.5" onClick={() => setAsking(true)}>把它们标成缺货</Button>
                        </div>
                    )}
                </div>
            ) : (
                <div className="pb-4">
                    <p className="text-[15px] leading-[22px] text-gray-600">选供应商清单的文件夹，里面有商品表和图片。十万款也可以，中断了会接着来。</p>
                    <div className="mt-4 flex flex-wrap gap-2.5">
                        <Button variant={chosen ? 'secondary' : 'primary'} loading={!!reading} icon={<FolderOpen size={18} />} onClick={chooseFolder}>{chosen?.whole ? '换一个文件夹' : '选文件夹'}</Button>
                        <Button variant="ghost" disabled={!!reading} icon={<FileUp size={18} />} onClick={() => input.current?.click()}>只选几个文件</Button>
                    </div>
                    {reading && <p aria-live="polite" className="mt-3 text-sm font-semibold text-gray-600">{reading}</p>}
                    {problem && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{problem}</p>}
                    {chosen && (
                        <>
                            <ul className="mt-5 border-b border-gray-200">
                                {line('表里的商品', chosen.rows.length)}
                                {line('目录里已经有的', known.size)}
                                {doubtful > 0 && line('要你先定的，导入后先藏着', doubtful, 'text-amber-800')}
                                {chosen.refused.length > 0 && line('数据有问题，不会导入的', chosen.refused.length, 'text-red-700')}
                            </ul>
                            {chosen.refused.length > 0 && list('看哪些数据有问题', chosen.refused.map(f => `${f.ref}：${f.why}`))}
                            {byHouse.length > 1 && (
                                <div className="mt-5">
                                    <p className="text-[15px] font-semibold">哪些仓库</p>
                                    <div data-no-translate className="mt-2 flex flex-wrap gap-2">
                                        {byHouse.map(([house, h]) => <ChoiceChip key={house} selected={houses.includes(house)} onClick={() => setHouses(now => (now.includes(house) ? now.filter(x => x !== house) : [...now, house]))}>{house} <span className="font-normal">{h.have === h.n ? '✓' : count(h.n - h.have)}</span></ChoiceChip>)}
                                    </div>
                                    <p className="mt-1.5 text-[13px] text-gray-500">不选就是全部。数字是还没导入的，打勾的已经都有了。</p>
                                </div>
                            )}
                            <div className="mt-5 border-b border-gray-200">
                                {toggle('wi-visible', '导入后顾客马上能看到', '关掉就先藏着，之后再一起显示', visible, setVisible)}
                                {known.size > 0 && toggle('wi-renew', '已经有的也更新', '名称、价格、包装和分类按表里的改；编号、有没有货、你自己改过的分类不变', renew, setRenew)}
                                {known.size > 0 && renew && toggle('wi-pictures', '图片也重新上传', '供应商换了图片才需要', repicture, setRepicture)}
                            </div>
                            {todo.length === 0 && <p className="mt-4 text-[15px] font-semibold">这些商品都已经在目录里了。</p>}
                        </>
                    )}
                </div>
            )}
            <ConfirmSheet open={asking} onClose={() => setAsking(false)} onConfirm={sellOut} busy={selling} title="标成缺货？" description="顾客还能看到，但不能下单。供应商又有货时，再导入一次新表，或者在商品里打开有货。" confirmLabel="标成缺货" cancelLabel="返回" />
        </Sheet>
    );
};
