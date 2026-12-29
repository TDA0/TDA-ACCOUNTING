import { waitOn } from '../../components/loading.js';
import { renew } from '../../components/motion.js';
import { $ } from '../../utils/format.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';
import { keepFresh } from '../../services/keep-fresh.js';

// ---------- live rate KPI (Overview stat grid) ----------
// Separate from the converter's own "Get live rate" button: this one
// fetches automatically on load (and periodically) so the KPI grid
// always shows a fresh market rate at a glance, with no click needed.
// Purely informational — it never touches currentExchangeRate or any
// stored setting; that only happens if the person uses the converter's
// "save as default rate" link.
// Kept around so a failed refresh can fall back to the last good value
// instead of blanking the KPI out — a transient hiccup shouldn't erase
// a number that was correct a few minutes ago.
let lastLiveRateLBP = null, readAt = '';
async function fetchOverviewLiveRate(){
  const valEl = $('ov-kpi-liverate');
  const subEl = $('ov-kpi-liverate-sub');
  const btn = $('ov-liverate-refresh');
  if(!valEl || !subEl) return;
  const done = waitOn(btn);
  try{
    const data = await fetchJsonRobust('https://open.er-api.com/v6/latest/USD');
    if(data.result && data.result !== 'success') throw new Error('The exchange-rate API reported an error');
    const rate = data && data.rates && Number(data.rates.LBP);
    if(!rate || rate <= 0) throw new Error('Rate unavailable for LBP');
    lastLiveRateLBP = rate;
    renew(valEl, '1 USD = ' + Math.round(rate).toLocaleString('en-US') + ' LBP');
    readAt = new Date().toLocaleTimeString('en-US', {hour:'2-digit', minute:'2-digit'});
    subEl.textContent = 'Updated ' + readAt;
    subEl.dataset.tone = 'muted';
    return true;
  }catch{
    // The rate itself is still on the page.
    subEl.textContent = lastLiveRateLBP ? 'Using last known rate — ' + readAt : 'Couldn\'t fetch — check your connection';
    subEl.dataset.tone = 'bad';
    return false;
  }finally{
    done();
  }
}
export function initLiveRateKpi(){
  const btn = $('ov-liverate-refresh');
  if(!btn) return;
  btn.addEventListener('click', (e)=>{ e.stopPropagation(); fetchOverviewLiveRate(); });
  keepFresh(fetchOverviewLiveRate, 10 * 60 * 1000);
}
