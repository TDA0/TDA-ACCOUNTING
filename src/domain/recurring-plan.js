// What the recurring transactions add up to: over the next days, and in an average month.
// The two currencies always stay apart.
import { addDays, datesToCome, recurringEnded } from './recurring-dates.js';

const A_MONTH = { daily: 365 / 12, weekly: 365 / 7 / 12, monthly: 1, yearly: 1 / 12 };
const running = (rules) => rules.filter((rule) => rule.active && !recurringEnded(rule));
const noMoney = () => ({ USD: 0, LBP: 0 });
const directionOf = (rule) => (rule.type === 'expense' ? 'out' : 'in');

/* The payments of each of the next `count` days, today first. What is due but still
   waits, for money or for an account, belongs to today. */
export function comingDays(rules, today, count){
  const days = Array.from({ length: count }, (_, i) => ({ date: addDays(today, i), payments: [], in: noMoney(), out: noMoney() }));
  const place = new Map(days.map((day, i) => [day.date, i]));
  for(const rule of running(rules)){
    for(const date of datesToCome(rule, addDays(today, count))){
      const day = days[place.get(date) ?? 0];
      day.payments.push(rule);
      day[directionOf(rule)][rule.currency] += Number(rule.amount) || 0;
    }
  }
  return days;
}
export function sumOfDays(days){
  const sum = { in: noMoney(), out: noMoney() };
  for(const day of days) for(const way of ['in', 'out']) for(const currency of ['USD', 'LBP']) sum[way][currency] += day[way][currency];
  return sum;
}

/* Each running rule spread evenly over the year, per currency:
   { currency, in, out, categories: [[name, amount]] }, the largest expense first. */
export function averageMonth(rules){
  return ['USD', 'LBP'].map((currency) => {
    const month = { currency, in: 0, out: 0 };
    const spent = new Map();
    for(const rule of running(rules)){
      if(rule.currency !== currency) continue;
      const amount = (Number(rule.amount) || 0) * (A_MONTH[rule.frequency] ?? 1);
      month[directionOf(rule)] += amount;
      if(rule.type === 'expense') spent.set(rule.category, (spent.get(rule.category) || 0) + amount);
    }
    return { ...month, categories: [...spent].sort((a, b) => b[1] - a[1]) };
  }).filter((month) => month.in || month.out);
}
