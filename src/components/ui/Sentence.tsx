import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ChoiceChip, inputClass } from './primitives';

/**
 * The interface as a sentence: "Busco una bici, hasta MX$3,500, a menos de 10 km."
 * The pink words are buttons. Tapping one opens its choices right below the sentence; there are no
 * filter panels anywhere else. `<Sentence>` keeps one word open at a time.
 *
 *   <Sentence
 *       words={{ km: { text: '10 km', label: 'Distancia', panel: close => <Choices …/> } }}
 *       render={w => <>A menos de {w('km')}.</>}
 *   />
 */

export interface SentenceWord {
    /** What the sentence shows. */
    text: string;
    /** What the word stands for, for screen readers ("Distancia: 10 km"). */
    label: string;
    /** Its choices. Call `close` once one was taken. Omit for a word that acts directly. */
    panel?: (close: () => void) => React.ReactNode;
    onPress?: () => void;
}

const SIZE = {
    lg: 'text-[31px] leading-[45px] md:text-[52px] md:leading-[72px]',
    md: 'text-[26px] leading-[40px] md:text-[34px] md:leading-[50px]',
    sm: 'text-[19px] leading-[32px] md:text-[22px] md:leading-[36px]',
};

export function Sentence<K extends string>({ words, render, as: Tag = 'h1', size = 'md', className = '' }: {
    words: Record<K, SentenceWord>;
    render: (word: (key: K) => React.ReactNode) => React.ReactNode;
    as?: 'h1' | 'h2' | 'p';
    size?: keyof typeof SIZE;
    className?: string;
}) {
    const [open, setOpen] = useState<K | null>(null);
    const panelId = useId();
    const root = useRef<HTMLDivElement>(null);
    const close = () => setOpen(null);

    // A tap anywhere else, or Escape, puts the choices away.
    useEffect(() => {
        if (!open) return;
        const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(null); };
        const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(null); } };
        document.addEventListener('pointerdown', away);
        // Capture: the choices close first, not the sheet the sentence may be in.
        document.addEventListener('keydown', escape, true);
        return () => {
            document.removeEventListener('pointerdown', away);
            document.removeEventListener('keydown', escape, true);
        };
    }, [open]);

    const word = (key: K) => {
        const w = words[key];
        const press = () => { if (w.panel) setOpen(open === key ? null : key); else w.onPress?.(); };
        // A span, not a <button>: only inline text may break across lines like the words around it.
        return (
            <span
                key={key}
                role="button"
                tabIndex={0}
                className="word"
                aria-label={`${w.label}: ${w.text}`}
                aria-expanded={w.panel ? open === key : undefined}
                aria-controls={w.panel && open === key ? panelId : undefined}
                onClick={press}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(); } }}
            >
                {w.text}
            </span>
        );
    };

    const active = open ? words[open] : null;
    return (
        <div ref={root} className={className}>
            <Tag className={`font-semibold tracking-[-0.015em] text-gray-900 [text-wrap:pretty] ${SIZE[size]}`}>{render(word)}</Tag>
            {active?.panel && (
                <div id={panelId} role="group" aria-label={active.label} className="mt-3 animate-fade-in rounded-3xl bg-gray-100 p-3">
                    {active.panel(close)}
                </div>
            )}
        </div>
    );
}

export interface Choice<T> { value: T; label: string }

/** Chips for a word's choices, optionally with a field to type your own. */
export function Choices<T extends string | number>({ options, value, onPick, custom, note }: {
    options: Choice<T>[];
    value: T | undefined;
    onPick: (v: T) => void;
    custom?: { placeholder: string; submitLabel: string; onSubmit: (text: string) => void; inputMode?: 'text' | 'numeric'; initial?: string; maxLength?: number };
    note?: React.ReactNode;
}) {
    const [text, setText] = useState(custom?.initial ?? '');
    return (
        <div className="space-y-2.5">
            {custom && (
                <form
                    className="relative"
                    onSubmit={e => { e.preventDefault(); if (text.trim()) custom.onSubmit(text.trim()); }}
                >
                    <input
                        // The panel opened because somebody tapped the word to change it.
                        autoFocus
                        value={text}
                        onChange={e => setText(e.target.value)}
                        inputMode={custom.inputMode ?? 'text'}
                        maxLength={custom.maxLength ?? 80}
                        placeholder={custom.placeholder}
                        aria-label={custom.placeholder}
                        enterKeyHint="done"
                        className={`${inputClass} !rounded-full !border-white pr-14`}
                    />
                    <button type="submit" disabled={!text.trim()} aria-label={custom.submitLabel} className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-gray-900 text-white transition-colors disabled:bg-gray-200 disabled:text-gray-500">
                        <ArrowRight size={19} />
                    </button>
                </form>
            )}
            {options.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {options.map(o => <ChoiceChip key={String(o.value)} selected={o.value === value} onClick={() => onPick(o.value)}>{o.label}</ChoiceChip>)}
                </div>
            )}
            {note && <p className="px-1 text-[13px] text-gray-600">{note}</p>}
        </div>
    );
}
