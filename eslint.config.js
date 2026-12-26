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
      // One subject per file: split a file before it grows past this.
      'max-lines': ['error', 320],
    },
  },
  {
    files: ['src/domain/**/*.js', 'src/utils/**/*.js', 'src/components/**/*.js'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/pages/**'], message: 'Shared code must not depend on a page. Move what you need out of the page.' }] }],
    },
  },
  // Translations are one long list each.
  { files: ['src/i18n/{ar,fr}.js'], rules: { 'max-lines': 'off' } },
  // Still to be split.
  { files: ['src/pages/report/report.js', 'src/pages/overview/{overview,fuel-prices}.js'], rules: { 'max-lines': 'off' } },
  { files: ['src/domain/statistics.js', 'src/components/charts.js'], rules: { 'no-restricted-imports': 'off' } },
  { files: ['tests/**/*.js', '*.config.js', 'scripts/**/*.js', 'tests/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['tests/**/*.js'], languageOptions: { sourceType: 'commonjs' } },
];
