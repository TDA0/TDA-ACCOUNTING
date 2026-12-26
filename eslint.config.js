import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['tests/.*', 'dist', 'dist-test', 'node_modules'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: { globals: globals.browser },
    rules: {
      // Best-effort work (drafts, live prices) deliberately ignores failures.
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
    },
  },
  { files: ['tests/**/*.js', '*.config.js', 'scripts/**/*.js', 'tests/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['tests/**/*.js'], languageOptions: { sourceType: 'commonjs' } },
];
