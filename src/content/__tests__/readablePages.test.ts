import { readFileSync } from 'fs';
import { join } from 'path';
import { READABLE_PAGES, readablePage } from '../../../scripts/readablePages';
import { ACCOUNT_DELETION } from '../accountDeletion';
import { PRIVACY } from '../privacyPolicy';

const shell = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
const written = Object.fromEntries(READABLE_PAGES.map(page => [page.path, readablePage(shell, page)]));

describe('the pages Google Play links to, without JavaScript', () => {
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

    it('still starts the app, and shows nothing of this to people', () => {
        for (const html of Object.values(written)) {
            expect(html).toContain('src="/src/main.tsx"');
            expect(html).toMatch(/<div id="root"><noscript>[\s\S]+<\/noscript><\/div>/);
        }
    });
});
