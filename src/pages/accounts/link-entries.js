// The card on Accounts that links entries without an account, all at once.
import { askConfirm } from '../../components/confirm.js';
import { toast } from '../../components/toast.js';
import { onlyAccountId, planLinks, unlinkedSides, withLinks } from '../../domain/link-entries.js';
import { totalBalance } from '../../domain/balances.js';
import { onPress, storedList } from '../../services/add-record.js';
import { saveEntries } from '../../services/records.js';
import { ENTRIES_KEY, state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, fmtByCurrency, fmtLBP, fmtUSD } from '../../utils/format.js';
import { addWaitingPayments } from '../recurring/recurring-form.js';
import { renderAccountList } from './accounts.js';

const CURRENCIES = ['USD', 'LBP'];
const chosen = {}; // currency -> account id picked here, or '' for "leave as they are"
let lastLinks = null; // what Undo takes back, until the page is reloaded

const targets = () => Object.fromEntries(CURRENCIES.map(c => {
  const picked = chosen[c] ?? onlyAccountId(c);
  return [c, state.accounts.some(a => a.id === picked && a.currency === c) ? picked : ''];
}));
const countEntries = (sides) => new Set(sides.map(s => s.id)).size;

export function renderLinkCard(){
  const sides = unlinkedSides();
  $('link-undo-row').hidden = !lastLinks;
  $('link-form').hidden = !sides.length;
  $('link-card').hidden = !state.accounts.length || (!sides.length && !lastLinks);
  if($('link-card').hidden) return;

  const to = targets();
  CURRENCIES.forEach(c => {
    const count = countEntries(sides.filter(s => s.currency === c));
    const list = state.accounts.filter(a => a.currency === c);
    $('link-row-' + c).hidden = !count;
    $('link-count-' + c).textContent = `${count.toLocaleString('en-US')} without an account`;
    $('link-to-' + c).innerHTML = '<option value="">Leave as they are</option>' +
      list.map(a => `<option value="${escapeHtml(a.id)}" data-saved>${escapeHtml(a.name)} (${escapeHtml(a.currency)})</option>`).join('');
    $('link-to-' + c).value = to[c];
  });
  const deleted = countEntries(sides.filter(s => s.deleted));
  $('link-deleted-row').hidden = !deleted;
  $('link-deleted-count').textContent = `(${deleted.toLocaleString('en-US')})`;

  const plan = planLinks(to, $('link-deleted').checked);
  $('link-preview').innerHTML = plan.accounts.map(({ account, now, after }) => `
    <div class="link-preview-row" data-id="${escapeHtml(account.id)}">
      <span class="acct-name" data-saved>${escapeHtml(account.name)}</span>
      <span class="link-figure"><span class="lbl">Now</span> <b class="link-now">${fmtByCurrency(now, account.currency)}</b></span>
      <span class="link-figure"><span class="lbl">After</span> <b class="link-after">${fmtByCurrency(after, account.currency)}</b></span>
    </div>`).join('');
  const total = totalBalance(state.entries);
  plan.links.forEach(l => { total[l.currency === 'LBP' ? 'lbp' : 'usd'] += l.change; });
  $('link-total').textContent = `${fmtUSD(total.usd)} · ${fmtLBP(total.lbp)}`;
  $('link-apply').disabled = !plan.links.length;
}

async function showChange(){
  await addWaitingPayments(); // the accounts hold another amount now
  renderAccountList(); // draws this card too
}

// Saves the changed entries, or puts back what is stored if that fails.
async function saveLinks(links, message){
  const before = new Map(state.entries.map(e => [e.id, e]));
  const changed = new Set(links.map(l => l.id));
  state.entries = withLinks(state.entries, links);
  const ok = await saveEntries(message);
  if(!ok){
    // Some may have been stored even so, when only another entry clashed
    // with a change from a second device.
    const stored = new Map(storedList(ENTRIES_KEY, v => v).map(e => [e.id, e]));
    state.entries = state.entries.map(e => changed.has(e.id) ? structuredClone(stored.get(e.id) || before.get(e.id)) : e);
  }
  return ok;
}

export function setupLinkEntries(){
  CURRENCIES.forEach(c => $('link-to-' + c).addEventListener('change', (ev)=>{ chosen[c] = ev.target.value; renderLinkCard(); }));
  $('link-deleted').addEventListener('change', renderLinkCard);
  $('link-backup').addEventListener('click', ()=> $('btn-export-full-backup').click());

  onPress('link-apply', async ()=>{
    const { links } = planLinks(targets(), $('link-deleted').checked);
    if(!links.length) return;
    const count = countEntries(links);
    const yes = await askConfirm('Link entries to accounts?',
      `This links ${count.toLocaleString('en-US')} entries. Their dates, amounts and notes stay the same.`, 'Link entries');
    if(!yes) return;
    // Only what was previewed, even if more arrived from another device meanwhile.
    const still = new Set(unlinkedSides().map(s => s.id + ' ' + s.field));
    const now = links.filter(l => still.has(l.id + ' ' + l.field));
    const previous = new Map(state.entries.map(e => [e.id, e]));
    const undo = now.map(l => ({ id: l.id, field: l.field, linkedTo: l.accountId, accountId: previous.get(l.id)[l.field] || null }));
    if(await saveLinks(now, 'Entries linked')) lastLinks = undo;
    await showChange();
  });

  onPress('link-undo', async ()=>{
    // An entry moved to another account since then keeps its new account.
    const entries = new Map(state.entries.map(e => [e.id, e]));
    const links = lastLinks.filter(l => entries.has(l.id) && entries.get(l.id)[l.field] === l.linkedTo);
    if(!links.length){ lastLinks = null; toast('Nothing left to undo'); }
    else if(await saveLinks(links, 'Links removed')) lastLinks = null;
    await showChange();
  });
}
