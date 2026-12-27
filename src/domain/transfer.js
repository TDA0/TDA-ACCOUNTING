// The rules of a transfer or currency exchange, for every form that records one.

// What is saved, or why it can't be: { problem } or { fields }.
// `from` and `to` are { account, amount }. Money always leaves one account and
// arrives in another, and each account decides the currency on its side. The
// received amount only counts when the currency changes.
export function transferFields(from, to){
  if(!from.account || !to.account) return { problem: 'Choose the account the money leaves and the account it goes to' };
  if(from.account.id === to.account.id) return { problem: 'Pick two different accounts' };
  const currency = from.account.currency, toCurrency = to.account.currency;
  const isExchange = currency !== toCurrency;
  if(!(from.amount > 0)) return { problem: 'Enter an amount greater than 0' };
  if(isExchange && !(to.amount > 0)) return { problem: 'Enter the received amount in the destination currency' };
  return { fields: {
    type: 'transfer', category: 'Transfer',
    accountId: from.account.id, toAccountId: to.account.id,
    currency, amount: from.amount, toCurrency, toAmount: isExchange ? to.amount : from.amount,
  } };
}

// The rate that the two amounts of an exchange work out to. '' until both are known.
export function exchangeRateText(currency, sent, received){
  if(!(sent > 0 && received > 0)) return '';
  const rate = currency === 'USD' ? received / sent : sent / received;
  return '≈ ' + Math.round(rate).toLocaleString('en-US') + ' LBP per $1 on this exchange';
}
