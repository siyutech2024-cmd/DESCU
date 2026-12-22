import React from 'react';
import { Chip, type ChipTone } from '@/components/ui/primitives';

/**
 * The one shell for rich chat messages (offer, order update, location, meetup). A thin frame, what
 * it is about, its state, and whatever the message type needs. Alignment is the ChatWindow's job.
 */
export interface MessageCardProps {
    icon?: React.ReactNode;
    /** What the card is: "Oferta", "Pedido", "Ubicación"… */
    label: string;
    /** One line under the label (product name, place name). */
    title?: string;
    status?: { text: string; tone: ChipTone; icon?: React.ReactNode };
    tone?: ChipTone;
    children: React.ReactNode;
    className?: string;
}

export const MessageCard: React.FC<MessageCardProps> = ({ icon, label, title, status, children, className = '' }) => (
    <div className={`w-full overflow-hidden rounded-3xl border border-gray-200 bg-white ${className}`}>
        <div className="px-4 pb-2.5 pt-3.5">
            <div className="flex min-h-6 items-center justify-between gap-3">
                <p className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-gray-500">{icon}{label}</p>
                {status && <Chip tone={status.tone} icon={status.icon}>{status.text}</Chip>}
            </div>
            {title && <p className="mt-0.5 line-clamp-2 break-words text-[15px] font-semibold leading-5 text-gray-900">{title}</p>}
        </div>
        {children}
    </div>
);

/** Key / value row used inside cards (prices, dates). */
export const CardRow: React.FC<{ label: string; value: React.ReactNode; strong?: boolean; muted?: boolean; className?: string }> = ({ label, value, strong = false, muted = false, className = '' }) => (
    <div className={`flex items-baseline justify-between gap-3 px-4 py-1.5 ${className}`}>
        <span className="text-sm text-gray-600">{label}</span>
        <span className={`${strong ? 'text-xl font-bold text-gray-900' : muted ? 'text-sm text-gray-500' : 'text-sm font-semibold text-gray-900'}`}>{value}</span>
    </div>
);

/** Footer strip for actions or a status sentence. */
export const CardFooter: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
    <div className={`border-t border-gray-200 px-4 py-3 ${className}`}>{children}</div>
);
