// Loads the built site in a real browser against a fake, in-memory Supabase.
// Nothing here contacts the live site, the live database or any other host:
// every request is answered locally or blocked.
const path = require('node:path');
const { chromium } = require('playwright');

const ORIGIN = 'https://tda.test';
// Built with `vite build --mode test`, which swaps supabase-js for window.supabase below.
const SITE = path.join(__dirname, '..', '..', 'dist-test');
const { siteFile } = require('../support/site-files');

// Runs in the page instead of the supabase-js library.
function installFakeSupabase({ user, kv, notifications, admin, users, userEntries, answers: custom, banInfo }){
  window.__calls = [];
  window.__tracked = [];
  window.__rpcs = [];
  window.__tables = [];
  const answers = {
    whoami: () => ({ isAdmin: !!admin, secondStep: true }),
    list_users: () => ({ users }),
    get_user_data: () => ({ entries: userEntries })
  };
  // Per-action replies as data, taken one by one; the last one repeats.
  const reply = (action) => {
    const list = custom && custom[action];
    if(!list) return answers[action] ? answers[action]() : {};
    return list.length > 1 ? list.shift() : list[0];
  };
  const query = (table) => {
    window.__tables.push(table);
    let key = null;
    const saved = async () => ({ data: [{ updated_at: '2026-01-01T00:00:00+00:00' }], error: null });
    const q = {
      select: () => q,
      order: () => q,
      eq: (col, value) => { if(col === 'key') key = value; return q; },
      limit: async () => ({ data: [], error: null }),
      maybeSingle: async () => ({ data: key in kv ? { value: kv[key] } : null, error: null }),
      // index.html saves with insert(row).select() or update(row).eq(…).select().
      insert: (row) => { kv[row.key] = row.value; return { select: saved }; },
      update: (row) => {
        const u = { eq: (col, value) => { if(col === 'key') kv[value] = row.value; return u; }, is: () => u, select: saved };
        return u;
      }
    };
    return q;
  };
  const presence = {};
  window.__presence = presence;
  const client = {
    from: query,
    realtime: { setAuth: async () => {} },
    rpc: async (name) => { window.__rpcs.push(name); return { data: { my_notifications: notifications, my_ban_info: banInfo }[name] ?? null, error: null }; },
    functions: {
      invoke: async (_name, { body }) => {
        window.__calls.push(body);
        const data = reply(body.action);
        // supabase-js reports any other status as a generic error holding the response.
        if(data.status) return { data: null, error: { message: 'non-2xx', context: { json: async () => data.body } } };
        return { data, error: null };
      }
    },
    auth: {
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }) },
      onAuthStateChange(){},
      getSession: async () => ({ data: { session: { user, access_token: 'a', refresh_token: 'r' } } }),
      getUser: async () => (window.__banned ? { data: { user: null }, error: { message: 'User is banned' } } : { data: { user }, error: null }),
      updateUser: async (change) => {
        window.__passwordChange = change;
        return { error: change.current_password === 'my old password' ? null : { code: 'current_password_mismatch', message: 'refused' } };
      },
      signOut: async () => ({ error: null })
    },
    channel(_name, options){
      window.__channel = options.config;
      const listeners = [];
      const channel = {
        on(_type, _filter, fn){ listeners.push(fn); return channel; },
        subscribe(fn){ setTimeout(() => fn('SUBSCRIBED'), 0); return channel; },
        presenceState: () => presence,
        async track(payload){
          window.__tracked.push(payload);
          presence[options.config.presence.key] = [payload];
          listeners.forEach(fn => fn());
        },
        unsubscribe(){}
      };
      window.__syncPresence = () => listeners.forEach(fn => fn());
      return channel;
    }
  };
  window.supabase = { createClient: () => client };
}

async function openApp(browser, state){
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if(url.startsWith(ORIGIN + '/')) return route.fulfill(siteFile(SITE, new URL(url).pathname));
    return route.abort();
  });
  await page.addInitScript(installFakeSupabase, {
    user: { id: 'me', email: 'me@example.test', created_at: '2026-01-01T00:00:00Z' },
    kv: { profile: { username: 'Me' } }, notifications: [], admin: false, users: [], userEntries: [],
    ...state
  });
  await page.goto(ORIGIN + '/');
  await page.waitForFunction(() => window.__tracked.length > 0);
  return { page, pageErrors };
}

const showTab = (page, tab) => page.evaluate(name => {
  let btn = document.querySelector(`.tab-btn[data-tab="${name}"]`);
  if(!btn){ btn = document.createElement('button'); btn.className = 'tab-btn'; btn.dataset.tab = name; document.body.append(btn); }
  btn.click();
}, tab);

module.exports = { chromium, openApp, showTab };
