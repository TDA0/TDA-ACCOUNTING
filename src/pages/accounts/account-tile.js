// One account on the Accounts page: its balance with a line of the last 30 days. Pressing it
// opens what went through it this month, its latest entries and what can be done with it.
import { entryRowHtml } from '../../components/entry-row.js';
import { drawCharts, reshape, unfold } from '../../components/motion.js';
import { accountEntries, monthOfAccount } from '../../domain/account-activity.js';
import { icon } from '../../icons/icons.js';
import { accountTypeIcon, accountTypeLabel, state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { fmtByCurrency, isoLocal } from '../../utils/format.js';
import { openEntriesOf } from '../entries/entries.js';
import { quickAddOpen } from '../entry/quick-add.js';
import { accountFormHtml, wireAccountForm } from './account-form.js';
import { deleteAccount } from './accounts.js';

const LATEST = 4;
const signed = (amount, currency) => (amount > 0 ? '+' : '') + fmtByCurrency(amount, currency);

function detailsHtml(account) {
  const now = new Date();
  const moves = accountEntries(account.id);
  const month = monthOfAccount(moves, isoLocal(now).slice(0, 7));
  const larger = Math.max(month.in, month.out) || 1;
  const nameOf = (id) => state.accounts.find((a) => a.id === id)?.name;
  const what = ({ entry, change }) => {
    if (entry.type !== 'transfer') return undefined;
    const other = nameOf(change < 0 ? entry.toAccountId : entry.accountId);
    return other ? `<span>${change < 0 ? 'To' : 'From'}</span> <span data-saved>${escapeHtml(other)}</span>` : undefined;
  };
  const fact = (name, kind) => `
    <div>
      <dt>${name}</dt>
      <dd>${fmtByCurrency(month[kind], account.currency)}</dd>
      <dd aria-hidden="true" class="track"><div class="fill" data-kind="${kind}" style="width:${(month[kind] / larger * 100).toFixed(1)}%"></div></dd>
    </div>`;
  return `
    <dl class="acct-month">${fact('Money in this month', 'in')}${fact('Money out this month', 'out')}</dl>
    <div class="acct-latest">
      <div class="acct-latest__head">
        <h3>Latest entries</h3>
        ${moves.length > LATEST ? `<button class="link-btn acct-all" type="button">Show all (${moves.length.toLocaleString('en-US')})</button>` : ''}
      </div>
      ${moves.length ? `<div class="cascade">${moves.slice(0, LATEST).map((move) => entryRowHtml(move.entry, {
        kind: move.change < 0 ? 'out' : 'in', amount: signed(move.change, account.currency), what: what(move), now,
      })).join('')}</div>` : '<p class="acct-none">Nothing has gone through this account yet.</p>'}
    </div>
    <p class="acct-start"><span>Starting balance</span> <b>${fmtByCurrency(account.startingBalance, account.currency)}</b></p>
    <div class="acct-actions">
      <button class="btn small primary acct-new" type="button">${icon('add')}Add entry</button>
      <button class="btn small quiet acct-move" type="button">${icon('move')}Transfer</button>
      <button class="btn small quiet acct-edit" type="button">${icon('edit')}Edit</button>
      <button class="btn small danger-quiet acct-del" type="button">Delete</button>
    </div>`;
}

/* The first press asks, the second one within a moment deletes. */
function pressDelete(button, account, tile) {
  if (button.dataset.confirm === '1') { deleteAccount(account.id, tile.el); return; }
  button.dataset.confirm = '1';
  button.textContent = 'Confirm?';
  button.classList.add('confirming');
  setTimeout(() => {
    button.dataset.confirm = '0';
    button.textContent = 'Delete';
    button.classList.remove('confirming');
  }, 2500);
}

export function createTile(id) {
  const el = document.createElement('article');
  el.className = 'acct-item';
  el.dataset.id = id;
  el.innerHTML = `
    <button aria-controls="acct-more-${escapeHtml(id)}" aria-expanded="false" class="acct-toggle" type="button">
      <span class="acct-icon"></span>
      <span class="acct-info"><span class="acct-name" data-saved></span><span class="acct-meta"></span></span>
      <span class="acct-arrow">${icon('next')}</span>
      <span class="acct-figures"><span class="acct-balance"></span><span class="acct-change"></span></span>
      <span aria-hidden="true" class="acct-line-box"><span class="account-line">
        <svg preserveAspectRatio="none" viewBox="0 0 100 100"><path class="account-line__area"/><path class="account-line__stroke"/></svg><i></i>
      </span></span>
    </button>
    <div class="acct-more folds" hidden id="acct-more-${escapeHtml(id)}"></div>`;
  const find = (selector) => el.querySelector(selector);
  const [toggle, more] = [find('.acct-toggle'), find('.acct-more')];
  const tile = { el, account: null, editing: false, details: '', line: '' };

  function drawDetails() {
    const html = detailsHtml(tile.account);
    if (html === tile.details) return; // nothing changed: a press or the focus on a button is kept
    tile.details = html;
    more.innerHTML = html;
  }
  function endEdit() {
    tile.editing = false;
    tile.details = '';
    drawDetails();
  }
  tile.close = () => {
    tile.editing = false;
    toggle.setAttribute('aria-expanded', 'false');
    more.hidden = true;
  };
  tile.open = () => {
    tile.details = '';
    drawDetails();
    toggle.setAttribute('aria-expanded', 'true');
    more.hidden = false;
    unfold(more, '0px');
    drawCharts(more);
  };
  /* Shows the account as it is now. balances holds what it held on each of the last days. */
  tile.update = (account, balances) => {
    tile.account = account;
    const balance = balances.at(-1), change = balance - balances[0];
    find('.acct-icon').innerHTML = accountTypeIcon(account.type);
    find('.acct-name').textContent = account.name;
    find('.acct-meta').textContent = accountTypeLabel(account.type);
    find('.acct-balance').textContent = fmtByCurrency(balance, account.currency);
    find('.acct-balance').classList.toggle('negative', balance <= -0.005);
    const still = Math.abs(change) < 0.005;
    find('.acct-change').textContent = still ? 'No change in 30 days' : `${signed(change, account.currency)} in 30 days`;
    find('.acct-change').dataset.kind = still ? '' : change < 0 ? 'out' : 'in';
    drawLine(balances);
    if (!more.hidden && !tile.editing) drawDetails();
  };
  function drawLine(balances) {
    const low = Math.min(...balances), high = Math.max(...balances);
    // A balance that never moved is a level line through the middle.
    const points = balances.map((b) => (high - low < 0.005 ? 50 : +((high - b) / (high - low) * 100).toFixed(2)));
    const line = points.map((y, i) => `${i ? 'L' : 'M'}${+(i / (points.length - 1) * 100).toFixed(2)} ${y}`).join('');
    if (line === tile.line) return;
    tile.line = line;
    find('.account-line__stroke').setAttribute('d', line);
    find('.account-line__area').setAttribute('d', `${line}V120H0Z`);
    find('.account-line').classList.toggle('is-level', high - low < 0.005);
    find('.account-line').style.setProperty('--y', points.at(-1) / 100);
    drawCharts(find('.acct-line-box'));
  }

  toggle.addEventListener('click', () => (more.hidden ? tile.open() : tile.close()));
  more.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.matches('.acct-new')) quickAddOpen('expense', tile.account);
    if (button.matches('.acct-move')) quickAddOpen('transfer', tile.account);
    if (button.matches('.acct-all')) openEntriesOf(id);
    if (button.matches('.acct-del')) pressDelete(button, tile.account, tile);
    if (button.matches('.acct-edit')) {
      tile.editing = true;
      reshape(more, () => { more.innerHTML = accountFormHtml(tile.account); });
      wireAccountForm(more, tile.account, tile.close);
      find('.acct-edit-name').focus({ preventScroll: true });
    }
    if (button.matches('.acct-cancel')) {
      reshape(more, endEdit);
      find('.acct-edit').focus({ preventScroll: true });
    }
  });
  return tile;
}
