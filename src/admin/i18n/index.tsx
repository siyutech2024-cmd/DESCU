import React, { useEffect } from 'react';
import { Languages } from 'lucide-react';
import { getAdminLang, setAdminLang, startSpanishAdmin } from './domTranslator';

export { getAdminLang, setAdminLang, translateToSpanish } from './domTranslator';

/** Mount once at the admin root: turns the panel Spanish when that is the chosen language. */
export const useAdminLanguage = () => {
    useEffect(() => (getAdminLang() === 'es' ? startSpanishAdmin() : undefined), []);
};

/** 中文 / ES switch (excluded from translation so both labels stay readable). */
export const AdminLanguageSwitch: React.FC<{ className?: string; compact?: boolean }> = ({ className = '', compact = false }) => {
    const lang = getAdminLang();
    return (
        <div data-no-translate className={`inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1 ${className}`} role="group" aria-label="Idioma / 语言">
            {!compact && <Languages size={16} className="text-gray-400 mx-1" />}
            {(['es', 'zh'] as const).map(l => (
                <button
                    key={l}
                    type="button"
                    onClick={() => l !== lang && setAdminLang(l)}
                    aria-pressed={lang === l}
                    className={`min-w-[44px] h-9 rounded-lg px-2 text-sm font-bold transition-colors ${lang === l ? 'bg-pink-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                    {l === 'es' ? 'ES' : '中文'}
                </button>
            ))}
        </div>
    );
};
