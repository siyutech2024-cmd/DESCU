import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

/**
 * Safari before 16.4 does not know look-behind in regular expressions, and one of them keeps the whole file from loading:
 * a white page. TypeScript does not rewrite them, so none may be in what reaches a phone, the shared files of the server included.
 */
const ROOT = join(__dirname, '../..');
const files = (dir: string): string[] => readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? (name === '__tests__' ? [] : files(path)) : /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
});
const shipped = new Set<string>();
const follow = (file: string) => {
    if (shipped.has(file)) return;
    shipped.add(file);
    for (const [, from] of readFileSync(file, 'utf8').matchAll(/from '(\.[^']+)'/g)) {
        const base = join(dirname(file), from.replace(/\.js$/, ''));
        const found = [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')].find(existsSync);
        if (found) follow(found);
    }
};

test('no look-behind in anything a phone loads', () => {
    files(join(ROOT, 'src')).forEach(follow);
    const shared = [...shipped].map(f => relative(ROOT, f)).filter(f => f.startsWith('api'));
    expect(shared).toContain('api/_lib/domain/wholesaleGroups.ts');
    expect([...shipped].filter(f => /\(\?<[=!]/.test(readFileSync(f, 'utf8'))).map(f => relative(ROOT, f))).toEqual([]);
});
