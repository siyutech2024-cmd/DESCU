import React, { useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { changePieces, minimum, orderable, type WholesaleProduct } from './order';

/**
 * Pieces of one product: one pack up or down, or typed. What is typed counts at once, raised to what can be ordered.
 * At the smallest order the minus turns into a bin and takes the product off the list; `fixed` stops there instead.
 */
export const Stepper: React.FC<{ product: WholesaleProduct; pieces: number; name: string; onChange: (n: number) => void; fixed?: boolean; block?: boolean }> = ({ product, pieces, name, onChange, fixed = false, block = false }) => {
    const c = useCopy();
    const [typed, setTyped] = useState<string | null>(null);
    const least = pieces <= minimum(product);
    const button = 'grid h-11 w-11 flex-shrink-0 place-items-center rounded-full text-gray-900 transition-colors hover:bg-gray-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:text-gray-400 disabled:hover:bg-transparent';
    const press = (n: number) => { setTyped(null); onChange(n); };
    return (
        <span className={`${block ? 'flex w-full justify-between' : 'inline-flex'} items-center rounded-full bg-gray-100`}>
            <button type="button" className={button} disabled={fixed && least} onClick={() => press(changePieces(product, pieces, -1))} aria-label={least && !fixed ? c(`Quitar ${name}`, `Remove ${name}`, `移除 ${name}`) : c(`Menos ${name}`, `Fewer ${name}`, `减少 ${name}`)}>
                {least && !fixed ? <Trash2 size={17} /> : <Minus size={18} />}
            </button>
            <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="done"
                aria-label={c(`Piezas de ${name}`, `Pieces of ${name}`, `${name} 的件数`)}
                value={typed ?? String(pieces)}
                onFocus={e => { const field = e.currentTarget; setTyped(String(pieces)); requestAnimationFrame(() => field.setSelectionRange(0, 99)); }}
                onChange={e => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setTyped(digits);
                    if (Number(digits) > 0) onChange(orderable(product, Number(digits)));
                }}
                onBlur={() => setTyped(null)}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                className="h-9 w-[52px] min-w-0 rounded-lg bg-transparent text-center text-base font-bold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
            <button type="button" className={button} onClick={() => press(changePieces(product, pieces, 1))} aria-label={c(`Más ${name}`, `More ${name}`, `增加 ${name}`)}><Plus size={18} /></button>
        </span>
    );
};
