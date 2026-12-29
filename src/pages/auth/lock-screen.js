// The screen that asks for the PIN: before the account is opened, and over the open
// page when it locks. The page below stays as it is, so nothing being typed is lost.
import { COVERED_AFTER, fadeOpening, startOpening, waitOn } from '../../components/loading.js';
import { play, scrollStyle, unfold } from '../../components/motion.js';
import { supabaseClient } from '../../config.js';
import { isPinKey, noteLocked, removePin, savedPin } from '../../services/pin.js';
import { finishPendingSaves } from '../../services/storage.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { createPinQuestion } from './pin-question.js';

let question;
let covered = null; // what the screen made unusable, while it is open
let focusedBefore = null;
let answer = null; // tells passPin how it ended

function showHelp(open){
  $('lock-help').hidden = !open;
  $('lock-forgot').setAttribute('aria-expanded', String(open));
}
// On a small phone the help opens below the edge of the screen.
const bringHelpIntoView = () => $('lock-help').scrollIntoView({ behavior: scrollStyle(), block: 'nearest' });
function open(){
  const user = state.currentUser;
  covered = [...document.body.children].filter(el => !el.inert && !['lock-screen', 'opening'].includes(el.id));
  focusedBefore = document.activeElement;
  covered.forEach(el => { el.inert = true; });
  document.documentElement.classList.add('is-locked');
  // Never the email: anyone who picks up the device can read this.
  const name = savedPin()?.name;
  $('lock-who').textContent = name || 'Welcome back';
  $('lock-who').translate = !name;
  $('lock-help-words').textContent = user
    ? 'Sign out and sign in again with your password. The PIN is then off, and you can choose a new one in Settings. What is saved in your account stays.'
    : 'Without an account, nobody can reset the PIN. Keep trying: after a few wrong tries you only have to wait a little, and nothing is ever deleted.';
  $('lock-leave').textContent = user ? 'Sign out' : 'Back to the sign-in page';
  showHelp(false);
  const screen = $('lock-screen');
  screen.classList.remove('is-open');
  screen.hidden = false;
  question.start();
  screen.focus({ preventScroll: true });
}

/* Also called when the session ends while the screen is open. */
export function closeLockScreen(passed = false){
  if(!covered) return;
  question.end();
  covered.forEach(el => { el.inert = false; });
  covered = null;
  document.documentElement.classList.remove('is-locked');
  focusedBefore?.focus?.({ preventScroll: true });
  const screen = $('lock-screen');
  const done = () => { if(!covered) screen.hidden = true; };
  screen.classList.add('is-open');
  // Before the account is open there is only an empty page below: the coin takes over. Later,
  // the page is uncovered through a circle that grows from the lock.
  const opensAccount = passed && answer;
  if(opensAccount) startOpening('now');
  const reveal = passed ? play(screen, [{ '--hole': '0px' }, { '--hole': opensAccount ? '0px' : '150vmax' }], { duration: opensAccount ? COVERED_AFTER : 600, easing: 'cubic-bezier(0.6, 0, 0.3, 1)', fill: 'both' }) : null;
  if(reveal){
    // The timer covers a tab that goes to the background, where animations stop.
    Promise.race([reveal.finished, new Promise(ended => { setTimeout(ended, 800); })]).then(()=>{ done(); reveal.cancel(); });
  } else done();
  answer?.(passed);
  answer = null;
}

/* Resolves to true once the account may be opened, at once when it has no PIN here. */
export async function passPin(){
  if(!savedPin()) return true;
  if(!covered) open();
  const answered = new Promise(resolve => { answer = resolve; });
  await fadeOpening(); // the question stands ready below the loading screen
  return answered;
}
/* Locks the open app here and in the other tabs. Does nothing without a PIN, or when it is locked already. */
export function lockNow(){
  if(covered || !savedPin()) return;
  noteLocked();
  lockThisTab();
}
/* For a tab that locks by itself: another one may be in use. */
export function lockThisTab(){
  if(covered || !savedPin()) return;
  open();
  play($('lock-screen'), [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
}
/* For someone who cannot answer the question for the PIN elsewhere. */
export function lockAndHelp(){
  lockNow();
  showHelp(true);
  bringHelpIntoView();
}

async function leave(){
  const user = state.currentUser;
  if(user){
    waitOn($('lock-leave'), 'Signing out…');
    if(state.appOwner) await finishPendingSaves();
    // The PIN goes only together with the session, and before the page that signing out opens.
    supabaseClient.auth.onAuthStateChange((event)=>{ if(event === 'SIGNED_OUT') removePin(user.id); });
    await supabaseClient.auth.signOut({ scope: 'local' }).catch(()=> {});
  }
  location.reload();
}

/* While it is open no key reaches the page below, where Escape would close a window. */
function onKey(event){
  if(!covered) return;
  event.stopImmediatePropagation();
  if(event.type !== 'keydown') return;
  if(event.key === 'Escape' || question.pad.type(event)) event.preventDefault();
}

export function setupLockScreen(){
  question = createPinQuestion({ box: $('lock-pad'), error: $('lock-error'), wait: $('lock-wait'), onRight: ()=> closeLockScreen(true) });
  for(const type of ['keydown', 'keyup']) window.addEventListener(type, onKey, true);
  $('lock-forgot').addEventListener('click', ()=>{
    showHelp($('lock-help').hidden);
    if($('lock-help').hidden) return;
    // Only once it has its full height is there room to scroll.
    Promise.resolve(unfold($('lock-help'))?.finished).then(bringHelpIntoView, ()=> {});
  });
  $('lock-leave').addEventListener('click', leave);
  $('btn-lock').addEventListener('click', lockNow);
  // Changed in another tab: ask for the PIN that counts now.
  window.addEventListener('storage', (event)=>{
    if(covered && isPinKey(event.key) && savedPin() && JSON.parse(event.oldValue ?? '{}')?.hash !== savedPin().hash) question.start();
  });
}
