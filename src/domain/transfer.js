// The rules of a transfer or currency exchange, for every form that records one.

// What is saved, or why it can't be: { problem } or { fields }. Accounts are
// optional, so an exchange can be recorded by currency alone. Two cases are not
// a transfer: the same account on both sides, and neither two accounts nor two
// currencies.
// `from` and `to` are { account, currency, amount }. An account decides the
// currency. The received amount only counts when the currency changes.
export function transferFields(from, to){
  const currency = from.account ? from.account.currency : from.currency;
  const toCurrency = to.account ? to.account.currency : to.currency;
  const isExchange = currency !== toCurrency;
  if(from.account && to.account && from.account.id === to.account.id) return { problem: 'Pick two different accounts' };
  if(!isExchange && !(from.account && to.account)){
    return { problem: 'Pick two different currencies to exchange, or two different accounts to transfer between' };
  }
  if(!(from.amount > 0)) return { problem: 'Enter an amount greater than 0' };
  if(isExchange && !(to.amount > 0)) return { problem: 'Enter the received amount in the destination currency' };
  return { fields: {
    type: 'transfer', category: 'Transfer',
    accountId: from.account ? from.account.id : null, toAccountId: to.account ? to.account.id : null,
    currency, amount: from.amount, toCurrency, toAmount: isExchange ? to.amount : from.amount,
  } };
}

// The rate that the two amounts of an exchange work out to. '' until both are known.
export function exchangeRateText(currency, sent, received){
  if(!(sent > 0 && received > 0)) return '';
  const rate = currency === 'USD' ? received / sent : sent / received;
  return '≈ ' + Math.round(rate).toLocaleString('en-US') + ' LBP per $1 on this exchange';
}
