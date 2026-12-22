import React from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Shared building blocks. Three rules carry the whole look:
 *  - ink (gray-900) is for what the person decides: primary buttons, prices, headings
 *  - pink is the assistant's voice: what it says, what it did, and the words you can change
 *  - green is only for leaving to WhatsApp; semantic colours appear only on status chips
 * Surfaces are flat white, separated by a thin line rather than by boxes and shadows.
 */

// ---------- Button ----------

export type ButtonVariant = 'primary' | 'secondary' | 'agent' | 'ghost' | 'danger' | 'subtle' | 'whatsapp';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
    primary: 'bg-gray-900 text-white hover:bg-gray-800 active:bg-gray-950 disabled:bg-gray-200 disabled:text-gray-500',
    secondary: 'bg-white text-gray-900 border-[1.5px] border-gray-300 hover:border-gray-900 active:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200',
    agent: 'bg-blush text-brand-700 hover:bg-brand-100 active:bg-brand-200 disabled:text-gray-500 disabled:bg-gray-100',
    ghost: 'bg-transparent text-gray-700 hover:bg-gray-100 active:bg-gray-200 disabled:text-gray-400',
    subtle: 'bg-gray-100 text-gray-900 hover:bg-gray-200 active:bg-gray-300 disabled:text-gray-400',
    danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 disabled:bg-gray-200 disabled:text-gray-500',
    whatsapp: 'bg-whatsapp text-white hover:brightness-110 active:brightness-95 disabled:bg-gray-200 disabled:text-gray-500',
};

const BUTTON_SIZE: Record<ButtonSize, string> = {
    // 44px touch target on phones, compact on desktop pointers.
    sm: 'h-11 md:h-10 px-4 text-sm gap-1.5',
    md: 'h-12 px-5 text-[15px] gap-2',
    lg: 'h-[52px] px-6 text-base gap-2',
};

export const buttonClass = (variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = ''): string =>
    `inline-flex items-center justify-center rounded-full font-bold whitespace-nowrap select-none transition-colors duration-150 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:cursor-not-allowed ${BUTTON_VARIANT[variant]} ${BUTTON_SIZE[size]} ${extra}`;

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    /** Leading icon (already sized by the caller, 16–20px). */
    icon?: React.ReactNode;
    loading?: boolean;
    block?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
    { variant = 'primary', size = 'md', icon, loading = false, block = false, className = '', children, disabled, type = 'button', ...rest },
    ref,
) {
    return (
        <button
            ref={ref}
            type={type}
            disabled={disabled || loading}
            className={buttonClass(variant, size, `${block ? 'w-full' : ''} ${className}`)}
            {...rest}
        >
            {loading ? <Loader2 size={18} className="animate-spin flex-shrink-0" /> : icon ? <span className="flex-shrink-0 inline-flex">{icon}</span> : null}
            {children && <span className="truncate">{children}</span>}
        </button>
    );
});

/** Round icon-only button (header actions, composer tools). */
export const IconButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; size?: 'sm' | 'md' }>(function IconButton(
    { active = false, size = 'md', className = '', children, type = 'button', ...rest },
    ref,
) {
    return (
        <button
            ref={ref}
            type={type}
            className={`inline-flex flex-shrink-0 items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:opacity-40 disabled:cursor-not-allowed ${size === 'sm' ? 'w-10 h-10' : 'w-11 h-11'} ${active ? 'bg-blush text-brand-700' : 'text-gray-900 hover:bg-gray-100'} ${className}`}
            {...rest}
        >
            {children}
        </button>
    );
});

// ---------- The assistant's voice ----------

/** One line said by the assistant: a pink dot and pink words. */
export const AgentLine: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
    <p className={`flex items-start gap-2 text-[13px] font-bold leading-[18px] text-brand-700 ${className}`}>
        <span aria-hidden="true" className="mt-[5px] h-2 w-2 flex-shrink-0 rounded-full bg-brand-600" />
        <span className="min-w-0">{children}</span>
    </p>
);

// ---------- Chip (status / tag) ----------

