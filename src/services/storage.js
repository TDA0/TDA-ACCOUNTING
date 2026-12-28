import { state } from '../state.js';
import { supabaseClient } from '../config.js';
import { copyOf, emptyLike, mergeValue, sameValue } from './combine-changes.js';
import { $ } from '../utils/format.js';
import { toast } from '../components/toast.js';
import { syncedDocs } from './records.js';
import { scheduleSyncRender } from '../layout/refresh-pages.js';

// ---------- storage adapter ----------
// Priority: Supabase (when logged in) -> window.storage (when the page
// host offers it) -> localStorage (plain hosted/downloaded file, no account).
// This keeps every save/load call in the rest of the app unchanged
// regardless of where the data actually ends up.
export const hasHostStorage = () => (typeof window.storage !== 'undefined' && window.storage && typeof window.storage.get === 'function');

// Saving never overwrites blindly. Every load remembers what was stored
// and its version; a save only goes through while that version is still
// the stored one. If another device or tab saved in between, the two sets
// of changes are combined (see mergeValue) and saved together. A key that
// failed to load has no remembered version, so it can't be saved at all.
//
// A backend has read(key) -> {value, version} (value undefined when
// nothing is stored yet) and write(key, value, version) -> the new
// version, or WRITE_CONFLICT if the stored version isn't the given one.
const WRITE_CONFLICT = Symbol('conflict');
const NOTHING_STORED = Symbol('nothing stored');

// The account whose data this page holds: a user id, 'local', or null
// before the app starts. It never changes during the life of the page —
// switching accounts reloads it (see enterApp).
state.appOwner = null;
export const activeOwner = () => (supabaseClient && state.currentUser) ? state.currentUser.id : 'local';
function assertOwner(){
  if(!state.appOwner || activeOwner() !== state.appOwner) throw new Error('The signed-in account changed');
}

// These settings are plain text rather than JSON.
const PLAIN_TEXT_KEYS = ['fuelSourcePref', 'holidayApiSource', 'calendarificApiKey'];
const decodeStored = (key, raw) => PLAIN_TEXT_KEYS.includes(key) ? raw : JSON.parse(raw);
const encodeStored = (key, value) => PLAIN_TEXT_KEYS.includes(key) ? String(value) : JSON.stringify(value);

const cloudBackend = {
  async read(key){
    const { data, error } = await supabaseClient
      .from('kv_store').select('value,updated_at')
      .eq('user_id', state.appOwner).eq('key', key)
      .maybeSingle();
    if(error) throw error;
    if(data) return { value: data.value === null ? undefined : data.value, version: { at: data.updated_at } };
    // With a dead session the database answers "no rows" rather than
    // failing, which must not be mistaken for an empty account.
    const { data: auth } = await supabaseClient.auth.getSession();
    if(!auth || !auth.session || auth.session.user.id !== state.appOwner) throw new Error('The session has ended');
    return { value: undefined, version: NOTHING_STORED };
  },
  async write(key, value, version){
    // Microseconds are random so two devices never produce the same version.
    const stamp = new Date().toISOString().replace('Z', String(Math.floor(Math.random() * 1000)).padStart(3, '0') + 'Z');
    const table = supabaseClient.from('kv_store');
    if(version === NOTHING_STORED){
      const { data, error } = await table
        .insert({ user_id: state.appOwner, key, value, updated_at: stamp }).select('updated_at');
      if(error && error.code === '23505') return WRITE_CONFLICT; // another device created it first
      if(error) throw error;
      return { at: data[0].updated_at };
    }
    let update = table.update({ value, updated_at: stamp }).eq('user_id', state.appOwner).eq('key', key);
    update = version.at === null ? update.is('updated_at', null) : update.eq('updated_at', version.at);
    const { data, error } = await update.select('updated_at');
    if(error) throw error;
    return data.length ? { at: data[0].updated_at } : WRITE_CONFLICT;
  }
};

// Both kinds of local storage use the stored text itself as the version.
function textBackend(getText, setText){
  const versionOf = (raw) => raw === null ? NOTHING_STORED : raw;
  return {
    async read(key){
      const raw = await getText(key);
      const value = raw === null ? undefined : decodeStored(key, raw);
      return { value: value === null ? undefined : value, version: versionOf(raw) };
    },
    async write(key, value, version){
      // No await between the check and the write when getText is
      // synchronous, so two tabs can't slip in between each other.
      const current = getText(key);
      if(versionOf(current instanceof Promise ? await current : current) !== version) return WRITE_CONFLICT;
      const raw = encodeStored(key, value);
      const res = setText(key, raw);
      if(res instanceof Promise && !(await res)) throw new Error('The browser refused to store the data');
      return raw;
    }
  };
}
const hostBackend = textBackend(
  async (key) => { const r = await window.storage.get(key, false); return r ? r.value : null; },
  async (key, raw) => window.storage.set(key, raw, false));
const browserBackend = textBackend(
  (key) => localStorage.getItem('accounting:' + key),
  (key, raw) => localStorage.setItem('accounting:' + key, raw));
const backend = () => (supabaseClient && state.currentUser) ? cloudBackend : hasHostStorage() ? hostBackend : browserBackend;

