// The green card with the figures of all accounts, and the chart of new accounts.
import { isSupabaseConfigured } from '../../config.js';
import { showFigure } from '../../components/counting.js';
import { getOnlineUserIds } from '../../services/presence.js';
import { monthGroup, renderBarChart } from '../../components/bar-chart.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';
import { loadPhotos } from './user-photos.js';
import { avatarHtml, countEntries, entriesWords, isUnconfirmed } from './user-row.js';

const FACES = 6; // how many people who are online are shown
const number = (n) => n.toLocaleString('en-US');

export function renderAdminSummary(list){
  const total = list.length;
  const banned = list.filter(u => u.banned).length;
  const unconfirmed = list.filter(u => !u.banned && isUnconfirmed(u)).length;
  const entries = list.reduce((n, u) => n + countEntries(u), 0);
  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
  const monthAgo = new Date(); monthAgo.setMonth(monthAgo.getMonth() - 1);
  const since = (day) => list.filter(u => u.created_at && new Date(u.created_at) >= day).length;

  $('admin-summary').hidden = false;
  $('admin-summary').classList.remove('is-loading');
  showFigure($('admin-total'), number(total));
  // Every account is in one of the three, so the parts add up to the total.
  const mix = [['confirmed', 'Confirmed', total - banned - unconfirmed], ['unconfirmed', 'Unconfirmed', unconfirmed], ['banned', 'Banned', banned]];
  mix.forEach(([kind, , n]) => $('admin-mix').querySelector(`[data-kind="${kind}"]`).style.setProperty('--n', n));
  $('admin-mix-names').innerHTML = mix.map(([kind, name, n]) => `<li data-kind="${kind}"><span>${name}</span> <b>${number(n)}</b></li>`).join('');

  showFigure($('admin-new-month'), number(since(monthAgo)));
  $('admin-new-week').textContent = `${number(since(weekAgo))} this week`;
  showFigure($('admin-active'), number(total - banned));
  $('admin-active-share').style.width = `${total ? (total - banned) / total * 100 : 0}%`;
  showFigure($('admin-entries'), number(entries));
  $('admin-entries-each').textContent = `${number(total ? Math.round(entries / total) : 0)} per account`;
  const top = list.reduce((best, u) => (countEntries(u) > (best ? countEntries(best) : 0) ? u : best), null);
  $('admin-top').textContent = top ? top.email || top.id : '—';
  $('admin-top-entries').textContent = top ? entriesWords(countEntries(top)) : '';
  renderWhoIsOnline(list);
}

/* Drawn again each time someone comes or goes. */
export function renderWhoIsOnline(list){
  const ids = new Set(getOnlineUserIds());
  const online = list.filter(u => ids.has(u.id));
  const people = $('admin-online-people');
  loadPhotos(online.slice(0, FACES).map(u => u.id));
  showFigure($('admin-online'), number(online.length));
  $('admin-summary').classList.toggle('has-online', online.length > 0);
  const key = online.map(u => u.id).join();
  if(isSupabaseConfigured && people.dataset.shown === key) return; // nobody moves when nothing changed
  people.dataset.shown = key;
  people.innerHTML = !isSupabaseConfigured ? '<p>needs cloud sync</p>' : online.length
    ? online.slice(0, FACES).map(u => `<button type="button" class="adm-face" data-id="${escapeHtml(u.id)}" title="${escapeHtml(u.email || u.id)}" aria-label="${escapeHtml(u.email || u.id)}" translate="no">${avatarHtml(u)}</button>`).join('')
      + (online.length > FACES ? `<span class="adm-face-more">+${online.length - FACES}</span>` : '')
    : '<p>Nobody at the moment</p>';
}

export function renderSignupsChart(el, list){
  const now = new Date();
  const groups = Array.from({ length: 6 }, (_, i) => {
    const month = new Date(now.getFullYear(), now.getMonth()-5+i, 1);
    const count = list.filter(u=>{
      if(!u.created_at) return false;
      const c = new Date(u.created_at);
      return c.getFullYear() === month.getFullYear() && c.getMonth() === month.getMonth();
    }).length;
    return { ...monthGroup(month), values: [count] };
  });
  renderBarChart(el, { groups, series: [{ kind: 'inc', name: 'New accounts' }], empty: 'No new accounts in these months.' });
}
