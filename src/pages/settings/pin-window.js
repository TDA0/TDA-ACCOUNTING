// The window that sets, changes and turns off the PIN.
import { closeModal, openModal } from '../../components/dialogs.js';
import { createPinPad } from '../../components/pin-pad.js';
import { aside, play } from '../../components/motion.js';
import { toast } from '../../components/toast.js';
import { isEasyPin, randomPin, removePin, savePin, savedPin } from '../../services/pin.js';
import { $ } from '../../utils/format.js';
import { lockAndHelp, lockNow } from '../auth/lock-screen.js';
import { createPinQuestion } from '../auth/pin-question.js';
import { renderPinCard } from './pin-card.js';

const WORDS = {
  change: ['Change PIN', 'First type the PIN you have now.'],
  off: ['Turn off the PIN', 'Type your PIN to turn it off.'],
  choose: ['Choose a PIN', 'You type it each time you open the app here.'],
  random: ['Your random PIN', 'Remember it or write it down. You type it once in the next step.'],
  repeat: ['Type it again', 'So that you can be sure of it.'],
  done: ['PIN to open the app', ''],
};
let question, pad;
let step = null; // a key of WORDS, or null while the window is closed
let purpose = null; // what the PIN in use was asked for: 'change' or 'off'
let chosen = ''; // the new PIN, until it is typed a second time
let length = 4;

const say = (words) => { $('pin-new-error').textContent = words; $('pin-new-error').hidden = !words; };

function show(next){
  step = next;
  const [title, sub] = WORDS[step];
  $('modal-pin').firstElementChild.scrollTop = 0;
  $('pin-window-title').textContent = title;
  $('pin-window-sub').textContent = sub;
  const asks = step === 'change' || step === 'off';
  $('pin-window-ask').hidden = !asks;
  $('pin-window-new').hidden = asks || step === 'done';
  $('pin-window-done').hidden = step !== 'done';
  $('pin-length').hidden = step === 'repeat';
  $('pin-new-back').hidden = step !== 'repeat';
  $('pin-new-random').hidden = step === 'repeat';
  $('pin-new-random-words').textContent = step === 'random' ? 'Another one' : 'Random PIN';
  $('pin-new-use').hidden = step !== 'random';
  for(const button of $('pin-length').children){
    const on = Number(button.dataset.length) === length;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
  }
}
function choose(error = ''){
  chosen = '';
  show('choose');
  say(error);
  pad.reset(length);
  pad.setOff(false);
}
function makeRandom(){
  chosen = randomPin(length);
  show('random');
  say('');
  pad.reset(length);
  pad.show(chosen);
}
function askAgain(){
  show('repeat');
  say('');
  pad.reset(length);
  play($('pin-new-pad'), [{ opacity: 0.3, ...aside(document.dir === 'rtl' ? -36 : 36) }, { opacity: 1, ...aside(0) }], { duration: 300 });
}

async function onTyped(digits){
  if(step !== 'repeat'){
    if(isEasyPin(digits)){ pad.wrong(); say('That one is easy to guess. Choose another.'); return; }
    chosen = digits;
    askAgain();
    return;
  }
  if(digits !== chosen){
    choose('The two were not the same. Choose your PIN again.');
    pad.wrong();
    return;
  }
  pad.setOff(true);
  try{
    await savePin(chosen);
  }catch{
    if(step) choose('This browser could not save the PIN.');
    return;
  }
  chosen = '';
  renderPinCard();
  if(!step) return; // closed meanwhile: the PIN is on
  await pad.right();
  if(!step) return;
  show('done');
  $('pin-done-title').focus({ preventScroll: true });
}

function onAnswered(){
  if(purpose === 'change'){ length = savedPin()?.length ?? length; choose(); return; }
  removePin();
  renderPinCard();
  close();
  toast('The PIN is off');
}

/* start: 'choose' or 'random' for a first PIN, 'change' or 'off' for the one in use. */
export function openPinWindow(start){
  purpose = start;
  openModal('modal-pin');
  if(start === 'change' || start === 'off'){ show(start); question.start(); return; }
  length = 4;
  if(start === 'random') makeRandom(); else choose();
}
function close(){
  step = null;
  chosen = '';
  question.end();
  pad.reset();
  closeModal('modal-pin');
}

export function closePinWindow(){ if(step) close(); }

export function setupPinWindow(){
  question = createPinQuestion({ box: $('pin-ask-pad'), error: $('pin-ask-error'), wait: $('pin-ask-wait'), onRight: onAnswered });
  pad = createPinPad($('pin-new-pad'), onTyped);
  // The first own digit takes the place of the random PIN on the screen.
  const startOwn = ()=>{ if(step === 'random') choose(); };
  $('pin-new-pad').addEventListener('click', (event)=>{ if(event.target.closest('.pin-key')) startOwn(); }, true);
  // On the document, because a key of the pad that is switched off loses the focus.
  document.addEventListener('keydown', (event)=>{
    if(!step || step === 'done') return;
    if(/^[\d٠-٩۰-۹]$|^Backspace$/.test(event.key)) startOwn();
    if((step === 'change' || step === 'off' ? question.pad : pad).type(event)) event.preventDefault();
  });
  $('pin-length').addEventListener('click', (event)=>{
    const button = event.target.closest('button');
    if(!button) return;
    length = Number(button.dataset.length);
    if(step === 'random') makeRandom(); else choose();
  });
  $('pin-new-random').addEventListener('click', makeRandom);
  $('pin-new-use').addEventListener('click', askAgain);
  $('pin-new-back').addEventListener('click', ()=> choose());
  $('pin-ask-forgot').addEventListener('click', ()=>{ close(); lockAndHelp(); });
  $('pin-done-try').addEventListener('click', ()=>{ close(); lockNow(); });
  $('pin-done-close').addEventListener('click', close);
  $('pin-window-close').addEventListener('click', close);
  // Pressing beside the window closes it too; what was typed must not stay.
  $('modal-pin').addEventListener('click', (event)=>{ if(event.target.id === 'modal-pin') close(); });
}
