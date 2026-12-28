import { $, CURRENCIES } from '../utils/format.js';
import { renderBarChart } from './bar-chart.js';

const WEEKDAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function renderWeekdayBreakdown(list){
  const totals = Object.fromEntries(CURRENCIES.map(c => [c, [0,0,0,0,0,0,0]]));
  list.filter(e=>e.type==='expense').forEach(e=>{
    totals[e.currency === 'USD' ? 'USD' : 'LBP'][new Date(e.date+'T00:00:00').getDay()] += e.amount;
  });
  CURRENCIES.forEach(currency => renderBarChart($('stats-weekday-' + currency.toLowerCase()), {
    groups: WEEKDAYS.map((name, i) => ({ name, label: name.slice(0, 3), values: [totals[currency][i]] })),
    series: [{ kind: 'exp', name: 'Expenses' }],
    currency,
    startAt: 'largest',
    empty: 'No expenses in this period yet.',
  }));
}
