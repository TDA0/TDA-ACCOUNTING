// Where money went or came from: a ring for USD, a ring for LBP and one list for both.
// Pressing a row shows its part of each ring, pressing it again shows the whole.
import { showFirst } from '../../components/show-all.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { CURRENCIES, fmtByCurrency } from '../../utils/format.js';

const HUES = 8; // the colours in tokens.css; every row after them is grey
const colorOf = (i) => (i < HUES ? `var(--cat-${i + 1})` : 'var(--cat-other)');
const chosen = new Map(); // id of the breakdown -> name of the row that is picked out

const percentHtml = (share) => (share > 0 && share < 0.5 ? '&lt;1%' : `${Math.round(share)}%`);

function ringHtml(rows, total, currency, word) {
  let turned = 0;
  const count = rows.filter((r) => r[currency] > 0).length;
  const slices = rows.map((r, i) => {
    if (!(r[currency] > 0)) return '';
    const size = r[currency] / total * 100;
    // A hair of space between the parts, but never more than the part itself.
    const length = count > 1 ? Math.max(size - 0.8, size / 2) : 100;
    const slice = `<circle class="slice" cx="50" cy="50" data-i="${i}" pathLength="100" r="42" stroke="${colorOf(i)}" stroke-dasharray="${length.toFixed(3)} 100" stroke-dashoffset="${(-turned).toFixed(3)}"/>`;
    turned += size;
    return slice;
  }).join('');
  return `
    <div class="rings__one">
      <div class="donut donut--drawn">
        <svg aria-hidden="true" viewBox="0 0 100 100"><circle class="ring-track" cx="50" cy="50" r="42"/>${slices}</svg>
        <div class="donut-hole" data-c="${currency}"></div>
      </div>
      <p class="rings__total"><b>${fmtByCurrency(total, currency)}</b> <span>${word}</span></p>
    </div>`;
}

const cellHtml = (row, i, total, currency) => (row[currency] > 0 ? `
  <span class="bd-cell">
    <span class="bd-amount">${fmtByCurrency(row[currency], currency)}</span>
    <span class="bd-share"><span class="track"><span class="fill" style="width:${(row[currency] / total * 100).toFixed(1)}%;background:${colorOf(i)};"></span></span><bdi dir="ltr">${percentHtml(row[currency] / total * 100)}</bdi></span>
  </span>` : '<span class="bd-cell bd-cell--none">—</span>');

/* el: where it goes, with an id. byName: { name: { USD, LBP, relUSD } }. word: what the total is, such as "spent". */
export function renderBreakdown(el, byName, { word, empty }) {
  const rows = Object.keys(byName).map((name) => ({ name, ...byName[name] }))
    .filter((r) => r.USD > 0 || r.LBP > 0)
    .sort((a, b) => b.relUSD - a.relUSD);
  if (!rows.length) {
    el.innerHTML = `<div class="empty">${empty}</div>`;
    return;
  }
  const totals = Object.fromEntries(CURRENCIES.map((c) => [c, rows.reduce((sum, r) => sum + r[c], 0)]));
  const used = CURRENCIES.filter((c) => totals[c] > 0); // a currency that was not used needs no column of dashes
  const listId = el.id + '-rows';
  el.innerHTML = `
    <div class="rings">${CURRENCIES.map((c) => ringHtml(rows, totals[c], c, word)).join('')}</div>
    <div class="bd-rows cascade" id="${listId}">${rows.map((r, i) => `
      <button aria-pressed="false" class="bd-row" type="button">
        <span class="bd-name"><span class="sw" style="background:${colorOf(i)};"></span><span data-saved>${escapeHtml(r.name)}</span></span>
        ${used.map((c) => cellHtml(r, i, totals[c], c)).join('')}
      </button>`).join('')}
    </div>`;

  const list = el.querySelector('.bd-rows');
  const buttons = [...list.children];
  const pickOut = (name) => {
    const picked = rows.findIndex((r) => r.name === name);
    el.querySelectorAll('.slice').forEach((slice) => slice.classList.toggle('is-faint', picked >= 0 && Number(slice.dataset.i) !== picked));
    el.querySelectorAll('.donut-hole').forEach((hole) => {
      const c = hole.dataset.c;
      hole.innerHTML = `<b translate="no">${c}</b>` + (picked >= 0 && totals[c] > 0 ? `<span><bdi dir="ltr">${percentHtml(rows[picked][c] / totals[c] * 100)}</bdi></span>` : '');
    });
  };
  const showChosen = () => {
    const name = chosen.get(el.id);
    pickOut(name);
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(rows[i].name === name)));
  };
  buttons.forEach((button, i) => {
    const { name } = rows[i];
    button.addEventListener('click', () => {
      if (chosen.get(el.id) === name) chosen.delete(el.id); else chosen.set(el.id, name);
      showChosen();
    });
    // The mouse only has to rest on a row to see its share.
    button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') pickOut(name); });
    button.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') pickOut(chosen.get(el.id)); });
  });
  showChosen();
  showFirst(list, buttons, 6);
}
