// The PIN that opens the app on this device. It keeps people who hold the phone or
// computer out of the app; it is not a second password, and other devices have their own.
// Kept in localStorage and never sent anywhere: a salted hash, how long to stay open,
// the username to greet, and the wrong tries, so that a reload does not give new ones.
import { myProfile } from '../state.js';
import { activeOwner } from './storage.js';

export const LENGTHS = [4, 6];
const ROUNDS = 310000; // makes guessing slow, and still takes well under a second on a phone
const FREE_TRIES = 5;
const WAITS_MS = [30e3, 60e3, 5 * 60e3, 15 * 60e3]; // after the fifth wrong try, the sixth, …

const keyOf = (owner) => 'tda_pin:' + owner;
/* The saved PIN of the account in use (or of this device, without an account), or null. */
export function savedPin(owner = activeOwner()){
  try{
    const pin = JSON.parse(localStorage.getItem(keyOf(owner)));
    return pin && LENGTHS.includes(pin.length) && pin.hash ? pin : null;
  }catch{ return null; }
}
const write = (pin, owner = activeOwner()) => localStorage.setItem(keyOf(owner), JSON.stringify(pin));
export function removePin(owner = activeOwner()){
  try{ localStorage.removeItem(keyOf(owner)); }catch{ /* storage is blocked: nothing was kept */ }
}
export const isPinKey = (key) => key === keyOf(activeOwner());

const toText = (bytes) => btoa(String.fromCharCode(...bytes));
const fromText = (text) => Uint8Array.from(atob(text), c => c.charCodeAt(0));
async function hashOf(digits, salt){
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(digits), 'PBKDF2', false, ['deriveBits']);
  return toText(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, key, 256)));
}

/* Sets or replaces the PIN. Throws when this browser cannot keep it. */
export async function savePin(digits){
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const pin = { length: digits.length, salt: toText(salt), hash: await hashOf(digits, salt), minutes: savedPin()?.minutes ?? 1, lockedAt: savedPin()?.lockedAt, name: myProfile.username, tries: 0, until: 0 };
  write(pin);
}
/* Keeps the username beside the PIN: the lock screen comes before the profile is loaded. */
export function noteName(name){
  const pin = savedPin();
  if(!pin || pin.name === name) return;
  try{ write({ ...pin, name }); }catch{ /* storage is full: the screen greets without it */ }
}
export function setMinutes(minutes){
  const pin = savedPin();
  if(pin) write({ ...pin, minutes });
}

// When someone last pressed the lock: the other open tabs lock when they see it change.
let seenLock = 0;
export function noteLocked(){
  seenLock = Date.now();
  try{ write({ ...savedPin(), lockedAt: seenLock }); }catch{ /* storage is full: this tab locks all the same */ }
}
/* Whether the lock was pressed in another tab since the last time this was asked. */
export function lockedElsewhere(){
  const at = savedPin()?.lockedAt ?? 0, news = at > seenLock;
  seenLock = Math.max(seenLock, at);
  return news;
}

/* How long the next try has to wait, in milliseconds. */
export function waitLeft(pin = savedPin()){
  // Never longer than the longest wait, also when the device's clock was set back.
  return pin ? Math.min(Math.max(0, pin.until - Date.now()), WAITS_MS.at(-1)) : 0;
}
/* Resolves to { right } or { right: false, left } with the tries left before a wait. */
export async function checkPin(digits){
  const owner = activeOwner();
  const pin = savedPin(owner);
  if(!pin) return { right: true }; // turned off in another tab, which took the PIN
  if(waitLeft(pin)) return { right: false, left: 0 };
  // Counted before it is checked, so that closing the page in between gains nothing.
  const tries = pin.tries + 1;
  const wait = tries < FREE_TRIES ? 0 : WAITS_MS[Math.min(tries - FREE_TRIES, WAITS_MS.length - 1)];
  write({ ...pin, tries, until: wait ? Date.now() + wait : 0 }, owner);
  const right = await hashOf(digits, fromText(pin.salt)) === pin.hash;
  if(right && savedPin(owner)) write({ ...savedPin(owner), tries: 0, until: 0 }, owner);
  return { right, left: Math.max(0, FREE_TRIES - tries) };
}

/* 0000, 1234 and 4321 are the first that anyone tries. */
export function isEasyPin(digits){
  const steps = new Set([...digits].slice(1).map((d, i) => d - digits[i]));
  return steps.size === 1 && [0, 1, -1].includes([...steps][0]);
}
export function randomPin(length){
  for(;;){
    // Bytes from 250 on are left out, or the low digits would come up more often.
    const digits = [...crypto.getRandomValues(new Uint8Array(64))].filter(b => b < 250).slice(0, length).map(b => String(b).at(-1)).join('');
    if(digits.length === length && !isEasyPin(digits)) return digits;
  }
}
