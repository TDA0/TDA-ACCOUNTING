// What the Categories page is made of: the month at the top, and a tile for each category.
import { icon } from '../../icons/icons.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { amountsHtml } from '../overview/spending-card.js';
import { categoryPicture } from './category-icons.js';

const KEYS = 4; // the names beside the bar; their tiles below say the rest

export const counted = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const percent = (share) => (share < 0.5 ? '&lt;1%' : `${Math.round(share)}%`);

function dayText(iso, now) {
  const day = new Date(iso + 'T00:00:00');
  if (Number.isNaN(day.getTime())) return '';
  return day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(day.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}

/* One bar for the whole month, cut into its categories. The tiles hold the same figures as text. */
export function splitHtml(kind, rows) {
  const used = rows.filter((row) => row.month);
  if (!used.length) {
    return `<div class="track"></div><p class="hsub">${kind === 'expense' ? 'No expenses this month yet.' : 'No income this month yet.'}</p>`;
  }
  return `
    <div aria-hidden="true" class="track">${used.map((row) => `<span class="cat-part" data-part="${escapeHtml(row.name)}" style="width:${row.month.share.toFixed(2)}%;--cat:${row.color};"></span>`).join('')}</div>
    <div class="cat-keys">${used.slice(0, KEYS).map((row) => `
      <button class="cat-key" data-part="${escapeHtml(row.name)}" style="--cat:${row.color};" type="button"><span class="cat-key__name" data-saved>${escapeHtml(row.name)}</span> <b dir="ltr">${percent(row.month.share)}</b></button>`).join('')}
    </div>`;
}

function tileHtml(row, now) {
  const last = dayText(row.all.last, now);
  return `
    <div class="cat-item${row.month ? '' : ' cat-item--idle'}" data-id="${escapeHtml(row.name)}" data-name="${escapeHtml(row.name)}"${row.color ? ` style="--cat:${row.color};"` : ''}>
      <div class="cat-item__top">
        <span aria-hidden="true" class="cat-item__icon">${categoryPicture(row.name)}</span>
        <div class="cat-item__words">
          <span class="cat-item-name" data-saved>${escapeHtml(row.name)}</span>
          ${row.month ? `<span class="cat-item__amounts">${amountsHtml(row.month)}</span>` : ''}
          <span class="cat-item__sub">${row.all.count
            ? `<span>${counted(row.all.count, 'entry', 'entries')}</span>${last ? ` <span>Last on ${last}</span>` : ''}`
            : '<span>Not used yet</span>'}</span>
        </div>
        ${row.month ? `<span class="cat-item__share" dir="ltr">${percent(row.month.share)}</span>` : ''}
        <button aria-expanded="false" aria-label="Details" class="btn icon quiet cat-toggle" title="Details" type="button">${icon('down')}</button>
      </div>
      ${row.month ? `<div class="track"><span class="fill" style="width:${row.month.share.toFixed(1)}%;"></span></div>` : ''}
    </div>`;
}

const SECTIONS = [
  ['Used this month', '', (row) => row.listed && row.month],
  ['Not used this month', '', (row) => row.listed && !row.month],
  ['Not in your list', 'Entries still have these names. Salary and transfer fees are recorded without a category of yours.', (row) => !row.listed],
];

export function listHtml(rows, now) {
  return SECTIONS.map(([title, text, belongs]) => {
    const own = rows.filter(belongs);
    if (!own.length) return '';
    return `
      <section class="cat-section">
        <div class="cat-section__head"><h2>${title}</h2><span class="cat-section__count">${own.length}</span></div>
        ${text ? `<p class="hint">${text}</p>` : ''}
        <div class="cat-grid cascade">${own.map((row) => tileHtml(row, now)).join('')}</div>
      </section>`;
  }).join('');
}

/* Opens below a tile: everything recorded in the category, where else it is used, and what can be done. */
export function detailsHtml(row) {
  const elsewhere = [
    row.budgets && counted(row.budgets, 'budget', 'budgets'),
    row.bills && counted(row.bills, 'bill', 'bills'),
    row.rules && counted(row.rules, 'recurring payment', 'recurring payments'),
  ].filter(Boolean);
  const facts = [
    row.all.count && ['In all', amountsHtml(row.all)],
    elsewhere.length && ['Also used by', elsewhere.map((words) => `<span>${words}</span>`).join(' ')],
  ].filter(Boolean);
  const change = `
        <button class="btn quiet small cat-edit" type="button">${icon('edit')}Rename</button>
        <button class="btn danger-quiet small cat-del" type="button">Delete</button>`;
  const addBack = '<button class="btn quiet small cat-back" type="button">Add to my list</button>';
  return `
    <div class="cat-item__more">
      ${facts.length ? `<dl>${facts.map(([name, value]) => `<div class="fact"><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
      ${row.listed && row.all.count ? '<p class="hint">Deleting it keeps its entries. You only stop seeing it when you choose a category.</p>' : ''}
      <div class="cat-actions">
        ${row.all.count ? '<button class="btn quiet small cat-see" type="button">See entries</button>' : ''}
        ${row.listed ? change : row.automatic ? '' : addBack}
      </div>
    </div>`;
}

export const renameHtml = (name) => `
    <div class="cat-item__more cat-item__rename">
      <label class="field"><span>Category name</span>
        <input autocomplete="off" class="cat-edit-input" type="text" value="${escapeHtml(name)}"></label>
      <p class="hint">Its entries, budget, bills and recurring payments get the new name too.</p>
      <div class="cat-actions">
        <button class="btn small quiet cat-cancel" type="button">Cancel</button>
        <button class="btn small primary cat-save" type="button">Save</button>
      </div>
    </div>`;