export type ChipTone = 'brand' | 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const CHIP_TONE: Record<ChipTone, string> = {
    brand: 'bg-blush text-brand-700',
    neutral: 'bg-gray-100 text-gray-700',
    success: 'bg-green-50 text-green-800',
    warning: 'bg-amber-50 text-amber-800',
    danger: 'bg-red-50 text-red-700',
    info: 'bg-blue-50 text-blue-700',
};

export const Chip: React.FC<{ tone?: ChipTone; icon?: React.ReactNode; className?: string; children: React.ReactNode; title?: string }> = ({
    tone = 'neutral', icon, className = '', children, title,
}) => (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold leading-none whitespace-nowrap ${CHIP_TONE[tone]} ${className}`}>
        {icon}
        {children}
    </span>
);

/** Small dot for the same tones (list rows). */
export const StatusDot: React.FC<{ tone: ChipTone; className?: string }> = ({ tone, className = '' }) => {
    const color: Record<ChipTone, string> = { brand: 'bg-brand-600', neutral: 'bg-gray-300', success: 'bg-green-600', warning: 'bg-amber-500', danger: 'bg-red-600', info: 'bg-blue-600' };
    return <span className={`inline-block w-2 h-2 rounded-full ${color[tone]} ${className}`} />;
};

/** Unread / to-do count. */
export const CountBadge: React.FC<{ n: number; className?: string }> = ({ n, className = '' }) =>
    n > 0 ? (
        <span className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand-600 px-1 text-[11px] font-bold leading-none text-white ${className}`}>
            {n > 99 ? '99+' : n}
        </span>
    ) : null;

// ---------- Surfaces ----------

/** A framed group. `padding` false when the content manages its own edges. */
export const Card: React.FC<React.HTMLAttributes<HTMLDivElement> & { padding?: boolean; interactive?: boolean }> = ({
    padding = true, interactive = false, className = '', children, ...rest
}) => (
    <div
        className={`bg-white rounded-3xl border border-gray-200 ${padding ? 'p-4 sm:p-5' : ''} ${interactive ? 'transition-colors hover:border-gray-400 cursor-pointer' : ''} ${className}`}
        {...rest}
    >
        {children}
    </div>
);

/** Square tinted icon holder used at the left of rows. */
export const IconTile: React.FC<{ tone?: ChipTone; size?: 'sm' | 'md' | 'lg'; className?: string; children: React.ReactNode }> = ({
    tone = 'neutral', size = 'md', className = '', children,
}) => {
    const dims = size === 'sm' ? 'w-8 h-8 rounded-xl' : size === 'lg' ? 'w-14 h-14 rounded-2xl' : 'w-11 h-11 rounded-2xl';
    return <div className={`${dims} ${CHIP_TONE[tone]} flex items-center justify-center flex-shrink-0 ${className}`}>{children}</div>;
};

/** Quiet label above a value or section. */
export const Eyebrow: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
    <p className={`text-[13px] font-medium text-gray-500 ${className}`}>{children}</p>
);

/** Section heading inside a page. */
export const SectionTitle: React.FC<{ className?: string; children: React.ReactNode; action?: React.ReactNode }> = ({ className = '', children, action }) => (
    <div className={`flex items-center justify-between gap-3 ${className}`}>
        <h2 className="text-base font-bold text-gray-900">{children}</h2>
        {action}
    </div>
);

/** Page heading with an optional back arrow and one action. */
export const PageHeader: React.FC<{ title: React.ReactNode; back?: React.ReactNode; action?: React.ReactNode; className?: string }> = ({ title, back, action, className = '' }) => (
    <div className={`flex min-h-11 items-center gap-1 ${className}`}>
        {back}
        <h1 className="min-w-0 flex-1 truncate text-[26px] font-bold leading-tight tracking-[-0.015em] text-gray-900 md:text-3xl">{title}</h1>
        {action}
    </div>
);

