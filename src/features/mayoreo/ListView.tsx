import React from 'react';
import { Share2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { AgentLine, Button } from '@/components/ui/primitives';
import { WHOLESALE_SHIPPING, byDepot, leastParcels, lineTotal, nextTier, unitPrice, type WholesaleProduct } from './order';
import { nameOf } from './catalogue';
import { phoneShown } from './phone';
import { usePacking, usePer } from './ProductFacts';
import { ProductPicture } from './ProductPicture';
import { shopName } from './shops';
import { Stepper } from './Stepper';
import type { WholesaleList } from './useWholesaleList';

/** Below this shipping costs a good part of the goods. */
const SMALL_ORDER = 1500;
const SMALL_PARCEL = 900;
const link = 'min-h-11 text-left text-sm font-bold text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 rounded-lg';

/** The order: what is on it, how many of each, and what it comes to. */
export const ListView: React.FC<{
    list: WholesaleList; money: (n: number) => string;
    /** Its products are still on the way, or it is being put together. */
    waiting: boolean;
    /** The number this very list went out under. */
    sent: string | null;
    onOpen: (p: WholesaleProduct) => void; onBrowse: () => void; onDepot: (depot: string) => void; onShare: () => void; onClear: () => void; onPropose: () => void;
    /** Where the customer is answered, once it was asked. */
    phone: string; onPhone: () => void;
}> = ({ list, money, waiting, sent, onOpen, onBrowse, onDepot, onShare, onClear, onPropose, phone, onPhone }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const packing = usePacking(), per = usePer();
    const { lines, order, proposed, suited, shop, budget, gone, taken, before } = list;
    const n = lines.length;
    const back = before && <button type="button" className={link} onClick={list.bringBack}>{before.proposed ? c('Volver a la propuesta', 'Back to the proposal', '恢复刚才的配货') : c(`Volver a mi lista (${before.items.length})`, `Back to my list (${before.items.length})`, `回到我的清单（${before.items.length}）`)}</button>;

    if (waiting) return <div className="mt-7 max-w-3xl animate-pulse space-y-4" role="status" aria-label={c('Cargando', 'Loading', '加载中')}>{[0, 1, 2].map(i => <div key={i} className="flex gap-3.5"><div className="h-[76px] w-[76px] rounded-2xl bg-gray-100" /><div className="flex-1 space-y-2 pt-2"><div className="h-4 w-3/4 rounded-full bg-gray-100" /><div className="h-4 w-1/3 rounded-full bg-gray-100" /></div></div>)}</div>;
    if (list.failed) {
        return (
            <section className="mt-6 max-w-3xl rounded-3xl bg-gray-100 p-5">
                <p className="text-[15px] leading-[22px]">{c('No pude cargar tu lista. Sigue guardada.', "I couldn't load your list. It is still saved.", '清单没加载出来，内容还在。')}</p>
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => list.retry()}>{c('Reintentar', 'Retry', '重试')}</Button>
            </section>
        );
    }
    if (n === 0 && !taken) {
        return (
            <section className="mt-6 max-w-3xl">
                <p className="text-[17px] leading-[26px]">
                    {!proposed ? c('Tu lista está vacía. Elige en el catálogo y aquí se va armando.', 'Your list is empty. Choose from the catalogue and it adds up here.', '清单还是空的。去目录里挑，选好的都在这里。')
                        : c('Con ese presupuesto no llego al mínimo de ningún producto. Súbelo o elige tú.', "That budget doesn't reach any product's minimum. Raise it or choose yourself.", '这个预算达不到任何商品的起订量，可以加一点，或者自己选。')}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                    <Button onClick={onBrowse}>{c('Ver el catálogo', 'See the catalogue', '看目录')}</Button>
                    {!proposed && <Button variant="agent" onClick={onPropose}>{c(`Ármala tú con ${money(budget)}`, `Build it for me with ${money(budget)}`, `用 ${money(budget)} 帮我配`)}</Button>}
                </div>
                {back && <div className="mt-2">{back}</div>}
            </section>
        );
    }

    // Goods of two warehouses never share a parcel, so the list is read parcel by parcel.
    const depots = byDepot(lines);
    const parcels = leastParcels(lines, order), shipping = parcels * WHOLESALE_SHIPPING.parcelMxn;
    type Row = { kind: 'depot'; depot: string; products: WholesaleProduct[] } | { kind: 'line'; p: WholesaleProduct } | { kind: 'taken' };
    const rows: Row[] = depots.flatMap(d => [...(depots.length > 1 ? [{ kind: 'depot' as const, ...d }] : []), ...d.products.map(p => ({ kind: 'line' as const, p }))]);
    if (taken) rows.splice(rows.findIndex(r => r.kind === 'line' && r.p.code === taken.after) + 1, 0, { kind: 'taken' });
    const names = gone.map(g => (g.product ? nameOf(g.product, language) : g.code));
    return (
        <section className="mt-5 max-w-3xl">
            <AgentLine>
                {sent ? c(`Pedido ${sent}. Mándalo en WhatsApp; ahí te confirmamos existencia, envío y total`, `Order ${sent}. Send it on WhatsApp; we confirm stock, shipping and total there`, `订单 ${sent}。在 WhatsApp 里发出去，我们会在那里确认库存、运费和总价`)
                    : !proposed ? c(`Tu pedido: ${n} ${n === 1 ? 'producto' : 'productos'}`, `Your order: ${n} ${n === 1 ? 'product' : 'products'}`, `你的订单：${n} 种商品`)
                        : suited ? c(`Repartí tu presupuesto entre ${n} productos. Cambia lo que quieras`, `I split your budget between ${n} products. Change whatever you like`, `我把预算分给了 ${n} 种商品，随便改`)
                            : c(`Todavía no tengo productos especiales para tu ${shopName(shop!, 'es')}. Te armé esto con lo que hay`, `I have nothing special for your ${shopName(shop!, 'en')} yet. This is from what there is`, `还没有专门给${shopName(shop!, 'zh')}的货，先用现有的商品配了一份`)}
            </AgentLine>
            {back}
            {names.length > 0 && <p className="mt-2 rounded-2xl bg-gray-100 px-4 py-3 text-[15px] leading-[22px]">{c('Ya no hay: ', 'No longer available: ', '已经没有了：')}{names.slice(0, 3).join('; ')}{names.length > 3 && c(` y ${names.length - 3} más`, ` and ${names.length - 3} more`, `，还有 ${names.length - 3} 种`)}</p>}
            <ul className="mt-3 border-b border-gray-200">
                {rows.map(row => {
                    if (row.kind === 'taken') {
                        return (
                            <li key="taken" className="flex min-h-[60px] items-center gap-3 border-t border-gray-200 py-2">
                                <span className="min-w-0 flex-1 truncate text-[15px] text-gray-500">{c('Quitaste ', 'You removed ', '已移除：')}{nameOf(taken!.product, language)}</span>
                                <button type="button" className={`${link} flex-shrink-0`} onClick={list.putBack}>{c('Deshacer', 'Undo', '撤销')}</button>
                            </li>
                        );
                    }
                    if (row.kind === 'depot') {
                        const sum = row.products.reduce((x, p) => x + lineTotal(p, order[p.id]), 0);
                        return (
                            <li key={`depot-${row.depot}`} className="border-t border-gray-200 pb-3 pt-5">
                                <p className="text-[15px] font-bold">{row.depot ? c(`Bodega ${row.depot}`, `Warehouse ${row.depot}`, `${row.depot} 号仓`) : c('Otra bodega', 'Another warehouse', '其他仓库')} · {money(sum)}</p>
                                {sum < SMALL_PARCEL && (
                                    <p className="mt-0.5 text-[13px] leading-[19px] text-gray-600">
                                        {c(`Su paquete cuesta ${money(WHOLESALE_SHIPPING.parcelMxn)} de envío: conviene llevar más de esta bodega.`, `Its parcel costs ${money(WHOLESALE_SHIPPING.parcelMxn)} to ship: it pays to take more from this warehouse.`, `这个仓库要单独发一个包裹，运费 ${money(WHOLESALE_SHIPPING.parcelMxn)}，多选几样更划算。`)}{' '}
                                        <button type="button" className="font-bold text-brand-700" onClick={() => onDepot(row.depot)}>{c('Ver qué más hay', 'See what else it has', '看看还有什么')}</button>
                                    </p>
                                )}
                            </li>
                        );
                    }
                    const { p } = row, pieces = order[p.id], next = nextTier(p, pieces), name = nameOf(p, language);
                    return (
                        <li key={p.id} className="flex gap-3.5 border-t border-gray-200 py-4">
                            <button type="button" onClick={() => onOpen(p)} aria-label={name} className="h-[76px] flex-shrink-0 rounded-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><ProductPicture product={p} className="block h-[76px] w-[76px] rounded-2xl" /></button>
                            <div className="min-w-0 flex-1">
                                <p className="text-[15px] font-semibold leading-5">{name}</p>
                                <p className="mt-0.5 text-[13px] text-gray-500">{money(unitPrice(p, pieces))} {per(p)} · {packing(p)}</p>
                                {next && <p className="mt-0.5 text-[13px] font-semibold text-brand-700">{c(`${next.missing} más y sale a ${money(next.price)}`, `${next.missing} more and it is ${money(next.price)}`, `再加 ${next.missing} ${p.pack && p.pack > 1 ? '包' : '件'}，单价 ${money(next.price)}`)}</p>}
                                <div className="mt-2 flex items-center justify-between gap-2">
                                    <Stepper product={p} pieces={pieces} name={name} onChange={v => list.setPieces(p, v)} />
                                    <span className="text-base font-bold">{money(lineTotal(p, pieces))}</span>
                                </div>
                            </div>
                        </li>
                    );
                })}
            </ul>
            {n > 0 && (
                <>
                    <dl className="mt-3 text-[15px] leading-[22px]">
                        <div className="flex justify-between gap-4 py-0.5"><dt className="text-gray-600">{c('Productos', 'Goods', '商品')}</dt><dd className="font-semibold">{money(list.total)}</dd></div>
                        <div className="flex justify-between gap-4 py-0.5"><dt className="text-gray-600">{c(`Envío, al menos ${parcels} ${parcels === 1 ? 'paquete' : 'paquetes'}`, `Shipping, at least ${parcels} ${parcels === 1 ? 'parcel' : 'parcels'}`, `运费，至少 ${parcels} 个包裹`)}</dt><dd className="font-semibold">{c('desde ', 'from ', '')}{money(shipping)}{language === 'zh' && ' 起'}</dd></div>
                    </dl>
                    <p className="mt-1.5 text-[13px] leading-[19px] text-gray-500">
                        {c(`Cada paquete cuesta ${money(WHOLESALE_SHIPPING.parcelMxn)} y lleva hasta ${WHOLESALE_SHIPPING.parcelKg} kg en ${WHOLESALE_SHIPPING.parcelCm} cm; cada bodega manda el suyo. Pagas el envío real y te lo confirmamos antes.`, `Each parcel costs ${money(WHOLESALE_SHIPPING.parcelMxn)} and takes up to ${WHOLESALE_SHIPPING.parcelKg} kg in ${WHOLESALE_SHIPPING.parcelCm} cm; each warehouse sends its own. You pay the real shipping cost, confirmed first.`, `每个包裹 ${money(WHOLESALE_SHIPPING.parcelMxn)}，最重 ${WHOLESALE_SHIPPING.parcelKg} 公斤、${WHOLESALE_SHIPPING.parcelCm} 厘米，不同仓库分开发。按实际运费付款，付款前会告诉你。`)}
                        {list.total < SMALL_ORDER && c(' En un pedido chico el envío pesa mucho: conviene juntar más.', ' On a small order shipping weighs a lot: it pays to add more.', '订单小的话运费占比高，多凑一些更划算。')}
                    </p>
                    {phone && <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[15px] leading-[22px]"><span>{c('Te contestamos en el WhatsApp ', 'We answer you on WhatsApp ', '用这个 WhatsApp 联系你：')}<span className="font-semibold">{phoneShown(phone)}</span></span><button type="button" className={link} onClick={onPhone}>{c('Cambiar', 'Change', '换一个')}</button></p>}
                </>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
                {n > 0 && <Button size="sm" variant="secondary" icon={<Share2 size={16} />} onClick={onShare}>{c('Compartir la lista', 'Share the list', '分享清单')}</Button>}
                {n > 0 && <button type="button" className={link} onClick={onClear}>{proposed ? c('Empezar de cero', 'Start from scratch', '我自己从头选') : c('Vaciar', 'Empty it', '清空')}</button>}
                <button type="button" className={link} onClick={onBrowse}>{c('Agregar más', 'Add more', '继续加货')}</button>
            </div>
        </section>
    );
};
