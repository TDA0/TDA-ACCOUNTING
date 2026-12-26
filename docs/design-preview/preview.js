/* Renders sample screens with the real stylesheet and icons from src/.
   Sample figures only: nothing here reads or saves accounting records. */
import { icon } from '../../src/icons/icons.js';
import { TEXT } from './text.js';

const LANGS = ['en', 'ar', 'fr'];
const LOCALE = { en: 'en-GB', ar: 'ar-LB-u-nu-latn', fr: 'fr-FR' };
let lang = 'en';
let page = 'overview';
let query = '';
let filter = 'all';
let calendarMonth = 11;
const settings = { quickAdd: true, reminders: true, bills: true, budgets: true, rate: '89,500' };

const RATE = 89500;
const OPENING = 1840;
// [day of December 2026, type, category, amount in USD, account]
const SAMPLE = [
  [26, 'expense', 'Food', 24.5, 'Cash'],
  [26, 'expense', 'Transport', 12, 'Cash'],
  [24, 'income', 'Freelance', 420, 'Bank'],
  [23, 'expense', 'Shopping', 86.4, 'Bank'],
  [21, 'transfer', 'toCash', 200, 'Bank'],
  [19, 'expense', 'Utilities', 74, 'Cash'],
  [17, 'expense', 'Food', 61.2, 'Cash'],
  [14, 'expense', 'Health', 45, 'Cash'],
  [10, 'expense', 'Food', 58.8, 'Bank'],
  [8, 'expense', 'Transport', 36, 'Cash'],
  [5, 'expense', 'Rent', 550, 'Bank'],
  [1, 'salary', 'Salary', 1450, 'Bank'],
];
const PAST = [[6, 1450, 1120], [7, 1610, 1385], [8, 1450, 1540], [9, 1820, 1210], [10, 1450, 1065]];
const BUDGETS = { Rent: 550, Food: 200, Shopping: 80, Utilities: 100, Transport: 90, Health: 60 };

const t = (key) => (TEXT[key] ? TEXT[key][LANGS.indexOf(lang)] : key);
const comma = () => (lang === 'ar' ? '، ' : ', ');
const usd = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lbp = (n) => Math.round(n * RATE).toLocaleString('en-US') + ' LBP';
const money = (n, sign = '') => `<span class="amount">${sign}${usd(n)}</span>`;
const date = (d, opts) => new Date(2026, 11, d).toLocaleDateString(LOCALE[lang], opts);
const sum = (test) => SAMPLE.filter(test).reduce((total, e) => total + e[3], 0);
const spent = (cat) => sum((e) => e[1] === 'expense' && (!cat || e[2] === cat));
const monthIn = sum((e) => e[1] === 'income' || e[1] === 'salary');
const monthOut = spent();
const kindOf = (type) => (type === 'expense' ? 'out' : type === 'transfer' ? 'move' : 'in');

const NAV = [
  ['daily', ['overview', 'add', 'entries', 'calendar']],
  ['planning', ['accounts', 'budgets', 'bills', 'recurring', 'categories']],
  ['insight', ['stats', 'report']],
  ['you', ['profile', 'settings', 'admin', 'login']],
];
const navIcon = (key) => icon(key === 'login' ? 'profile' : key);
const current = (key) => (key === page ? ' aria-current="page"' : '');
const navHtml = () => NAV.map(([group, items]) => `<div class="nav-group"><p class="nav-group__label">${t(group)}</p>${items
  .map((key) => `<button class="nav-item" data-go="${key}"${current(key)}>${navIcon(key)}${t(key)}</button>`).join('')}</div>`).join('');

const brand = () => `<span class="brand"><svg class="brand__mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="var(--accent)"/><path d="M8 9.500h16M16 9.500V24M10 17h4M18 17h4M18 21h4" stroke="var(--on-accent)" stroke-width="2.600" stroke-linecap="round" fill="none"/></svg>TDA Accounting</span>`;
const saved = () => `<span class="save-state">${icon('check')}${t('saved')}</span>`;

