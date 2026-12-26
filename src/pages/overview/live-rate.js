import { $ } from '../../utils/format.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';

// ---------- live rate KPI (Overview stat grid) ----------
// Separate from the converter's own "Get live rate" button: this one
// fetches automatically on load (and periodically) so the KPI grid
// always shows a fresh market rate at a glance, with no click needed.
// Purely informational — it never touches currentExchangeRate or any
// stored setting; that only happens if the person uses the converter's
// "save as default rate" link.
let ovLiveRateTimer = null;
// Kept around so a failed refresh can fall back to the last good value
// instead of blanking the KPI out — a transient hiccup shouldn't erase
// a number that was correct a few minutes ago.
let lastLiveRateLBP = null;
async function fetchOverviewLiveRate(){
  const valEl = $('ov-kpi-liverate');
  const subEl = $('ov-kpi-liverate-sub');
  const btn = $('ov-liverate-refresh');
  if(!valEl || !subEl) return;
  if(btn) btn.classList.add('spinning');
  try{
    const data = await fetchJsonRobust('https://open.er-api.com/v6/latest/USD');
    if(data.result && data.result !== 'success') throw new Error('The exchange-rate API reported an error');
    const rate = data && data.rates && Number(data.rates.LBP);
    if(!rate || rate <= 0) throw new Error('Rate unavailable for LBP');
    lastLiveRateLBP = rate;
    valEl.textContent = '1 USD = ' + Math.round(rate).toLocaleString('en-US') + ' LBP';
    const now = new Date();
    subEl.textContent = 'Updated ' + now.toLocaleTimeString('en-US', {hour:'2-digit', minute:'2-digit'});
    subEl.style.color = 'var(--muted)';
  }catch(e){
    if(lastLiveRateLBP){
      valEl.textContent = '1 USD = ' + Math.round(lastLiveRateLBP).toLocaleString('en-US') + ' LBP';
      subEl.textContent = '⚠️ Using last known rate — ' + ((e && e.message) || "couldn't refresh");
    } else {
      subEl.textContent = '⚠️ ' + ((e && e.message) || "Couldn't fetch — check your connection");
    }
    subEl.style.color = 'var(--brick)';
  }finally{
    if(btn) btn.classList.remove('spinning');
  }
}
export function initLiveRateKpi(){
  const btn = $('ov-liverate-refresh');
  if(!btn) return;
  btn.addEventListener('click', (e)=>{ e.stopPropagation(); fetchOverviewLiveRate(); });
  fetchOverviewLiveRate();
  if(ovLiveRateTimer) clearInterval(ovLiveRateTimer);
  // Keep it fresh in the background without the person needing to revisit.
  ovLiveRateTimer = setInterval(fetchOverviewLiveRate, 10 * 60 * 1000);
}
