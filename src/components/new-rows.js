// A row that was just added opens in its place and glows gold for a moment, so it is easy to find.
import { play } from './motion.js';

const GLOW = 1800; // ms
const MANY = 3; // more than this at once is a restore or another account, not something just added
// A little wider than the row, so its words do not touch the edge.
const glow = (color) => ({ backgroundColor: color, boxShadow: `-8px 0 0 ${color}, 8px 0 0 ${color}` });
const lists = new WeakMap(); // list -> { ids, added: id -> when it was first shown }

/* Call after a list was drawn, with the ids of everything in the data, shown or not. */
export function showNewRows(list, ids) {
  // A list out of sight waits, so the row still glows when its page is opened.
  if (!list.getClientRects().length) return;
  const before = lists.get(list);
  const added = before?.added ?? new Map();
  const fresh = before ? ids.filter((id) => !before.ids.has(id)) : [];
  if (fresh.length <= MANY) fresh.forEach((id) => added.set(id, performance.now()));
  lists.set(list, { ids: new Set(ids), added });

  for (const [id, since] of added) {
    const elapsed = performance.now() - since;
    if (elapsed > GLOW) { added.delete(id); continue; }
    const row = list.querySelector(`[data-id="${CSS.escape(id)}"]`)?.closest('.ledger-row, .bill-row, .acct-item, .rec-item, .cat-item, .budget-item, .birthday-row, .job-row, .adm-msg');
    if (!row) continue;
    // The list may be drawn again meanwhile: the new row goes on from where the old one was.
    const moves = [
      play(row, [{ height: 0, minHeight: 0, paddingBlock: 0, opacity: 0, overflow: 'hidden' }, { height: `${row.offsetHeight}px`, opacity: 1, overflow: 'hidden' }], { duration: 320 }),
      play(row, [glow('color-mix(in oklab, var(--accent) 45%, transparent)'), glow('transparent')], { duration: GLOW, easing: 'ease-in' }),
    ];
    moves.forEach((move) => { if (move) move.currentTime = elapsed; });
  }
}
