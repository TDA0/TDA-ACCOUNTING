// The calendar card: one month or the whole year, and choosing several days at once.
import { drawCharts, play, scrollStyle, slideIn } from '../../components/motion.js';
import { setupTurning } from '../../components/swipe.js';
import { setupDisclosure } from '../../components/disclosure.js';
import { enabledActivityTypes, countActivityInstances } from '../../domain/activities.js';
import { MONTH_NAMES, state } from '../../state.js';
import { $, isoLocal, todayISO } from '../../utils/format.js';
import { renderActivityStats } from './activity-figures.js';
import { renderComingUp, setupComingUp } from './coming-up.js';
import { holidayColor } from './day-holidays.js';
import { dateOf, dayHtml, daysIn, isMarked, placesBefore } from './day-marks.js';
import { openDayActivityModal } from './day-window.js';
import { renderLegend, setupLegend, shownOnly } from './legend.js';
import { yearHtml } from './year-view.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const actCalState = { year: new Date().getFullYear(), month: new Date().getMonth(), view: 'month' };
state.dayModalDate = null; // the date currently open in the day-activity modal
state.dayModalSelected = []; // typeIds currently checked in that modal

// Bulk multi-day selection ("Select multiple days" mode on the calendar).
// Lets one activity (e.g. Holiday) get applied to several dates at once
// instead of opening the single-day modal over and over.
let bulkSelectMode = false;
export const bulkSelectedDates = new Set();
state.bulkModalSelected = []; // typeIds checked in the bulk-apply modal

const grid = () => $('actcal-grid-wrap');
const isYear = () => actCalState.view === 'year';
const cellOf = (date) => grid().querySelector(`[data-date="${date}"]`);

// ---------- drawing ----------
/* The days around the month, only to fill its first and last week. */
const outside = (date) => `<div aria-hidden="true" class="actcal-cell empty"><span class="acn">${date.getDate()}</span></div>`;

function monthHtml(year, month){
  const today = todayISO(), before = placesBefore(year, month), days = daysIn(year, month);
  let html = WEEKDAYS.map(day => `<div class="actcal-weekday">${day}</div>`).join('');
  for(let i = before; i > 0; i--) html += outside(new Date(year, month, 1 - i));
  for(let day = 1; day <= days; day++){
    const date = dateOf(year, month, day);
    html += dayHtml(date, { today, choosing: bulkSelectMode, chosen: bulkSelectMode && bulkSelectedDates.has(date) });
  }
  for(let i = 1; (before + days + i - 1) % 7; i++) html += outside(new Date(year, month + 1, i));
  return html;
}

const marksShown = () => new Map([...grid().querySelectorAll('[data-date]')].map(cell => [cell.dataset.date, cell.querySelector('.acdots').innerHTML]));
let drawnMonth = ''; // the month whose days are on the page

export function renderActivityCalendar(){
  const { year, month, view } = actCalState;
  const wrap = grid(), name = isYear() ? '' : dateOf(year, month, 1);
  const before = name && name === drawnMonth && wrap.getClientRects().length ? marksShown() : null;
  const focused = wrap.contains(document.activeElement) ? document.activeElement.dataset.date : null;

  $('actcal-title').textContent = isYear() ? String(year) : `${MONTH_NAMES[month]} ${year}`;
  $('actcal-prev').setAttribute('aria-label', isYear() ? 'Previous year' : 'Previous month');
  $('actcal-next').setAttribute('aria-label', isYear() ? 'Next year' : 'Next month');
  $('actcal-view').querySelectorAll('button').forEach(button => {
    button.classList.toggle('on', button.dataset.view === view);
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  });
  wrap.style.setProperty('--holiday', holidayColor());
  wrap.classList.toggle('is-year', isYear());
  wrap.innerHTML = isYear() ? yearHtml(year, todayISO(), shownOnly()) : monthHtml(year, month);
  drawnMonth = name;
  if(before) showChanges(before);
  if(focused) cellOf(focused)?.focus({ preventScroll: true });

  renderDaysMarked();
  renderLegend(actCalState);
  renderComingUp();
  renderSectionCounts();
}

/* Days whose marks just changed: the marks pop up and a ring runs out from the day. */
function showChanges(before){
  for(const [date, marks] of marksShown()){
    if(before.get(date) === marks) continue;
    const cell = cellOf(date);
    play(cell.querySelector('.acdots'), [{ opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1 }], { duration: 420, easing: 'cubic-bezier(0.3, 1.6, 0.5, 1)' });
    ring(cell);
  }
}
const ring = (cell) => play(cell, [
  { boxShadow: '0 0 0 0 color-mix(in oklab, var(--accent) 90%, transparent)' },
  { boxShadow: '0 0 0 10px transparent' },
], { duration: 900 });

function renderDaysMarked(){
  const { year, month } = actCalState;
  let marked = 0, all = 0;
  for(const m of isYear() ? MONTH_NAMES.keys() : [month]){
    const days = daysIn(year, m);
    all += days;
    for(let day = 1; day <= days; day++) if(isMarked(dateOf(year, m, day))) marked++;
  }
  $('actcal-sub').textContent = `${marked} of ${all} days marked`;
}
function renderSectionCounts(){
  const { year } = actCalState;
  const types = enabledActivityTypes().length, holidays = countActivityInstances('holiday', { year });
  const birthdays = state.birthdays.length;
  $('acttype-count').textContent = `${types} turned on`;
  $('holiday-count').textContent = `${holidays} in ${year}`;
  $('birthday-count').textContent = birthdays === 1 ? '1 saved' : `${birthdays} saved`;
}

