import React from 'react';
import type { Order } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { copyText } from '@/lib/clipboard';
import { notify } from '@/lib/toast';
import { Button, buttonClass } from '@/components/ui/primitives';
import { trackingUrl } from '../tracking';

/** Where a shipped order goes and, once it is on its way, the guide number to follow it. */
export const ShippingDetails: React.FC<{ order: Order; isBuyer: boolean }> = ({ order, isBuyer }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const a = order.shipping_address;
    const lines = a ? [a.recipient_name, a.street_address, [a.zip_code, a.city, a.state].filter(Boolean).join(', '), a.phone_number].filter((x): x is string => !!x) : [];
    const guide = order.tracking_number;
    if (lines.length === 0 && !guide) return null;

    const copy = async (text: string, done: string) => {
        if (await copyText(text)) notify.success(done);
        else notify.error(t('toast.action_failed'));
    };
    return (
        <div className="space-y-3 rounded-3xl bg-gray-100 p-4">
            {guide && (
                <div>
                    <p className="text-[13px] font-medium text-gray-600">{t('ship.tracking')}</p>
                    <p className="mt-0.5 break-all text-base font-bold">{guide}</p>
                    {order.shipping_carrier && order.shipping_carrier !== 'Other' && <p className="text-[15px]">{order.shipping_carrier}</p>}
                    <div className="mt-2.5 flex flex-wrap gap-2">
                    <a href={trackingUrl(order.shipping_carrier, guide)} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>{c('Rastrear', 'Track it', '查快递')}</a>
                    <Button size="sm" variant="secondary" onClick={() => copy(guide, c('Guía copiada', 'Tracking number copied', '单号已复制'))}>{c('Copiar guía', 'Copy number', '复制单号')}</Button>
                    </div>
                </div>
            )}
            {lines.length > 0 && (
                <div className={guide ? 'border-t border-gray-300 pt-3' : ''}>
                    <p className="text-[13px] font-medium text-gray-600">{guide ? c('Se envió a', 'Sent to', '已寄往') : isBuyer ? c('Se envía a', 'Ships to', '寄到') : c('Envíalo a', 'Send it to', '寄给')}</p>
                    <address className="mt-0.5 text-[15px] not-italic leading-[21px]">
                        {lines.map((line, i) => <span key={i} className={`block break-words ${i === 0 ? 'font-semibold' : ''}`}>{line}</span>)}
                    </address>
                    {!isBuyer && !guide && <Button size="sm" variant="secondary" className="mt-2.5" onClick={() => copy(lines.join('\n'), t('location.address_copied'))}>{c('Copiar dirección', 'Copy address', '复制地址')}</Button>}
                </div>
            )}
        </div>
    );
};
