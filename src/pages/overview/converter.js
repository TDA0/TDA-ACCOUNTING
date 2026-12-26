import { state } from '../../state.js';
import { $, fmtLBP, fmtUSD } from '../../utils/format.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';
import { saveExchangeRateSetting } from '../../domain/exchange-rate.js';
import { attachAmountFormatter, escapeHtml, formatAmountValue, rawAmountNumber } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { renderFooterStats } from '../../layout/footer.js';

// ---------- currency converter (Overview card) ----------
// Uses currentExchangeRate by default (the same rate the entry form
// pre-fills), unless the person types a manual override rate — that
// override only affects this converter's own math, it never touches
// currentExchangeRate unless they explicitly click "Use this rate".
let convManualRate = null;
function convActiveRate(){
  return (convManualRate && convManualRate > 0) ? convManualRate : state.currentExchangeRate;
}
export function renderConverter(){
  if(!$('conv-amount')) return;
  const amount = rawAmountNumber($('conv-amount').value);
  const from = $('conv-from').value;
  const to = $('conv-to').value;
  const rate = convActiveRate();
  let result = null;
  if(!isNaN(amount)){
    if(from === to) result = amount;
    else if(from === 'USD' && to === 'LBP') result = amount * rate;
    else if(from === 'LBP' && to === 'USD') result = amount / rate;
  }
  $('conv-result').textContent = result === null
    ? '≈ —'
    : '≈ ' + (to === 'USD' ? fmtUSD(result) : fmtLBP(result));
  $('conv-rate-label').textContent = (convManualRate ? 'Using manual rate: ' : 'Using rate: ') +
    '1 USD = ' + Math.round(rate).toLocaleString('en-US') + ' LBP';
}
export function initConverter(){
  if(!$('conv-amount')) return;
  attachAmountFormatter('conv-amount');
  attachAmountFormatter('conv-manual-rate');
  $('conv-amount').addEventListener('input', renderConverter);
  $('conv-from').addEventListener('change', ()=>{
    // Keep From/To always pointing at opposite currencies.
    $('conv-to').value = $('conv-from').value === 'USD' ? 'LBP' : 'USD';
    renderConverter();
  });
  $('conv-to').addEventListener('change', ()=>{
    $('conv-from').value = $('conv-to').value === 'USD' ? 'LBP' : 'USD';
    renderConverter();
  });
  $('conv-swap').addEventListener('click', ()=>{
    const f = $('conv-from').value, t = $('conv-to').value;
    $('conv-from').value = t; $('conv-to').value = f;
    renderConverter();
  });
  $('conv-manual-toggle').addEventListener('click', ()=>{
    $('conv-manual-row').style.display = '';
    $('conv-manual-rate').value = formatAmountValue(String(Math.round(convActiveRate())));
    $('conv-manual-rate').focus();
  });
  $('conv-manual-cancel').addEventListener('click', ()=>{
    convManualRate = null;
    $('conv-manual-row').style.display = 'none';
    $('conv-manual-rate').value = '';
    renderConverter();
  });
  $('conv-manual-apply').addEventListener('click', ()=>{
    const n = rawAmountNumber($('conv-manual-rate').value);
    if(!n || n <= 0){ toast('Enter a valid rate', true); return; }
    convManualRate = n;
    $('conv-manual-row').style.display = 'none';
    renderConverter();
    toast('Using your manual rate for this converter');
  });
  $('conv-live-btn').addEventListener('click', fetchLiveRate);
}
// Pulls a live USD→LBP rate from a free, no-key exchange-rate API.
// This is a *market* reference rate — Lebanon's official rate can
// differ — so it's shown as a suggestion the person can accept.
async function fetchLiveRate(){
  const statusEl = $('conv-live-status');
  const btn = $('conv-live-btn');
  btn.disabled = true;
  statusEl.style.color = 'var(--muted)';
  statusEl.textContent = 'Fetching live rate…';
  try{
    const data = await fetchJsonRobust('https://open.er-api.com/v6/latest/USD');
    if(data.result && data.result !== 'success') throw new Error('The exchange-rate API reported an error');
    const rate = data && data.rates && Number(data.rates.LBP);
    if(!rate || rate <= 0) throw new Error('Rate unavailable for LBP');
    convManualRate = rate;
    renderConverter();
    const stamp = data.time_last_update_utc ? ' (' + data.time_last_update_utc + ')' : '';
    statusEl.style.color = 'var(--green-ok)';
    statusEl.innerHTML = `✅ Live rate: 1 USD = ${Math.round(rate).toLocaleString('en-US')} LBP${escapeHtml(stamp)} — <a href="#" id="conv-live-save" style="color:var(--forest);font-weight:700;">save as default rate</a>`;
    const saveLink = $('conv-live-save');
    if(saveLink) saveLink.addEventListener('click', async (ev)=>{
      ev.preventDefault();
      state.currentExchangeRate = rate;
      await saveExchangeRateSetting();
      renderConverter();
      renderFooterStats();
      toast('Default exchange rate updated');
    });
  }catch(e){
    statusEl.style.color = 'var(--brick)';
    statusEl.textContent = '⚠️ ' + ((e && e.message) || 'Could not fetch a live rate') + ' — check your connection, or enter one manually.';
  }finally{
    btn.disabled = false;
  }
}
