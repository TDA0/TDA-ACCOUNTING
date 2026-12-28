// How an account looks on the Admin page: its picture, its labels and its row in the list.
import { icon } from '../../icons/icons.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { admAgo, admDate } from './dates.js';
import { photoHtml } from './user-photos.js';

export const isUnconfirmed = (u) => u.email_confirmed_at === false || (u.email_confirmed_at === null && 'email_confirmed_at' in u);
export const countEntries = (u) => Number(u.entryCount) || 0;
export const entriesWords = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'entry' : 'entries'}`;

/* The profile photo, over the first letter on a colour that always stays the same for an account. */
export function avatarHtml(u, online = false){
  const hue = [...String(u.id)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7) % 8 + 1;
  return `<span class="au-avatar${u.banned ? ' is-banned' : ''}" data-user="${escapeHtml(u.id)}" style="--tint:var(--cat-${hue})" translate="no">${photoHtml(u.id)}${escapeHtml((u.email || '?').charAt(0).toUpperCase())}${online ? '<i class="adm-on" title="Online now"></i>' : ''}</span>`;
}

export function badgesHtml(u){
  const badge = (kind, word) => `<span class="sync-badge ${kind}">${word}</span>`;
  const standing = u.banned ? badge('banned', 'Banned') : isUnconfirmed(u) ? badge('pending', 'Unconfirmed') : badge('cloud', 'Active');
  return (u.isAdmin ? badge('admin', 'Admin') + ' ' : '') + standing;
}

/* `most` is the largest number of entries of any account: the bar is measured against it. */
export function userRowHtml(u, { self, online, selected, most }){
  const name = escapeHtml(u.email || '(no email)');
  const action = (cls, iconName, words) => `<button type="button" role="menuitem" tabindex="-1" class="${cls}">${icon(iconName)}<span>${words}</span></button>`;
  const others = self ? '' : action('admin-login-as-btn', 'profile', 'Log in as user');
  const last = self ? '' : action('admin-signout-btn', 'signout', 'Sign out everywhere')
    + (u.banned ? action('admin-unban-btn', 'check', 'Unban user') : action('admin-ban-btn danger', 'ban', 'Ban user…'));
  return `
    <div class="admin-user-row${selected ? ' is-sel' : ''}" data-id="${escapeHtml(u.id)}" data-glide="${escapeHtml(u.id)}">
      <label class="au-pick">
        <input type="checkbox" class="adm-chk" aria-label="Select ${escapeHtml(u.email || 'user')}"${selected ? ' checked' : ''}>
        ${avatarHtml(u, online)}
        <span class="au-check">${icon('check')}</span>
      </label>
      <div class="au-main">
        <button class="au-email admin-view-btn" type="button" aria-haspopup="dialog" translate="no">${name}</button>
        <div class="au-badges">${self ? '<span class="adm-you">You</span> ' : ''}${badgesHtml(u)}</div>
        <div class="au-meta"><span>Joined ${admDate(u.created_at)}</span><span>Active ${admAgo(u.last_sign_in_at)}</span></div>
        ${u.banned && u.ban_reason ? `<div class="au-ban-reason"><span translate="no">“${escapeHtml(u.ban_reason)}”</span>${u.ban_until ? ' · until ' + admDate(u.ban_until) : ' · forever'}</div>` : ''}
      </div>
      <div class="au-entries">
        <span>${entriesWords(countEntries(u))}</span>
        <i aria-hidden="true" style="--share:${(countEntries(u) / Math.max(1, most)).toFixed(3)}"></i>
      </div>
      <div class="adm-menu-wrap">
        <button class="btn icon adm-menu-btn" type="button" aria-label="More actions" aria-haspopup="menu" aria-expanded="false">${icon('more')}</button>
        <div class="adm-menu" role="menu" hidden>${others}${action('admin-reset-btn', 'message', 'Send reset link')}${last}</div>
      </div>
      <span class="au-open" aria-hidden="true">${icon('next')}</span>
    </div>`;
}
