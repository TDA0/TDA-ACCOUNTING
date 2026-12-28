import { state } from '../../state.js';
import { fetchJsonRobust } from '../../services/fetch-json.js';

// Coinbase's public price list: free, no key, open to browsers, and one
// request holds every coin and currency. For information only; nothing here is stored.
const PRICES_URL = 'https://api.coinbase.com/v2/exchange-rates?currency=USD';
// The coins with a box of their own on Overview.
export const COINS = [
  { code: 'BTC', name: 'Bitcoin', icon: 'bitcoin' },
  { code: 'ETH', name: 'Ethereum', icon: 'ethereum' },
  { code: 'USDT', name: 'Tether', icon: 'tether' },
  { code: 'BNB', name: 'BNB', icon: 'bnb' },
  { code: 'SOL', name: 'Solana', icon: 'solana' },
  { code: 'XRP', name: 'XRP', icon: 'xrp' },
];
// These are only in the calculator.
export const MORE_COINS = [
  { code: 'USDC', name: 'USD Coin' },
  { code: 'DOGE', name: 'Dogecoin' },
  { code: 'ADA', name: 'Cardano' },
  { code: 'TON', name: 'Toncoin' },
  { code: 'LTC', name: 'Litecoin' },
  { code: 'SHIB', name: 'Shiba Inu' },
];
export const MONEY = [
  { code: 'USD', name: 'US dollar' },
  { code: 'LBP', name: 'Lebanese pound' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'British pound' },
  { code: 'SAR', name: 'Saudi riyal' },
  { code: 'AED', name: 'UAE dirham' },
  { code: 'QAR', name: 'Qatari riyal' },
  { code: 'KWD', name: 'Kuwaiti dinar' },
  { code: 'TRY', name: 'Turkish lira' },
  { code: 'CAD', name: 'Canadian dollar' },
  { code: 'AUD', name: 'Australian dollar' },
];

// The last good prices in USD, by code. They stay when a refresh fails.
let prices = {};
export async function loadPrices(){
  const rates = (await fetchJsonRobust(PRICES_URL))?.data?.rates || {};
  const found = {};
  for(const { code } of [...COINS, ...MORE_COINS, ...MONEY]){
    // The list says how much of it one dollar buys; the price is the inverse.
    const price = 1 / Number(rates[code]);
    if(Number.isFinite(price) && price > 0) found[code] = price;
  }
  if(!COINS.some(({ code }) => found[code])) throw new Error('Crypto prices unavailable');
  prices = found;
}
/* What one unit is worth in USD, or undefined when that is not known. LBP follows the user's own rate. */
export const priceInUSD = (code) => code === 'USD' ? 1 : code === 'LBP' ? 1 / state.currentExchangeRate : prices[code];
