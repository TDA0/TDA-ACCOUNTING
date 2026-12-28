import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $, fmtByCurrency, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { foldAway } from '../../components/motion.js';
import { showFirst } from '../../components/show-all.js';
import { emptyCardHtml } from './card-empty.js';
import { toast } from '../../components/toast.js';
import { saveDismissedReminders } from '../../services/records.js';
import { recurringAccountId, recurringEnded, recurringWaitsFor } from '../../services/run-recurring.js';
import { billDueDateForPeriod, billPeriodKey, billPeriodLabel, billsActiveAsOf } from '../../domain/bill-periods.js';
import { isMine, upcomingBirthdays } from '../../domain/birthdays.js';
import { computeBudgetStatus, currentMonthExpenseTotals } from '../../domain/budget-status.js';

// ---------- reminders ----------
function addDaysISO(iso, n){
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0,10);
}
function daysBetweenISO(fromIso, toIso){
  const a = new Date(fromIso + 'T00:00:00Z');
  const b = new Date(toIso + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}
function pushBudgetReminder(list, label, currency, cap, spentAmt, monthKey, scopeKey){
  const st = computeBudgetStatus(cap, spentAmt);
  if(!st) return;
  // Only surface at 80%+ used, and only once per threshold band per
  // month — crossing from "80%" into "over" is a new, meaningful id,
  // so it still gets its own single notice.
  const bucket = st.over ? 'over' : (st.pct >= 80 ? '80' : null);
  if(bucket === null) return;
  const id = `budget:${scopeKey}:${currency}:${monthKey}:${bucket}`;
  if(state.dismissedReminders.includes(id)) return;
  const text = st.over
    ? `You've gone over your ${label} budget (${currency}) by ${fmtByCurrency(Math.abs(st.remaining), currency)} this month.`
    : `You've used ${st.pct}% of your ${label} budget (${currency}) this month.`;
  list.push({ id, icon: st.over ? 'warning' : 'budgets', urgent: !!st.over, text });
}
// Pure function: reads recurring/budgets/entries + prefs + dismissals,
// returns the current reminder list. Never mutates anything, so it's
// safe to call from any render path as often as needed.
export function computeReminders(){
  const list = [];
  if(!state.reminderPrefs.enabled) return list;
  const today = todayISO();

  if(state.reminderPrefs.bills){
    const horizon = addDaysISO(today, 3);
    state.recurring.forEach(rule=>{
      if(!rule.active || !rule.nextDate || recurringEnded(rule)) return;
      if(rule.nextDate <= today && !recurringAccountId(rule)){
        const id = `rec-account:${rule.id}:${rule.nextDate}`;
        if(state.dismissedReminders.includes(id)) return;
        list.push({ id, icon:'recurring', urgent: true, text:`${rule.name || rule.category || 'A recurring payment'} is waiting for you to choose its account.` });
        return;
      }
      if(recurringWaitsFor(rule) === 'money'){
        const id = `rec-money:${rule.id}:${rule.nextDate}`;
        if(state.dismissedReminders.includes(id)) return;
        const account = state.accounts.find(a => a.id === recurringAccountId(rule));
        list.push({ id, icon:'recurring', urgent: true,
          text:`${rule.name || rule.category || 'A recurring payment'} (${fmtByCurrency(rule.amount, rule.currency)}) is waiting until ${account.name} has enough money.` });
        return;
      }
      if(rule.nextDate < today || rule.nextDate > horizon) return;
      const id = `rec:${rule.id}:${rule.nextDate}`;
      if(state.dismissedReminders.includes(id)) return;
      const days = daysBetweenISO(today, rule.nextDate);
      const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
      const amt = fmtByCurrency(rule.amount, rule.currency);
      const label = rule.name || rule.category || 'A recurring payment';
      list.push({ id, icon:'recurring', urgent: days <= 1, text:`${label} (${amt}) is due ${when}.` });
    });

    billsActiveAsOf(today).forEach(bill=>{
      const key = billPeriodKey(bill);
      if(bill.paidPeriods && bill.paidPeriods[key]) return; // already settled for this period
      const dueDate = billDueDateForPeriod(bill);
      if(!dueDate || dueDate > horizon) return;
      const overdue = dueDate < today;
      const id = `bill:${bill.id}:${key}`;
      if(state.dismissedReminders.includes(id)) return;
      const amt = fmtByCurrency(bill.amount, bill.currency);
      let when;
      if(overdue){
        when = 'overdue';
      } else {
        const days = daysBetweenISO(today, dueDate);
        when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
      }
      const text = overdue
        ? `${bill.name} (${amt}) is overdue for ${billPeriodLabel(bill)}.`
        : `${bill.name} (${amt}) is due ${when}.`;
      list.push({ id, icon:'bills', urgent: overdue || (dueDate === today), text });
    });
  }

  if(state.reminderPrefs.budgets){
    const monthKey = today.slice(0,7);
    const spentAll = currentMonthExpenseTotals(null);
    pushBudgetReminder(list, 'overall', 'USD', state.budgets.overallUSD, spentAll.usd, monthKey, 'overall');
    pushBudgetReminder(list, 'overall', 'LBP', state.budgets.overallLBP, spentAll.lbp, monthKey, 'overall');
    state.budgets.categories.forEach(b=>{
      const spent = currentMonthExpenseTotals(b.category);
      pushBudgetReminder(list, b.category, 'USD', b.usd, spent.usd, monthKey, 'cat:' + b.category);
      pushBudgetReminder(list, b.category, 'LBP', b.lbp, spent.lbp, monthKey, 'cat:' + b.category);
    });
  }

  if(state.reminderPrefs.birthdays){
    upcomingBirthdays(today, 7).forEach(({ birthday, date, days, age })=>{
      // Dismissing it before the day must not hide it on the day itself.
      const id = `birthday:${birthday.id}:${date}${days === 0 ? ':day' : ''}`;
      if(state.dismissedReminders.includes(id)) return;
      const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
      const mine = isMine(birthday);
      const text = !mine ? `Birthday ${when}${age ? ` · turns ${age}` : ''}` : days === 0 ? 'Happy birthday!' : `Your birthday is ${when}.`;
      list.push({ id, icon:'cake', urgent: days === 0, who: mine ? '' : birthday.name, text });
    });
  }

  // Most urgent first, then soonest-due / highest-usage.
  list.sort((a,b)=> (b.urgent - a.urgent) || a.id.localeCompare(b.id));
  return list;
}
// A person's name stands apart from the text, so it is never translated.
export const reminderTextHtml = (r) => (r.who ? `<bdi class="reminder-who" translate="no">${escapeHtml(r.who)}</bdi> ` : '') + `<span>${escapeHtml(r.text)}</span>`;
export async function dismissReminder(id){
  if(!state.dismissedReminders.includes(id)) state.dismissedReminders.push(id);
  renderReminders();
  await saveDismissedReminders();
}
export function renderReminders(){
  const badge = $('rem-tab-badge');
  const list = state.reminderPrefs.enabled ? computeReminders() : [];

  if(badge){
    if(list.length > 0){
      badge.textContent = list.length > 9 ? '9+' : String(list.length);
      badge.style.display = 'flex';
    } else {
      badge.style.display = 'none';
    }
  }

  // Reuse the app's one toast — a single, non-repeating heads-up when
  // reminders exist on load, never one toast per reminder.
  if(list.length > 0 && !state.remindersToastedOnce){
    state.remindersToastedOnce = true;
    toast(list.length === 1 ? 'You have 1 reminder' : `You have ${list.length} reminders`);
  }

  const enabledChk = $('rem-toggle-enabled');
  const billsChk = $('rem-toggle-bills');
  const budgetsChk = $('rem-toggle-budgets');
  const birthdaysChk = $('rem-toggle-birthdays');
  if(enabledChk) enabledChk.checked = !!state.reminderPrefs.enabled;
  if(billsChk) billsChk.checked = !!state.reminderPrefs.bills;
  if(budgetsChk) budgetsChk.checked = !!state.reminderPrefs.budgets;
  if(birthdaysChk) birthdaysChk.checked = !!state.reminderPrefs.birthdays;
  if(birthdaysChk) birthdaysChk.disabled = !state.reminderPrefs.enabled;
  if(billsChk) billsChk.disabled = !state.reminderPrefs.enabled;
  if(budgetsChk) budgetsChk.disabled = !state.reminderPrefs.enabled;

  const wrap = $('ov-reminders-list');
  if(!wrap) return;
  $('ov-reminders-sub').textContent = list.length ? (list.length === 1 ? '1 thing to look at' : `${list.length} things to look at`) : 'Bills, budgets and birthdays';
  if(!state.reminderPrefs.enabled){
    wrap.innerHTML = emptyCardHtml({ icon: 'bell', title: 'Reminders are turned off.', text: 'Turn them on to hear about bills, budgets and birthdays in time.', button: 'Open settings', goto: 'settings' });
    return;
  }
  if(list.length === 0){
    wrap.innerHTML = emptyCardHtml({ icon: 'check', title: 'All clear', text: 'Nothing needs your attention right now.', good: true });
    return;
  }
  wrap.innerHTML = list.map(r => `
    <div class="reminder-item ${r.urgent ? 'urgent' : ''}" data-id="${escapeHtml(r.id)}">
      <span class="reminder-icon">${icon(r.icon)}</span>
      <span class="reminder-text">${reminderTextHtml(r)}</span>
      <button aria-label="Dismiss" type="button" class="reminder-dismiss" title="Dismiss">${icon('close')}</button>
    </div>
  `).join('');
  const rows = [...wrap.children];
  showFirst(wrap, rows, 4);
  rows.forEach(row=>{
    const id = row.dataset.id;
    const btn = row.querySelector('.reminder-dismiss');
    btn.addEventListener('click', async ()=>{
      btn.disabled = true;
      await foldAway(row);
      dismissReminder(id);
    });
  });
}
