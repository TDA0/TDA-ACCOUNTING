// Asks Cloudflare Turnstile whether a person or a program is signing in. Most people see
// nothing; some are asked to tick a box. The database refuses a sign-in without the answer
// once that is turned on there (docs/OWN-DATABASE.md). Without a site key this does nothing.
import { knownError } from './plain-error.js';
import { $ } from '../utils/format.js';

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const LOAD_MS = 15000;
const ANSWER_MS = 120000; // someone may have to tick the box
const FAILED = 'The check that you are not a robot did not work. Reload the page and try again.';

let loading = null;
function load(){
  return loading ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const giveUp = () => { loading = null; script.remove(); reject(knownError(FAILED)); }; // the next press tries again
    const timer = setTimeout(giveUp, LOAD_MS);
    script.onload = () => { clearTimeout(timer); if(window.turnstile) resolve(window.turnstile); else giveUp(); };
    script.onerror = () => { clearTimeout(timer); giveUp(); };
    script.src = SCRIPT;
    document.head.append(script);
  });
}

/* Fetches the check before it is needed, so pressing the button takes no longer. */
export function prepareRobotCheck(){ if(SITE_KEY) load().catch(() => {}); }
/* The rules name this service only where it is used. */
export function setupRobotCheck(){ $('rules-robot-check').hidden = !SITE_KEY; }

/* What to send along with a sign-in, sign-up or password reset. Each answer works once. */
export async function robotCheck(){
  if(!SITE_KEY) return {};
  const turnstile = await load();
  const box = document.createElement('div');
  box.className = 'robot-check';
  document.body.append(box);
  let widget;
  try{
    const captchaToken = await new Promise((resolve, reject) => {
      const failed = () => reject(knownError(FAILED));
      setTimeout(failed, ANSWER_MS);
      widget = turnstile.render(box, {
        sitekey: SITE_KEY, appearance: 'interaction-only', retry: 'never',
        language: document.documentElement.lang, theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
        callback: resolve, 'error-callback': () => { failed(); return true; },
        'timeout-callback': failed, 'unsupported-callback': failed,
      });
    });
    return { captchaToken };
  } finally {
    if(widget) turnstile.remove(widget);
    box.remove();
  }
}
