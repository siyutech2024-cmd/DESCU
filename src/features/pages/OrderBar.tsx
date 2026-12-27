import React from 'react';
import { Link } from 'react-router-dom';
import { useCopy } from '@/i18n/useCopy';
import { sentList } from '@/lib/events';
import { track } from '@/lib/track';
import { buttonClass } from '@/components/ui/primitives';
import { BUDGETS, useList } from '@/features/mayoreo/listStore';
import { PHONE, whatsappLink, writeList } from '@/features/mayoreo/order';
import { firstOrderPath } from './firstOrder';
import type { PageView } from './usePages';

/**
 * At the foot of a text about wholesale, in sight from its first line: a first order (or the list somebody already has)
 * and WhatsApp. Without it whoever comes from a search engine reads, and has to find the way on by themselves.
 */
export const OrderBar: React.FC<{ page: PageView }> = ({ page }) => {
    const c = useCopy(), { items } = useList();
    const asked = () => { track('generate_lead', { method: 'whatsapp', currency: 'MXN', value: 0, products: 0 }); sentList('mayoreo', [], 0, 0); };
    return (
        <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white">
            <div className="mx-auto flex max-w-5xl items-center gap-2.5 px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] pt-3 md:gap-4 md:px-6">
                <div className="hidden min-w-0 flex-1 md:block">
                    <p className="text-[13px] text-gray-500">{c('WhatsApp de ventas', 'Sales WhatsApp', '销售 WhatsApp')}</p>
                    <p className="text-[15px] font-semibold">{PHONE}</p>
                </div>
                <Link to={items.length > 0 ? `/mayoreo?lista=${writeList(items)}` : firstOrderPath(page, BUDGETS[1])} className={buttonClass('secondary', 'lg', 'flex-shrink-0 max-md:!px-4 max-md:!text-[15px]')}>
                    {items.length > 0 ? c(`Tu lista (${items.length})`, `Your list (${items.length})`, `你的清单（${items.length}）`) : c('Arma mi lista', 'Build my list', '帮我配一份')}
                </Link>
                <a href={whatsappLink(`Hola, DESCU Mayoreo. Leí “${page.title}” y quiero surtir mi tienda. ¿Qué me recomiendan?`)} target="_blank" rel="noopener noreferrer" onClick={asked} className={buttonClass('whatsapp', 'lg', 'min-w-0 flex-1 max-md:!px-3 max-md:!text-[15px] md:flex-none')}>
                    <span className="truncate">{c('Pide por WhatsApp', 'Ask on WhatsApp', '用 WhatsApp 问')}</span>
                </a>
            </div>
        </div>
    );
};
