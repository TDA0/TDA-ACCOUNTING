// The screen between the password and the account, for people with two-step sign-in.
import { acceptCode, clearCode, refuseCode, setupCodeBoxes } from '../../components/code-boxes.js';
import { fadeOpening, leaveScreen, waitOn } from '../../components/loading.js';
import { SUPPORT_EMAIL, supabaseClient } from '../../config.js';
import { codeIn, codeProblem, giveCode, owesCode } from '../../services/second-step.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { viewAsTarget } from '../admin/view-as-banner.js';

let answer = null;

function showError(words){
  $('code-error').textContent = words;
  $('code-error').hidden = !words;
}
/* Also called when the session ends while the screen is open. */
export function closeCodeScreen(passed = false){
  if(passed) leaveScreen($('code-screen'), { fades: state.appOwner !== null }); // over the open page it only fades
  $('code-screen').style.display = 'none';
  clearCode($('code-input'));
  answer?.(passed);
  answer = null;
}

/* Resolves to true once the account may be opened, at once when it needs no code. */
export async function passSecondStep(user){
  if(!(await owesCode())) return true;
  const answered = ask(user);
  await fadeOpening(); // the question stands ready below the loading screen
  return answered;
}

/* Over the open app, when an admin's pause has ended: from then on the database refuses
   every save. What is being typed is still there afterwards. */
export async function askCodeAgain(user){
  if(answer || !(await owesCode(user)) || answer) return;
  const covered = [$('main-app'), ...document.querySelectorAll('.modal-overlay.open')].map(el => [el, el.style.display]);
  const top = window.scrollY;
  covered.forEach(([el]) => { el.style.display = 'none'; });
  if(!(await ask(user))) return; // signed out: the page starts afresh
  covered.forEach(([el, display]) => { el.style.display = display; });
  window.scrollTo({ top, behavior: 'instant' });
}

function ask(user){
  showError('');
  $('code-email').textContent = user.email ?? '';
  $('code-lost').open = false;
  // An admin in this account has no code for it, but their own account to go back to.
  $('code-leave').textContent = viewAsTarget() === user.id ? 'Back to my account' : 'Use another account';
  $('auth-screen').style.display = 'none';
  $('code-screen').style.display = 'grid';
  $('code-input').focus({ preventScroll: true });
  return new Promise(resolve => { answer = resolve; });
}

async function submitCode(){
  if($('code-submit').disabled) return;
  const code = codeIn($('code-input').value);
  if(!code){ showError('Type the 6 digits from the app.'); $('code-input').focus(); return; }
  showError('');
  const done = waitOn($('code-submit'), 'Checking…');
  try{
    await giveCode(code);
    await acceptCode($('code-input'));
    closeCodeScreen(true);
  }catch(e){
    showError(codeProblem(e));
    refuseCode($('code-input'));
  }
  done();
}

export function setupCodeScreen(){
  setupCodeBoxes($('code-input'), submitCode);
  $('code-write').href = 'mailto:' + SUPPORT_EMAIL;
  $('code-form').addEventListener('submit', (ev)=>{ ev.preventDefault(); submitCode(); });
  $('code-leave').addEventListener('click', async ()=>{
    if(state.currentUser && viewAsTarget() === state.currentUser.id){ $('imp-return').click(); return; }
    await supabaseClient.auth.signOut({ scope: 'local' });
    location.reload();
  });
}
