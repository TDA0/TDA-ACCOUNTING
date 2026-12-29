// The controls that choose what the report covers.
import { play } from '../../components/motion.js';
import { translate } from '../../i18n/index.js';
import { MONTH_NAMES } from '../../state.js';
import { $ } from '../../utils/format.js';
import { showSummary } from './report-summary.js';

export let reportType = 'financial'; // 'financial' | 'activity' | 'combined'
export let reportScope = 'month'; // 'month' | 'multi' | 'year' | 'all'
let paper = 'portrait'; // 'portrait' | 'landscape'
export const isLandscape = () => paper === 'landscape';
export const monthGrid = $('rep-month-grid');

const typeButtons = [...$('rep-type-toggle').children];
const scopeButtons = [...$('rep-scope').children];
const paperButtons = [...$('rep-orientation').children];
const quickButtons = [...$('rep-quick').children];
const pad = (n) => String(n).padStart(2, '0');
const monthValue = (y, m) => { const d = new Date(y, m, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const checkedMonths = () => [...monthGrid.querySelectorAll('input:checked')].map(box => Number(box.value));
const yearIn = (id) => parseInt($(id).value, 10) || null;

// What the paper looks like when the page itself is printed. The style stands last
// in the page, so it wins over the plain A4 page in styles/report/on-paper.css.
export function setPrintPage(){
  const [before, between, after] = translate('Page 1 of 2').replace(/[\u2066-\u2069]/g, '').split(/[12]/);
  const quoted = (text) => JSON.stringify(text);
  const style = $('print-orientation-style');
  document.body.append(style);
  style.textContent = `@page{ size:A4 ${paper}; margin:14mm 14mm 18mm;
    @bottom-center{ content:${quoted(before)} counter(page) ${quoted(between)} counter(pages) ${quoted(after)}; } }`;
}

// ---------- the settings a report was made with ----------
let shownFor = null; // null while no report is on the page
const settingsNow = () => {
  const period = { month: $('rep-month').value, year: $('rep-year').value, all: '',
    multi: [$('rep-multi-year').value, ...checkedMonths()].join() }[reportScope];
  return [reportType, reportScope, period].join('|');
};
/* Remembers what the report on the page covers, so later changes can say it is out of date. */
export function reportShown(yes){
  if(yes) setPrintPage();
  shownFor = yes ? settingsNow() : null;
  $('rep-stale').hidden = true;
}

// ---------- the period ----------
function setScope(scope){
  reportScope = scope;
  for(const [id, its] of [['rep-month-wrap', 'month'], ['rep-year-wrap', 'year'], ['rep-multi-wrap', 'multi'], ['rep-all-wrap', 'all'], ['rep-months', 'multi']]){
    $(id).style.display = its === scope ? '' : 'none';
  }
}
/* The period a quick button stands for. */
function quickPeriod(quick){
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  if(quick === 'this-year') return { scope: 'year', id: 'rep-year', value: String(y) };
  return { scope: 'month', id: 'rep-month', value: monthValue(y, quick === 'last-month' ? m - 1 : m) };
}
/* The arrows beside a month or a year. */
function step(input, by){
  if(input.type === 'month'){
    const [y, m] = input.value ? input.value.split('-').map(Number) : [new Date().getFullYear(), new Date().getMonth() + 1 - by];
    input.value = monthValue(y, m - 1 + by);
  } else input.value = (parseInt(input.value, 10) || new Date().getFullYear() - by) + by;
  // The new month comes in from the side of the arrow, which is mirrored in Arabic.
  const from = by * (document.documentElement.dir === 'rtl' ? -14 : 14);
  play(input, [{ opacity: 0, translate: `${from}px 0` }, {}], { duration: 260 });
}
function tickMonths(isTicked){
  monthGrid.querySelectorAll('input').forEach((box) => { box.checked = isTicked; });
}

export function setupReportControls() {
  const onPress = (buttons, action) => buttons.forEach(b => b.addEventListener('click', () => { action(b); showReportSettings(); }));
  onPress(typeButtons, (b) => {
    reportType = b.dataset.reptype;
    // Calendar and activity content is made for a month or a year, not for a choice of months or all time.
    const onlyCalendar = reportType !== 'financial';
    scopeButtons.forEach(s => { s.disabled = onlyCalendar && ['multi', 'all'].includes(s.dataset.repscope); });
    if(onlyCalendar && ['multi', 'all'].includes(reportScope)) setScope('month');
  });
  onPress(scopeButtons, (b) => setScope(b.dataset.repscope));
  onPress(quickButtons, (b) => {
    const { scope, id, value } = quickPeriod(b.dataset.quick);
    setScope(scope);
    $(id).value = value;
  });
  onPress(paperButtons, (b) => {
    if(b.dataset.paper === paper) return;
    paper = b.dataset.paper;
    setPrintPage();
    $('rep-orientation').dispatchEvent(new Event('change'));
  });
  onPress([...document.querySelectorAll('.rep-stepper [data-step]')], (b) => step(b.parentElement.querySelector('input'), Number(b.dataset.step)));
  onPress([$('btn-rep-months-all')], () => tickMonths(checkedMonths().length < 12));

  MONTH_NAMES.forEach((name, i)=>{
    const chip = document.createElement('label');
    chip.className = 'month-chip';
    chip.innerHTML = `<input type="checkbox" value="${i}"><span>${name.slice(0,3)}</span>`;
    monthGrid.appendChild(chip);
  });
  // The whole field opens the list of months, not only its small calendar.
  $('rep-month').addEventListener('click', (e) => { try{ e.target.showPicker(); }catch(_e){ /* this browser has none */ } });
  $('panel-report').addEventListener('input', showReportSettings);
  $('panel-report').addEventListener('change', showReportSettings);
  showReportSettings();
}

/* The chosen look of the buttons, and the summary beside them. */
export function showReportSettings(){
  const mark = (buttons, isOn) => buttons.forEach(b => {
    b.classList.toggle('on', isOn(b));
    b.setAttribute('aria-pressed', String(isOn(b)));
  });
  mark(typeButtons, b => b.dataset.reptype === reportType);
  mark(scopeButtons, b => b.dataset.repscope === reportScope);
  mark(paperButtons, b => b.dataset.paper === paper);
  mark(quickButtons, b => {
    const { scope, id, value } = quickPeriod(b.dataset.quick);
    return scope === reportScope && $(id).value === value;
  });
  const months = checkedMonths();
  $('btn-rep-months-all').textContent = months.length < 12 ? 'Select all' : 'Select none';

  const period = { type: reportType, scope: reportScope, landscape: isLandscape(), months };
  if(reportScope === 'month'){
    const [y, m] = $('rep-month').value.split('-').map(Number);
    if(m) Object.assign(period, { year: y, month: m - 1 });
  } else if(reportScope !== 'all') period.year = yearIn(reportScope === 'year' ? 'rep-year' : 'rep-multi-year');
  showSummary(period);
  $('rep-stale').hidden = shownFor === null || shownFor === settingsNow();
}
