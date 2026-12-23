import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { changePieces, type WholesaleProduct } from './order';

export const Stepper: React.FC<{ product: WholesaleProduct; pieces: number; name: string; onChange: (n: number) => void }> = ({ product, pieces, name, onChange }) => {
    const c = useCopy();
    const button = 'grid h-11 w-11 place-items-center rounded-full text-gray-900 transition-colors hover:bg-gray-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';
    return (
        <span className="inline-flex items-center rounded-full bg-gray-100">
            <button type="button" className={button} onClick={() => onChange(changePieces(product, pieces, -1))} aria-label={c(`Menos ${name}`, `Fewer ${name}`, `减少 ${name}`)}><Minus size={18} /></button>
            <span className="min-w-[34px] text-center text-[15px] font-bold" aria-live="polite">{pieces}</span>
            <button type="button" className={button} onClick={() => onChange(changePieces(product, pieces, 1))} aria-label={c(`Más ${name}`, `More ${name}`, `增加 ${name}`)}><Plus size={18} /></button>
        </span>
    );
};
