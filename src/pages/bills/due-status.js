// How the days and months of the bills calendar are marked, and how amounts are written there.
import { shortAmount } from '../../utils/format.js';

export const STATUS_WORD = { overdue: 'Overdue', open: 'Still to pay', missed: 'Not marked paid', paid: 'Paid' };

/* Of several bills together: the one that needs the most attention. Paid only once all are. */
export const statusOf = (items) => Object.keys(STATUS_WORD).find((status) => items.some((item) => item.status === status));

/* "4.5M LBP", not "4.50M LBP". The exact amount stands beside the bill. */
export const dueAmount = (n, currency, wholeBelow) => shortAmount(n, currency, wholeBelow).replace(/(\.\d)0(?=[KMB])/, '$1');
