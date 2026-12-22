import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { User } from '@/types';
import { useLanguage } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, inputClass } from '@/components/ui/primitives';

interface RatingModalProps {
    isOpen: boolean;
    onClose: () => void;
    targetUser: User;
    /**
     * Submit handler. May be async: the modal shows a pending state while it runs,
     * closes on success and stays open (so the user can retry) if it throws.
     */
    onSubmit: (score: number, comment: string) => void | Promise<void>;
}

export const RatingModal: React.FC<RatingModalProps> = ({ isOpen, onClose, targetUser, onSubmit }) => {
    const { t } = useLanguage();
    const c = useCopy();
    const [score, setScore] = useState(0);
    const [hoverScore, setHoverScore] = useState(0);
    const [comment, setComment] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    if (!isOpen) return null;

    const reset = () => {
        setScore(0);
        setHoverScore(0);
        setComment('');
    };

    const handleClose = () => {
        if (isSubmitting) return;
        reset();
        onClose();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (score === 0 || isSubmitting) return;
        setIsSubmitting(true);
        try {
            await onSubmit(score, comment.trim());
            reset();
            onClose();
        } catch {
            // The caller is responsible for surfacing the error (toast); keep the modal open for retry.
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Sheet
            open={isOpen}
            onClose={handleClose}
            variant="bottom"
            size="sm"
            title={c(`¿Cómo te fue con ${targetUser.name}?`, `How did it go with ${targetUser.name}?`, `和 ${targetUser.name} 的交易怎么样？`)}
            closeLabel={t('modal.close')}
            dismissible={!isSubmitting}
        >
            <form onSubmit={handleSubmit}>
                <div role="group" aria-label={t('rating.title')} className="-mx-1 flex justify-between">
                    {[1, 2, 3, 4, 5].map(star => (
                        <button
                            key={star}
                            type="button"
                            disabled={isSubmitting}
                            aria-label={c(`${star} de 5`, `${star} of 5`, `${star} 星`)}
                            aria-pressed={score === star}
                            className="grid h-14 w-14 place-items-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
                            onMouseEnter={() => setHoverScore(star)}
                            onMouseLeave={() => setHoverScore(0)}
                            onClick={() => setScore(star)}
                        >
                            <Star size={36} strokeWidth={1.75} className={star <= (hoverScore || score) ? 'fill-amber-500 text-amber-500' : 'text-gray-400'} />
                        </button>
                    ))}
                </div>
                <Field className="mt-4" label={t('profile.rate_comment')} htmlFor="rating-comment">
                    <textarea id="rating-comment" value={comment} onChange={e => setComment(e.target.value)} disabled={isSubmitting} maxLength={500} rows={3} placeholder={t('rating.comment_placeholder')} className={`${inputClass} resize-none`} />
                </Field>
                <Button type="submit" block size="lg" className="mt-5" disabled={score === 0} loading={isSubmitting}>{t('profile.submit_rating')}</Button>
            </form>
        </Sheet>
    );
};
