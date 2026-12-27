// Paying a bill in one currency or in several at once, whatever its own currency is.
const round = (amount, currency) => currency === 'LBP' ? Math.round(amount) : Math.round(amount * 100) / 100;
const convert = (amount, from, to, rate) => {
  if(from === to) return amount;
  return to === 'LBP' ? amount * rate : amount / rate;
};

// `parts` is [{ currency, amount, … }]; `rate` is LBP per $1.
// What is still to pay, in the given currency. Never below zero.
export function amountLeft(bill, parts, currency, rate){
  const left = parts.reduce((sum, p) => sum - convert(p.amount, p.currency, bill.currency, rate), bill.amount);
  return Math.max(0, round(convert(left, bill.currency, currency, rate), currency));
}

// How much the parts are above (+) or below (-) the bill, in its own currency.
// Amounts are rounded to a cent or a pound, so a difference that small is none.
export function paymentDifference(bill, parts, rate){
  const paid = parts.reduce((sum, p) => sum + convert(p.amount, p.currency, bill.currency, rate), 0);
  const mixed = parts.some(p => p.currency !== bill.currency);
  const slack = !mixed ? 0.005 : bill.currency === 'LBP' ? Math.max(1, rate * 0.01) : 0.01;
  const difference = paid - bill.amount;
  return Math.abs(difference) <= slack ? 0 : difference;
}
