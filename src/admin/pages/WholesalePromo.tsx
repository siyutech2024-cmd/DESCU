import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { WholesaleOrder } from '../types/admin';
import { Button, Field, inputClass } from '@/components/ui/primitives';
import { FEEDS, sourceName } from '@/features/mayoreo/platforms';
import { orderSum } from '@/features/mayoreo/reply';
import { CopyButton } from '../components/CopyButton';
import { GroupSheet } from '../components/GroupPicker';
import { PromoSheet, type Promoted } from '../components/PromoSheet';
import { amount } from '../../../api/_lib/domain/wholesaleOrder';
import { BASE_URL } from '../../../api/_lib/seo/site';
import { VERIFICATION_KEY, readVerification, verificationTags } from '../../../api/_lib/seo/verification';

const DAYS = 90;
interface Source { from: string; orders: number; paid: number; money: number }
const sourcesOf = (orders: WholesaleOrder[]): Source[] => {
    const all = new Map<string, Source>(), since = Date.now() - DAYS * 86_400_000;
    for (const o of orders) {
        if (o.status === 'replaced' || Date.parse(o.created_at) < since) continue;
        const from = o.history[0]?.from ?? '', s = all.get(from) ?? { from, orders: 0, paid: 0, money: 0 };
        const paid = ['paid', 'shipped', 'done'].includes(o.status);
        all.set(from, { from, orders: s.orders + 1, paid: s.paid + Number(paid), money: s.money + (paid ? orderSum(o).goods : 0) });
    }
    return [...all.values()].sort((a, b) => b.paid - a.paid || b.orders - a.orders);
};

const card = 'mt-4 rounded-3xl bg-white p-4 md:p-5';
const Row: React.FC<{ title: string; hint: string; onClick: () => void }> = ({ title, hint, onClick }) => (
    <li>
        <button type="button" onClick={onClick} className="flex min-h-[64px] w-full items-center gap-3 rounded-2xl py-3 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
            <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold">{title}</span><span className="block text-sm leading-5 text-gray-600">{hint}</span></span>
            <ChevronRight size={20} aria-hidden="true" className="flex-shrink-0 text-gray-400" />
        </button>
    </li>
);

