import { readFileSync } from 'fs';
import { join } from 'path';
import { READABLE_PAGES, readablePage } from '../../../scripts/readablePages';
import { COMPANY, COMPANY_ADDRESS } from '../../../api/_lib/domain/company';
import { ACCOUNT_DELETION } from '../accountDeletion';
import { CONTACT } from '../contact';
import { PRIVACY } from '../privacyPolicy';
import { SHIPPING_RETURNS } from '../shippingReturns';
import { TERMS } from '../terms';

const shell = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
const written = Object.fromEntries(READABLE_PAGES.map(page => [page.path, readablePage(shell, page)]));

describe('the pages Google looks for, without JavaScript', () => {
    it('says on the page what is deleted, what is kept and for how long', () => {
        const html = written['/eliminar-cuenta'];
        for (const lang of ['es', 'en'] as const) {
            const t = ACCOUNT_DELETION[lang];
            for (const line of [t.heading, t.steps, ...t.deleted, ...t.kept]) expect(html).toContain(line);
        }
        expect(html).toContain('<title>Eliminar mi cuenta | DESCU</title>');
        expect(html).toContain('<link rel="canonical" href="https://descu.ai/eliminar-cuenta" />');
    });

    it('carries the whole privacy policy', () => {
        const html = written['/privacy-policy'];
        for (const lang of ['es', 'en'] as const) for (const section of PRIVACY[lang].sections) expect(html).toContain(`<h2>${section.title}</h2>`);
        expect(html).not.toMatch(/\*\*|\]\(\//);
        expect(html).toContain('<a href="https://descu.ai/eliminar-cuenta">descu.ai/eliminar-cuenta</a>');
    });

    it('says what sending costs, how long it takes, what may go back and who to write to', () => {
        const returns = written['/envios-y-devoluciones'];
        for (const words of ['$300 MXN por paquete', 'a más tardar 3 días después de tu pago', 'quien vende tiene 5 días para mandarlo', 'de 2 a 6 días hábiles', 'tienes 7 días para confirmar']) expect(returns).toContain(words);
        expect(written['/terminos']).toContain('quien compra paga 5% sobre el precio y a quien vende se le descuenta 5% del precio + $5 MXN por pedido');
        expect(written['/contacto']).toContain('<a href="https://wa.me/525545854886">WhatsApp +52 55 4585 4886</a>');
        expect(written['/contacto']).toContain('<a href="mailto:ventas@descu.ai">');
        for (const [path, title] of [['/envios-y-devoluciones', 'Envíos y devoluciones'], ['/terminos', 'Términos y condiciones'], ['/contacto', 'Contacto']]) {
            expect(written[path]).toContain(`<title>${title} | DESCU</title>`);
            expect(written[path]).toContain(`<link rel="canonical" href="https://descu.ai${path}" />`);
            expect(written[path]).not.toMatch(/\*\*|\]\(|undefined|NaN/);
        }
    });

    it('names the company behind DESCU, and promises no invoice', () => {
        for (const path of ['/contacto', '/terminos', '/privacy-policy']) for (const words of [COMPANY.legalName, COMPANY.rfc, COMPANY_ADDRESS]) expect(written[path]).toContain(words);
        expect(shell).toContain(`"legalName": "${COMPANY.legalName}"`);
        expect(shell).toContain(`"taxID": "${COMPANY.rfc}"`);
        for (const part of [COMPANY.street, COMPANY.borough, COMPANY.zip]) expect(shell).toContain(`"${part}"`);
        for (const html of Object.values(written)) expect(html).not.toMatch(/16 ?% (de )?IVA/);
    });

    it('says the same in every language, and links only to pages there are', () => {
        const app = readFileSync(join(process.cwd(), 'src/app/MarketplaceApp.tsx'), 'utf8'), links = (text: string) => [...text.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]);
        for (const text of [PRIVACY, SHIPPING_RETURNS, TERMS, CONTACT]) {
            const all = (lang: 'es' | 'en' | 'zh') => text[lang].sections.map(s => links(s.content));
            for (const lang of ['en', 'zh'] as const) expect(all(lang)).toEqual(all('es'));
            for (const to of all('es').flat().filter(l => l.startsWith('/'))) expect(app).toContain(`path="${to}"`);
        }
    });

    it('still starts the app, and shows nothing of this to people', () => {
        for (const html of Object.values(written)) {
            expect(html).toContain('src="/src/main.tsx"');
            expect(html).toMatch(/<div id="root"><noscript>[\s\S]+<\/noscript><\/div>/);
        }
    });
});