const ledgerRow = ([d, type, cat, amount, account], withDate) => {
  const kind = kindOf(type);
  const sign = kind === 'in' ? '+' : kind === 'out' ? '-' : '';
  return `<li class="ledger__row"><span class="kind kind--${kind}">${icon(kind)}</span>
    <span><span class="ledger__title">${t(cat)}</span><span class="ledger__meta">${t(type)}${comma()}${t(account)}${withDate ? comma() + date(d, { day: 'numeric', month: 'short' }) : ''}</span></span>
    <span class="ledger__amounts"><span class="is-${kind}">${money(amount, sign)}</span><span class="ledger__meta"><span class="amount">${lbp(amount)}</span></span></span></li>`;
};

const monthsChart = () => {
  const rows = [...PAST, [11, monthIn, monthOut]];
  const top = Math.max(...rows.flatMap((r) => r.slice(1)));
  return `<div class="months">${rows.map(([m, a, b]) => {
    const name = new Date(2026, m, 1).toLocaleDateString(LOCALE[lang], { month: 'short' });
    return `<button class="months__col" aria-label="${name}: ${t('income')} ${usd(a)}, ${t('expense')} ${usd(b)}"><span class="months__bars"><i style="height:${(a / top) * 100}%"></i><i style="height:${(b / top) * 100}%"></i></span>${name}<span class="months__tip" aria-hidden="true">${t('income')} ${money(a)}<br>${t('expense')} ${money(b)}</span></button>`;
  }).join('')}</div><p class="legend"><span><i></i>${t('income')}</span><span><i class="out"></i>${t('expense')}</span></p>`;
};

const field = (id, label, control, hint = '') => `<div class="field"><label for="${id}">${t(label)}</label>${control}${hint}</div>`;
const segmented = (name, legend, options, checked) => `<fieldset><legend class="visually-hidden">${t(legend)}</legend><div class="segmented">${options
  .map((o) => `<label><input type="radio" name="${name}" value="${o}"${o === checked ? ' checked' : ''}><span>${t(o)}</span></label>`).join('')}</div></fieldset>`;
const options = (keys) => keys.map((k) => `<option>${t(k)}</option>`).join('');
const head = (key, action = '') => `<div class="page__head"><h1>${t(key)}</h1>${action}</div>`;
const addButton = () => `<button class="btn btn--add" data-go="add">${icon('add')}${t('add')}</button>`;

const entriesList = () => {
  const word = query.trim().toLowerCase();
  const rows = SAMPLE.filter((e) => (filter === 'all' || e[1] === filter) && `${t(e[2])} ${t(e[1])} ${t(e[4])} ${e[3]}`.toLowerCase().includes(word));
  if (!rows.length) return `<p class="empty">${t('none')}</p>`;
  return [...new Set(rows.map((r) => r[0]))].map((d) => `<div class="ledger__day">${date(d, { weekday: 'long', day: 'numeric', month: 'long' })}</div><ul>${rows
    .filter((r) => r[0] === d).map((r) => ledgerRow(r)).join('')}</ul>`).join('');
};

const meter = (name, used, cap) => {
  const over = used > cap;
  return `<div class="meter${over ? ' meter--over' : ''}"><div class="meter__head"><b>${name}</b><span>${money(used)} ${t('of')} ${money(cap)}</span></div>
    <div class="meter__track"><span class="meter__fill" style="width:${Math.min(100, (used / cap) * 100)}%"></span></div>
    <div>${over ? `<span class="badge badge--danger">${money(used - cap)} ${t('over')}</span>` : `<span class="field__hint">${money(cap - used)} ${t('left')}</span>`}</div></div>`;
};

const isDark = () => document.documentElement.dataset.theme === 'dark';
const setting = (id, name, hint, control) => `<div class="setting"><label for="${id}"><span class="setting__name">${t(name)}</span>${hint ? `<span class="field__hint">${t(hint)}</span>` : ''}</label>${control}</div>`;
const toggle = (id, name, hint, on, off = false) => setting(id, name, hint, `<input class="switch" type="checkbox" role="switch" id="${id}"${on ? ' checked' : ''}${off ? ' disabled' : ''}>`);
const LANG_OPTIONS = '<option value="en">English</option><option value="ar">العربية</option><option value="fr">Français</option>';

