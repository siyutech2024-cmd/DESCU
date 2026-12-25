import React from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Language } from '@/types';
import { useLanguage } from '@/i18n';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useSEO } from '@/hooks/useSEO';
import { SiteFooter } from '@/components/SiteFooter';
import { IconButton } from '@/components/ui/primitives';
import { CONTACT } from '@/content/contact';
import { PRIVACY } from '@/content/privacyPolicy';
import { SHIPPING_RETURNS } from '@/content/shippingReturns';
import { TERMS } from '@/content/terms';
import type { TextPage as Text } from '@/content/textPage';
import { RichText } from '@/content/RichText';

const TEXTS = { privacy: PRIVACY, returns: SHIPPING_RETURNS, terms: TERMS, contact: CONTACT } satisfies Record<string, Record<Language, Text>>;

/** /privacy-policy, /envios-y-devoluciones, /terminos and /contacto: the texts of src/content, open to everybody. */
export const TextPage: React.FC<{ page: keyof typeof TEXTS }> = ({ page }) => {
    const goBack = useBackNavigation('/');
    const { language } = useLanguage();
    const text = TEXTS[page][language];
    useSEO({ title: `${text.title} | DESCU`, description: text.desc });

    return (
        <main className="mx-auto w-full min-w-0 max-w-3xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={text.back} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className="mt-1 text-[31px] font-semibold leading-[40px] tracking-[-0.02em]">{text.title}</h1>
            <p className="mt-1 text-sm text-gray-500">{text.lastUpdated}</p>
            <div className="mt-6 space-y-7">
                {text.sections.map(section => (
                    <section key={section.title}>
                        <h2 className="text-base font-bold">{section.title}</h2>
                        <p className="mt-1.5 whitespace-pre-line break-words text-[15px] leading-[24px] text-gray-600"><RichText>{section.content}</RichText></p>
                    </section>
                ))}
            </div>
            <SiteFooter className="mt-10" />
        </main>
    );
};
