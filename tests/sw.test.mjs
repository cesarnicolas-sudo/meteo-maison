import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('les versions des fichiers sont les mêmes dans la page et le service worker', () => {
  const page = [...read('index.html').matchAll(/<script src="([a-z]+\.js\?v=\d+)"/g)].map(m => m[1]); assert.ok(page.length >= 5);
  const sw = read('sw.js'); for (const f of page) assert.ok(sw.includes(`'${f}'`), f); assert.ok(sw.includes(`importScripts('${page[0]}')`));
});
test('erreur de l’hébergeur : copie gardée, jamais l’erreur mise en mémoire', async () => {
  const on = {}, puts = []; let status = 503;
  const ctx = vm.createContext({ importScripts() {}, URL, Error, Response, self: { addEventListener: (n, f) => on[n] = f, location: { origin: 'https://x' } }, fetch: async () => new Response('net', { status }), caches: { open: async () => ({ put: (r) => puts.push(r.url) }), match: async r => (r.url || r).includes('absent') ? undefined : new Response('copie') } });
  vm.runInContext(read('sw.js'), ctx);
  const ask = async (url, mode) => { let p; on.fetch({ request: { url, method: 'GET', mode }, respondWith: x => p = x }); return p; };
  assert.equal(await (await ask('https://x/lieux.js?v=3')).text(), 'copie'); assert.equal(puts.length, 0);
  assert.equal((await ask('https://x/absent.js')).type, 'error');
  status = 200; assert.equal(await (await ask('https://x/lieux.js?v=3')).text(), 'net'); await 0; assert.equal(puts.length, 1);
});
