// Two-step sign-in: besides the password, a code from an authenticator app on the
// person's phone. Supabase makes and checks the codes; the database and the admin
// function refuse a session that still owes one.
import { supabaseClient } from '../config.js';
import { digitsIn } from '../utils/digits.js';

const checked = ({ data, error }) => { if(error) throw error; return data; };
const factorsOf = async () => checked(await supabaseClient.auth.mfa.listFactors());

/* Whether this session has given its password but not yet its code. An admin can pause
   the code for an hour; the server is asked, because a kept session does not know. `known`: the account as
   the server has just described it. */
export async function owesCode(known){
  const { data } = await supabaseClient.auth.mfa.getAuthenticatorAssuranceLevel();
  if(data?.nextLevel !== 'aal2' || data.currentLevel === 'aal2') return false;
  const user = known ?? (await supabaseClient.auth.getUser()).data?.user;
  return !(Date.parse(user?.app_metadata?.second_step_paused_until) > Date.now());
}
export const isSecondStepOn = async () => (await factorsOf()).totp.length > 0;

const confirmCode = async (factorId, code) => checked(await supabaseClient.auth.mfa.challengeAndVerify({ factorId, code }));

/* Gives the code of an account that has two-step sign-in. More than one phone can be set up. */
export async function giveCode(code){
  const { totp } = await factorsOf();
  let failed;
  for(const factor of totp){
    try{ return await confirmCode(factor.id, code); } catch(e){ failed = e; }
  }
  throw failed ?? new Error('Something went wrong. Try again.');
}

/* Starts the setup. Nothing changes for the account until finishSetup gets a right code. */
export async function startSetup(){
  const { all } = await factorsOf();
  for(const unfinished of all.filter(f => f.status !== 'verified')) checked(await supabaseClient.auth.mfa.unenroll({ factorId: unfinished.id }));
  const { id, totp } = checked(await supabaseClient.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Phone', issuer: 'TDA Accounting' }));
  return { id, picture: totp.qr_code, key: totp.secret, link: totp.uri };
}
export const finishSetup = confirmCode;

/* Asks for a code even here, so that a phone or computer left open is not enough. */
export async function turnOff(code){
  await giveCode(code);
  const { all } = await factorsOf();
  for(const factor of all) checked(await supabaseClient.auth.mfa.unenroll({ factorId: factor.id }));
  await supabaseClient.auth.refreshSession();
}

/* The six digits in what was typed, or '' when it is no code. */
export function codeIn(text){
  const digits = digitsIn(text);
  return /^\d{6}$/.test(digits) ? digits : '';
}
export const codeProblem = (e) => (e.code === 'mfa_verification_failed' ? 'That code is not right. Type the newest one from the app.' : e.message || 'Something went wrong. Try again.');
