import { waitOn } from '../../components/loading.js';
import { state } from '../../state.js';
import { $, fmtUSD } from '../../utils/format.js';
import { showFigure } from '../../components/counting.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';
import { saveExchangeRateSetting } from '../../domain/exchange-rate.js';
import { renderConverter } from './converter.js';
import { formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { isRate } from '../../utils/input-limits.js';
import { toast } from '../../components/toast.js';
import { renderFooterStats } from '../../layout/footer.js';

// ---------- default exchange rate band (Settings) ----------
// Distinct from the converter above: this changes currentExchangeRate
// itself — the rate pre-filled on every new entry/transfer form — not
// just this card's own math. Manual save and live-fetch both go through
// here so there's one obvious place to see and change it.
export function renderDefaultRateCard(){
  if(!$('default-rate-current')) return;
  const rate = state.currentExchangeRate;
  const pounds = (usd) => Math.round(rate * usd).toLocaleString('en-US') + ' LBP';
  showFigure($('default-rate-current'), pounds(1));
  showFigure($('set-rate-10'), pounds(10));
  showFigure($('set-rate-100'), pounds(100));
  showFigure($('set-rate-million'), fmtUSD(1000000 / rate));
}
// Changes the default rate and shows it everywhere. A rate already waiting in
// the entry form follows, unless another one was typed there.
export async function setDefaultRate(rate){
  const before = state.currentExchangeRate;
  state.currentExchangeRate = rate;
  const ok = await saveExchangeRateSetting();
  if(ok && !state.editingId && rawAmountNumber($('f-rate').value) === before) $('f-rate').value = formatAmountValue(String(rate));
  if(!ok) state.currentExchangeRate = before;
  renderDefaultRateCard();
  renderConverter();
  renderFooterStats();
  toast(ok ? 'Default exchange rate updated' : 'Could not save', !ok);
  return ok;
}
export function initDefaultRateCard(){
  if(!$('default-rate-save')) return;
  renderDefaultRateCard();
  $('default-rate-save').addEventListener('click', async ()=>{
    const n = rawAmountNumber($('default-rate-input').value);
    const statusEl = $('default-rate-status');
    if(!isRate(n)){ toast('Enter a valid rate', true); return; }
    if(!(await setDefaultRate(n))) return;
    $('default-rate-input').value = '';
    statusEl.dataset.tone = 'good';
    statusEl.textContent = 'Default rate updated.';
  });
  $('default-rate-live').addEventListener('click', async ()=>{
    const btn = $('default-rate-live');
    const statusEl = $('default-rate-status');
    const done = waitOn(btn);
    statusEl.dataset.tone = 'busy';
    statusEl.textContent = 'Fetching live rate…';
    try{
      const data = await fetchJsonRobust('https://open.er-api.com/v6/latest/USD');
      if(data.result && data.result !== 'success') throw new Error('The exchange-rate API reported an error');
      const rate = data && data.rates && Number(data.rates.LBP);
      if(!rate || rate <= 0) throw new Error('Rate unavailable for LBP');
      if(!(await setDefaultRate(rate))){ statusEl.textContent = ''; return; }
      const stamp = data.time_last_update_utc ? ' (' + data.time_last_update_utc + ')' : '';
      statusEl.dataset.tone = 'good';
      statusEl.textContent = `Set default to 1 USD = ${Math.round(rate).toLocaleString('en-US')} LBP${stamp}`;
    }catch(e){
      statusEl.dataset.tone = 'bad';
      statusEl.textContent = 'Could not fetch a live rate — check your connection, or enter one manually.';
    }finally{
      done();
    }
  });
}
