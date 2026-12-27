/* The TDA logo, drawn on a 64px grid. This is its only definition: the pages,
   the report and every file made by `npm run icons` come from here.
   T and D share one stem, and the A is the peak cut out of the D. */
const GOLD = '#f5b82e';
const DEEP_GREEN = '#0b3529';

const mark = (color) => `<path fill="${color}" fill-rule="evenodd" d="M11 11h23.500C47 11 56 19.600 56 32s-9 21-21.500 21H21.500a3 3 0 0 1-3-3V22H11a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3zM36 22L26.500 43.500h19z"/>`;
const MARK = mark(GOLD);

// The mark alone, for the dark green header, menu and sign-in page.
export const logoMark = () => `<svg class="brand__mark" viewBox="6 6 52 52" aria-hidden="true" focusable="false">${MARK}</svg>`;

// The mark on its green tile, for light backgrounds and app icons. `radius` 0 fills the
// square, for systems that cut their own shape; `inset` keeps the mark clear of that cut.
export function logoTile({ size = 64, radius = 15, inset = 0, className = '' } = {}) {
  const mark = inset ? `<g transform="translate(${inset} ${inset}) scale(${(64 - 2 * inset) / 64})">${MARK}</g>` : MARK;
  return `<svg xmlns="http://www.w3.org/2000/svg"${className && ` class="${className}"`} width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="${radius}" fill="${DEEP_GREEN}"/>${mark}</svg>`;
}

/* The three faces of the loading coin, side by side: the logo, the dollar and the
   Lebanese pound. `npm run icons` writes them to coin-faces.svg, which the styles use. */
const DOLLAR = 'M35 51H30V45L30.6 44.2V19.8L30 19V13H35V19L34.5 19.8V44.2L35 45ZM31.8 47Q29 47 26.8 46.4Q24.7 45.7 23.1 44.6Q21.5 43.5 20.4 42.3L24.4 38.7Q25.2 39.6 26.4 40.4Q27.5 41.2 29 41.7Q30.5 42.1 32.4 42.1Q34.4 42.1 35.5 41.5Q36.6 40.9 37.1 40.1Q37.5 39.2 37.5 38.3Q37.5 37.6 37.3 37Q37 36.3 36.3 35.7Q35.5 35.2 34 34.9L31.1 34.2Q27.5 33.5 25.3 32.2Q23.2 31 22.2 29.4Q21.3 27.7 21.3 25.5Q21.3 23.2 22.4 21.2Q23.5 19.3 26 18.1Q28.5 17 32.7 17Q36.5 17 39 18.2Q41.6 19.3 43.1 21.1L39.1 24.7Q38.2 23.8 36.5 22.8Q34.8 21.8 32.2 21.8Q29.4 21.8 28.4 22.9Q27.3 24 27.3 25.3Q27.3 26.2 27.7 26.8Q28.1 27.4 28.8 27.8Q29.6 28.3 30.8 28.6L34.3 29.4Q37.4 30.1 39.5 31.2Q41.6 32.3 42.6 33.9Q43.6 35.5 43.6 37.8Q43.6 40.1 42.4 42.2Q41.2 44.3 38.6 45.7Q36 47 31.8 47Z';
const POUND = 'M20.1 46.1Q16.1 46.1 14 44Q12 42 12 38.2Q12 36.9 12.4 35.3Q12.7 33.7 13.3 32.1L16.1 32.9Q15.5 34.2 15.2 35.4Q14.9 36.7 14.9 37.6Q14.9 39.4 15.9 40.4Q17 41.4 18.9 41.4H21.2Q22.3 41.4 23.1 41.1Q23.9 40.9 24.4 40.2Q24.8 39.6 25 38.6Q25.3 37.7 25.3 36.2V17.9H28.7V36.2Q28.7 41.3 26.6 43.7Q24.5 46.1 20.1 46.1ZM43.4 46.1Q39.4 46.1 37.3 44Q35.3 42 35.3 38.2Q35.3 36.9 35.7 35.3Q36 33.7 36.6 32.1L39.4 32.9Q38.8 34.2 38.5 35.4Q38.2 36.7 38.2 37.6Q38.2 39.4 39.2 40.4Q40.3 41.4 42.2 41.4H44.5Q45.6 41.4 46.4 41.1Q47.2 40.9 47.7 40.2Q48.1 39.6 48.3 38.6Q48.6 37.7 48.6 36.2V17.9H52V36.2Q52 41.3 49.9 43.7Q47.8 46.1 43.4 46.1ZM32 36a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z';
export function coinFaces() {
  const symbol = (path) => `<path fill="${DEEP_GREEN}" d="${path}"/>`;
  const faces = [`<g transform="translate(12 12.2) scale(.62)">${mark(DEEP_GREEN)}</g>`, symbol(DOLLAR), `<g transform="translate(3.2 3.2) scale(.9)">${symbol(POUND)}</g>`];
  const face = (picture, i) => `<g transform="translate(${i * 64})"><circle cx="32" cy="32" r="32" fill="#c98a0c"/><circle cx="32" cy="32" r="29" fill="${GOLD}"/><circle cx="32" cy="32" r="25.5" fill="none" stroke="#fbdc8d" stroke-width="1.5"/>${picture}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 64">${faces.map(face).join('')}</svg>`;
}
