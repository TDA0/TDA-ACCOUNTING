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

// Relative paths, because GitHub Pages serves the site from a sub-folder.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [htmlParts()],
  build: { target: 'es2022', outDir: mode === 'test' ? 'dist-test' : 'dist' },
  resolve: {
    alias: mode === 'test' ? { '@supabase/supabase-js': fromRoot('tests/support/supabase-stand-in.mjs') } : {},
  },
}));
