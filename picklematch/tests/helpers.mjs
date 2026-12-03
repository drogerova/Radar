import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEST_DB = process.env.TEST_DB || 'picklematch_test';
process.env.DATABASE_URL = process.env.DATABASE_URL || `postgres://postgres@127.0.0.1:54322/${TEST_DB}`;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resetDb({ seed = false } = {}) {
  execFileSync(path.join(root, 'dev/reset-db.sh'), [TEST_DB, ...(seed ? [] : ['--no-seed'])], { stdio: 'pipe' });
}

// imported lazily so DATABASE_URL is set first
export async function gateway() {
  return import('../dev/server.mjs');
}

let counter = 0;
export async function makeUser(pool, name, level = 3.5) {
  counter += 1;
  const email = `${name.toLowerCase().replace(/[^a-z]/g, '')}${counter}-${Date.now()}@test.local`;
  const { rows } = await pool.query(
    `insert into auth.users (email, encrypted_password, raw_user_meta_data)
     values ($1, extensions.crypt('secret123', extensions.gen_salt('bf')), $2) returning id`,
    [email, { display_name: `Hráč ${name}`, self_level: level }]);
  return { id: rows[0].id, name, email };
}

export function claimsFor(user) {
  return user ? { sub: user.id, role: 'authenticated', aud: 'authenticated' } : { role: 'anon' };
}

/** Calls an RPC exactly like PostgREST would for the given user. Throws on error. */
export function rpcAs(callRpc) {
  return async (user, fn, args = {}) => {
    const out = await callRpc(fn, args, claimsFor(user));
    if (out.status !== 200) {
      const err = new Error(out.body?.message || `rpc ${fn} failed`);
      err.hint = out.body?.hint;
      err.code = out.body?.code;
      err.status = out.status;
      throw err;
    }
    return out.body;
  };
}

/** Runs raw SQL as an authenticated user (role + claims), for RLS checks. */
export async function sqlAs(pool, user, sql, params = []) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${user ? 'authenticated' : 'anon'}`);
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claimsFor(user))]);
    const res = await client.query(sql, params);
    await client.query('commit');
    return res.rows;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString();
export const hoursAhead = (h) => new Date(Date.now() + h * 3600_000).toISOString();
