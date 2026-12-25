import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, RefreshCw, Sparkles, X } from 'lucide-react';
import { compressImage, getFullDataUrl } from '@/services/utils';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { AiStatus, AiTest } from '../types/admin';

/** Models that answer in words; the endpoint also lists ones for sound, pictures and embeddings. */
const TALKS = (id: string) => !/audio|realtime|tts|whisper|transcribe|embed|image|dall|video|sora|moderation|rerank/i.test(id);

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Which AI model does what, and how fast each one understands a real question or a photo. */
export const AiStatusCard: React.FC = () => {
    const [status, setStatus] = useState<AiStatus | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [tests, setTests] = useState<Record<string, AiTest | 'busy'>>({});
    /** Asked about this photo instead of about a sentence. */
    const [photo, setPhoto] = useState('');
    const [think, setThink] = useState(false);
    const picker = useRef<HTMLInputElement>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setStatus((await adminApi.getAiStatus()).data ?? null);
        } catch (err) {
            setError(getAdminErrorMessage(err, '加载失败'));
        } finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => { load(); }, [load]);

    const test = async (model: string) => {
        setTests(t => ({ ...t, [model]: 'busy' }));
        const result = await adminApi.testAiModel(model, photo || undefined, think).then(r => r.data).catch(err => ({ model, ok: false, ms: 0, problem: getAdminErrorMessage(err) }));
        setTests(t => ({ ...t, [model]: result ?? { model, ok: false, ms: 0 } }));
    };

    const choosePhoto = async (file?: File) => {
        if (!file) return;
        setTests({});
        // As small as the copy a phone sends when somebody sells something.
        setPhoto(await getFullDataUrl(await compressImage(file, 1100, 0.74, 220)).catch(() => ''));
    };

    const models = status ? [...new Set([...(photo ? status.photoModels : []), ...status.quickModels, ...status.openAiModels, ...status.photoModels, ...status.openAiAvailableModels.filter(TALKS)])] : [];
    const done = Object.values(tests).filter((t): t is AiTest => t !== 'busy');

    return (
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-pink-600" />AI 状态
                    {status && (
                        <span className={`ml-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${status.aiConfigured ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
                            {status.aiConfigured ? '已接通' : '没有配置'}
                        </span>
                    )}
                </h2>
                <button onClick={load} className="h-10 px-3 rounded-xl border border-gray-200 hover:bg-gray-50 inline-flex items-center gap-2 text-sm font-medium">
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />刷新
                </button>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}
            {!status && loading && <p className="text-sm text-gray-400">加载中</p>}

            {status?.aiConfigured && (
                <div className="space-y-4 text-sm">
                    <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-gray-500">搜索、翻译</dt><dd className="font-mono text-gray-900 text-right" data-no-translate>{status.quickModels.join(' → ')}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-gray-500">估价、审核、代答</dt><dd className="font-mono text-gray-900 text-right" data-no-translate>{status.openAiModels.join(' → ')}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-gray-500">看照片、商品问答</dt><dd className="font-mono text-gray-900 text-right" data-no-translate>{status.photoModels.slice(0, 3).join(' → ')}</dd></div>
                    </dl>
                    <div>
                        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                            <p className="text-gray-500">{photo ? '点一个模型，看它几秒能看懂这张照片' : '点一个模型，看它几秒能听懂一句话'}</p>
                            <input ref={picker} type="file" accept="image/*" className="hidden" aria-label="选一张照片来测试" onChange={e => { void choosePhoto(e.target.files?.[0]); e.target.value = ''; }} />
                            {photo ? (
                                <span className="inline-flex items-center gap-2">
                                    <img src={photo} alt="" className="h-9 w-9 rounded-lg object-cover" />
                                    <button type="button" onClick={() => { setPhoto(''); setTests({}); }} aria-label="不用照片" className="grid h-9 w-9 place-items-center rounded-lg border border-gray-200 hover:bg-gray-50"><X className="w-4 h-4" /></button>
                                    <label className="inline-flex items-center gap-1.5 text-gray-900"><input type="checkbox" checked={think} onChange={e => { setThink(e.target.checked); setTests({}); }} />先想一下再回答</label>
                                </span>
                            ) : (
                                <button type="button" onClick={() => picker.current?.click()} className="h-9 px-3 rounded-xl border border-gray-200 hover:bg-gray-50 inline-flex items-center gap-2 text-xs font-medium"><ImagePlus className="w-4 h-4" />用一张照片测试</button>
                            )}
                        </div>
                        <div className="flex flex-wrap gap-2" data-no-translate>
                            {models.map(m => {
                                const t = tests[m];
                                return (
                                    <button key={m} type="button" disabled={t === 'busy'} onClick={() => void test(m)}
                                        className={`h-9 px-3 rounded-full border text-xs font-medium ${t && t !== 'busy' ? t.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-900' : 'border-gray-200 text-gray-900 hover:bg-gray-50'} disabled:opacity-60`}>
                                        {m}{t === 'busy' ? ' …' : t ? t.ok ? ` · ${seconds(t.nameMs || t.ms)}` : ' ×' : ''}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    {done.length > 0 && (
                        <ul className="space-y-1 text-xs text-gray-500" data-no-translate>
                            {done.map(t => (
                                <li key={t.model}><b className="text-gray-900">{t.model}</b> · {t.seen ? [t.seen.title, ...t.seen.maybe.map(m => `? ${m}`), t.seen.estimate && `MX$${Math.round(t.seen.estimate.mid)}`, seconds(t.ms), t.seen.clues, t.seen.description].filter(Boolean).join(' · ') : t.answer ? [t.answer.q, t.answer.wish, t.answer.max_price && `≤ ${t.answer.max_price}`, t.answer.words.join(', ')].filter(Boolean).join(' · ') : t.problem}</li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </section>
    );
};
