import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';
import { saveExchangeRateSetting } from '../../domain/exchange-rate.js';
import { renderConverter } from './converter.js';
import { rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { renderFooterStats } from '../../layout/footer.js';

// ---------- default exchange rate card (Overview) ----------
// Distinct from the converter above: this changes currentExchangeRate
// itself — the rate pre-filled on every new entry/transfer form — not
// just this card's own math. Manual save and live-fetch both go through
// here so there's one obvious place to see and change it.
export function renderDefaultRateCard(){
  if(!$('default-rate-current')) return;
  $('default-rate-current').textContent = 'Current default: 1 USD = ' + Math.round(state.currentExchangeRate).toLocaleString('en-US') + ' LBP';
}
export function initDefaultRateCard(){
  if(!$('default-rate-save')) return;
  renderDefaultRateCard();
  $('default-rate-save').addEventListener('click', async ()=>{
    const n = rawAmountNumber($('default-rate-input').value);
    const statusEl = $('default-rate-status');
    if(!n || n <= 0){ toast('Enter a valid rate', true); return; }
    state.currentExchangeRate = n;
    await saveExchangeRateSetting();
    renderDefaultRateCard();
    renderConverter();
    renderFooterStats();
    $('default-rate-input').value = '';
    statusEl.style.color = 'var(--green-ok)';
    statusEl.textContent = '✅ Default rate updated.';
    toast('Default exchange rate updated');
  });
  $('default-rate-live').addEventListener('click', async ()=>{
    const btn = $('default-rate-live');
    const statusEl = $('default-rate-status');
    btn.disabled = true;
    statusEl.style.color = 'var(--muted)';
    statusEl.textContent = 'Fetching live rate…';
    try{
      const data = await fetchJsonRobust('https://open.er-api.com/v6/latest/USD');
      if(data.result && data.result !== 'success') throw new Error('The exchange-rate API reported an error');
      const rate = data && data.rates && Number(data.rates.LBP);
      if(!rate || rate <= 0) throw new Error('Rate unavailable for LBP');
      state.currentExchangeRate = rate;
      await saveExchangeRateSetting();
      renderDefaultRateCard();
      renderConverter();
      renderFooterStats();
      const stamp = data.time_last_update_utc ? ' (' + data.time_last_update_utc + ')' : '';
      statusEl.style.color = 'var(--green-ok)';
      statusEl.textContent = `✅ Set default to 1 USD = ${Math.round(rate).toLocaleString('en-US')} LBP${stamp}`;
      toast('Default exchange rate updated');
    }catch(e){
      statusEl.style.color = 'var(--brick)';
      statusEl.textContent = '⚠️ ' + ((e && e.message) || 'Could not fetch a live rate') + ' — check your connection, or enter one manually.';
    }finally{
      btn.disabled = false;
    }
  });
}
