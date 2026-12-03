// Builds the self-contained web demo (backend runs in the browser via PGlite).
// Usage: node scripts/build-demo.mjs [outDir]   (default: dist-demo)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist-demo'));
fs.rmSync(out, { recursive: true, force: true });
execSync(`npx expo export -p web --output-dir "${out}"`, {
  cwd: root, stdio: 'inherit', env: { ...process.env, EXPO_PUBLIC_DEMO: '1', EXPO_OFFLINE: '1', CI: '1' },
});

// 1. database script: auth shim + migrations + demo seed
// pgcrypto is not shipped with the demo: a demo-only stand-in provides crypt()/gen_salt()
// (salted md5 – fine for fake accounts that never leave the browser, never for real ones).
const DEMO_CRYPT = `create schema if not exists extensions;
create or replace function extensions.gen_salt(text, int default 0) returns text language sql volatile
  as $$ select 'pmdemo$' || substr(md5(random()::text), 1, 16) $$;
create or replace function extensions.crypt(pw text, salt text) returns text language sql immutable
  as $$ select 'pmdemo$' || split_part(salt, '$', 2) || '$' || md5(split_part(salt, '$', 2) || pw) $$;`;
const shim = fs.readFileSync(path.join(root, 'dev/supabase-shim.sql'), 'utf8');
if (!shim.includes('create extension if not exists pgcrypto schema extensions;')) throw new Error('shim changed: update build-demo.mjs');
const sql = [`-- dev/supabase-shim.sql (demo variant)\n${shim.replace('create extension if not exists pgcrypto schema extensions;', () => DEMO_CRYPT)}`, ...[ ...fs.readdirSync(path.join(root, 'supabase/migrations')).sort().map((f) => `supabase/migrations/${f}`), 'supabase/seed.sql']
  .map((f) => `-- ${f}\n${fs.readFileSync(path.join(root, f), 'utf8')}`)].join('\n');
fs.writeFileSync(path.join(out, 'demo-db.txt'), sql);

// 2. PGlite runtime (core only; the data image is renamed to a type artifact hosting serves)
const src = path.join(root, 'node_modules/@electric-sql/pglite/dist');
const dst = path.join(out, 'pglite');
fs.mkdirSync(dst, { recursive: true });
for (const f of fs.readdirSync(src)) {
  if (/^(index\.js|chunk-.*\.js|pglite\.wasm|initdb\.wasm)$/.test(f)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
}
fs.copyFileSync(path.join(src, 'pglite.data'), path.join(dst, 'pglite-data.wasm'));

// 3. make every URL relative to the page, wherever it is hosted
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(path.join(out, '_expo')).filter((f) => f.endsWith('.js'))) {
  const s = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, s
    .replaceAll('"/__PMBASE__/', '"')                                  // file URLs: relative to <base>
    .replaceAll('"/__PMBASE__"', '(window.__PM_PATH||"")')            // router base path: the page's own path
    // lazy route chunks: resolve relative paths against <base> instead of the origin root
    .replace(/\.buildUrlForBundle=function\((\w)\)\{/, (m, v) => `${m}if(typeof document!=='undefined'&&!/^(\\/|https?:)/.test(${v}))return new URL(${v},document.baseURI).toString();`));
}
const boot = `<script>(function(){
  var b = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  document.write('<base href="' + b.replace(/"/g, '%22') + '">');
  // The router expects the app at "/": move there if the host allows it,
  // otherwise tell the router to treat the page's own path as its base.
  var p = location.pathname.replace(/\\/+$/, '');
  try { if (p) { history.replaceState(history.state, '', '/' + location.hash); p = ''; } } catch (e) {}
  window.__PM_PATH = p;
  ['pushState', 'replaceState'].forEach(function (k) {
    var o = history[k];
    history[k] = function (s, t, u) { try { return o.call(history, s, t, u); } catch (e) { /* sandboxed viewer: keep navigation in memory */ } };
  });
})();</script>`;
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
// phone-sized column on wide screens
const frame = '<style>body{background:#0F5C4D}#root{max-width:480px;margin:0 auto;box-shadow:0 0 40px rgba(0,0,0,.25)}</style>';
html = html.replace('<head>', `<head>\n${boot}`).replace('</head>', `${frame}</head>`).replaceAll('="/__PMBASE__/', '="');
fs.writeFileSync(path.join(out, 'index.html'), html);

// 4. artifact hosting reserves names starting with "_": move the bundles to app/ under safe names
const jsDir = path.join(out, '_expo/static/js/web');
const renames = fs.readdirSync(jsDir).map((n) => [`_expo/static/js/web/${n}`, `app/${n.replace(/^_+/, 'u').replace(/[^A-Za-z0-9.-]/g, '')}`]);
fs.mkdirSync(path.join(out, 'app'));
for (const f of [path.join(out, 'index.html'), ...renames.map(([o]) => path.join(out, o))]) {
  let s = fs.readFileSync(f, 'utf8');
  for (const [o, n] of renames) s = s.replaceAll(o, n);
  fs.writeFileSync(f, s);
}
for (const [o, n] of renames) fs.renameSync(path.join(out, o), path.join(out, n));
fs.rmSync(path.join(out, '_expo'), { recursive: true });
fs.rmSync(path.join(out, 'metadata.json'), { force: true });
console.log(`demo ready in ${out}`);
