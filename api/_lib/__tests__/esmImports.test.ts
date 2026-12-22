import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * The live server runs these files as native ES modules: a relative import without its `.js`
 * ending works in tests and locally, and stops every endpoint in production.
 */
const files = (dir: string): string[] => readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : files(path);
    return /\.ts$/.test(name) ? [path] : [];
});

test('every relative import in the API ends in .js', () => {
    const root = join(__dirname, '..', '..');
    const broken = files(root).flatMap(path =>
        [...readFileSync(path, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)]
            .filter(m => !/\.(?:js|json)$/.test(m[1]))
            .map(m => `${relative(root, path)}: ${m[1]}`));
    expect(broken).toEqual([]);
});
