import React from 'react';
import { Link } from 'react-router-dom';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { COMPANY } from '../../api/_lib/domain/company';

/** The end of the pages people reach from outside: every part of the site, the rules and who to write to. */
export const SiteFooter: React.FC<{ className?: string; /** Before the page is left. */ onLeave?: () => void }> = ({ className = '', onLeave }) => {
    const c = useCopy(), { t } = useLanguage();
    const links: [string, string][] = [
        ['/como-funciona', t('footer.how_it_works')], ['/mayoreo', c('Mayoreo', 'Wholesale', '批发')], ['/busco', c('Se busca', 'Wanted', '求购')], ['/guias', c('Guías', 'Guides', '指南')],
        ['/envios-y-devoluciones', t('footer.returns')], ['/contacto', t('footer.contact')], ['/terminos', t('footer.terms')], ['/privacy-policy', t('footer.privacy')],
    ];
    return (
        <footer className={`flex flex-wrap items-center gap-x-5 border-t border-gray-200 pt-4 text-[13px] font-medium text-gray-600 ${className}`}>
            <span>© {new Date().getFullYear()} DESCU</span>
            {links.map(([to, name]) => <Link key={to} to={to} onClick={onLeave} className="flex min-h-11 items-center hover:text-gray-900">{name}</Link>)}
            <span className="w-full pb-3 pt-1 font-normal">{c('DESCU es operado por', 'DESCU is operated by', 'DESCU 运营公司：')} {COMPANY.legalName} · RFC {COMPANY.rfc}</span>
        </footer>
    );
};
