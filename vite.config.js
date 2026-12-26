import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const standIn = fileURLToPath(new URL('./tests/support/supabase-stand-in.mjs', import.meta.url));

// Relative paths, because GitHub Pages serves the site from a sub-folder.
export default defineConfig(({ mode }) => ({
  base: './',
  build: { target: 'es2022', outDir: mode === 'test' ? 'dist-test' : 'dist' },
  resolve: { alias: mode === 'test' ? { '@supabase/supabase-js': standIn } : {} },
}));
