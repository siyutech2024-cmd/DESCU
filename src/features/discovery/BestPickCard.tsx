import React from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import type { Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { AgentLine, Button } from '@/components/ui/primitives';
import { formatDistance, isMeaningfulDistance } from '@/features/products/distance';
import type { BestPick, PickReason } from './bestPick';

/** The result the assistant would open first, its reasons, and what is still worth asking. */
export const BestPickCard: React.FC<{
    pick: BestPick;
    /** The assistant's own reason, when it read the listings; otherwise the facts say it. */
    why?: string;
    /** The only result: it is shown at once and the reason follows. */
    reading?: boolean;
    onOpen: (p: Product) => void;
    onAsk: (p: Product, question?: string) => void;
    saved: boolean;
    onSave: (p: Product) => void;
}> = ({ pick, why: said, reading, onOpen, onAsk, saved, onSave }) => {
    const c = useCopy();
    const { language, t } = useLanguage();
    const { formatCurrency } = useRegion();
    const { product: p, reasons, caution } = pick;
    const title = p[`title_${language}`] || p.title;

    const say = (r: PickReason): string => {
        switch (r.kind) {
            case 'cheapest': return c(`el más barato de ${r.of} parecidos`, `the cheapest of ${r.of} like it`, `${r.of} 件里最便宜`);
            case 'nearest': return c('el que está más cerca', 'the nearest one', '离你最近');
            case 'fresh': return r.days < 1 ? c('publicado hoy', 'listed today', '今天刚上架') : c(`publicado hace ${r.days} ${r.days === 1 ? 'día' : 'días'}`, `listed ${r.days} ${r.days === 1 ? 'day' : 'days'} ago`, `${r.days} 天前上架`);
            case 'unused': return c('sin usar', 'never used', '全新未用');
            case 'verified': return c('de alguien con identidad verificada', 'from somebody with a verified identity', '卖家已实名');
            case 'photos': return c(`con ${r.n} fotos`, `with ${r.n} photos`, `有 ${r.n} 张照片`);
            case 'ships': return c('se puede enviar', 'can be shipped', '可以邮寄');
        }
    };
    const why = said || (reading ? '' : reasons.map(say).join(language === 'zh' ? '，' : ', ') + (language === 'zh' ? '。' : '.'));
    const warning = said || reading || !caution ? '' : caution.kind === 'too_cheap'
        ? c('Cuesta mucho menos que los demás. Revísalo en persona antes de pagar.', 'It costs far less than the others. See it in person before paying.', '比其他的便宜很多，付款前最好当面看货。')
        : caution.kind === 'old'
            ? c(`Lleva ${caution.months} meses publicado. Conviene preguntar si sigue disponible.`, `It was listed ${caution.months} months ago. Better ask if it is still available.`, `已经发布 ${caution.months} 个月了，最好先问问还在不在。`)
            : c('El anuncio no dice en qué estado está.', "The listing doesn't say what condition it is in.", '没有写成色。');
    const question = said || !caution || caution.kind === 'too_cheap' ? undefined : caution.kind === 'old' ? c('Hola, ¿sigue disponible?', 'Hi, is it still available?', '你好，还在吗？') : c('Hola, ¿en qué estado está?', 'Hi, what condition is it in?', '你好，成色怎么样？');
    const place = [isMeaningfulDistance(p.distance) ? formatDistance(p.distance) : '', p.town || p.city || ''].filter(Boolean).join(' · ');

    return (
        <article className="overflow-hidden rounded-[28px] border border-gray-200 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <Link
                to={`/product/${p.id}`}
                onClick={e => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); onOpen(p); } }}
                aria-label={title}
                className="block bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-200"
            >
                {p.images[0] && <img src={getOptimizedImageUrl(p.images[0], 'medium')} alt="" className="aspect-[4/3] h-full w-full object-cover md:aspect-auto md:max-h-[380px] md:min-h-[300px]" />}
            </Link>
            <div className="flex flex-col p-5 md:p-7">
                {reading
                    ? <AgentLine className="animate-pulse motion-reduce:animate-none">{c('Leyendo el anuncio por ti…', 'Reading the listing for you…', '正在帮你看这件…')}</AgentLine>
                    : <AgentLine>{c('Yo vería primero este', "I'd look at this one first", '我建议先看这个')}</AgentLine>}
                <p className="mt-2.5 text-3xl font-bold leading-none tracking-[-0.02em]">{formatCurrency(p.price, p.currency || 'MXN')}</p>
                <h2 className="mt-2 text-lg font-semibold leading-snug">{title}</h2>
                {place && <p className="mt-0.5 text-sm text-gray-500">{place}</p>}
                <p aria-live="polite" className="mt-3 min-h-[44px] text-[15px] leading-[22px] text-gray-900 first-letter:uppercase">{why}</p>
                {warning && <p className="mt-1.5 text-[15px] leading-[22px] text-gray-600">{warning}</p>}
                <div className="mt-5 flex gap-2.5 md:mt-auto md:pt-5">
                    <Button className="flex-1 md:flex-none md:px-8" onClick={() => onOpen(p)}>{c('Ver', 'View', '查看')}</Button>
                    <Button variant="secondary" className="flex-1 md:flex-none" onClick={() => onAsk(p, question)}>{c('Preguntar', 'Ask', '问卖家')}</Button>
                    <button
                        type="button"
                        aria-pressed={saved}
                        aria-label={t('nav.favorites')}
                        onClick={() => onSave(p)}
                        className={`grid h-12 w-12 flex-shrink-0 place-items-center rounded-full border-[1.5px] transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${saved ? 'border-brand-700 bg-brand-700 text-white' : 'border-gray-300 text-gray-900 hover:border-gray-900'}`}
                    >
                        <Heart size={20} className={saved ? 'fill-current' : ''} />
                    </button>
                </div>
            </div>
        </article>
    );
};

/** Holds the card's place while the assistant reads the results. */
export const BestPickThinking: React.FC<{ count: number }> = ({ count }) => {
    const c = useCopy();
    return (
        <div role="status" className="flex min-h-[132px] flex-col justify-center rounded-[28px] bg-blush p-5 md:min-h-[180px] md:p-7">
            <AgentLine className="animate-pulse motion-reduce:animate-none">{c(`Leyendo ${count} anuncios por ti…`, `Reading ${count} listings for you…`, `正在帮你看这 ${count} 件…`)}</AgentLine>
            <p className="mt-1.5 text-[15px] leading-[22px] text-gray-700">{c('Te digo cuál vería primero y por qué.', "I'll tell you which one I'd look at first, and why.", '看完告诉你先看哪件，为什么。')}</p>
        </div>
    );
};
