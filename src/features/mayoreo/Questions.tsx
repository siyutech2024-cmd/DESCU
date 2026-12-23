import React from 'react';
import { ChevronDown } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import type { QA } from '../../../api/_lib/seo/site';

/** What shops ask before ordering, answered with today's numbers; the same text search engines read. */
export const Questions: React.FC<{ intro?: string; faq: QA[] }> = ({ intro, faq }) => {
    const c = useCopy();
    return (
        <section className="mt-12 max-w-3xl border-t border-gray-200 pt-6">
            {intro && <p className="text-[15px] leading-[23px] text-gray-700">{intro}</p>}
            <h2 className="mt-6 text-base font-bold md:text-xl">{c('Preguntas frecuentes', 'Frequently asked questions', '常见问题')}</h2>
            <div className="mt-2 border-b border-gray-200">
                {faq.map(f => (
                    <details key={f.q} className="group border-t border-gray-200">
                        <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 rounded-lg py-3 text-[15px] font-semibold leading-[21px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 [&::-webkit-details-marker]:hidden">{f.q}<ChevronDown size={18} aria-hidden="true" className="flex-shrink-0 text-gray-500 transition-transform group-open:rotate-180" /></summary>
                        <p className="pb-4 text-[15px] leading-[23px] text-gray-700">{f.a}</p>
                    </details>
                ))}
            </div>
        </section>
    );
};
