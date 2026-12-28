
// ---------- combining changes from two devices ----------
// mergeValue(before, mine, theirs) keeps what either side changed since
// `before`. When both changed the same thing differently, theirs (already
// saved) stays and it counts as a conflict, so the user can be told.
export const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// A copy of saved data, as writing it to the database and reading it back would
// give. Texts are shared, not copied: a ledger can hold many photos of receipts,
// and copying those on every save would freeze a phone for a second.
export function copyOf(v){
  if(Array.isArray(v)) return v.map(x => copyOf(x) ?? null);
  if(!isPlainObject(v)) return typeof v === 'number' && !Number.isFinite(v) ? null : v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, copyOf(x)]));
}
export function sameValue(a, b){
  if(a === b) return true;
  if(Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  if(!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length
    && keys.every(k => Object.prototype.hasOwnProperty.call(b, k) && sameValue(a[k], b[k]));
}
export function emptyLike(v){
  if(Array.isArray(v)) return [];
  return isPlainObject(v)
    ? Object.fromEntries(Object.entries(v).filter(([, x]) => Array.isArray(x)).map(([k]) => [k, []]))
    : undefined;
}
// Fields that only mean something together. Changing one of them on each
// device is a conflict: half of each would be a figure nobody entered.
const LINKED_FIELDS = [
  ['type', 'currency', 'amount', 'rate', 'accountId', 'toAccountId', 'toCurrency', 'toAmount', 'startingBalance'],
  ['frequency', 'dueDay', 'dueMonth', 'startDate', 'nextDate', 'endDate'],
  ['day', 'month', 'year']
];
export function mergeValue(before, mine, theirs, insideRecord){
  if(sameValue(mine, theirs) || sameValue(before, mine)) return { value: theirs, conflicts: 0 };
  if(sameValue(before, theirs)) return { value: mine, conflicts: 0 };
  if(Array.isArray(mine) && Array.isArray(theirs)){
    const merged = mergeLists(Array.isArray(before) ? before : [], mine, theirs);
    if(merged) return merged;
  } else if(isPlainObject(mine) && isPlainObject(theirs)){
    return mergeObjects(isPlainObject(before) ? before : {}, mine, theirs, insideRecord);
  }
  return { value: theirs, conflicts: 1 };
}
function mergeObjects(before, mine, theirs, isRecord){
  const value = {};
  let conflicts = 0;
  new Set([...Object.keys(theirs), ...Object.keys(mine)]).forEach(k => {
    const merged = mergeValue(before[k], mine[k], theirs[k], true);
    if(merged.value !== undefined) value[k] = merged.value;
    conflicts += merged.conflicts;
  });
  if(!isRecord) return { value, conflicts };
  // One record is all or nothing.
  const changed = (side, f) => !sameValue(before[f], side[f]);
  const mixed = LINKED_FIELDS.some(fields => fields.some(f => !sameValue(mine[f], theirs[f]))
    && fields.some(f => changed(mine, f)) && fields.some(f => changed(theirs, f)));
  return conflicts || mixed ? { value: theirs, conflicts: 1 } : { value, conflicts: 0 };
}
// The entry for one due date of a recurring rule, or one bill payment,
// may have been created on both devices. It must only count once.
export const occurrence = (x) => x.recurringId ? 'r|' + x.recurringId + '|' + x.occurrenceDate
  : x.billId ? 'b|' + x.billId + '|' + x.billPeriod : null;
// Lists of records match up by id (job titles by date); lists of plain
// names by the name itself. Returns null for a list that has neither.
function mergeLists(before, mine, theirs){
  const keyOf = (x) => isPlainObject(x) ? (x.id || x.date) : (typeof x === 'string' || typeof x === 'number') ? x : undefined;
  const index = (list) => new Map(list.map(x => [keyOf(x), x]));
  const lists = [before, mine, theirs].map(index);
  if(lists.some((m, i) => m.has(undefined) || m.size !== [before, mine, theirs][i].length)) return null;
  const [b, m, t] = lists;
  const theirOccurrences = new Set(theirs.map(occurrence).filter(Boolean));
  const value = [];
  let conflicts = 0;
  new Set([...t.keys(), ...m.keys()]).forEach(k => {
    if(!b.has(k) && !t.has(k) && theirOccurrences.has(occurrence(m.get(k)))) return;
    const merged = mergeValue(b.get(k), m.get(k), t.get(k), true);
    if(merged.value !== undefined) value.push(merged.value);
    conflicts += merged.conflicts;
  });
  return { value, conflicts };
}
