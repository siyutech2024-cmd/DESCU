import { useLanguage } from './LanguageProvider';

/** Keep short labels together with all supported translations. */
export function useCopy() {
  const { language } = useLanguage();
  return (es: string, en: string, zh: string) => ({ es, en, zh })[language];
}
