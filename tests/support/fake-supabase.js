'use strict';
// An in-memory stand-in for the Supabase project behind the site. It speaks
// just enough of the Auth and REST protocols for the real supabase-js client
// to log in and to read and write kv_store. Nothing here opens a network
// connection, so the tests can never reach the live database.

const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');

// Postgres jsonb does not keep the key order it was given, so neither does this.
function asJsonb(value) {
  if (Array.isArray(value)) return value.map(asJsonb);
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
    return Object.fromEntries(keys.map((k) => [k, asJsonb(value[k])]));
  }
  return value;
}

// timestamptz output: microseconds with trailing zeros dropped, "+00:00" offset.
function asTimestamptz(iso) {
  if (iso === null || iso === undefined) return null;
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?(?:Z|\+00:00)$/.exec(iso);
  if (!m) throw new Error('fake database: unexpected timestamp ' + iso);
  const frac = (m[2] || '').slice(0, 6).replace(/0+$/, '');
  return m[1] + (frac ? '.' + frac : '') + '+00:00';
}

class FakeSupabase {
  constructor() {
    this.users = new Map(); // email -> user
    this.refreshTokens = new Map(); // token -> user id
    this.rows = new Map(); // "userId key" -> { value, updated_at }
    this.writes = []; // every kv_store write that was accepted
    this.tokenLifetime = 3600; // seconds
    this.fail = null; // ({ method, key, userId }) => 'error' | 'offline' | falsy
    this.loseReply = null; // ({ key, userId }) => true to store a write but drop the connection before answering
    this.beforeWrite = null; // async ({ key, userId }) => void
    this.counter = 0;
  }

  addUser(email) {
    const n = this.users.size + 1;
    const user = {
      id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      aud: 'authenticated', role: 'authenticated', email,
      app_metadata: {}, user_metadata: {}, identities: [],
      created_at: '2026-01-01T00:00:00Z',
    };
    this.users.set(email, user);
    return user;
  }

  seed(userId, data) {
    for (const [key, value] of Object.entries(data)) {
      this.rows.set(`${userId} ${key}`, { value: asJsonb(value), updated_at: '2026-01-02T03:04:05.678901+00:00' });
    }
  }

  value(userId, key) {
    const row = this.rows.get(`${userId} ${key}`);
    return row ? structuredClone(row.value) : undefined;
  }

  snapshot(userId) {
    const out = {};
    for (const [id, row] of this.rows) if (id.startsWith(userId + ' ')) out[id.split(' ')[1]] = structuredClone(row.value);
    return out;
  }

  // What an admin's "sign out" or ban does: the session can no longer be renewed.
  revokeSessions(userId) {
    for (const [token, id] of this.refreshTokens) if (id === userId) this.refreshTokens.delete(token);
  }

