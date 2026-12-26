/* The TDA logo, drawn on a 64px grid. This is its only definition: the pages,
   the report and every file made by `npm run icons` come from here.
   T and D share one stem, and the A is the peak cut out of the D. */
const GOLD = '#f5b82e';
const DEEP_GREEN = '#0b3529';

const MARK = `<path fill="${GOLD}" fill-rule="evenodd" d="M11 11h23.500C47 11 56 19.600 56 32s-9 21-21.500 21H21.500a3 3 0 0 1-3-3V22H11a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3zM36 22L26.500 43.500h19z"/>`;

// The mark alone, for the dark green header, menu and sign-in page.
export const logoMark = () => `<svg class="brand__mark" viewBox="6 6 52 52" aria-hidden="true" focusable="false">${MARK}</svg>`;

// The mark on its green tile, for light backgrounds and app icons. `radius` 0 fills the
// square, for systems that cut their own shape; `inset` keeps the mark clear of that cut.
export function logoTile({ size = 64, radius = 15, inset = 0, className = '' } = {}) {
  const mark = inset ? `<g transform="translate(${inset} ${inset}) scale(${(64 - 2 * inset) / 64})">${MARK}</g>` : MARK;
  return `<svg xmlns="http://www.w3.org/2000/svg"${className && ` class="${className}"`} width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="${radius}" fill="${DEEP_GREEN}"/>${mark}</svg>`;
}