const PAGES = {
  settings() {
    const files = ['entries', 'categories', 'accounts', 'budgets', 'recurring'].map((k) => `<option>${t(k)} (CSV)</option>`).join('');
    return `${head('settings')}<div class="columns columns--even"><div class="columns">
      <section class="panel"><h2>${t('s_display')}</h2><div>${setting('set-lang', 'language', 's_langHint', `<select class="input" id="set-lang">${LANG_OPTIONS}</select>`)}
        ${toggle('set-dark', 'dark', 's_darkHint', isDark())}${toggle('set-quickAdd', 's_quick', 's_quickHint', settings.quickAdd)}</div><p class="field__hint">${t('s_device')}</p></section>
      <section class="panel"><h2>${t('s_reminders')}</h2><div>${toggle('set-reminders', 's_remOn', '', settings.reminders)}${toggle('set-bills', 's_remBills', '', settings.bills, !settings.reminders)}${toggle('set-budgets', 's_remBudgets', '', settings.budgets, !settings.reminders)}</div></section>
    </div><div class="columns">
      <form class="panel" id="rate-form" novalidate><h2>${t('s_rate')}</h2>${field('set-rate', 'rate', `<input class="input" id="set-rate" inputmode="decimal" dir="ltr" value="${settings.rate}" aria-describedby="set-rate-hint set-rate-error">`, `<p class="field__hint" id="set-rate-hint">${t('s_rateHint')}</p><p class="field__error" id="set-rate-error" hidden>${t('s_rateError')}</p>`)}
        <div class="form-actions"><button class="btn">${t('s_saveRate')}</button><button class="btn btn--quiet" type="button" data-note>${t('s_live')}</button></div></form>
      <section class="panel"><h2>${t('s_backup')}</h2><p class="field__hint">${t('s_backupHint')}</p><div class="form-actions"><button class="btn" data-note>${icon('download')}${t('s_full')}</button><button class="btn btn--quiet" data-note>${t('s_restore')}</button></div>
        ${field('set-export', 's_export', `<select class="input" id="set-export"><option>${t('s_everything')}</option>${files}</select>`)}<div class="form-actions"><button class="btn btn--quiet" data-note>${icon('download')}${t('s_download')}</button></div></section>
    </div></div>`;
  },
  overview() {
    const balance = OPENING + monthIn - monthOut;
    const cats = Object.keys(BUDGETS).map((c) => [c, spent(c)]).sort((a, b) => b[1] - a[1]);
    return `${head('overview', addButton())}
      <section class="balance on-deep"><div><p>${t('balance')}</p><p class="balance__figure">${money(balance)}</p><p class="balance__sub"><span class="amount">${lbp(balance)}</span><br>${t('acrossAccounts')}</p></div>
        <dl><div><dt>${t('moneyIn')}${comma()}${t('thisMonth').toLowerCase()}</dt><dd>${money(monthIn, '+')}</dd></div><div><dt>${t('moneyOut')}${comma()}${t('thisMonth').toLowerCase()}</dt><dd>${money(monthOut, '-')}</dd></div></dl></section>
      <div class="columns columns--main"><div class="columns">
        <section class="panel"><h2>${t('sixMonths')}</h2>${monthsChart()}</section>
        <section class="panel"><div class="panel__head"><h2>${t('recent')}</h2><button class="btn btn--quiet" data-go="entries">${t('seeAll')}</button></div><ul>${SAMPLE.slice(0, 5).map((e) => ledgerRow(e, true)).join('')}</ul></section>
      </div><div class="columns">
        <section class="panel"><h2>${t('comingUp')}</h2><ul>${[['Internet', 28, 45], ['Generator', 30, 60]].map(([n, d, a]) => `<li class="ledger__row"><span class="kind kind--move">${icon('bills')}</span><span><span class="ledger__title">${t(n)}</span><span class="ledger__meta">${t('dueDay')} ${d}</span></span><span class="ledger__amounts">${money(a)}<span class="badge badge--warn">${t('unpaid')}</span></span></li>`).join('')}</ul></section>
        <section class="panel"><h2>${t('whereWent')}</h2>${cats.map(([c, v]) => `<div class="meter meter--spend"><div class="meter__head"><span>${t(c)}</span>${money(v)}</div><div class="meter__track"><span class="meter__fill" style="width:${(v / cats[0][1]) * 100}%"></span></div></div>`).join('')}</section>
      </div></div>`;
  },
  add() {
    return `${head('add')}<form class="panel" id="entry-form" novalidate style="max-width:760px">
      ${segmented('type', 'type', ['expense', 'income', 'salary', 'transfer'], 'expense')}
      <div class="field"><label for="amount">${t('amount')}</label><div class="input-group"><input class="input input--amount" id="amount" inputmode="decimal" autocomplete="off" placeholder="0.00" dir="ltr" aria-describedby="amount-error"><select class="input" id="currency" aria-label="${t('currency')}"><option>USD</option><option>LBP</option></select></div><p class="field__error" id="amount-error" hidden>${t('amountError')}</p></div>
      <div class="form-grid">${field('category', 'category', `<select class="input" id="category">${options(Object.keys(BUDGETS))}</select>`)}
      ${field('date', 'date', '<input class="input" id="date" type="date" value="2026-12-26">')}
      ${field('account', 'account', `<select class="input" id="account">${options(['Cash', 'Bank'])}</select>`)}
      ${field('rate', 'rate', `<input class="input" id="rate" inputmode="decimal" value="${settings.rate}" dir="ltr" aria-describedby="rate-hint">`, `<p class="field__hint" id="rate-hint">${t('rateHint')}</p>`)}</div>
      ${field('note', 'note', `<input class="input" id="note" placeholder="${t('notePh')}">`)}
      <label style="display:flex;gap:8px;align-items:center;min-height:44px"><input type="checkbox" id="keep" style="width:20px;height:20px;accent-color:var(--brand)">${t('keep')}</label>
      <div class="form-actions"><button class="btn">${t('save')}</button><button class="btn btn--quiet" type="reset">${t('clear')}</button><button class="btn btn--quiet" type="button" data-note>${icon('attach')}${t('attach')}</button></div></form>`;
  },
  entries() {
    return `${head('entries', addButton())}<section class="panel">${field('search', 'search', `<input class="input" id="search" type="search" value="${query.replace(/[&"<]/g, (c) => `&#${c.charCodeAt(0)};`)}">`)}
      ${segmented('filter', 'show', ['all', 'expense', 'income', 'salary', 'transfer'], filter)}<div id="ledger" aria-live="polite">${entriesList()}</div></section>`;
  },
  budgets() {
    const cap = Object.values(BUDGETS).reduce((a, b) => a + b, 0);
    return `${head('budgets')}<div class="columns columns--main"><section class="panel"><h2>${t('byCategory')}</h2>${Object.entries(BUDGETS).map(([c, b]) => meter(t(c), spent(c), b)).join('')}</section>
      <section class="panel"><h2>${t('overall')}</h2>${meter(t('thisMonth'), monthOut, cap)}</section></div>`;
  },
  calendar() {
    const first = new Date(2026, calendarMonth, 1);
    const blanks = (first.getDay() + 6) % 7;
    const days = new Date(2026, calendarMonth + 1, 0).getDate();
    const names = Array.from({ length: 7 }, (_, i) => new Date(2026, 5, 1 + i).toLocaleDateString(LOCALE[lang], { weekday: lang === 'ar' ? 'narrow' : 'short' }));
    const marks = (d) => (calendarMonth !== 11 || d > 26 ? [] : (blanks + d - 1) % 7 > 4 ? ['dayOff'] : d % 3 ? ['work'] : ['work', 'gym']);
    return `${head('calendar', `<button class="btn btn--quiet" data-note>${t('selectDays')}</button>`)}<section class="panel"><div class="panel__head"><button class="btn btn--icon" data-month="-1" aria-label="${t('previous')}"${calendarMonth === 0 ? ' disabled' : ''}>${icon('previous')}</button><h2>${first.toLocaleDateString(LOCALE[lang], { month: 'long', year: 'numeric' })}</h2><button class="btn btn--icon" data-month="1" aria-label="${t('next')}"${calendarMonth === 11 ? ' disabled' : ''}>${icon('next')}</button></div>
      <div class="calendar">${names.map((n) => `<span class="calendar__name">${n}</span>`).join('')}${'<span class="calendar__day"></span>'.repeat(blanks)}${Array.from({ length: days }, (_, i) => i + 1).map((d) => `<button class="calendar__day" data-note${calendarMonth === 11 && d === 26 ? ' aria-current="date"' : ''} aria-label="${[d, ...marks(d).map(t)].join(', ')}"><b>${d}</b><span>${marks(d).map(icon).join('')}</span></button>`).join('')}</div>
      <p class="legend">${['work', 'gym', 'dayOff'].map((k) => `<span style="display:inline-flex;gap:6px;align-items:center">${icon(k)}${t(k)}</span>`).join('')}</p></section>`;
  },
  admin() {
    const rows = [['owner@example.com', 'admin', 'active', 'good', 26], ['maya@example.com', 'member', 'active', 'good', 25], ['karim@example.com', 'member', 'unconfirmed', 'warn', 18], ['spam@example.com', 'member', 'banned', 'danger', 9]];
    return `${head('admin', `<button class="btn" data-note>${icon('bell')}${t('notify')}</button>`)}<section class="panel"><h2>${t('users')}</h2><table class="table"><thead><tr>${['user', 'role', 'status', 'lastSeen'].map((k) => `<th scope="col">${t(k)}</th>`).join('')}<th><span class="visually-hidden">${t('manage')}</span></th></tr></thead><tbody>${rows
      .map(([mail, role, state, tone, d]) => `<tr><td data-label="${t('user')}"><bdi>${mail}</bdi></td><td data-label="${t('role')}">${t(role)}</td><td data-label="${t('status')}"><span class="badge badge--${tone}">${t(state)}</span></td><td data-label="${t('lastSeen')}">${date(d, { day: 'numeric', month: 'short' })}</td><td data-label=""><button class="btn btn--quiet" data-note aria-label="${t('manage')} ${mail}">${t('manage')}</button></td></tr>`).join('')}</tbody></table></section>`;
  },
};

const loginHtml = () => `<main class="auth" id="content"><div class="auth__brand on-deep">${brand()}<div><h1 style="font-size:var(--text-figure)">${t('welcome')}</h1><p class="balance__sub" style="margin-top:12px">${t('welcomeSub')}</p></div>
  <button class="nav-item" data-go="overview" style="width:fit-content">${icon('overview')}${t('overview')}</button></div>
  <form class="auth__form" id="login-form">${segmented('auth', 'logIn', ['logIn', 'signUp'], 'logIn')}
  ${field('email', 'email', '<input class="input" id="email" type="email" autocomplete="off" dir="ltr">')}${field('password', 'password', '<input class="input" id="password" type="password" autocomplete="off" dir="ltr">')}
  <button class="btn btn--block">${t('logIn')}</button><button class="btn btn--icon" style="width:100%;color:var(--link)" type="button" data-note>${t('forgot')}</button>
  <button class="btn btn--quiet btn--block" type="button" data-go="overview">${t('noAccount')}</button><p class="field__hint" style="text-align:center">${t('deviceOnly')}</p></form></main>`;

const planned = (key) => `${head(key)}<section class="panel"><h2>${t('plannedHead')}</h2><p>${t('p_' + key)}</p></section>`;

const root = document.getElementById('root');
const sheet = document.getElementById('sheet');
const toast = document.getElementById('toast');

function render() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.getElementById('bar').innerHTML = `<span>${t('previewNote')}</span><label>${t('language')} <select id="lang">${LANG_OPTIONS}</select></label><button id="theme">${isDark() ? t('light') : t('dark')}</button>`;
  document.getElementById('lang').value = lang;
  const focused = document.activeElement?.id;
  const bottom = ['overview', 'entries', ...(settings.quickAdd ? ['add'] : []), 'budgets'];
  root.innerHTML = page === 'login' ? loginHtml() : `<a class="skip-link" href="#content">${t('skip')}</a><div class="app">
    <header class="topbar on-deep">${brand()}<span class="save-state" role="img" aria-label="${t('saved')}">${icon('check')}</span><button class="btn btn--icon" data-note aria-label="${t('alerts')}">${icon('bell')}</button></header>
    <nav class="side-nav on-deep" aria-label="${t('menu')}">${brand()}<div>${navHtml()}</div>${saved()}</nav>
    <main class="page" id="content" tabindex="-1">${PAGES[page] ? PAGES[page]() : planned(page)}</main>
    <nav class="bottom-nav" aria-label="${t('menu')}">${bottom.map((k) => `<button data-go="${k}"${k === 'add' ? ' class="bottom-nav__add"' : ''}${current(k)}>${icon(k)}${t(k === 'add' ? 'addShort' : k)}</button>`).join('')}<button id="more" aria-haspopup="dialog">${icon('menu')}${t('menu')}</button></nav></div>`;
  const picker = document.getElementById('set-lang');
  if (picker) picker.value = lang;
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  sheet.setAttribute('aria-label', t('menu'));
  sheet.innerHTML = `<div style="display:flex;justify-content:flex-end"><button class="nav-item" style="width:auto" id="close-sheet">${t('close')}</button></div>${navHtml()}`;
}

let toastTimer;
function say(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 3000);
}

document.addEventListener('click', (event) => {
  const el = event.target.closest('button');
  if (!el) return;
  if (el.dataset.go) {
    page = el.dataset.go;
    sheet.close();
    render();
    scrollTo(0, 0);
    document.getElementById('content').focus({ preventScroll: true });
  } else if (el.id === 'more') sheet.showModal();
  else if (el.id === 'close-sheet') sheet.close();
  else if (el.id === 'theme') {
    document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    render();
  } else if (el.dataset.month) {
    calendarMonth += Number(el.dataset.month);
    render();
  } else if ('note' in el.dataset) say(t('addedMsg'));
});
document.addEventListener('change', (event) => {
  const { id, checked } = event.target;
  if (id === 'lang' || id === 'set-lang') {
    lang = event.target.value;
    render();
  } else if (id === 'set-dark') {
    document.documentElement.dataset.theme = checked ? 'dark' : 'light';
    render();
  } else if (id.startsWith('set-') && event.target.type === 'checkbox') {
    settings[id.slice(4)] = checked;
    render();
  } else if (event.target.name === 'filter') {
    filter = event.target.value;
    document.getElementById('ledger').innerHTML = entriesList();
  }
});
document.addEventListener('input', (event) => {
  if (event.target.id === 'search') {
    query = event.target.value;
    document.getElementById('ledger').innerHTML = entriesList();
  }
});
document.addEventListener('submit', (event) => {
  event.preventDefault();
  const field = { 'entry-form': 'amount', 'rate-form': 'set-rate' }[event.target.id];
  if (!field) return say(t('addedMsg'));
  const input = document.getElementById(field);
  const bad = !(Number(input.value.replace(/,/g, '')) > 0);
  input.setAttribute('aria-invalid', bad);
  document.getElementById(`${field}-error`).hidden = !bad;
  if (!bad && field === 'set-rate') settings.rate = Number(input.value.replace(/,/g, '')).toLocaleString('en-US');
  if (bad) input.focus();
  else say(t('addedMsg'));
});

if (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';
render();