// ---------- turning the pages ----------
function drawAll(){
  renderActivityCalendar();
  renderActivityStats();
}
/* Another month or view comes in: from a side, or closer from the middle of what was pressed. */
function change(to, { side = 0, from = null } = {}){
  const height = grid().offsetHeight;
  const box = grid().getBoundingClientRect(), pressed = from?.getBoundingClientRect();
  const viewChanges = to.view && to.view !== actCalState.view;
  Object.assign(actCalState, to);
  drawAll();
  slideIn(grid(), side, height);
  if(viewChanges){
    const origin = pressed ? `${pressed.left + pressed.width / 2 - box.left}px ${pressed.top + pressed.height / 2 - box.top}px` : '50% 30%';
    play(grid(), [{ scale: isYear() ? 1.04 : 0.86, transformOrigin: origin }, { scale: 1, transformOrigin: origin }], { duration: 380 });
  }
  drawCharts(grid().parentElement);
}
function step(by){
  const { year, month } = actCalState;
  const first = isYear() ? new Date(year + by, month, 1) : new Date(year, month + by, 1);
  Object.assign(actCalState, { year: first.getFullYear(), month: first.getMonth() });
  drawAll();
  drawCharts(grid().parentElement);
}
const forward = () => document.documentElement.dir === 'rtl' ? -1 : 1;
/* Shows the month of a day and points at it. */
function goToDay(date){
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7)) - 1;
  const months = (year - actCalState.year) * 12 + month - actCalState.month;
  if(isYear() || months) change({ year, month, view: 'month' }, { side: isYear() ? 0 : Math.sign(months) * forward() });
  ring(cellOf(date));
}

// ---------- choosing several days ----------
export function updateBulkBar(){
  const n = bulkSelectedDates.size;
  $('actcal-bulk-count').textContent = n === 1 ? '1 day selected' : `${n} days selected`;
  $('actcal-bulk-apply').disabled = n === 0;
}
function setBulkSelectMode(on){
  bulkSelectMode = on;
  const button = $('actcal-bulk-toggle');
  button.querySelector('.wide-words').textContent = on ? 'Cancel selection' : 'Select multiple days';
  button.querySelector('.short-words').textContent = on ? 'Cancel' : 'Select';
  button.setAttribute('aria-pressed', String(on));
  $('actcal-bulk-bar').style.display = on ? '' : 'none';
  grid().classList.toggle('choosing', on);
  if(!on) bulkSelectedDates.clear();
  updateBulkBar();
  if(on && isYear()) change({ view: 'month' });
  else renderActivityCalendar();
}
function toggleDay(cell){
  const { date } = cell.dataset;
  if(!bulkSelectedDates.delete(date)) bulkSelectedDates.add(date);
  cell.classList.toggle('bulk-selected', bulkSelectedDates.has(date));
  cell.setAttribute('aria-pressed', String(bulkSelectedDates.has(date)));
  updateBulkBar();
}

/* The arrow keys move from day to day, a week up or down. */
function moveWithKeys(event){
  const days = { ArrowLeft: -forward(), ArrowRight: forward(), ArrowUp: -7, ArrowDown: 7 }[event.key];
  const { date } = event.target.dataset;
  if(!days || !date) return;
  event.preventDefault();
  const next = new Date(date + 'T00:00:00');
  next.setDate(next.getDate() + days);
  cellOf(isoLocal(next))?.focus();
}

export function setupCalendar() {
  setupDisclosure('holiday-toggle', 'holiday-card');
  setupLegend(()=>{ if(isYear()) renderActivityCalendar(); });
  setupComingUp((date)=>{
    goToDay(date);
    $('actcal-card').scrollIntoView({ behavior: scrollStyle(), block: 'nearest' });
    cellOf(date).focus({ preventScroll: true });
  });
  grid().addEventListener('click', ({ target })=>{
    const small = target.closest('.mini');
    if(small){ change({ month: Number(small.dataset.month), view: 'month' }, { from: small }); return; }
    const cell = target.closest('[data-date]');
    if(!cell) return;
    if(bulkSelectMode) toggleDay(cell); else openDayActivityModal(cell.dataset.date);
  });
  grid().addEventListener('keydown', moveWithKeys);
  $('actcal-view').addEventListener('click', ({ target })=>{
    const view = target.closest('button')?.dataset.view;
    if(!view || view === actCalState.view) return;
    if(view === 'year' && bulkSelectMode) setBulkSelectMode(false);
    change({ view });
  });
  $('actcal-bulk-toggle').addEventListener('click', ()=> setBulkSelectMode(!bulkSelectMode));
  $('actcal-bulk-cancel').addEventListener('click', ()=>{
    setBulkSelectMode(false);
    $('actcal-bulk-toggle').focus({ preventScroll: true });
  });
  $('actcal-bulk-clear').addEventListener('click', ()=>{
    bulkSelectedDates.clear();
    updateBulkBar();
    renderActivityCalendar();
  });
  $('actcal-bulk-selectall').addEventListener('click', ()=>{
    const { year, month } = actCalState;
    for(let day = 1; day <= daysIn(year, month); day++) bulkSelectedDates.add(dateOf(year, month, day));
    updateBulkBar();
    renderActivityCalendar();
  });
}

export function setupMonthButtons() {
  setupTurning(grid(), $('actcal-prev'), $('actcal-next'));
  $('actcal-prev').addEventListener('click', ()=> step(-1));
  $('actcal-next').addEventListener('click', ()=> step(1));
  $('actcal-today').addEventListener('click', ()=> goToDay(todayISO()));
}