  session(user) {
    const now = Math.floor(Date.now() / 1000);
    const refresh = 'refresh-' + ++this.counter;
    this.refreshTokens.set(refresh, user.id);
    this.lastTokenExpiry = (now + this.tokenLifetime) * 1000;
    const claims = { sub: user.id, email: user.email, role: 'authenticated', iat: now, exp: now + this.tokenLifetime, jti: refresh };
    return {
      access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.${b64('signature')}`,
      token_type: 'bearer', expires_in: this.tokenLifetime, expires_at: now + this.tokenLifetime,
      refresh_token: refresh, user,
    };
  }

  userFrom(headers) {
    const parts = (headers.authorization || '').replace(/^Bearer /, '').split('.');
    if (parts.length !== 3) return null;
    try {
      const { sub } = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      return [...this.users.values()].find((u) => u.id === sub) || null;
    } catch { return null; }
  }

  // Returns { status, body } or 'offline'.
  async handle({ method, url, headers, body }) {
    const { pathname, searchParams } = new URL(url);
    if (method === 'OPTIONS') return { status: 204 };
    const json = body ? JSON.parse(body) : null;
    if (pathname.startsWith('/auth/v1/')) return this.auth(method, pathname.slice(9), searchParams, headers, json);
    if (pathname === '/rest/v1/kv_store') return this.kvStore(method, searchParams, headers, json);
    if (pathname === '/rest/v1/rpc/my_notifications') return { status: 200, body: [] };
    if (pathname.startsWith('/functions/v1/')) return { status: 403, body: { error: 'Not an admin' } };
    return { status: 404, body: { message: 'fake database: no route for ' + pathname } };
  }

  auth(method, path, params, headers, json) {
    if (path === 'token') {
      if (params.get('grant_type') === 'password') {
        const user = this.users.get(json.email);
        if (!user) return { status: 400, body: { code: 'invalid_credentials', message: 'Invalid login credentials' } };
        return { status: 200, body: this.session(user) };
      }
      const id = this.refreshTokens.get(json.refresh_token);
      if (!id) return { status: 400, body: { code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' } };
      this.refreshTokens.delete(json.refresh_token);
      return { status: 200, body: this.session([...this.users.values()].find((u) => u.id === id)) };
    }
    if (path === 'signup') return { status: 200, body: this.session(this.addUser(json.email)) };
    if (path === 'user') {
      const user = this.userFrom(headers);
      return user ? { status: 200, body: user } : { status: 401, body: { code: 'bad_jwt', message: 'invalid JWT' } };
    }
    if (path === 'logout') return { status: 204 };
    return { status: 404, body: { message: 'fake auth: no route for ' + path } };
  }

  async kvStore(method, params, headers, json) {
    const caller = this.userFrom(headers);
    const eq = (name) => { const v = params.get(name); return v && v.startsWith('eq.') ? v.slice(3) : undefined; };
    const userId = method === 'POST' ? json.user_id : eq('user_id');
    const key = method === 'POST' ? json.key : eq('key');
    const failure = this.fail && this.fail({ method, key, userId });
    if (failure === 'offline') return 'offline';
    if (failure) return { status: 500, body: { code: 'XX000', message: 'simulated failure' } };

    const id = `${userId} ${key}`;
    const allowed = caller && caller.id === userId; // row-level security
    const wantsRows = /return=representation/.test(headers.prefer || '') || method === 'GET';
    const columns = (params.get('select') || '*').split(',');
    const pick = (row) => (columns[0] === '*' ? row : Object.fromEntries(columns.map((c) => [c, row[c]])));

    if (method === 'GET') {
      const row = allowed ? this.rows.get(id) : undefined;
      return { status: 200, body: row ? [pick(row)] : [] };
    }
    if (this.beforeWrite) await this.beforeWrite({ key, userId });

    if (method === 'POST') {
      if (!allowed) return { status: 403, body: { code: '42501', message: 'new row violates row-level security policy' } };
      const merge = /resolution=merge-duplicates/.test(headers.prefer || '');
      if (this.rows.has(id) && !merge) {
        return { status: 409, body: { code: '23505', message: 'duplicate key value violates unique constraint' } };
      }
      if (this.loseReply && this.loseReply({ key, userId })) { this.put(id, json); return 'offline'; }
      return { status: 201, body: wantsRows ? [pick(this.put(id, json))] : (this.put(id, json), undefined) };
    }
    if (method === 'PATCH') {
      const row = allowed ? this.rows.get(id) : undefined;
      const version = params.get('updated_at');
      const matches = row && (version === null
        || (version === 'is.null' ? row.updated_at === null : version.slice(3) === row.updated_at));
      if (!matches) return { status: 200, body: [] };
      const saved = this.put(id, json);
      if (this.loseReply && this.loseReply({ key, userId })) return 'offline';
      return { status: 200, body: wantsRows ? [pick(saved)] : undefined };
    }
    return { status: 405, body: { message: 'fake database: ' + method } };
  }

  put(id, { value, updated_at }) {
    const row = { value: asJsonb(value), updated_at: asTimestamptz(updated_at) };
    this.rows.set(id, row);
    this.writes.push({ userId: id.split(' ')[0], key: id.split(' ')[1], value: structuredClone(row.value) });
    return row;
  }
}

module.exports = { FakeSupabase };
