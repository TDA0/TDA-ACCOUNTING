// The screen between the password and the account, for people with two-step sign-in.
import { finishOpening, waitOn } from '../../components/loading.js';
import { supabaseClient } from '../../config.js';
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
  $('code-input').value = '';
  answer?.(passed);
  answer = null;
}

/* Resolves to true once the account may be opened, at once when it needs no code. */
export async function passSecondStep(){
  if(!(await owesCode())) return true;
  await finishOpening(); // the question must not be behind the loading screen
  showError('');
  $('auth-screen').style.display = 'none';
  $('code-screen').style.display = 'grid';
  $('code-input').focus();
  return new Promise(resolve => { answer = resolve; });
}

async function submitCode(){
  const code = codeIn($('code-input').value);
  if(!code){ showError('Type the 6 digits from the app.'); $('code-input').focus(); return; }
  showError('');
  const done = waitOn($('code-submit'), 'Checking…');
  try{
    await giveCode(code);
    closeCodeScreen(true);
  }catch(e){
    showError(codeProblem(e));
    $('code-input').select();
  }
  done();
}

export function setupCodeScreen(){
  $('code-form').addEventListener('submit', (ev)=>{ ev.preventDefault(); submitCode(); });
  $('code-input').addEventListener('input', ()=>{ if(codeIn($('code-input').value) && !$('code-submit').disabled) submitCode(); });
  $('code-leave').addEventListener('click', async ()=>{
    await supabaseClient.auth.signOut({ scope: 'local' });
    location.reload();
  });
}
