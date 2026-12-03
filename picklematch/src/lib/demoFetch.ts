// =============================================================================
// Browser-only DEMO backend. Used only when EXPO_PUBLIC_DEMO=1 (the shareable
// web demo): instead of talking to Supabase over HTTP, supabase-js is given
// this `fetch`, which answers the same Auth + PostgREST-RPC requests from a
// PostgreSQL database running in the browser (PGlite / WebAssembly). The very
// same migrations, RLS policies and seed run there, and every RPC executes in
// its own transaction with `SET LOCAL ROLE` + `request.jwt.claims`, exactly
// like dev/server.mjs and PostgREST. Data lives in memory: a reload resets it.
// =============================================================================

type Row = Record<string, any>;
type Tx = { query: (sql: string, params?: any[]) => Promise<{ rows: Row[] }> };
type DB = Tx & { exec: (sql: string) => Promise<unknown>; transaction: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> };

// Files shipped next to index.html (see scripts/build-demo.mjs).
const BASE = typeof document !== 'undefined' ? new URL('.', document.baseURI).href : '/';
const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>;

let dbPromise: Promise<DB> | null = null;
export let demoStatus = 'Spouštím databázi…';

function getDb(): Promise<DB> {
  if (!dbPromise) {
    dbPromise = (async () => {
      // The file system image is shipped as pglite-data.wasm because artifact
      // hosting serves only known file types; PGlite takes it as a Blob.
      const [{ PGlite }, fsBundle] = await Promise.all([
        dynamicImport(`${BASE}pglite/index.js`),
        fetch(`${BASE}pglite/pglite-data.wasm`).then((r) => r.blob()),
      ]);
      const db: DB = await PGlite.create({ fsBundle });
      demoStatus = 'Nahrávám demo data…';
      const sql = await (await fetch(`${BASE}demo-db.txt`)).text();
      await db.exec(sql);
      demoStatus = 'Hotovo';
      return db;
    })();
  }
  return dbPromise;
}
/** Start booting the in-browser database early (called once in demo mode). */
export function startDemoDb() { if (typeof window !== 'undefined') void getDb(); }

// ---------- tokens (format-compatible JWTs; nothing leaves the browser) --------
const b64u = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
const token = (claims: Row) => `${b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64u(JSON.stringify(claims))}.demo`;
function claimsOf(bearer: string | null): Row | null {
  if (!bearer) return null;
  try { const c = JSON.parse(unb64u(bearer.split('.')[1])); return c.exp && c.exp < Date.now() / 1000 ? null : c; } catch { return null; }
}
function userJson(row: Row) {
  return {
    id: row.id, aud: 'authenticated', role: 'authenticated', email: row.email,
    email_confirmed_at: row.created_at, app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: row.raw_user_meta_data || {}, created_at: row.created_at, updated_at: row.created_at,
  };
}
function session(row: Row) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: row.id, email: row.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 86400 };
  return {
    access_token: token(claims), token_type: 'bearer', expires_in: 86400, expires_at: now + 86400,
    refresh_token: token({ sub: row.id, typ: 'refresh', iat: now, exp: now + 30 * 86400 }), user: userJson(row),
  };
}

// ---------- RPC -----------------------------------------------------------------
const sigCache = new Map<string, { names: string[]; types: string[] } | null>();
async function signature(db: DB, name: string) {
  if (!sigCache.has(name)) {
    const { rows } = await db.query(
      `select p.proargnames as names, array(select format_type(t, null) from unnest(p.proargtypes) t) as types
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`, [name]);
    sigCache.set(name, rows[0] ? { names: rows[0].names || [], types: rows[0].types } : null);
  }
  return sigCache.get(name)!;
}

