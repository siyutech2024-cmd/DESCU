import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import type { Language } from '@/types';
import type { LanguageContextValue, TranslationParams } from './types';
import { translations, SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE } from './locales';

const STORAGE_KEY = 'app_language';

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

const warnedKeys = new Set<string>();

/**
 * Resolve a key for the given language.
 * - DEV: warn once per missing key and return `[key]` so gaps are visible in the UI.
 * - PROD: fall back to the English string when present, else the raw key.
 */
const resolveTranslation = (language: Language, key: string): string => {
    const value = translations[language][key];
    if (value !== undefined) return value;

    if (import.meta.env.DEV) {
        if (!warnedKeys.has(key)) {
            warnedKeys.add(key);
            console.warn(`[i18n] Missing translation for "${key}" (${language})`);
        }
        return `[${key}]`;
    }

    return translations.en[key] ?? key;
};

/** Replace `{name}` tokens with values from `params`. Unknown tokens are left untouched. */
const interpolate = (text: string, params?: TranslationParams): string => {
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in params ? String(params[name]) : match
    );
};

const isLanguage = (value: unknown): value is Language =>
    typeof value === 'string' && (SUPPORTED_LANGUAGES as string[]).includes(value);

/**
 * The initial language: `?lang=` in the URL → what this person chose before → Spanish. The language of the browser does not
 * count: DESCU is a shop in Mexico, and it opens in Spanish for everybody until they choose another one themselves.
 * The URL parameter is what the hreflang alternates (`/product/x?lang=en`) and the bot prerender
 * use, so a visitor arriving from an English or Chinese search result lands in that language.
 */
const detectInitialLanguage = (): Language => {
    try {
        const fromUrl = new URLSearchParams(window.location.search).get('lang');
        if (isLanguage(fromUrl)) return fromUrl;
    } catch {
        /* no window (tests) */
    }

    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (isLanguage(saved)) return saved;
    } catch {
        /* storage unavailable */
    }

    return DEFAULT_LANGUAGE;
};

export const LanguageProvider: React.FC<{ children: ReactNode; /** This one, whatever was chosen, and without remembering it: a public page shown inside the back office. */ fixed?: Language }> = ({ children, fixed }) => {
    const [language, setLanguage] = useState<Language>(() => fixed ?? detectInitialLanguage());

    useEffect(() => {
        if (fixed) return;
        try {
            localStorage.setItem(STORAGE_KEY, language);
        } catch {
            /* storage unavailable */
        }
    }, [language, fixed]);

    const t = useCallback(
        (key: string, params?: TranslationParams): string => interpolate(resolveTranslation(language, key), params),
        [language]
    );

    const value = useMemo(() => ({ language, setLanguage, t }), [language, t]);

    return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = (): LanguageContextValue => {
    const context = useContext(LanguageContext);
    if (!context) {
        throw new Error('useLanguage must be used within a LanguageProvider');
    }
    return context;
};
