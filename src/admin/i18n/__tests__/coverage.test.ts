import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ADMIN_ES } from '../es';
import { translateToSpanish } from '../domTranslator';
import { REASON_NAMES } from '../../../../api/_lib/domain/reviewReasons';

const ADMIN_DIR = join(__dirname, '..', '..');
const listFiles = (dir: string): string[] => readdirSync(dir).flatMap(name => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === '__tests__' || name === 'i18n' ? [] : listFiles(p);
    return /\.tsx?$/.test(name) ? [p] : [];
});

describe('admin Spanish', () => {
    it('covers every Chinese UI text run in the admin screens', () => {
        const keys = new Set(ADMIN_ES.map(([zh]) => zh));
        const missing = new Set<string>();
        for (const file of listFiles(ADMIN_DIR)) {
            for (const line of readFileSync(file, 'utf8').split('\n')) {
                const t = line.trim();
                if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || line.includes('console.')) continue;
                const code = line.replace(/\s\/\/.*$/, '');
                for (const m of code.matchAll(/[一-鿿][一-鿿，。：、！？（）\-·/ ]*[一-鿿）！？。]|[一-鿿]/g)) {
                    if (!keys.has(m[0].trim())) missing.add(m[0].trim());
                }
            }
        }
        expect([...missing]).toEqual([]);
    });

    it('covers the names that come from shared code', () => {
        for (const name of Object.values(REASON_NAMES)) expect(translateToSpanish(name)).not.toMatch(/[一-鿿]/);
    });

    it('translates whole phrases before fragments and leaves other text alone', () => {
        expect(translateToSpanish('退出登录')).toBe('Cerrar sesión');
        expect(translateToSpanish('共 12 个商品')).toBe('Total: 12 anuncios');
        expect(translateToSpanish('Hello 123')).toBe('Hello 123');
    });
});
