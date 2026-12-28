import { $ } from '../utils/format.js';
import { sameValue } from './combine-changes.js';
import { syncedDocs } from './records.js';
import { lastSynced } from './storage.js';

const copy = (v) => JSON.parse(JSON.stringify(v));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);

// Where the record open in an edit form is in its list. -1 when nothing is being
// edited, or it was deleted meanwhile: saving the form then adds it as new.
export const editedIndex = (list, id) => id ? list.findIndex(x => x.id === id) : -1;

// Runs a button's action, ignoring further presses until it has finished.
// Not `disabled`, which would take the keyboard focus away.
const running = new Set();
export const isRunning = (id) => running.has(id);
export function onPress(id, action){
  $(id).addEventListener('click', async ()=>{
    if(running.has(id)) return;
    running.add(id);
    // A save that ends at once shows no coin, only one that keeps the person waiting.
    const slow = setTimeout(()=> $(id).setAttribute('aria-busy', 'true'), 150);
    try{ await action(); }
    finally{
      running.delete(id);
      clearTimeout(slow);
      $(id).removeAttribute('aria-busy');
    }
  });
}

// The id each form gave to a record that could not be saved. Trying again
// uses the same id, so even if the first attempt did reach the database
// (only its reply was lost), the record exists once.
const unsavedIds = new Map();
export const forgetUnsaved = (form) => unsavedIds.delete(form);

// Adds a record and saves it. If that fails the record is taken off the page
// again: the user was told it isn't saved, and will press Add once more.
// `listOf` finds the list inside what is saved under `key`.
export async function addRecord(form, key, listOf, fields, save){
  const list = () => listOf(syncedDocs[key].read());
  const record = { id: unsavedIds.get(form) || newId(), ...fields };
  const put = (value) => {
    const at = list().findIndex(x => x.id === record.id);
    list().splice(at === -1 ? list().length : at, at === -1 ? 0 : 1, ...(value ? [value] : []));
  };
  put(record);
  if(!(await save(record))){
    // A save can also fail because of some other record after this one did
    // get stored, so go by what is actually stored.
    const stored = (storedList(key, listOf)).find(x => x.id === record.id);
    if(!stored || !sameValue(stored, copy(record))){
      put(stored && copy(stored));
      unsavedIds.set(form, record.id);
      return false;
    }
  }
  unsavedIds.delete(form);
  return true;
}
export function storedList(key, listOf){
  const synced = lastSynced.get(key);
  return (synced && synced.value && listOf(synced.value)) || [];
}
