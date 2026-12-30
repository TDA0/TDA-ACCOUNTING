// Runs the real admin-actions server function against an in-memory database.
const { test, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const STAND_IN = {
  'npm:@supabase/supabase-js@2.121.0': 'export const createClient = (url, key) => { globalThis.usedKey = key; return globalThis.fakeAdminClient; };'
};
registerHooks({
  resolve: (name, context, next) => (name in STAND_IN ? { url: 'data:text/javascript,' + encodeURIComponent(STAND_IN[name]), shortCircuit: true } : next(name, context))
});

const uid = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const token = (who, aal = 'aal2') => `${who}.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.x`;
const confirmed = { email_confirmed_at: '2026-01-01T00:00:00Z' };
const users = {
  boss: { id: uid(1), email: 'boss@example.test', ...confirmed },
  helper: { id: uid(3), email: 'Helper@example.test', ...confirmed },
  second: { id: uid(4), email: 'second@example.test', ...confirmed },
  unconfirmed: { id: uid(5), email: 'boss@example.test' },
  // Everything a person can write about themselves claims to be an admin.
  climber: { id: uid(6), email: 'climber@example.test', new_email: 'boss@example.test', role: 'service_role', is_super_admin: true, ...confirmed,
    user_metadata: { isAdmin: true, role: 'admin', email: 'boss@example.test' }, identities: [{ identity_data: { email: 'boss@example.test' } }] },
  lookalike: { id: uid(7), email: 'boss@example.test.evil.test', ...confirmed },
  user: { id: uid(2), ...confirmed, email: 'user@example.test', banned_until: '2999-01-01T00:00:00Z', app_metadata: { ban_reason: 'private reason' } }
};
const admins = [{ email: 'helper@example.test' }, { email: 'second@example.test' }];
let changed;
let row, readError, beforeInsert, rpcs, rpcError, rpcAnswer, rpcInput, withPhone, factorsLeft;

// The entries row of one user, with the filters the function uses.
function kvStore(){
  const filters = [];
  let action = 'read', values;
  const matches = () => row && filters.every(([col, v]) => (col in row ? row[col] === v : true));
  const run = () => {
    if(action === 'read') return readError ? { data: null, error: readError } : { data: row, error: null };
    if(action === 'insert'){
      beforeInsert?.();
      if(row) return { data: null, error: { code: '23505', message: 'duplicate key' } };
      row = { value: values.value, updated_at: values.updated_at };
    } else {
      if(!matches()) return { data: [], error: null };
      row = { ...row, ...values };
    }
    return { data: [{ updated_at: row.updated_at }], error: null };
  };
  const q = {
    select: () => q, eq: (c, v) => { filters.push([c, v]); return q; }, is: (c, v) => { filters.push([c, v]); return q; },
    update: (v) => { action = 'update'; values = v; return q; }, insert: (v) => { action = 'insert'; values = v; return q; },
    maybeSingle: async () => run(), then: (ok, no) => Promise.resolve(run()).then(ok, no)
  };
  return q;
}

before(async () => {
  globalThis.Deno = { env: { get: (name) => ({ ADMIN_EMAILS: ' Boss@example.test ', SUPABASE_SECRET_KEYS: '{"default":"new-secret"}' })[name] || 'x' }, serve: (handler) => { globalThis.adminActions = handler; } };
  globalThis.fakeAdminClient = {
    auth: {
      getUser: async (given) => (users[given.split('.')[0]] ? { data: { user: users[given.split('.')[0]] }, error: null } : { data: null, error: { message: 'bad' } }),
      admin: {
        listUsers: async () => ({ data: { users: Object.values(users) }, error: null }),
        getUserById: async (id) => ({ data: { user: Object.values(users).find((u) => u.id === id) || null }, error: null }),
        mfa: {
          listFactors: async () => ({ data: { factors: factorsLeft.map((id) => ({ id })) }, error: null }),
          deleteFactor: async ({ id }) => { factorsLeft = factorsLeft.filter((f) => f !== id); return { error: null }; }
        },
        generateLink: async () => ({ data: { properties: { action_link: 'link' } }, error: null }),
        updateUserById: async (id, change) => { changed.push([id, change]); return { error: null }; }
      }
    },
    rpc: async (name, input) => {
      if(name === 'admin_second_step_users') return withPhone ? { data: withPhone, error: null } : { data: null, error: { message: 'no answer' } };
      rpcs.push(name); rpcInput = input; return rpcError ? { data: null, error: rpcError } : { data: rpcAnswer, error: null }; },
    from: (table) => (table === 'kv_store' ? kvStore() : { select: async () => ({ data: admins, error: null }), upsert: async (r) => { changed.push(r); return { error: null }; } })
  };
  await import(pathToFileURL(path.join(__dirname, '../../supabase/functions/admin-actions/index.ts')));
});
beforeEach(() => { row = { value: [{ id: 'old' }], updated_at: 'v1' }; readError = null; beforeInsert = null; changed = []; rpcs = []; rpcError = null; rpcAnswer = { [uid(2)]: 7 }; withPhone = []; factorsLeft = []; });

const call = async (who, body, aal) => {
  const res = await globalThis.adminActions(new Request('http://x', {
    method: 'POST', headers: who ? { Authorization: 'Bearer ' + token(who, aal) } : {}, body: JSON.stringify(body)
  }));
  return { status: res.status, body: await res.json() };
};
const save = (over) => call('boss', { action: 'save_user_entries', userId: uid(2), entries: [{ id: 'new' }], ...over });

test('nobody can look up a ban, or anything else, without an admin session', async () => {
  for(const action of ['get_ban_info', 'list_users', 'get_user_data', 'save_user_entries', 'delete_user']){
    for(const [token, status] of [[null, 401], ['forged', 401], ['user', 403]]){
      const reply = await call(token, { action, email: 'user@example.test', userId: uid(2), entries: [] });
      assert.equal(reply.status, status, `${action} as ${token}`);
      assert.doesNotMatch(JSON.stringify(reply.body), /private reason|"banned"/);
    }
  }
  assert.deepEqual(row.value, [{ id: 'old' }]);
});

test('the permanent admin comes from the ADMIN_EMAILS secret', async () => {
  assert.deepEqual((await call('boss', { action: 'whoami' })).body, { isAdmin: true, secondStep: true });
  assert.deepEqual((await call('user', { action: 'whoami' })).body, { isAdmin: false });
});

test('an admin saves over the version they opened, repeatedly', async () => {
  const opened = await call('boss', { action: 'get_user_data', userId: uid(2) });
  assert.equal(opened.body.entriesUpdatedAt, 'v1');
  const first = await save({ expectedUpdatedAt: 'v1' });
  assert.equal(first.status, 200);
  assert.deepEqual(row.value, [{ id: 'new' }]);
  assert.equal((await save({ expectedUpdatedAt: first.body.entriesUpdatedAt, entries: [] })).status, 200);
  assert.deepEqual(row.value, []);
});

test('an admin cannot save over entries the user changed meanwhile', async () => {
  row = { value: [{ id: 'old' }, { id: 'added by user' }], updated_at: 'v2' };
  const reply = await save({ expectedUpdatedAt: 'v1' });
  assert.equal(reply.status, 409);
  assert.equal(reply.body.code, 'entries_changed');
  assert.equal(row.value.length, 2);
  assert.equal((await save({})).status, 400, 'an old page that sends no version');
  assert.equal(row.value.length, 2);
});

test('the first entries of a user are added, unless the user just added some', async () => {
  row = null;
  assert.equal((await save({ expectedUpdatedAt: null })).status, 200);
  assert.deepEqual(row.value, [{ id: 'new' }]);
  row = null;
  beforeInsert = () => { row = { value: [{ id: 'theirs' }], updated_at: 'v9' }; };
  assert.equal((await save({ expectedUpdatedAt: null })).status, 409);
  assert.deepEqual(row.value, [{ id: 'theirs' }]);
});

test('a failed read is an error, never an empty ledger', async () => {
  readError = { message: 'timeout' };
  const reply = await call('boss', { action: 'get_user_data', userId: uid(2) });
  assert.equal(reply.status, 500);
  assert.equal(reply.body.entries, undefined);
});

test('the function uses the new secret key, not the retiring service-role key', () => {
  assert.equal(globalThis.usedKey, 'new-secret');
});

test('an ordinary user cannot become an admin, whatever they claim or send', async () => {
  const actions = [...require('node:fs').readFileSync(path.join(__dirname, '../../supabase/functions/admin-actions/index.ts'), 'utf8').matchAll(/case "(\w+)"/g)].map((m) => m[1]);
  assert.ok(actions.includes('set_admin') && actions.length > 15);
  const claims = { isAdmin: true, email: 'boss@example.test', caller: { email: 'boss@example.test' }, password: 'long enough', id: 'x', targets: ['all'], subject: 'x', body: 'x', entries: [], userIds: [uid(1)], expectedUpdatedAt: 'v1' };
  for(const who of ['climber', 'lookalike']){
    assert.deepEqual((await call(who, { action: 'whoami', ...claims })).body, { isAdmin: false });
    for(const action of [...actions, 'constructor', '__proto__', ['set_admin'], null]){
      for(const userId of [users[who].id, uid(1), uid(2)]){
        assert.equal((await call(who, { ...claims, action, userId })).status, 403, `${who}: ${action} on ${userId}`);
      }
    }
  }
  assert.deepEqual([changed, rpcs, row.value], [[], [], [{ id: 'old' }]]);
});

test('an address that was never confirmed is not an admin', async () => {
  assert.deepEqual((await call('unconfirmed', { action: 'whoami' })).body, { isAdmin: false });
  assert.equal((await call('unconfirmed', { action: 'list_users' })).status, 403);
});

test('an admin cannot take over another admin, and nobody can touch the permanent one', async () => {
  const password = 'long enough';
  for(const [token, target] of [['helper', 'second'], ['helper', 'boss'], ['second', 'boss']]){
    for(const action of ['admin_set_password', 'ban_user', 'sign_out_user', 'wipe_user_data', 'get_user_data', 'save_user_entries', 'set_admin']){
      const reply = await call(token, { action, userId: users[target].id, password, entries: [], isAdmin: false });
      assert.equal(reply.status, 403, `${token}: ${action} on ${target}`);
    }
  }
  assert.equal((await call('helper', { action: 'set_admin', userId: uid(2), isAdmin: true })).status, 403, 'a normal admin makes no admins');
  assert.equal((await call('boss', { action: 'ban_user', userId: uid(1) })).status, 400, 'no banning yourself');
  assert.deepEqual(changed, []);
  assert.equal((await call('helper', { action: 'get_user_data', userId: users.helper.id })).status, 200, 'an admin still opens their own account');

  assert.equal((await call('helper', { action: 'admin_set_password', userId: uid(2), password })).status, 200, 'an admin still helps users');
  assert.equal((await call('boss', { action: 'admin_set_password', userId: uid(4), password })).status, 200, 'the permanent admin manages admins');
  assert.equal((await call('boss', { action: 'set_admin', userId: uid(2), isAdmin: true })).status, 400, 'only someone with two-step sign-in');
  withPhone = [uid(2)];
  assert.equal((await call('boss', { action: 'set_admin', userId: uid(2), isAdmin: true })).status, 200);
  assert.equal(changed.length, 3);
});

test('wrong values are refused before anything happens', async () => {
  for(const body of [
    { action: 'admin_set_password', userId: 'x', password: 'long enough' },
    { action: 'admin_set_password', userId: uid(2), password: 'short12' },
    { action: 'ban_user', userId: uid(2), durationHours: -5 },
    { action: 'ban_user', userId: uid(2), durationHours: 'soon' },
    { action: 'send_notification', subject: 'a', body: 'b', targets: [{}] },
    { action: 'send_notification', subject: 'a'.repeat(301), body: 'b', targets: ['all'] }
  ]) assert.equal((await call('boss', body)).status, 400, JSON.stringify(body).slice(0, 80));
  assert.deepEqual(changed, []);
});

test('only our own site may read answers, and only POST is served', async () => {
  const preflight = await globalThis.adminActions(new Request('http://x', { method: 'OPTIONS' }));
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://tda0.github.io');
  assert.equal((await globalThis.adminActions(new Request('http://x'))).status, 405);
  const broken = await globalThis.adminActions(new Request('http://x', { method: 'POST', body: '{' }));
  assert.equal(broken.status, 500);
  assert.deepEqual(await broken.json(), { error: 'Something went wrong.' });
});

test('the user list gets its entry counts from the database, without reading any ledger', async () => {
  readError = { message: 'no ledger may be read here' };
  const { status, body } = await call('boss', { action: 'list_users' });
  assert.equal(status, 200);
  assert.deepEqual(rpcs, ['admin_entry_counts']);
  assert.deepEqual(body.users.map((u) => [u.id, u.entryCount]).sort(), [1, 2, 3, 4, 5, 6, 7].map((n) => [uid(n), n === 2 ? 7 : 0]));
  rpcError = { message: 'missing' };
  assert.equal((await call('boss', { action: 'list_users' })).body.users.length, 7, 'the list still opens without the counts');
});

test('photos: only admins get them, and the database picks out the pictures', async () => {
  const photos = { [uid(2)]: 'data:image/jpeg;base64,AAAA' };
  readError = { message: 'no profile may be read here' };
  const ask = (who, userIds) => call(who, { action: 'user_photos', userIds });
  rpcAnswer = photos;
  assert.deepEqual(await ask('boss', [2, 3].map(uid)), { status: 200, body: { photos } });
  assert.deepEqual([rpcs, rpcInput], [['admin_user_photos'], { ids: [2, 3].map(uid) }]);
  rpcs = [];
  assert.equal((await ask('unconfirmed', [uid(2)])).status, 403);
  assert.equal((await ask(null, [uid(2)])).status, 401);
  for (const wrong of [undefined, [], 'x', ['not an id'], Array(51).fill(uid(2))]) assert.equal((await ask('boss', wrong)).status, 400);
  assert.deepEqual(rpcs, [], 'nothing is read when the request is refused');
});

test('a banned admin loses the panel at once, although the session is still valid', async () => {
  users.helper.banned_until = '2999-01-01T00:00:00Z';
  try {
    assert.deepEqual((await call('helper', { action: 'whoami' })).body, { isAdmin: false });
    assert.equal((await call('helper', { action: 'list_users' })).status, 403);
    users.helper.banned_until = '2020-01-01T00:00:00Z';
    assert.equal((await call('helper', { action: 'list_users' })).status, 200, 'a ban that is over');
  } finally { delete users.helper.banned_until; }
});

test('a sign-in link only ever leads back to our own site, over https', async () => {
  const admin = globalThis.fakeAdminClient.auth.admin;
  const asked = [];
  admin.generateLink = async (o) => { asked.push(o.options.redirectTo); return { data: { properties: { action_link: 'x' } }, error: null }; };
  for(const redirectTo of ['https://tda0.github.io/TDA-ACCOUNTING/', 'http://tda0.github.io/', 'javascript://tda0.github.io/%0aalert(1)', 'https://evil.example/'])
    await call('boss', { action: 'impersonate_user', userId: uid(2), redirectTo });
  assert.equal(asked[0], 'https://tda0.github.io/TDA-ACCOUNTING/');
  assert.ok(asked.slice(1).every((to) => to === 'x/'), asked.join());
});

test('an admin who gave only a password gets nothing, on any action', async () => {
  assert.deepEqual((await call('boss', { action: 'whoami' }, 'aal1')).body, { isAdmin: true, secondStep: false });
  const source = require('node:fs').readFileSync(path.join(__dirname, '../../supabase/functions/admin-actions/index.ts'), 'utf8');
  const actions = [...source.matchAll(/case "(\w+)":/g)].map(([, name]) => name);
  assert.ok(actions.length > 15);
  for(const action of actions){
    const { status, body } = await call('boss', { action, userId: uid(2), userIds: [uid(2)] }, 'aal1');
    assert.deepEqual([status, body.code], [403, 'second_step'], action);
  }
  assert.deepEqual([changed, rpcs], [[], []]);
  assert.deepEqual((await call('user', { action: 'whoami' }, 'aal1')).body, { isAdmin: false }, 'others learn nothing');
});

test('an account with two-step sign-in cannot be opened by an admin, who can turn it off for a lost phone', async () => {
  const open = () => call('boss', { action: 'impersonate_user', userId: uid(2) });
  assert.equal((await open()).status, 200);
  withPhone = [uid(2)];
  assert.equal((await open()).status, 403);
  assert.deepEqual((await call('boss', { action: 'list_users' })).body.users.filter((u) => u.secondStep).map((u) => u.id), [uid(2)]);
  withPhone = null;
  assert.equal((await open()).status, 500, 'not knowing keeps it shut');
  factorsLeft = ['a', 'b'];
  assert.equal((await call('boss', { action: 'remove_second_step', userId: uid(2) })).status, 200);
  assert.deepEqual(factorsLeft, []);
  factorsLeft = ['a'];
  assert.equal((await call('helper', { action: 'remove_second_step', userId: uid(1) })).status, 403, 'never of a permanent admin');
  assert.equal((await call('helper', { action: 'remove_second_step', userId: uid(4) })).status, 403, 'nor of another admin');
  assert.deepEqual(factorsLeft, ['a']);
});

test('an admin can pause two-step sign-in for an hour, never that of an admin', async () => {
  const run = (who, action, id = uid(2)) => call(who, { action, userId: id });
  const pauseOf = async () => (await call('boss', { action: 'list_users' })).body.users.find((u) => u.id === uid(2)).secondStepPausedUntil;
  assert.equal((await run('boss', 'pause_second_step')).status, 400, 'nothing to pause');
  withPhone = [uid(1), uid(2), uid(4)];
  for(const [who, id] of [['helper', uid(1)], ['helper', uid(4)], ['helper', uid(3)], ['boss', uid(4)], ['boss', uid(1)]])
    assert.equal((await run(who, 'pause_second_step', id)).status, 403, `${who} for ${id}`);
  assert.deepEqual(changed, []);

  const { body } = await run('helper', 'pause_second_step');
  const left = new Date(body.until) - Date.now();
  assert.ok(left > 59 * 60_000 && left <= 60 * 60_000);
  assert.deepEqual(changed, [[uid(2), { app_metadata: { second_step_paused_until: body.until } }]]);
  const before = users.user.app_metadata;
  users.user.app_metadata = { ...before, second_step_paused_until: body.until };
  assert.equal(await pauseOf(), body.until);
  assert.equal((await run('helper', 'impersonate_user')).status, 200);
  users.user.app_metadata = { ...before, second_step_paused_until: '2026-01-01T00:00:00Z' };
  assert.equal(await pauseOf(), null, 'it ends by itself');
  assert.equal((await run('helper', 'impersonate_user')).status, 403);
  users.user.app_metadata = before;

  changed = [];
  assert.equal((await run('helper', 'resume_second_step')).status, 200);
  await run('helper', 'remove_second_step');
  assert.deepEqual(changed, Array(2).fill([uid(2), { app_metadata: { second_step_paused_until: null } }]), 'removing it ends a pause too');
});
