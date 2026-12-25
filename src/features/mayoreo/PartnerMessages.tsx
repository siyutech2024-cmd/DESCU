import React, { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { copyText } from '@/lib/clipboard';
import { notify } from '@/lib/toast';
import { track } from '@/lib/track';
import { Button, ChoiceChip, buttonClass } from '@/components/ui/primitives';
import { usePages } from '@/features/pages/usePages';
import { pagePath } from '../../../api/_lib/domain/pages';
import { PARTNER_MESSAGES, messagePath } from '../../../api/_lib/domain/partnerMessages';
import { BASE_URL } from '../../../api/_lib/seo/site';
import { partnerPath } from './partner';

/** A message for each kind of customer, with the link that opens what they look for. `code`: whose link it is; without one it only shows what there is. */
export const PartnerMessages: React.FC<{ code: string | null }> = ({ code }) => {
    const c = useCopy(), { language } = useLanguage(), { data: pages } = usePages();
    const live = useMemo(() => (pages ?? []).map(pagePath), [pages]);
    const [id, setId] = useState(PARTNER_MESSAGES[0].id), m = PARTNER_MESSAGES.find(x => x.id === id)!;
    const link = code ? `${BASE_URL}${partnerPath(code, messagePath(m, live))}` : '', whole = `${m.text}\n${link}`;
    const told = (method: string) => track('share', { method, content_type: 'mayoreo_socio', item_id: m.id });
    const copy = async () => { if (await copyText(whole)) { told('copy'); notify.success(c('Mensaje copiado', 'Message copied', '消息已复制')); } else notify.info(link); };

    return (
        <section className="mt-8 max-w-3xl">
            <h2 className="text-base font-bold md:text-xl">{c('Qué mandar, según a quién', 'What to send, and to whom', '发给谁，就发什么')}</h2>
            <p className="mt-1 text-[15px] leading-[22px] text-gray-700">{c('Cada mensaje abre lo que esa persona busca. Diles que ganas una comisión si piden: la gente confía más.', 'Each message opens what that person looks for. Tell them you earn a commission when they order: people trust you more.', '每条消息打开的都是对方要找的那类货。告诉对方你有佣金，人家更放心。')}</p>
            <div className="mt-3.5 flex flex-wrap gap-2">{PARTNER_MESSAGES.map(x => <ChoiceChip key={x.id} selected={x.id === id} onClick={() => setId(x.id)}>{x.to[language]}</ChoiceChip>)}</div>
            <div className="mt-4 rounded-3xl bg-gray-100 p-5">
                <p lang="es" className="text-[15px] leading-[23px] text-gray-900">{m.text}</p>
                {code && (
                    <>
                        <p className="mt-2 break-all text-[13px] leading-[19px] text-gray-600">{link.replace('https://', '')}</p>
                        <div className="mt-4 flex flex-wrap gap-2.5">
                            <a className={buttonClass('whatsapp', 'md')} href={`https://wa.me/?text=${encodeURIComponent(whole)}`} target="_blank" rel="noopener noreferrer" onClick={() => told('whatsapp')}>{c('Mandar por WhatsApp', 'Send on WhatsApp', '用 WhatsApp 发')}</a>
                            <Button variant="secondary" icon={<Copy size={18} />} onClick={copy}>{c('Copiar', 'Copy', '复制')}</Button>
                        </div>
                    </>
                )}
            </div>
        </section>
    );
};