const READ_TIMEOUT_MS = 20000;
const WRITE_TIMEOUT_MS = 60000; // receipts can make a save large
const READ_RETRY_DELAYS_MS = [500, 1500];
function withTimeout(promise, ms){
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(()=> reject(new Error('The request timed out')), ms); });
  return Promise.race([promise, timeout]).finally(()=> clearTimeout(timer));
}
async function readWithRetry(key){
  for(let attempt = 0; ; attempt++){
    try{
      return await withTimeout(backend().read(key), READ_TIMEOUT_MS);
    }catch(e){
      assertOwner();
      if(attempt >= READ_RETRY_DELAYS_MS.length) throw e;
      await new Promise(r => setTimeout(r, READ_RETRY_DELAYS_MS[attempt]));
    }
  }
}

export const lastSynced = new Map();     // key -> {value, version} as last loaded or saved
export const failedLoads = new Set();    // keys whose latest load failed
const saveQueues = new Map();     // key -> promise of the latest save, so saves of one key never overlap
export function markLoadFailed(key){
  lastSynced.delete(key);
  failedLoads.add(key);
}

export const store = {
  async get(key){
    const value = await this.getCopy(key);
    return value === undefined ? null : { key, value: encodeStored(key, value), shared: false };
  },
  // The stored value itself instead of as text, undefined when there is none.
  async getCopy(key){
    assertOwner();
    try{
      const stored = await readWithRetry(key);
      assertOwner();
      lastSynced.set(key, stored);
      failedLoads.delete(key);
      return copyOf(stored.value);
    }catch(e){
      markLoadFailed(key);
      throw e;
    }
  },
  // What is in syncedDocs is read from the page when it is saved, so it needs no value.
  set(key, value){
    const save = async () => {
      try{ return await saveKey(key, value); }
      catch(e){
        // The user is told it was not saved, so the page must not go on showing
        // it, or a later save would store it silently. A newer save that is
        // already waiting still gets its chance.
        if(saveQueues.get(key) === result) revertToStored(key);
        throw e;
      }
    };
    const result = (saveQueues.get(key) || Promise.resolve()).then(save, save);
    saveQueues.set(key, result);
    const done = () => { if(saveQueues.get(key) === result) saveQueues.delete(key); };
    result.then(done, done);
    return result;
  }
};
// Lets saves that are still running finish before signing out. One action
// can save several keys in turn, hence the loop. Gives up after 5 seconds.
export async function finishPendingSaves(){
  const giveUpAt = Date.now() + 5000;
  while(saveQueues.size && Date.now() < giveUpAt) await new Promise(r => setTimeout(r, 50));
}

async function saveKey(key, value){
  const doc = syncedDocs[key];
  let conflicts = 0;
  for(let attempt = 0; attempt < 6; attempt++){
    assertOwner();
    const synced = lastSynced.get(key);
    if(!synced) throw new Error('Not saved: "' + key + '" has not been loaded');
    // Take the data as it is now, not as it was when the save was queued:
    // an earlier save may have brought in another device's changes since.
    const mine = doc ? copyOf(doc.read()) : decodeStored(key, value);
    if(!sameValue(mine, synced.value)){
      const version = await writeOnce(key, mine, synced.version);
      assertOwner();
      if(version === WRITE_CONFLICT){
        const stored = await readWithRetry(key);
        assertOwner();
        // Single settings (language, exchange rate, …): the latest choice wins.
        if(doc) conflicts += combineWithStored(doc, synced.value, mine, stored.value);
        lastSynced.set(key, stored);
        continue;
      }
      lastSynced.set(key, { value: mine, version });
    }
    if(conflicts) throw new SaveConflictError(doc.label);
    return { key, value, shared: false };
  }
  throw new Error('Not saved: another device keeps changing the same data');
}

// A write can be stored although its reply never arrives, so before calling it
// failed, look whether the data is there after all.
async function writeOnce(key, value, version){
  try{
    return await withTimeout(backend().write(key, value, version), WRITE_TIMEOUT_MS);
  }catch(e){
    assertOwner();
    const stored = await withTimeout(backend().read(key), READ_TIMEOUT_MS).catch(()=> null);
    if(stored && sameValue(stored.value, value)) return stored.version;
    throw e;
  }
}

// Brings another device's saved changes into the data on this page.
// Returns how many of this page's own changes had to give way.
function combineWithStored(doc, before, mine, stored){
  if(stored === undefined) stored = emptyLike(mine);
  const merged = mergeValue(before === undefined ? emptyLike(mine) : before, mine, stored);
  // Anything edited while the save was running sits on top of `mine`.
  const now = copyOf(doc.read());
  const current = mergeValue(mine, now, merged.value);
  doc.apply(copyOf(current.value)); // a copy: the page edits its data in place
  const conflicts = merged.conflicts + current.conflicts;
  if(conflicts) showSyncNotice(doc.label);
  scheduleSyncRender();
  return conflicts;
}

// Puts back what is stored for a key, after a change to it could not be saved.
export function revertToStored(key){
  const synced = lastSynced.get(key);
  const doc = syncedDocs[key];
  if(!synced || !doc) return;
  const value = synced.value === undefined ? emptyLike(doc.read()) : synced.value;
  doc.apply(copyOf(value));
  scheduleSyncRender();
}

class SaveConflictError extends Error {
  constructor(label){
    super('Not saved: ' + label + ' changed on another device');
    this.isSaveConflict = true;
  }
}
// For the catch block of every save function.
export function saveFailed(e, message){
  toast(e && e.isSaveConflict ? 'Changed on another device — not saved' : message, true);
}
function showSyncNotice(label){
  $('sync-notice-text').textContent = 'Some changes to your ' + label + ' were not saved, because the same item was already changed on another device or tab. The saved version is shown now. If you still want your change, make it again and save.';
  $('sync-notice').hidden = false;
}
