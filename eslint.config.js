import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

/**
 * Lint for real bugs, not style: hooks rules, unused/undefined code, unsafe patterns.
 * Formatting is left to the editor. `npm run lint` runs in CI.
 */
export default tseslint.config(
    { ignores: ['_to_delete_*', 'dist', 'dist-gallery', 'scripts', 'android', 'ios', 'node_modules', 'coverage', 'public', '**/*.cjs'] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ['**/*.{ts,tsx}'],
        languageOptions: { globals: { ...globals.browser, ...globals.node } },
        plugins: { 'react-hooks': reactHooks },
        rules: {
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'warn',
            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
            '@typescript-eslint/no-empty-object-type': 'off',
            '@typescript-eslint/no-require-imports': 'off',
            'no-empty': ['error', { allowEmptyCatch: true }],
            'prefer-const': 'warn',
        },
    },
    {
        files: ['**/__tests__/**', '**/*.test.ts'],
        rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
    },
);
