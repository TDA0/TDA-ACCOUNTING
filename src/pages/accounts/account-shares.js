// The green card at the top of Accounts: the total, and how each currency is spread over the accounts.
import { showFigure } from '../../components/counting.js';
import { drawCharts } from '../../components/motion.js';
import { sharesOf } from '../../domain/account-activity.js';
import { totalBalance } from '../../domain/balances.js';
import { state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, CURRENCIES, fmtLBP, fmtUSD } from '../../utils/format.js';

const percent = (share) => (share < 0.01 ? '<1%' : share > 0.99 && share < 1 ? '>99%' : `${Math.round(share * 100)}%`);

function sharesHtml(currency, parts) {
  const name = ({ account }) => (account ? `<span data-saved>${escapeHtml(account.name)}</span>` : '<span>Other accounts</span>');
  return `
    <p class="acct-share__currency">${currency}</p>
    <div class="track acct-share__bar" aria-hidden="true">${parts.map((p, i) =>
      `<i data-part="${p.account ? i + 1 : 'rest'}" style="width:${(p.share * 100).toFixed(2)}%"></i>`).join('')}</div>
    <ul class="acct-share__names">${parts.map((p, i) =>
      `<li data-part="${p.account ? i + 1 : 'rest'}">${name(p)} <b>${escapeHtml(percent(p.share))}</b></li>`).join('')}</ul>`;
}

const drawn = {}; // currency -> what its bar shows, so it only moves when it changed
export function renderShares() {
  const total = totalBalance(state.entries);
  showFigure($('acct-total-usd'), fmtUSD(total.usd));
  showFigure($('acct-total-lbp'), fmtLBP(total.lbp));
  $('acct-total-usd').classList.toggle('is-below', total.usd <= -0.005);
  const count = state.accounts.length;
  $('acct-count').textContent = `${count} ${count === 1 ? 'account' : 'accounts'}`;

  let below = 0, any = false;
  for (const currency of CURRENCIES) {
    const shares = sharesOf(currency);
    const box = $('acct-shares-' + currency);
    const html = shares.parts.length ? sharesHtml(currency, shares.parts) : '';
    below += shares.below;
    any ||= Boolean(html);
    box.hidden = !html;
    if (drawn[currency] === html) continue;
    drawn[currency] = html;
    box.innerHTML = html;
    drawCharts(box);
  }
  $('acct-shares-note').hidden = !below;
  $('acct-shares-USD').parentElement.hidden = !any;
}
