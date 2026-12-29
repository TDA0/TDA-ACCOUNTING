import { state } from '../state.js';
import { APP_VERSION, isSupabaseConfigured } from '../config.js';
import { $, fmtLBP, fmtUSD } from '../utils/format.js';
import { scrollStyle } from '../components/motion.js';
import { totalBalance } from '../domain/balances.js';

// ---------- footer live stats strip ----------
export function renderFooterStats(){
  if(!$('footer-stats-strip')) return;
  const bal = totalBalance(state.entries);
  $('footer-stat-entries').textContent = state.entries.length.toLocaleString('en-US');
  $('footer-stat-net-usd').textContent = fmtUSD(bal.usd);
  $('footer-stat-net-lbp').textContent = fmtLBP(bal.lbp);
  $('footer-stat-accounts').textContent = state.accounts.length.toLocaleString('en-US');
  $('footer-stat-rate').textContent = '1$ = ' + Math.round(state.currentExchangeRate).toLocaleString('en-US');
  const badge = $('footer-sync-badge');
  const label = $('footer-sync-label');
  if(badge && label){
    const cloudActive = isSupabaseConfigured && !!state.currentUser;
    badge.classList.toggle('live', cloudActive);
    label.textContent = cloudActive ? 'Synced to cloud' : 'This device only';
  }
}

export function setupFooter(){
  $('footer-year').textContent = new Date().getFullYear();
  $('footer-version').textContent = APP_VERSION;
  $('btn-footer-top').addEventListener('click', ()=>{
    window.scrollTo({ top: 0, behavior: scrollStyle() });
    // The keyboard goes up with the page.
    $('main').focus({ preventScroll: true });
  });
}
