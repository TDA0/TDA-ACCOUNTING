// One recurring transaction in the list: its row, and what opens below it.
import { datesToCome, dayName, daysAway, daysBetween, recurringEnded } from '../../domain/recurring-dates.js';
import { icon } from '../../icons/icons.js';
import { recurringAccountId, recurringWaitsFor } from '../../services/run-recurring.js';
import { FREQ_LABEL, state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { CURRENCIES, fmtByCurrency } from '../../utils/format.js';

const DAYS_IN = { daily: 1, weekly: 7, monthly: 30.4, yearly: 365 };
const SOON = 7; // days
const NEXT_DATES = 4;

export const wayOf = (rule) => (rule.type === 'expense' ? 'out' : 'in');
/* What the person typed, or the category, which may be one of the names the site starts with. */
export const nameHtml = (rule) => (rule.name ? `<span translate="no">${escapeHtml(rule.name)}</span>` : `<span data-saved>${escapeHtml(rule.category)}</span>`);
const accountOf = (rule) => state.accounts.find((account) => account.id === recurringAccountId(rule));

/* Which part of the list a rule stands in. */
export function groupOf(rule, today) {
  if (recurringEnded(rule)) return 'finished';
  if (!rule.active) return 'paused';
  if (recurringWaitsFor(rule)) return 'waiting';
  return daysBetween(today, rule.nextDate) <= SOON ? 'soon' : 'later';
}

/* How much of the time between two payments has passed, as an angle. */
function passed(rule, group, today) {
  if (group === 'waiting') return 360;
  if (group !== 'soon' && group !== 'later') return 0;
  const share = 1 - daysBetween(today, rule.nextDate) / (DAYS_IN[rule.frequency] ?? 30.4);
  return Math.round(Math.min(1, Math.max(0, share)) * 360) || 0;
}

export function ruleHtml(rule, today, open) {
  const group = groupOf(rule, today), way = wayOf(rule), account = accountOf(rule);
  const running = group === 'soon' || group === 'later';
  const when = running ? daysAway(today, rule.nextDate) : { waiting: 'Waiting', paused: 'Paused', finished: 'Finished' }[group];
  const mismatch = !account ? 'Waiting for an account. Edit to choose one, then what is due is added.'
    : group === 'waiting' ? 'Waiting until there is enough money in the account.' : '';
  return `<li class="rec-item rec-item--${group}${open ? ' is-open' : ''}" data-id="${escapeHtml(rule.id)}" data-glide="${escapeHtml(rule.id)}">
    <button aria-expanded="${open}" class="rec-open" type="button">
      <span class="ring rec-ring rec-ring--${way}" style="--to:${passed(rule, group, today)}deg">${icon(way)}</span>
      <span class="rec-item__body">
        <span class="rec-item__line">
          <span class="rec-item__name">${nameHtml(rule)}</span>
          <span class="rec-item__amount ${way}">${way === 'in' ? '+' : '-'}${fmtByCurrency(rule.amount, rule.currency)}</span>
        </span>
        <span class="rec-item__line rec-item__line--small">
          <span class="rec-item__meta">${[
    running || group === 'waiting' ? `<span>${escapeHtml(dayName(rule.nextDate, { today, weekday: false }))}</span>` : '',
    `<span>${FREQ_LABEL[rule.frequency] || escapeHtml(rule.frequency)}</span>`,
    account ? `<span class="rec-item__account" data-saved>${escapeHtml(account.name)}</span>` : '',
  ].join('')}</span>
          <span class="rec-item__when">${when}</span>
        </span>
        ${mismatch ? `<span class="rec-mismatch">${icon('warning')}<span>${mismatch}</span></span>` : ''}
      </span>
      <span aria-hidden="true" class="rec-item__chevron"></span>
    </button>
    ${open ? detailsHtml(rule, today) : ''}
  </li>`;
}

/* What the rule has added until now, in the currency each entry has. */
function addedHtml(rule) {
  const made = state.entries.filter((entry) => entry.recurringId === rule.id);
  if (!made.length) return '<span>Nothing yet</span>';
  const sums = CURRENCIES.map((currency) => [made.filter((e) => e.currency === currency).reduce((sum, e) => sum + (Number(e.amount) || 0), 0), currency])
    .filter(([sum]) => sum).map(([sum, currency]) => `<span>${fmtByCurrency(sum, currency)}</span>`).join('');
  return `${sums}<small>${made.length === 1 ? '1 entry' : `${made.length} entries`}</small>`;
}

export function detailsHtml(rule, today) {
  const dates = rule.active ? datesToCome(rule, '9999-12-31', NEXT_DATES) : [];
  return `<div class="rec-details"><div class="rec-details__in">
    ${dates.length ? `<div class="rec-dates-row"><h4>Coming dates</h4><ul class="rec-chips">${dates.map((date) => `<li>${escapeHtml(dayName(date, { today }))}</li>`).join('')}</ul></div>` : ''}
    <dl class="rec-facts">
      <div><dt>Category</dt><dd data-saved>${escapeHtml(rule.category)}</dd></div>
      <div><dt>Account</dt><dd>${accountOf(rule) ? `<span data-saved>${escapeHtml(accountOf(rule).name)}</span>` : '<span>Not chosen</span>'}</dd></div>
      <div><dt>Started</dt><dd>${escapeHtml(dayName(rule.startDate, { year: true }))}</dd></div>
      <div><dt>Ends</dt><dd>${rule.endDate ? escapeHtml(dayName(rule.endDate, { year: true })) : 'No end date'}</dd></div>
      <div><dt>Added so far</dt><dd>${addedHtml(rule)}</dd></div>
    </dl>
    <div class="rec-item-actions">
      <button class="btn quiet small rec-toggle-active" type="button">${icon(rule.active ? 'pause' : 'play')}${rule.active ? 'Pause' : 'Resume'}</button>
      <button class="btn quiet small rec-edit" type="button">${icon('edit')}Edit</button>
      <button class="btn danger-quiet small rec-del" type="button">${icon('delete')}<span>Delete</span></button>
    </div>
  </div></div>`;
}
