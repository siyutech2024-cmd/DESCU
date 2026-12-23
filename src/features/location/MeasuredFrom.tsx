import React, { useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { SEO_CITIES } from '../../../api/_lib/seo/cities';

/** The connection names cities in English; the page speaks its own language. */
const useCityName = (city: string | null): string => {
    const c = useCopy();
    const known = SEO_CITIES.find(x => x.nameEn === city || x.name === city);
    return known ? c(known.name, known.nameEn, known.nameZh) : city ?? '';
};
const CHINESE = /[\u4e00-\u9fff]/;

/** Says from which city the distances on the page are measured, and offers the person's own position instead. */
export const MeasuredFrom: React.FC<{ city: string | null; onExact: () => Promise<void>; className?: string }> = ({ city, onExact, className = '' }) => {
    const c = useCopy();
    const name = useCityName(city);
    const [busy, setBusy] = useState(false);
    const exact = () => { setBusy(true); void onExact().finally(() => setBusy(false)); };
    return (
        <p className={`flex flex-wrap items-center gap-x-2 text-[13px] leading-[19px] text-gray-500 ${className}`}>
            {name
                ? c(`Distancias desde ${name}.`, `Distances from ${name}.`, `距离从${CHINESE.test(name) ? name : ` ${name} `}算起。`)
                : c('¿Qué tan lejos está cada cosa?', 'How far away is each thing?', '想知道每件离你多远？')}
            <button type="button" disabled={busy} onClick={exact} className="inline-flex min-h-11 items-center gap-1 font-bold text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:opacity-60">
                <LocateFixed size={14} aria-hidden="true" className={busy ? 'animate-pulse motion-reduce:animate-none' : ''} />
                {busy ? c('Buscando…', 'Locating…', '定位中…') : c('Usar mi ubicación', 'Use my location', '用我的位置')}
            </button>
        </p>
    );
};
