import { readFileSync } from 'fs';
import { GOOGLE_PLAY, SOCIAL } from '../domain/social';
import { llmsText } from '../seo/llms';
import { organizationSchema } from '../seo/schema';
import { CONTACT } from '../../../src/content/contact';

describe('the accounts DESCU names as its own', () => {
    const accounts = Object.values(SOCIAL);
    const elsewhere = /https:\/\/(?:www\.)?(?:facebook\.com|instagram\.com|x\.com|threads\.com|youtube\.com)\/[^\s"')<·]+/g;
    const named = (text: string) => [...new Set(text.match(elsewhere) ?? [])].sort();

    it('are the same for search engines, assistants and people', () => {
        const page = readFileSync('index.html', 'utf8');
        expect(organizationSchema().sameAs).toEqual([...accounts, GOOGLE_PLAY]);
        expect(JSON.parse(page.match(/"sameAs": (\[[^\]]*\])/)![1])).toEqual([...accounts, GOOGLE_PLAY]);
        expect(named(llmsText({ day: '2026-12-25', listings: 1, goods: 0, from: null, categories: [] }))).toEqual([...accounts].sort());
        for (const page of Object.values(CONTACT)) expect(named(page.sections.map(s => s.content).join('\n'))).toEqual([...accounts].sort());
    });
});
