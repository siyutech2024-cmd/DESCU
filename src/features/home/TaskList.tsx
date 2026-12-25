import React from 'react';
import { Link } from 'react-router-dom';
import { useCopy } from '@/i18n/useCopy';
import { AgentLine } from '@/components/ui/primitives';
import { previewText } from '@/features/chat/chatWords';
import { useWords } from '@/features/chat/useWords';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import type { AgentTask } from './agentTasks';

/** What is waiting for the person, each with the way to settle it. Renders nothing when all is quiet. */
export const TaskList: React.FC<{ tasks: AgentTask[] }> = ({ tasks }) => {
    const c = useCopy();
    const words = useWords();
    if (tasks.length === 0) return null;

    const text = (t: AgentTask): [string, string] => {
        const it = t.product || c('tu artículo', 'your item', '你的商品');
        switch (t.kind) {
            case 'order': return t.step === 'pay' ? [c('Falta tu pago', 'Your payment is missing', '还没付款'), it]
                : t.step === 'ship' ? [c('Ya está pagado: toca enviarlo', 'Paid: time to ship it', '已付款，该发货了'), it]
                : t.step === 'receive' ? [c('¿Ya te llegó?', 'Has it arrived?', '收到货了吗？'), it]
                : t.step === 'arrange' ? [c('Falta acordar lugar y hora', 'Agree on a place and time', '还没约好时间和地点'), it]
                : t.step === 'proposal' ? [c('Te proponen lugar y hora', 'They suggest a time and place', '对方提了见面时间和地点'), it]
                : t.step === 'cancel' ? [c('El comprador quiere cancelar', 'The buyer wants to cancel', '买家想取消'), it]
                : [c('¿Ya se vieron?', 'Did you meet?', '见到面了吗？'), it];
            case 'offer': return [c(`${t.name} te hizo una oferta`, `${t.name} made you an offer`, `${t.name} 给你出价了`), it];
            case 'answer': return [c(`${t.name} respondió a tu oferta`, `${t.name} answered your offer`, `${t.name} 回复了你的出价`), it];
            case 'message': return [t.count > 1 ? c(`${t.name} te escribió ${t.count} mensajes`, `${t.name} sent you ${t.count} messages`, `${t.name} 发来 ${t.count} 条消息`) : c(`${t.name} te escribió`, `${t.name} wrote to you`, `${t.name} 给你发了消息`), it];
            case 'news': return [t.message.messageType === 'system' ? c('DESCU te escribió', 'DESCU wrote to you', 'DESCU 给你发了消息') : previewText(t.message, t.role, words), it];
            case 'match': return [t.count > 1 ? c(`Llegaron ${t.count} artículos que buscabas`, `${t.count} things you wanted have arrived`, `你找的东西有 ${t.count} 件上架了`) : c('Llegó algo que buscabas', 'Something you wanted has arrived', '你找的东西上架了'), it];
            case 'fix': return [t.count > 1 ? c(`${t.count} de tus anuncios necesitan un cambio`, `${t.count} of your listings need a change`, `你有 ${t.count} 件商品需要修改`) : c('Tu anuncio necesita un cambio', 'Your listing needs a change', '你的商品需要修改'), it];
            case 'price_drop': return [c('Bajó de precio algo que guardaste', 'Something you saved is cheaper', '你收藏的东西降价了'), it];
        }
    };

    return (
        <section>
            <AgentLine>{tasks.length > 1 ? c('Esto espera tu respuesta', 'These are waiting for you', '这些在等你处理') : c('Esto espera tu respuesta', 'This is waiting for you', '这件事在等你处理')}</AgentLine>
            <ul className="mt-3 grid gap-2.5 md:grid-cols-3">
                {tasks.map(task => {
                    const [title, detail] = text(task);
                    return (
                        <li key={task.id}>
                            <Link to={task.to} className="flex h-full min-h-[72px] items-center gap-3.5 rounded-3xl bg-blush p-3 transition-colors hover:bg-brand-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                {task.image && <img src={getOptimizedImageUrl(task.image, 'thumbnail')} alt="" className="h-14 w-16 flex-shrink-0 rounded-2xl bg-gray-100 object-cover" />}
                                <span className="min-w-0 flex-1">
                                    <span className="block text-base font-bold leading-[21px] text-gray-900">{title}</span>
                                    <span className="mt-0.5 block truncate text-sm text-gray-600">{detail}</span>
                                </span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};