/** Two to four mutually exclusive views, side by side. */
export const Segmented = <T extends string>({ value, onChange, options, label, className = '' }: {
    value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; badge?: number }[]; label: string; className?: string;
}) => (
    <div role="group" aria-label={label} className={`flex gap-1 rounded-full bg-gray-100 p-1 ${className}`}>
        {options.map(o => (
            <button
                key={o.value}
                type="button"
                aria-pressed={value === o.value}
                onClick={() => onChange(o.value)}
                className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${value === o.value ? 'bg-gray-900 text-white' : 'text-gray-700 hover:text-gray-900'}`}
            >
                <span className="truncate">{o.label}</span>
                <CountBadge n={o.badge ?? 0} />
            </button>
        ))}
    </div>
);

/** On/off switch in the assistant's colour. */
export const Switch: React.FC<{ on: boolean; onChange: (on: boolean) => void; labelledBy?: string; label?: string; disabled?: boolean }> = ({ on, onChange, labelledBy, label, disabled }) => (
    <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={labelledBy}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className="flex h-11 w-[52px] flex-shrink-0 items-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:opacity-40"
    >
        <span className={`relative h-[30px] w-[52px] rounded-full transition-colors ${on ? 'bg-brand-600' : 'bg-gray-400'}`}>
            <span className={`absolute top-[3px] h-6 w-6 rounded-full bg-white transition-[left] ${on ? 'left-[25px]' : 'left-[3px]'}`} />
        </span>
    </button>
);

// ---------- Form ----------

export const inputClass =
    'w-full rounded-2xl border-[1.5px] border-gray-300 bg-white px-4 py-3 text-[15px] text-gray-900 placeholder-gray-500 transition focus:outline-none focus:border-gray-900 focus:ring-4 focus:ring-brand-100 disabled:bg-gray-50 disabled:text-gray-500';

export const Field: React.FC<{ label?: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode; htmlFor?: string; className?: string; children: React.ReactNode }> = ({
    label, hint, error, htmlFor, className = '', children,
}) => (
    <div className={className}>
        {label && <label htmlFor={htmlFor} className="block text-sm font-semibold text-gray-900 mb-1.5">{label}</label>}
        {children}
        {error ? <p className="mt-1.5 text-[13px] font-medium text-red-700">{error}</p> : hint ? <p className="mt-1.5 text-[13px] text-gray-500">{hint}</p> : null}
    </div>
);

/** One of a few choices (dates, delivery type, prices…). */
export const ChoiceChip: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }> = ({ selected, className = '', children, type = 'button', ...rest }) => (
    <button
        type={type}
        aria-pressed={selected}
        className={`min-h-[44px] rounded-full border-[1.5px] px-4 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:opacity-40 ${selected ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-900 hover:border-gray-900'} ${className}`}
        {...rest}
    >
        {children}
    </button>
);

/** What a list says when there is nothing in it, and what to do about it. */
export const EmptyState: React.FC<{ icon?: React.ReactNode; title: string; hint?: string; action?: React.ReactNode; className?: string }> = ({ title, hint, action, className = '' }) => (
    <div className={`flex flex-col items-start px-1 py-10 ${className}`}>
        <p className="text-xl font-bold leading-snug tracking-[-0.01em] text-gray-900">{title}</p>
        {hint && <p className="mt-1.5 max-w-md text-[15px] leading-snug text-gray-600">{hint}</p>}
        {action && <div className="mt-5">{action}</div>}
    </div>
);

/** A row that leads somewhere (account page, menus). */
export const LinkRow: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: React.ReactNode; detail?: React.ReactNode; end?: React.ReactNode }> = ({ icon, detail, end, children, className = '', type = 'button', ...rest }) => (
    <button
        type={type}
        className={`flex min-h-[56px] w-full items-center gap-3 border-t border-gray-200 py-2 text-left transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${className}`}
        {...rest}
    >
        {icon && <span className="flex w-6 flex-shrink-0 justify-center text-gray-900">{icon}</span>}
        <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-gray-900">{children}</span>
            {detail && <span className="block text-[13px] text-gray-500">{detail}</span>}
        </span>
        {end}
    </button>
);
