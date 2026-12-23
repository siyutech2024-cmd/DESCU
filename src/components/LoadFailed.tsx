import React from 'react';
import { useCopy } from '@/i18n/useCopy';
import { Button, EmptyState } from '@/components/ui/primitives';

/** Something could not be loaded. Said as such: a failed request must never look like "there is nothing here". */
export const LoadFailed: React.FC<{ title: string; retry: () => unknown; busy?: boolean; className?: string }> = ({ title, retry, busy = false, className }) => {
    const c = useCopy();
    return (
        <div role="alert">
            <EmptyState
                className={className}
                title={title}
                hint={c('Puede ser la conexión. Lo sigo intentando.', 'It may be the connection. I keep trying.', '可能是网络不稳，我会继续重试。')}
                action={<Button loading={busy} onClick={() => retry()}>{c('Reintentar', 'Retry', '重试')}</Button>}
            />
        </div>
    );
};
