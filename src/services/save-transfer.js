// Saves a transfer together with its fee, in one go, for every form that records one.
import { ownId, withFee } from '../domain/transfer-fee.js';
import { ENTRIES_KEY, state } from '../state.js';
import { addRecord, newId } from './add-record.js';
import { saveEntries } from './records.js';

const all = (list) => list;

/* Adds a transfer. `fee` is what the sending account paid on top, or 0,
   and `rate` the exchange rate kept with it. */
export async function addTransfer(form, fields, fee, rate){
  let transfer = null;
  const ok = await addRecord(form, ENTRIES_KEY, all, fields, (record)=>{
    transfer = record;
    state.entries = withFee(state.entries, transfer, fee, rate);
    return saveEntries('Transfer saved');
  });
  // Without its transfer, the fee was not stored either.
  if(!ok) state.entries = withFee(state.entries, transfer, 0);
  return ok;
}

/* Changes a transfer, and adds, changes or removes its fee. */
export function updateTransfer(transfer, fee, rate){
  const changed = { ...transfer, id: ownId(transfer, 'transfer', newId) };
  state.entries = withFee(state.entries.map(e => e.id === transfer.id ? changed : e), changed, fee, rate);
  return saveEntries('Transfer updated');
}
