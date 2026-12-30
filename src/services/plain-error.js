// What people read when something fails. The words of the database and the browser are
// technical and can say more than a stranger should know, so only known problems are named.
const NO_CONNECTION = 'No connection. Check your internet and try again.';
const TOO_MANY = 'Too many tries. Wait a few minutes and try again.';
const BY_CODE = {
  invalid_credentials: 'Invalid login credentials',
  email_not_confirmed: 'Email not confirmed',
  user_already_exists: 'User already registered',
  email_exists: 'User already registered',
  email_address_invalid: 'Enter a valid email address.',
  weak_password: 'Choose a stronger password.',
  same_password: 'The new password must differ from the old one.',
  current_password_mismatch: 'That is not your current password.',
  mfa_verification_failed: 'That code is not right. Type the newest one from the app.',
  captcha_failed: 'The check that you are not a robot did not work. Reload the page and try again.',
  over_request_rate_limit: TOO_MANY,
  over_email_send_rate_limit: TOO_MANY,
};

/* An error whose words were written for the person who reads them. */
export const knownError = (words, more) => Object.assign(new Error(words), { isKnown: true, ...more });

export function plainError(e, otherwise = 'Something went wrong. Try again.'){
  if(e?.isKnown) return e.message;
  if(Object.hasOwn(BY_CODE, e?.code ?? '')) return BY_CODE[e.code];
  if(e?.name === 'AuthRetryableFetchError' || e?.name === 'FunctionsFetchError' || /failed to fetch|networkerror|load failed/i.test(e?.message ?? '')) return NO_CONNECTION;
  return otherwise;
}