/** 批发推广: posts that are ready to copy, which of them brings customers, and the platforms that take the goods by themselves. */
export const WholesalePromo: React.FC = () => {
    const lang = getAdminLang();
    const navigate = useNavigate();
    const [promoting, setPromoting] = useState<Promoted | null>(null);
    const [choosing, setChoosing] = useState(false);
    const [orders, setOrders] = useState<WholesaleOrder[] | null>(null);
    const [codes, setCodes] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        adminApi.getWholesaleOrders().then(r => setOrders(r.data?.orders ?? []), () => setOrders([]));
        adminApi.getSettings().then(r => setCodes(r.data?.settings.find(s => s.setting_key === VERIFICATION_KEY)?.setting_value ?? ''), () => setCodes(''));
    }, []);
    const sources = useMemo(() => sourcesOf(orders ?? []), [orders]);

    const saveCodes = async () => {
        const tags = verificationTags(codes ?? '');
        if (codes?.trim() && !tags) { toast.error('没有认出代码，请粘贴平台给的整行 <meta …>'); return; }
        setSaving(true);
        try {
            await adminApi.batchUpdateSettings([{ setting_key: VERIFICATION_KEY, setting_value: tags, description: '网站认领代码（批发推广）' }]);
            setCodes(tags);
            toast.success('已保存，一小时内生效');
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '没有保存成功'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="mx-auto max-w-3xl pb-10">
            <h1 className="text-2xl font-bold text-gray-900">批发推广</h1>

            <section className={card}>
                <h2 className="text-base font-bold">发帖子</h2>
                <p className="mt-1 text-[15px] leading-[22px] text-gray-600">文案、图片和链接都做好了，复制就能发。客户从链接下单，订单里会写上是哪条帖子带来的。</p>
                <ul className="mt-2 divide-y divide-gray-200">
                    <Row title="给一类店的进货清单" hint="选店铺类型和预算，帖子里直接写出能买到什么" onClick={() => setPromoting({ shops: true })} />
                    <Row title="一个分类" hint="几款商品的图片，加上款数和价格" onClick={() => setChoosing(true)} />
                    <Row title="一件商品" hint="到批发商品里点开它，再点推广" onClick={() => navigate('/admin/mayoreo')} />
                </ul>
            </section>

            <section className={card}>
                <h2 className="text-base font-bold">客户从哪来</h2>
                <p data-no-translate className="mt-1 text-[15px] leading-[22px] text-gray-600">{lang === 'es' ? `Pedidos de mayoreo de los últimos ${DAYS} días.` : `最近 ${DAYS} 天的批发订单。`}</p>
                {orders === null ? <div className="mt-3 h-20 animate-pulse rounded-2xl bg-gray-100" role="status" aria-label="加载中" /> : sources.length === 0 ? <p className="mt-3 text-[15px] text-gray-600">还没有订单。</p> : (
                    <ul className="mt-1 divide-y divide-gray-200">
                        {sources.map(s => (
                            <li key={s.from} className="flex items-baseline justify-between gap-4 py-3">
                                <span className="min-w-0 break-words text-[15px] font-semibold">{s.from ? <span data-no-translate>{sourceName(s.from, lang)}</span> : '直接打开，或没有记录'}</span>
                                <span className="flex-shrink-0 text-right text-sm text-gray-600"><span className="block">{`订单 ${s.orders}，已付款 ${s.paid}`}</span>{s.money > 0 && <span data-no-translate className="block font-semibold text-gray-900">MX${amount(s.money)}</span>}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className={card}>
                <h2 className="text-base font-bold">自动同步到其他平台</h2>
                <p className="mt-1 text-[15px] leading-[22px] text-gray-600">把地址交给平台一次，以后上新、改价、缺货它们自己来取。账号要你自己开。</p>
                <ul className="mt-1 divide-y divide-gray-200">
                    {FEEDS.map(f => (
                        <li key={f.name} className="py-3.5">
                            <p data-no-translate className="text-[15px] font-bold">{f.name}</p>
                            <p data-no-translate className="mt-0.5 text-sm leading-5 text-gray-600">{f.how[lang]}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2"><CopyButton size="sm" text={`${BASE_URL}${f.path}`}>复制地址</CopyButton><span data-no-translate className="min-w-0 break-all text-[13px] text-gray-500">{BASE_URL}{f.path}</span></div>
                        </li>
                    ))}
                </ul>
            </section>

            <section className={card}>
                <h2 className="text-base font-bold">网站认领代码</h2>
                <Field className="mt-2" htmlFor="site-codes" hint="Pinterest、Meta、Bing 要确认网站是你的，会给一行以 <meta 开头的代码。整行粘贴到这里，几个平台就粘几行。"><textarea id="site-codes" data-no-translate rows={3} spellCheck={false} value={codes ?? ''} disabled={codes === null} onChange={e => setCodes(e.target.value)} placeholder={'<meta name="p:domain_verify" content="…"/>'} className={`${inputClass} font-mono text-sm`} /></Field>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Button loading={saving} disabled={codes === null} onClick={saveCodes}>保存</Button>
                    {codes !== null && readVerification(codes).length > 0 && <span className="text-sm text-gray-600">{`认出 ${readVerification(codes).length} 个`}</span>}
                </div>
            </section>

            <GroupSheet open={choosing} title="推广哪一类" value="" onPick={slug => { setChoosing(false); setPromoting({ slug }); }} onClose={() => setChoosing(false)} />
            <PromoSheet of={promoting} onClose={() => setPromoting(null)} />
        </div>
    );
};
