import React, { useState } from 'react';
import type { Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/primitives';
import { startingFloor } from '@/features/sell/priceAdvice';
import { AssistantForm, type AssistantFormValue } from './AssistantForm';
import { saveAssistant, type AssistantSettings } from './useAssistants';

/** Switch the assistant of a published listing on or off, and change what it may do. */
export const AssistantSheet: React.FC<{
    product: Product;
    settings: AssistantSettings | undefined;
    onClose: () => void;
    onSaved: (s: AssistantSettings) => void;
}> = ({ product, settings, onClose, onSaved }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const price = Number(product.price);
    const currency = product.currency || 'MXN';
    const [value, setValue] = useState<AssistantFormValue>({
        floor: Math.min(price, settings?.floorPrice ?? startingFloor(price, currency)),
        negotiate: settings?.negotiate ?? true,
        answer: settings?.answerQuestions ?? true,
        meetup: settings?.meetupNote ?? '',
    });
    const [saving, setSaving] = useState<'on' | 'off' | null>(null);

    const save = async (enabled: boolean) => {
        setSaving(enabled ? 'on' : 'off');
        const next: AssistantSettings = { enabled, floorPrice: value.negotiate ? value.floor : null, negotiate: value.negotiate, answerQuestions: value.answer, meetupNote: value.meetup.trim() };
        try {
            await saveAssistant(product.id, next);
            onSaved(next);
            notify.success(enabled ? c('Listo, contesto por ti', 'Done, I answer for you', '好，我来帮你回复') : c('Listo, contestas tú', 'Done, you answer', '好，由你自己回复'));
            onClose();
        } catch (err) {
            notify.fromError(err, t('toast.action_failed'));
        } finally {
            setSaving(null);
        }
    };

    return (
        <Sheet
            open
            onClose={onClose}
            variant="bottom"
            size="md"
            title={<span className="line-clamp-1">{product.title}</span>}
            closeLabel={t('modal.close')}
            footer={
                <div className="flex gap-2.5">
                    {settings?.enabled && <Button variant="secondary" className="flex-1" loading={saving === 'off'} disabled={!!saving} onClick={() => save(false)}>{c('Contesto yo', "I'll answer", '我自己回')}</Button>}
                    <Button className="flex-[1.5]" loading={saving === 'on'} disabled={!!saving || (!value.negotiate && !value.answer)} onClick={() => save(true)}>
                        {settings?.enabled ? c('Guardar', 'Save', '保存') : c('Sí, contesta por mí', 'Yes, answer for me', '好，帮我回')}
                    </Button>
                </div>
            }
        >
            <AssistantForm heading="h3" price={price} currency={currency} value={value} onChange={setValue} />
        </Sheet>
    );
};
