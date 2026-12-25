import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Truck } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { SystemSetting } from '../types/admin';
import { FIRST_PRICES, PARCELS, type Parcel } from '../../../api/_lib/domain/shippingPrices';

export const isShippingPrice = (key: string): boolean => key.startsWith('shipping_fee_');
const NAME: Record<Parcel, [string, string]> = { s: ['小件', '鞋盒装得下'], m: ['中件', '微波炉大小'], l: ['大件', '比这更大'] };
const sum = (v: string) => { const n = Number(v); return v.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 5000 ? Math.round(n * 100) / 100 : null; };

/** What buyers pay for shipping, by size. Applies to new orders only: an order keeps the amount it was placed with. */
export const ShippingPricesCard: React.FC<{ settings: SystemSetting[]; onSaved: () => void }> = ({ settings, onSaved }) => {
    const now = (p: Parcel) => settings.find(s => s.setting_key === `shipping_fee_${p}`)?.setting_value ?? String(FIRST_PRICES[p]);
    const [typed, setTyped] = useState<Partial<Record<Parcel, string>>>({});
    const [busy, setBusy] = useState(false);
    const value = (p: Parcel) => typed[p] ?? now(p);
    const changed = PARCELS.filter(p => value(p) !== now(p)), wrong = PARCELS.some(p => sum(value(p)) === null);
    const differ = new Set(PARCELS.map(p => sum(value(p)))).size > 1;
    const save = async () => {
        setBusy(true);
        try {
            await adminApi.batchUpdateSettings(changed.map(p => ({ setting_key: `shipping_fee_${p}`, setting_value: String(sum(value(p))), description: settings.find(s => s.setting_key === `shipping_fee_${p}`)?.description || undefined })));
            toast.success('运费已保存，一分钟内对新订单生效');
            setTyped({});
            onSaved();
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '保存失败'));
        } finally {
            setBusy(false);
        }
    };
    return (
        <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900"><Truck className="h-5 w-5 text-pink-600" />二手商品运费</h2>
            <p className="mt-1 text-sm leading-6 text-gray-600">买家付这个数，和货款一起给卖家。快递由卖家自己叫，超出的部分卖家承担。</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {PARCELS.map(p => (
                    <label key={p} className="block text-sm">
                        <span className="font-bold text-gray-900">{NAME[p][0]}</span> <span className="text-gray-500">{NAME[p][1]}</span>
                        <span className="mt-1 flex items-center rounded-xl border border-gray-300 px-3 focus-within:ring-2 focus-within:ring-pink-500">
                            <span className="text-gray-500" data-no-translate>MX$</span>
                            <input inputMode="decimal" value={value(p)} onChange={e => setTyped(t => ({ ...t, [p]: e.target.value.replace(',', '.').replace(/[^\d.]/g, '').slice(0, 7) }))} className="h-11 w-full bg-transparent pl-1.5 text-base font-bold text-gray-900 outline-none" />
                        </span>
                    </label>
                ))}
            </div>
            <p className="mt-3 text-sm text-gray-500">{differ ? '价格不一样时，卖家发布时要选大小；没选过大小的旧商品按中件收。' : '三个价格一样时，不会让卖家选大小。'}</p>
            {changed.length > 0 && <button type="button" disabled={busy || wrong} onClick={() => void save()} className="mt-4 h-11 rounded-xl bg-gray-900 px-5 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-50">{wrong ? '金额不对' : busy ? '保存中...' : '保存运费'}</button>}
        </section>
    );
};
