import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { icon } from './src/icons/icons.js';
import { logoMark } from './src/icons/logo.js';
import { FUEL_SOURCES, relayed } from './src/pages/overview/fuel-sources.js';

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

/* The styles of the loading coin go into the page itself and the stylesheet comes after the
   coin, so a slow phone shows it at once instead of a white screen (src/styles/first-paint.css). */
function coinFirst() {
  const read = (path) => readFileSync(fromRoot(path), 'utf8');
  const styles = () => ['src/styles/tokens.css', 'src/styles/components/loading.css', 'src/styles/first-paint.css'].map(read).join('\n')
    .replace(/url\('[^']*coin-faces\.svg'\)/g, `url("data:image/svg+xml,${encodeURIComponent(read('src/icons/coin-faces.svg'))}")`)
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
  return {
    name: 'coin-first',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        let link = '';
        const rest = html.replace(/\s*<link rel="stylesheet"[^>]*>/, (found) => { link = found.trim(); return ''; });
        if (!link || !rest.includes('<!-- styles -->')) throw new Error('index.html has no stylesheet, or no place for it');
        return rest.replace('</head>', () => `<style>${styles()}</style>\n  </head>`).replace('<!-- styles -->', () => link);
      },
    },
  };
}

// Every outside service the page may contact: exchange rate, gold, crypto, holidays,
// and fuel prices. The browser blocks any other address, so
// smuggled-in code could not send data away. Add a new service here too.
// Fuel prices: only the exact pages, because their relay passes on any address.
const OUTSIDE_SERVICES = [
  'open.er-api.com', 'xaus.com', 'api.coinbase.com', 'nagerholidays.com', 'calendarific.com',
];
// The robot check of the sign-in page, the one service that brings its own script and window.
const ROBOT_CHECK = 'https://challenges.cloudflare.com';
function contentSecurityPolicy(database, robotCheck) {
  const check = robotCheck ? ` ${ROBOT_CHECK}` : '';
  const host = database && new URL(database).host;
  const connect = [...(host ? [`https://${host}`, `wss://${host}`] : []), ...OUTSIDE_SERVICES.map((h) => `https://${h}`), ...FUEL_SOURCES.flatMap((s) => s.direct ? [s.url, relayed(s.url)] : [relayed(s.url)])];
  return {
    name: 'content-security-policy',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
          .map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
        const policy = [
          "default-src 'none'",
          `script-src 'self' ${inline.join(' ')}${check}`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          "media-src 'self'",
          "manifest-src 'self'",
          `frame-src 'self' blob:${check}`,
          `connect-src 'self' data: blob: ${connect.join(' ')}`,
          "base-uri 'none'",
          "form-action 'self'",
        ].join('; ');
        return html.replace('<meta charset="utf-8" />', `$&\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

// Test builds always use a made-up database, whatever this computer has set.
const TEST_BUILDS = { check: 'dist-check', test: 'dist-test' };
function useTestDatabase() {
  process.env.VITE_SUPABASE_URL = 'https://tests.supabase.co';
  process.env.VITE_SUPABASE_KEY = 'sb_publishable_tests';
  process.env.VITE_SITE_HOST = 'tda.test';
  process.env.VITE_TURNSTILE_SITE_KEY = process.env.TEST_ROBOT_CHECK || '';
}

// Relative paths, because GitHub Pages serves the site from a sub-folder.
export default defineConfig(({ mode }) => {
  if (TEST_BUILDS[mode]) useTestDatabase();
  // Bug reports say which build they are about.
  process.env.VITE_BUILT_AT = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const env = loadEnv(mode, fromRoot('.'));
  return {
    base: './',
    plugins: [htmlParts(), coinFirst(), contentSecurityPolicy(env.VITE_SUPABASE_URL, env.VITE_TURNSTILE_SITE_KEY)],
    build: { target: 'es2022', outDir: TEST_BUILDS[mode] || 'dist' },
    resolve: {
      alias: mode === 'test' ? { '@supabase/supabase-js': fromRoot('tests/support/supabase-stand-in.mjs') } : {},
    },
  };
});
