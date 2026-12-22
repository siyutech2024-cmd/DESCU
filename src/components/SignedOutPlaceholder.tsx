import React from 'react';
import { useLanguage } from '@/i18n';
import { useAuth } from '@/features/auth';
import { Button, EmptyState } from '@/components/ui/primitives';

/** What account pages show when nobody is signed in. The button opens the shared login dialog. */
export const SignedOutPlaceholder: React.FC<{ title?: string; hintKey?: string }> = ({ title, hintKey }) => {
    const { t } = useLanguage();
    const { openLoginModal, isInitialising } = useAuth();
    // The session is still being read: saying "sign in" now would flash at people who already are.
    if (isInitialising) return <main className="min-h-[60vh]" aria-busy="true" />;
    return (
        <main className="mx-auto w-full max-w-3xl px-4 pt-6 md:px-6 md:pt-12">
            <EmptyState title={title ?? t('auth.signed_out_title')} hint={hintKey ? t(hintKey) : undefined} action={<Button size="lg" onClick={openLoginModal}>{t('nav.login')}</Button>} />
        </main>
    );
};
