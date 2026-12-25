import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import type { Language } from '@/types';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useShippingPrices } from '@/features/orders/useShippingPrices';
import { SiteFooter } from '@/components/SiteFooter';
import { Button, IconButton } from '@/components/ui/primitives';
// Single source of truth for this copy, shared with the bot prerender (api/prerender.ts).
import { howItWorksContent } from '../../api/_lib/seo/site';

const CTA: Record<Language, { sell: string; browse: string }> = {
    es: { sell: 'Vender algo', browse: 'Ver artículos' },
    en: { sell: 'Sell something', browse: 'Browse items' },
    zh: { sell: '出售物品', browse: '浏览商品' },
};

const Steps: React.FC<{ id: string; heading: string; steps: { name: string; text: string }[] }> = ({ id, heading, steps }) => (
    <section aria-labelledby={id}>
        <h2 id={id} className="text-xl font-bold tracking-[-0.01em]">{heading}</h2>
        <ol className="mt-3 border-b border-gray-200">
            {steps.map((s, i) => (
                <li key={s.name} className="flex gap-4 border-t border-gray-200 py-4">
                    <span className="w-5 flex-shrink-0 text-base font-bold text-brand-700">{i + 1}</span>
                    <div className="min-w-0">
                        <h3 className="text-base font-semibold">{s.name}</h3>
                        <p className="mt-0.5 text-[15px] leading-[23px] text-gray-600">{s.text}</p>
                    </div>
                </li>
            ))}
        </ol>
    </section>
);

/**
 * /como-funciona — how selling, buying, fees and protection work, with the FAQ.
 * The same content is served to crawlers as static HTML with HowTo + FAQPage JSON-LD.
 */
export const HowItWorksPage: React.FC<{ onSellClick: () => void }> = ({ onSellClick }) => {
    const { language, t } = useLanguage();
    const goBack = useBackNavigation('/');
    const navigate = useNavigate();
    useShippingPrices();
    const c = howItWorksContent(language);
    useSEO({ title: c.metaTitle, description: c.metaDesc });

    return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <header className="mt-1 max-w-3xl">
                <h1 className="text-[31px] font-semibold leading-[40px] tracking-[-0.02em] md:text-[48px] md:leading-[58px]">{c.title}</h1>
                <p className="mt-3 text-[17px] leading-[27px] text-gray-600">{c.intro}</p>
            </header>
            <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-14">
                <Steps id="how-sell" heading={c.sellHeading} steps={c.sellSteps} />
                <Steps id="how-buy" heading={c.buyHeading} steps={c.buySteps} />
            </div>
            <section className="mt-12 max-w-3xl" aria-labelledby="how-faq">
                <h2 id="how-faq" className="text-xl font-bold tracking-[-0.01em]">{c.faqHeading}</h2>
                <div className="mt-3 border-b border-gray-200">
                    {c.faq.map(f => (
                        <details key={f.q} className="group border-t border-gray-200">
                            <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 py-3 text-base font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 [&::-webkit-details-marker]:hidden">
                                {f.q}
                                <Plus size={20} aria-hidden="true" className="flex-shrink-0 transition-transform group-open:rotate-45" />
                            </summary>
                            <p className="pb-4 text-[15px] leading-[23px] text-gray-600">{f.a}</p>
                        </details>
                    ))}
                </div>
            </section>
            <div className="mt-10 flex flex-col gap-2.5 sm:flex-row">
                <Button size="lg" onClick={onSellClick}>{CTA[language].sell}</Button>
                <Button size="lg" variant="secondary" onClick={() => navigate('/')}>{CTA[language].browse}</Button>
            </div>
            <SiteFooter className="mt-14" />
        </main>
    );
};
