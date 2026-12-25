import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import type { User } from '@/types';
import { useOrders } from '@/features/orders/useOrders';
import { isEnded, waitingFirst } from '@/features/orders/orderActions';
import { endedLine } from '@/features/orders/orderWords';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { LoadFailed } from '@/components/LoadFailed';
import { Sheet } from '@/components/ui/Sheet';
import { AgentLine, Button, EmptyState } from '@/components/ui/primitives';
import { OrderCard } from './OrderCard';
import { SellerPayoutCard } from './SellerPayoutCard';

const PAGE = 20;

/** What is going on, each with its question; what is over is folded away under it. */
const OrderList: React.FC<{ role: 'buyer' | 'seller'; currentUser: User; focusId?: string; onChat?: () => void }> = ({ role, currentUser, focusId, onChat }) => {
    const { t } = useLanguage();
    const c = useCopy();
    const locale = useLocale();
    const { formatCurrency } = useRegion();
    // Single source of truth: the shared, polled orders query (no second fetch here).
    const { orders: all, hasAccount, isLoading, failed, isFetching, refetch } = useOrders();
    const [, setParams] = useSearchParams();
    /** Nobody touched it yet: folded while something is going on, open when there is nothing else to see. */
    const [fold, setFold] = useState<boolean | null>(null);
    const [shown, setShown] = useState(PAGE);
    const [account, setAccount] = useState(false);

    const mine = useMemo(() => waitingFirst(all.filter(o => (role === 'seller' ? o.seller_id : o.buyer_id) === currentUser.id), currentUser.id), [all, role, currentUser.id]);
    const live = mine.filter(o => (focusId ? o.id === focusId : !isEnded(o))), over = focusId ? [] : mine.filter(isEnded);
    const noAccount = role === 'seller' && hasAccount === false, folded = fold ?? live.length > 0;

    if (isLoading) return <div className="animate-pulse space-y-3" role="status" aria-label={t('orders.loading')}>{[0, 1].map(i => <div key={i} className="h-36 rounded-[26px] bg-gray-100" />)}</div>;
    if (failed) return <LoadFailed className="!pt-4" title={c('No pude cargar tus pedidos.', "I couldn't load your orders.", '订单没加载出来。')} retry={refetch} busy={isFetching} />;

    return (
        <div className="space-y-3.5">
            {noAccount && !focusId && (
                <div className="rounded-[26px] bg-blush p-4">
                    <AgentLine>{c('Falta tu cuenta para depositarte lo que vendes en línea.', 'We need your account to pay you what you sell online.', '还没填收款账户，线上卖出的钱没法打给你。')}</AgentLine>
                    <Button size="sm" className="mt-3" onClick={() => setAccount(true)}>{c('Agregar mi cuenta', 'Add my account', '填收款账户')}</Button>
                </div>
            )}
            {mine.length === 0 && <EmptyState className="!pt-4" title={role === 'seller' ? c('Todavía no te compran nada.', 'Nobody has bought from you yet.', '还没有人下单。') : c('Todavía no compras nada.', "You haven't bought anything yet.", '你还没有买过东西。')} hint={role === 'seller' ? c('Cuando alguien compre algo tuyo, aquí verás el siguiente paso.', 'When somebody buys from you, the next step shows up here.', '有人购买后，这里会显示下一步。') : c('Cuando compres algo, aquí verás el siguiente paso.', 'When you buy something, the next step shows up here.', '购买后，这里会显示下一步。')} />}
            {mine.length > 0 && live.length === 0 && !focusId && <p className="py-3 text-[15px] text-gray-600">{c('No hay nada en curso.', 'Nothing is under way.', '没有进行中的订单。')}</p>}

            {live.map(order => <OrderCard key={order.id} order={order} currentUser={currentUser} noAccount={noAccount} onChat={onChat} />)}

            {over.length > 0 && (
                <div className="border-t border-gray-200">
                    <button type="button" aria-expanded={!folded} onClick={() => setFold(!folded)} className="flex min-h-14 w-full items-center justify-between text-left text-[15px] font-semibold text-gray-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                        {c('Terminados', 'Finished', '已结束的')}
                        <span className="flex items-center gap-1.5">{over.length}<ChevronRight size={18} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${folded ? '' : 'rotate-90'}`} /></span>
                    </button>
                    {!folded && (
                        <ul>
                            {over.slice(0, shown).map(o => (
                                <li key={o.id} className="border-t border-gray-200">
                                    <button type="button" onClick={() => setParams({ id: o.id })} className="flex min-h-16 w-full items-center gap-3 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                        <img src={o.product?.images?.[0] ? getOptimizedImageUrl(o.product.images[0], 'thumbnail') : undefined} alt="" loading="lazy" className="h-12 w-12 flex-shrink-0 rounded-xl bg-gray-100 object-cover" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[15px] font-semibold">{o.product?.title || t('orders.product_info_unavailable')}</span>
                                            <span className="block text-[13px] text-gray-600">{endedLine(o, currentUser.id, { c })} · {new Date(o.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}</span>
                                        </span>
                                        <span className="flex-shrink-0 text-[15px] font-semibold">{formatCurrency(Number(o.total_amount) || 0, o.currency || 'MXN')}</span>
                                    </button>
                                </li>
                            ))}
                            {over.length > shown && <li className="border-t border-gray-200 pt-3"><Button block size="sm" variant="secondary" onClick={() => setShown(n => n + PAGE)}>{c(`Ver más (${over.length - shown})`, `Show more (${over.length - shown})`, `查看更多（${over.length - shown}）`)}</Button></li>}
                        </ul>
                    )}
                </div>
            )}
            {account && <Sheet open onClose={() => { setAccount(false); void refetch(); }} variant="bottom" size="md" title={c('Tu cuenta para cobrar', 'Your account to get paid', '收款账户')} closeLabel={t('modal.close')}><SellerPayoutCard userId={currentUser.id} /></Sheet>}
        </div>
    );
};

export default OrderList;
