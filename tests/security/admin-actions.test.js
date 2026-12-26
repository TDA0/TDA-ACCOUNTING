// Runs the real admin-actions server function against an in-memory database.
const { test, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const STAND_IN = {
  'https://deno.land/std@0.190.0/http/server.ts': 'export const serve = (handler) => { globalThis.adminActions = handler; };',
  'https://esm.sh/@supabase/supabase-js@2': 'export const createClient = () => globalThis.fakeAdminClient;'
};
registerHooks({
  resolve: (name, context, next) => (name in STAND_IN ? { url: 'data:text/javascript,' + encodeURIComponent(STAND_IN[name]), shortCircuit: true } : next(name, context))
});

const users = { boss: { id: 'boss', email: 'boss@example.test' }, user: { id: 'user', email: 'user@example.test', banned_until: '2999-01-01T00:00:00Z', app_metadata: { ban_reason: 'private reason' } } };
let row, readError, beforeInsert;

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
  globalThis.Deno = { env: { get: (name) => ({ ADMIN_EMAILS: ' Boss@example.test ' })[name] || 'x' } };
  globalThis.fakeAdminClient = {
    auth: {
      getUser: async (token) => (users[token] ? { data: { user: users[token] }, error: null } : { data: null, error: { message: 'bad' } }),
      admin: { listUsers: async () => ({ data: { users: Object.values(users) }, error: null }) }
    },
    from: (table) => (table === 'kv_store' ? kvStore() : { select: async () => ({ data: [], error: null }) })
  };
  await import(pathToFileURL(path.join(__dirname, '../../supabase/functions/admin-actions/index.ts')));
});
beforeEach(() => { row = { value: [{ id: 'old' }], updated_at: 'v1' }; readError = null; beforeInsert = null; });

const call = async (token, body) => {
  const res = await globalThis.adminActions(new Request('http://x', {
    method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {}, body: JSON.stringify(body)
  }));
  return { status: res.status, body: await res.json() };
};
const save = (over) => call('boss', { action: 'save_user_entries', userId: 'user', entries: [{ id: 'new' }], ...over });

test('nobody can look up a ban, or anything else, without an admin session', async () => {
  for(const action of ['get_ban_info', 'list_users', 'get_user_data', 'save_user_entries', 'delete_user']){
    for(const [token, status] of [[null, 401], ['forged', 401], ['user', 403]]){
      const reply = await call(token, { action, email: 'user@example.test', userId: 'user', entries: [] });
      assert.equal(reply.status, status, `${action} as ${token}`);
      assert.doesNotMatch(JSON.stringify(reply.body), /private reason|"banned"/);
    }
  }
  assert.deepEqual(row.value, [{ id: 'old' }]);
});

test('the permanent admin comes from the ADMIN_EMAILS secret', async () => {
  assert.deepEqual((await call('boss', { action: 'whoami' })).body, { isAdmin: true });
  assert.deepEqual((await call('user', { action: 'whoami' })).body, { isAdmin: false });
});

test('an admin saves over the version they opened, repeatedly', async () => {
  const opened = await call('boss', { action: 'get_user_data', userId: 'user' });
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
  const reply = await call('boss', { action: 'get_user_data', userId: 'user' });
  assert.equal(reply.status, 500);
  assert.equal(reply.body.entries, undefined);
});
