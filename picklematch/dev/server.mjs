// =============================================================================
// PickleMatch local Supabase stand-in (DEV / TEST ONLY).
//
// Implements the subset of the Supabase HTTP API the app uses, on top of plain
// PostgreSQL with the same semantics as the real platform:
//   * GoTrue-style auth:  POST /auth/v1/signup, POST /auth/v1/token?grant_type=password|refresh_token,
//                         GET /auth/v1/user, POST /auth/v1/logout
//   * PostgREST-style RPC: POST /rest/v1/rpc/<function>   (named JSON args)
// Every RPC runs in its own transaction with `SET LOCAL ROLE authenticated|anon`
// and `request.jwt.claims` set, exactly like PostgREST, so RLS and auth.uid()
// behave as in production. Against a real Supabase project this file is unused.
// =============================================================================
import http from 'node:http';
import crypto from 'node:crypto';
import pg from 'pg';

const PORT = Number(process.env.PORT || 54321);
const JWT_SECRET = process.env.JWT_SECRET || 'picklematch-local-dev-secret-not-for-production-0123456789';
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54322/picklematch';

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 20 });

// ---------- JWT (HS256) -------------------------------------------------------
const b64u = (buf) => Buffer.from(buf).toString('base64url');
export function signJwt(payload, secret = JWT_SECRET) {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}
function verifyJwt(token) {
  const [head, body, sig] = String(token || '').split('.');
  if (!head || !body || !sig) return null;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${head}.${body}`).digest('base64url');
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (claims.exp && claims.exp < Date.now() / 1000) return null;
  return claims;
}
export const ANON_KEY = signJwt({ role: 'anon', iss: 'picklematch-dev', iat: 1764000000, exp: 2079000000 });

// ---------- helpers -----------------------------------------------------------
function send(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  });
  res.end(data === undefined ? '' : JSON.stringify(data));
}
async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  return raw ? JSON.parse(raw) : {};
}
function userJson(row) {
  return {
    id: row.id, aud: 'authenticated', role: 'authenticated', email: row.email,
    email_confirmed_at: row.created_at, app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: row.raw_user_meta_data || {}, created_at: row.created_at, updated_at: row.created_at,
  };
}
function session(row) {
  const now = Math.floor(Date.now() / 1000);
  const expires_in = 3600;
  const claims = { sub: row.id, email: row.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + expires_in };
  return {
    access_token: signJwt(claims), token_type: 'bearer', expires_in, expires_at: now + expires_in,
    refresh_token: signJwt({ sub: row.id, typ: 'refresh', iat: now, exp: now + 30 * 86400, n: crypto.randomUUID() }),
    user: userJson(row),
  };
}
const authError = (res, status, msg, code = 'invalid_credentials') =>
  send(res, status, { code: status, error_code: code, msg, error: code, error_description: msg });

// ---------- function signature cache (named-argument RPC like PostgREST) --------
const fnCache = new Map();
async function fnSignature(name) {
  if (fnCache.has(name)) return fnCache.get(name);
  const { rows } = await pool.query(
    `select p.proargnames as names,
            array(select format_type(t, null) from unnest(p.proargtypes) t) as types
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = $1`, [name]);
  const sig = rows[0] ? { names: rows[0].names || [], types: rows[0].types } : null;
  fnCache.set(name, sig);
  return sig;
}

export async function callRpc(fn, args, claims) {
  if (!/^[a-z][a-z0-9_]*$/.test(fn) || fn.startsWith('_')) {
    return { status: 404, body: { code: 'PGRST202', message: `Could not find the function public.${fn}` } };
  }
  const sig = await fnSignature(fn);
  if (!sig) return { status: 404, body: { code: 'PGRST202', message: `Could not find the function public.${fn}` } };
  const parts = [];
  const values = [];
  for (const [key, val] of Object.entries(args || {})) {
    const idx = sig.names.indexOf(key);
    if (idx < 0) return { status: 404, body: { code: 'PGRST202', message: `Unknown argument ${key} for ${fn}` } };
    const type = sig.types[idx];
    values.push(type === 'jsonb' || type === 'json' ? JSON.stringify(val) : val);
    parts.push(`"${key}" => $${values.length}::${type}`);
  }
  const role = claims?.role === 'authenticated' ? 'authenticated' : 'anon';
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${role}`);
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims || { role: 'anon' })]);
    const { rows } = await client.query(`select public."${fn}"(${parts.join(', ')}) as r`, values);
    await client.query('commit');
    return { status: 200, body: rows[0]?.r ?? null };
  } catch (e) {
    await client.query('rollback').catch(() => {});
    const status = e.code === '42501' ? 403 : 400;
    return { status, body: { code: e.code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null } };
  } finally {
    client.release();
  }
}

