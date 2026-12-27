// Draws the browser tab and home screen icons in public/, and the faces of the
// loading coin, from src/icons/logo.js.
// Run `npm run icons` after changing the logo and commit the files it writes.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { coinFaces, logoTile } from '../src/icons/logo.js';

const out = (name) => new URL(`../public/${name}`, import.meta.url);
const PICTURES = [
  { name: 'icon-192.png', size: 192 },
  { name: 'icon-512.png', size: 512 },
  // These two are cut to shape by the phone.
  { name: 'icon-maskable-512.png', size: 512, radius: 0, inset: 7 },
  { name: 'apple-touch-icon.png', size: 180, radius: 0, inset: 3 },
];

await writeFile(out('favicon.svg'), logoTile({ radius: 12 }) + '\n');
await writeFile(new URL('../src/icons/coin-faces.svg', import.meta.url), coinFaces() + '\n');

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { name, ...tile } of PICTURES) {
  await page.setViewportSize({ width: tile.size, height: tile.size });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${logoTile(tile)}`);
  await page.screenshot({ path: out(name).pathname, omitBackground: true });
}
await browser.close();
