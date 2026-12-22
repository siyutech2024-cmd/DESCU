import React, { useState } from 'react';
import { ArrowUp, Loader2 } from 'lucide-react';
import type { Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useAuth } from '@/features/auth';
import { ApiError } from '@/lib/api/client';
import { AgentLine, Button, inputClass } from '@/components/ui/primitives';
import { useAskListing, type QuickAnswer } from '../useListingInsights';

/**
 * Questions a buyer has before going to see something, answered from the listing. What the
 * listing does not say is never made up: it becomes a message to the seller instead.
 */
export const ListingQuestions: React.FC<{ product: Product; ready: QuickAnswer[]; onAskSeller: (question: string) => void }> = ({ product, ready, onAskSeller }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const { user, requireUser } = useAuth();
    const ask = useAskListing(product.id, language);
    const [text, setText] = useState('');
    const [shown, setShown] = useState<QuickAnswer | null>(null);
    const seller = product.seller.name?.split(' ')[0] || c('el vendedor', 'the seller', '卖家');

    const submit = () => {
        const question = text.trim();
        if (question.length < 3 || ask.isPending) return;
        requireUser(() => {
            ask.mutate(question, {
                onSuccess: answer => { setShown(answer); setText(''); },
                // Without an answer the question still reaches somebody who knows.
                onError: error => setShown({ q: question, a: error instanceof ApiError && error.status === 429 ? c('Ya hiciste varias preguntas seguidas. Sigue con el vendedor.', 'That was a lot of questions in a row. Continue with the seller.', '连续问了不少问题，直接问卖家吧。') : '', known: false }),
            });
        });
    };

    return (
        <section>
            <h2 className="text-base font-bold">{c('Pregunta antes de ir', 'Ask before you go', '去之前先问问')}</h2>
            {ready.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                    {ready.map(item => (
                        <button
                            key={item.q}
                            type="button"
                            aria-pressed={shown?.q === item.q}
                            onClick={() => setShown(shown?.q === item.q ? null : item)}
                            className={`min-h-11 rounded-full border-[1.5px] px-4 py-2 text-left text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${shown?.q === item.q ? 'border-brand-700 text-brand-700' : 'border-gray-300 text-gray-900 hover:border-gray-900'}`}
                        >
                            {item.q}
                        </button>
                    ))}
                </div>
            )}
            <div aria-live="polite">
                {shown && (
                    <div className="mt-3 rounded-3xl bg-blush p-4">
                        <p className="text-[13px] font-semibold text-gray-600">{shown.q}</p>
                        <p className="mt-1 text-[15px] leading-[22px]">
                            {shown.known ? shown.a : shown.a || c('El anuncio no lo dice.', "The listing doesn't say.", '商品介绍里没有写。')}
                        </p>
                        {shown.known
                            ? <AgentLine className="mt-2 !font-medium">{c('Respuesta sacada del anuncio.', 'Answered from the listing.', '根据商品介绍回答。')}</AgentLine>
                            : <Button size="sm" className="mt-3" onClick={() => onAskSeller(shown.q)}>{c(`Preguntárselo a ${seller}`, `Ask ${seller}`, `问 ${seller}`)}</Button>}
                    </div>
                )}
            </div>
            <form className="relative mt-3" onSubmit={e => { e.preventDefault(); submit(); }}>
                <input
                    value={text}
                    onChange={e => setText(e.target.value)}
                    maxLength={200}
                    enterKeyHint="send"
                    aria-label={c('Tu pregunta', 'Your question', '你的问题')}
                    placeholder={ready.length > 0 ? c('Otra pregunta', 'Another question', '其他问题') : c('Mide, funciona, incluye…', 'Size, condition, what is included…', '尺寸、好坏、包含什么…')}
                    className={`${inputClass} !rounded-full pr-14`}
                />
                <button
                    type="submit"
                    disabled={text.trim().length < 3 || ask.isPending}
                    aria-label={c('Preguntar', 'Ask', '提问')}
                    className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-gray-900 text-white transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:bg-gray-200 disabled:text-gray-500"
                >
                    {ask.isPending ? <Loader2 size={19} className="animate-spin" /> : <ArrowUp size={19} strokeWidth={2.5} />}
                </button>
            </form>
            {!user && <p className="mt-2 text-[13px] text-gray-500">{c('Entra para hacer tus propias preguntas.', 'Sign in to ask your own questions.', '登录后可以自己提问。')}</p>}
        </section>
    );
};
