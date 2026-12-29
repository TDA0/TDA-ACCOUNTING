// The screen between the password and the account, for people with two-step sign-in.
import { acceptCode, clearCode, refuseCode, setupCodeBoxes } from '../../components/code-boxes.js';
import { finishOpening, waitOn } from '../../components/loading.js';
import { SUPPORT_EMAIL, supabaseClient } from '../../config.js';
import { codeIn, codeProblem, giveCode, owesCode } from '../../services/second-step.js';
import { $ } from '../../utils/format.js';

let answer = null;

function showError(words){
  $('code-error').textContent = words;
  $('code-error').hidden = !words;
}
/* Also called when the session ends while the screen is open. */
export function closeCodeScreen(passed = false){
  $('code-screen').style.display = 'none';
  clearCode($('code-input'));
  answer?.(passed);
  answer = null;
}

/* Resolves to true once the account may be opened, at once when it needs no code. */
export async function passSecondStep(user){
  if(!(await owesCode())) return true;
  await finishOpening(); // the question must not be behind the loading screen
  showError('');
  $('code-email').textContent = user.email ?? '';
  $('code-lost').open = false;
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
    await supabaseClient.auth.signOut({ scope: 'local' });
    location.reload();
  });
}
