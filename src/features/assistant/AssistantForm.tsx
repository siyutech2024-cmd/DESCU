import React, { useId } from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { floorBounds } from '@/features/sell/priceAdvice';
import { AgentLine, Field, Switch, inputClass } from '@/components/ui/primitives';

export interface AssistantFormValue { floor: number; negotiate: boolean; answer: boolean; meetup: string }

const Row: React.FC<{ title: string; note: string; on: boolean; onChange: (on: boolean) => void }> = ({ title, note, on, onChange }) => {
    const id = useId();
    return (
        <div className="flex min-h-[62px] items-center gap-3 border-t border-gray-200 py-1.5">
            <span className="min-w-0 flex-1">
                <span id={id} className="block text-[15px] font-semibold">{title}</span>
                <span className="block text-[13px] text-gray-500">{note}</span>
            </span>
            <Switch on={on} onChange={onChange} labelledBy={id} />
        </div>
    );
};

/** What the assistant may do for one listing. The minimum is the seller's secret. */
export const AssistantForm: React.FC<{ price: number; currency: string; value: AssistantFormValue; onChange: (v: AssistantFormValue) => void; heading?: 'h1' | 'h3' }> = ({ price, currency, value, onChange, heading: Heading = 'h1' }) => {
    const c = useCopy();
    const { formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, currency);
    const { min, max, step } = floorBounds(price, currency);
    const floor = Math.min(max, Math.max(min, value.floor));
    const room = Math.max(0, price - floor);

    return (
        <div>
            <Heading id="sell-title" className="text-[27px] font-semibold leading-[38px] tracking-[-0.015em] md:text-[34px] md:leading-[46px]">
                {value.negotiate
                    ? <>{c('Véndelo por mí. Nunca abajo de', 'Sell it for me. Never below', '帮我卖，最低不能低于')} <span className="whitespace-nowrap text-brand-700">{money(floor)}</span>{c('.', '.', '。')}</>
                    : c('Contesta por mí. El precio no se negocia.', 'Answer for me. The price is fixed.', '帮我回复，价格不讲。')}
            </Heading>
            {value.negotiate && (
                <div className="mt-4">
                    <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={floor}
                        aria-label={c('Precio mínimo', 'Lowest price', '最低价')}
                        aria-valuetext={money(floor)}
                        onChange={e => onChange({ ...value, floor: Math.min(max, Number(e.target.value)) })}
                        className="h-11 w-full cursor-pointer accent-brand-600"
                    />
                    <p className="text-sm text-gray-600">
                        {room > 0
                            ? c(`Me das ${money(room)} de margen. El comprador no ve tu mínimo.`, `You give me ${money(room)} of room. Buyers never see your minimum.`, `你给了我 ${money(room)} 的议价空间，买家看不到你的底价。`)
                            : c('Sin margen para negociar.', 'No room to negotiate.', '没有议价空间。')}
                    </p>
                </div>
            )}
            <div className="mt-5 border-b border-gray-200">
                <Row title={c('Negociar el precio', 'Negotiate the price', '帮我议价')} note={c('Si ofrecen menos de tu mínimo, propongo otro precio', 'If somebody offers less than your minimum, I suggest another price', '低于底价的出价，我来还价')} on={value.negotiate} onChange={negotiate => onChange({ ...value, negotiate })} />
                <Row title={c('Contestar preguntas', 'Answer questions', '回答问题')} note={c('Solo con lo que dice tu anuncio', 'Only from what your listing says', '只按商品介绍回答')} on={value.answer} onChange={answer => onChange({ ...value, answer })} />
            </div>
            {value.answer && (
                <Field className="mt-5" htmlFor="assistant-meetup" label={c('¿Cuándo y dónde puedes entregar?', 'When and where can you hand it over?', '什么时候、在哪里可以交货？')} hint={c('Opcional. No pongas tu dirección.', "Optional. Don't put your address.", '选填，不要写住址。')}>
                    <input id="assistant-meetup" maxLength={200} value={value.meetup} onChange={e => onChange({ ...value, meetup: e.target.value })} placeholder={c('Tardes, en el metro Coyoacán', 'Afternoons, at the metro station', '下午，在地铁站')} className={inputClass} />
                </Field>
            )}
            <div className="mt-6 rounded-3xl bg-blush p-4">
                <AgentLine>{c('Siempre te pregunto antes de', 'I always ask you before', '这些一定先问你')}</AgentLine>
                <p className="mt-1.5 text-[15px] leading-[23px]">{c('Cerrar un trato o bajar de tu mínimo. Me presento como tu asistente, y me callo en cuanto escribes tú.', 'Closing a deal or going below your minimum. I introduce myself as your assistant, and go quiet as soon as you write.', '成交、低于底价。我会说明自己是你的助理，你一开口我就不再说话。')}</p>
            </div>
        </div>
    );
};
