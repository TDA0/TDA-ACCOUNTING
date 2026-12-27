import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { icon } from './src/icons/icons.js';
import { logoMark } from './src/icons/logo.js';

const fromRoot = (path) => fileURLToPath(new URL(path, import.meta.url));

/* index.html is assembled from one HTML file per page. In any of them:
     <!-- include src/pages/bills/bills.html -->   inserts that file
     <svg data-icon="bills"></svg>                 inserts that icon
     <svg data-logo></svg>                         inserts the logo */
function htmlParts() {
  const include = (html) =>
    html.replace(/<!-- include (\S+) -->/g, (_, path) => include(readFileSync(fromRoot(path), 'utf8')));
  return {
    name: 'html-parts',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => include(html).replaceAll('<svg data-logo></svg>', logoMark()).replace(/<svg data-icon="(\w+)"><\/svg>/g, (_, name) => icon(name)),
    },
    handleHotUpdate({ file, server }) {
      if (file.endsWith('.html')) server.ws.send({ type: 'full-reload' });
    },
  };
}

// Test builds always use a made-up database, whatever this computer has set.
const TEST_BUILDS = { check: 'dist-check', test: 'dist-test' };
function useTestDatabase() {
  process.env.VITE_SUPABASE_URL = 'https://tests.supabase.co';
  process.env.VITE_SUPABASE_KEY = 'sb_publishable_tests';
  process.env.VITE_SITE_HOST = 'tda.test';
}

// Relative paths, because GitHub Pages serves the site from a sub-folder.
export default defineConfig(({ mode }) => {
  if (TEST_BUILDS[mode]) useTestDatabase();
  return {
    base: './',
    plugins: [htmlParts()],
    build: { target: 'es2022', outDir: TEST_BUILDS[mode] || 'dist' },
    resolve: {
      alias: mode === 'test' ? { '@supabase/supabase-js': fromRoot('tests/support/supabase-stand-in.mjs') } : {},
    },
  };
});
