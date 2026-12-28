// "Where the money went": a ring of this month's categories and a row for each.
// Pressing a row shows its part of the ring, pressing it again shows the whole.
import { showFirst } from '../../components/show-all.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtLBP, fmtUSD } from '../../utils/format.js';

const HUES = 8; // the colours in tokens.css; every category after them is grey
const colorOf = (i) => (i < HUES ? `var(--cat-${i + 1})` : 'var(--cat-other)');
let chosen = null; // the name of the category that is picked out

export const amountsHtml = ({ USD, LBP }) => [USD && fmtUSD(USD), LBP && fmtLBP(LBP)].filter(Boolean).map((a) => `<span>${a}</span>`).join(' ');

function showMiddle(card, rows, total) {
  const row = rows.find((r) => r.name === chosen);
  card.querySelector('.donut-hole').innerHTML = row
    ? `<div class="dh-total"><bdi dir="ltr">${row.percent}%</bdi></div><div class="dh-lbl" data-saved>${escapeHtml(row.name)}</div>`
    : `<div class="dh-total${fmtUSD(total).length > 13 ? ' dh-total--long' : ''}">≈ ${fmtUSD(total)}</div><div class="dh-lbl">spent</div>`;
  card.querySelectorAll('.slice').forEach((slice, i) => slice.classList.toggle('is-faint', Boolean(row) && rows[i] !== row));
  card.querySelectorAll('.donut-legend-row').forEach((button, i) => button.setAttribute('aria-pressed', String(rows[i] === row)));
}

export function renderSpending(byCat) {
  const card = $('ov-donut');
  const rows = Object.keys(byCat).map((name) => ({ name, ...byCat[name] }))
    .filter((r) => r.relUSD > 0)
    .sort((a, b) => b.relUSD - a.relUSD);
  const total = rows.reduce((sum, r) => sum + r.relUSD, 0);
  if (!rows.length) {
    card.innerHTML = '<div class="empty">No expenses this month yet.</div>';
    return;
  }
  let turned = 0;
  const slices = rows.map((r, i) => {
    const size = (r.relUSD / total) * 100;
    r.percent = size < 0.5 ? '&lt;1' : Math.round(size);
    // A hair of space between the parts, but never more than the part itself.
    const length = rows.length > 1 ? Math.max(size - 0.6, size / 2) : 100;
    const slice = `<circle class="slice" cx="50" cy="50" r="42" pathLength="100" stroke="${colorOf(i)}" stroke-dasharray="${length.toFixed(3)} 100" stroke-dashoffset="${(-turned).toFixed(3)}"/>`;
    turned += size;
    return slice;
  }).join('');
  card.innerHTML = `
    <div class="spending">
      <div class="donut donut--drawn">
        <svg aria-hidden="true" viewBox="0 0 100 100">${slices}</svg>
        <div class="donut-hole"></div>
      </div>
      <div class="spending__rows cascade" id="ov-spending-rows">${rows.map((r, i) => `
        <button class="donut-legend-row" type="button">
          <span class="sw" style="background:${colorOf(i)};"></span>
          <span class="dl-words"><span class="dl-cat" data-saved>${escapeHtml(r.name)}</span> <span class="dl-amount">${amountsHtml(r)}</span></span>
          <span class="dl-pct" dir="ltr">${r.percent}%</span>
          <span class="track"><span class="fill" style="width:${(r.relUSD / rows[0].relUSD * 100).toFixed(1)}%;background:${colorOf(i)};"></span></span>
        </button>`).join('')}
      </div>
    </div>`;
  const list = $('ov-spending-rows');
  const buttons = [...list.children];
  buttons.forEach((button, i) => button.addEventListener('click', () => {
    chosen = chosen === rows[i].name ? null : rows[i].name;
    showMiddle(card, rows, total);
  }));
  showMiddle(card, rows, total);
  showFirst(list, buttons, 6);
}