async function rpc(fn: string, args: Row, claims: Row | null): Promise<[number, unknown]> {
  const notFound: [number, unknown] = [404, { code: 'PGRST202', message: `Could not find the function public.${fn}` }];
  if (!/^[a-z][a-z0-9_]*$/.test(fn) || fn.startsWith('_')) return notFound;
  const db = await getDb();
  const sig = await signature(db, fn);
  if (!sig) return notFound;
  const parts: string[] = [];
  const values: unknown[] = [];
  for (const [key, val] of Object.entries(args || {})) {
    const idx = sig.names.indexOf(key);
    if (idx < 0) return notFound;
    const type = sig.types[idx];
    values.push((type === 'jsonb' || type === 'json') ? JSON.stringify(val) : val);
    parts.push(`"${key}" => $${values.length}::${type}`);
  }
  const role = claims?.role === 'authenticated' ? 'authenticated' : 'anon';
  try {
    const r = await db.transaction(async (tx) => {
      await tx.query(`set local role ${role}`);
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims || { role: 'anon' })]);
      const { rows } = await tx.query(`select public."${fn}"(${parts.join(', ')}) as r`, values);
      return rows[0]?.r ?? null;
    });
    return [200, r];
  } catch (e: any) {
    return [e?.code === '42501' ? 403 : 400, { code: e?.code, message: e?.message, details: e?.detail ?? null, hint: e?.hint ?? null }];
  }
}

// ---------- fetch -----------------------------------------------------------------
const authErr = (status: number, msg: string, code = 'invalid_credentials'): [number, unknown] =>
  [status, { code: status, error_code: code, msg, error: code, error_description: msg }];

async function handle(method: string, url: URL, bearer: string | null, body: Row): Promise<[number, unknown]> {
  const claims = claimsOf(bearer);
  const path = url.pathname;
  if (path === '/auth/v1/signup') {
    const { email, password, data } = body;
    if (!email || !password || password.length < 6) return authErr(422, 'Heslo musí mít alespoň 6 znaků.', 'weak_password');
    const db = await getDb();
    try {
      const { rows } = await db.query(
        `insert into auth.users (email, encrypted_password, raw_user_meta_data)
         values (lower($1), extensions.crypt($2, extensions.gen_salt('bf', 6)), $3) returning *`, [email, password, JSON.stringify(data || {})]);
      return [200, session(rows[0])];
    } catch (e: any) {
      if (e?.code === '23505') return authErr(422, 'User already registered', 'user_already_exists');
      throw e;
    }
  }
  if (path === '/auth/v1/token') {
    const db = await getDb();
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') {
      const { rows } = await db.query(
        `select * from auth.users where email = lower($1) and encrypted_password = extensions.crypt($2, encrypted_password)`,
        [body.email, body.password]);
      return rows[0] ? [200, session(rows[0])] : authErr(400, 'Invalid login credentials');
    }
    if (grant === 'refresh_token') {
      const rc = claimsOf(body.refresh_token);
      if (!rc || rc.typ !== 'refresh') return authErr(400, 'Invalid Refresh Token', 'refresh_token_not_found');
      const { rows } = await db.query('select * from auth.users where id = $1', [rc.sub]);
      return rows[0] ? [200, session(rows[0])] : authErr(400, 'User not found', 'user_not_found');
    }
    return authErr(400, 'unsupported grant_type', 'unsupported_grant_type');
  }
  if (path === '/auth/v1/user' && method === 'GET') {
    if (!claims?.sub) return authErr(401, 'not authenticated', 'no_authorization');
    const db = await getDb();
    const { rows } = await db.query('select * from auth.users where id = $1', [claims.sub]);
    return rows[0] ? [200, userJson(rows[0])] : authErr(404, 'User not found', 'user_not_found');
  }
  if (path === '/auth/v1/logout') return [204, undefined];
  const m = path.match(/^\/rest\/v1\/rpc\/([A-Za-z0-9_]+)$/);
  if (m && method === 'POST') return rpc(m[1], body, claims);
  return [404, { message: `Not available in the demo: ${method} ${path}` }];
}

export const demoFetch: typeof fetch = async (input, init) => {
  const req = input instanceof Request ? input : null;
  const url = new URL(req ? req.url : String(input));
  const method = (init?.method || req?.method || 'GET').toUpperCase();
  const headers = new Headers(init?.headers || req?.headers);
  const bearer = (headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || null;
  let raw = '';
  if (init?.body != null) raw = typeof init.body === 'string' ? init.body : await new Response(init.body as BodyInit).text();
  else if (req) raw = await req.text();
  let body: Row = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { /* ignore */ }
  try {
    const [status, data] = await handle(method, url, bearer, body);
    if (status === 204 || data === undefined) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  } catch (e: any) {
    return new Response(JSON.stringify({ message: String(e?.message || e) }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
};