// ---------- server ----------------------------------------------------------
export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') return send(res, 204);
      const url = new URL(req.url, `http://${req.headers.host}`);
      const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const claims = verifyJwt(bearer);
      if (bearer && !claims) return send(res, 401, { code: 'PGRST301', message: 'JWT invalid or expired' });

      if (url.pathname === '/health') return send(res, 200, { ok: true });

      if (url.pathname === '/auth/v1/signup' && req.method === 'POST') {
        const { email, password, data } = await readBody(req);
        if (!email || !password || password.length < 6) return authError(res, 422, 'Heslo musí mít alespoň 6 znaků.', 'weak_password');
        try {
          const { rows } = await pool.query(
            `insert into auth.users (email, encrypted_password, raw_user_meta_data)
             values (lower($1), extensions.crypt($2, extensions.gen_salt('bf')), $3) returning *`,
            [email, password, data || {}]);
          return send(res, 200, session(rows[0]));
        } catch (e) {
          if (e.code === '23505') return authError(res, 422, 'User already registered', 'user_already_exists');
          throw e;
        }
      }
      if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
        const grant = url.searchParams.get('grant_type');
        const body = await readBody(req);
        if (grant === 'password') {
          const { rows } = await pool.query(
            `select * from auth.users where email = lower($1) and encrypted_password = extensions.crypt($2, encrypted_password)`,
            [body.email, body.password]);
          if (!rows[0]) return authError(res, 400, 'Invalid login credentials');
          return send(res, 200, session(rows[0]));
        }
        if (grant === 'refresh_token') {
          const rc = verifyJwt(body.refresh_token);
          if (!rc || rc.typ !== 'refresh') return authError(res, 400, 'Invalid Refresh Token', 'refresh_token_not_found');
          const { rows } = await pool.query('select * from auth.users where id = $1', [rc.sub]);
          if (!rows[0]) return authError(res, 400, 'User not found', 'user_not_found');
          return send(res, 200, session(rows[0]));
        }
        return authError(res, 400, 'unsupported grant_type', 'unsupported_grant_type');
      }
      if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
        if (!claims?.sub) return authError(res, 401, 'not authenticated', 'no_authorization');
        const { rows } = await pool.query('select * from auth.users where id = $1', [claims.sub]);
        if (!rows[0]) return authError(res, 404, 'User not found', 'user_not_found');
        return send(res, 200, userJson(rows[0]));
      }
      if (url.pathname === '/auth/v1/logout') return send(res, 204);

      const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([A-Za-z0-9_]+)$/);
      if (rpc && req.method === 'POST') {
        const args = await readBody(req);
        const out = await callRpc(rpc[1], args, claims);
        if (out.status !== 200 && process.env.LOG_ERRORS !== '0') {
          console.warn(`rpc ${rpc[1]} -> ${out.status} ${out.body?.hint ?? out.body?.code ?? ''}: ${out.body?.message}`);
        }
        return send(res, out.status, out.body);
      }
      return send(res, 404, { message: `Not implemented in local dev gateway: ${req.method} ${url.pathname}` });
    } catch (e) {
      console.error(e);
      return send(res, 500, { message: String(e.message || e) });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(PORT, () => {
    console.log(`PickleMatch dev gateway on http://127.0.0.1:${PORT}`);
    console.log(`EXPO_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}`);
  });
}

export { pool };
