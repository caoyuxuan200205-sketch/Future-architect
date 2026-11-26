import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';

test('service worker returns downloaded assets when cache access or writes fail', async () => {
  for (const failure of ['open', 'match', 'put']) {
    const handlers = {};
    const context = {
      self: { location: { origin: 'https://game.test' }, addEventListener: (name, callback) => { handlers[name] = callback; } },
      URL, Response,
      caches: { open: async () => {
        if (failure === 'open') throw new Error('denied');
        return {
          match: async () => { if (failure === 'match') throw new Error('denied'); },
          put: async () => { if (failure === 'put') throw new Error('full'); },
        };
      } },
      fetch: async () => new Response('asset content'),
    };
    vm.runInNewContext(fs.readFileSync('public/sw.js', 'utf8'), context);
    let response;
    handlers.fetch({
      request: new Request('https://game.test/nested/game/assets/image.webp'),
      waitUntil: () => {},
      respondWith: (value) => { response = value; },
    });
    assert.equal(await (await response).text(), 'asset content', failure);
  }
});

test('entry failure gives feedback without React; successful startup cancels the fallback', () => {
  const handlers = {};
  const nodes = Object.fromEntries(['boot-message', 'boot-details', 'boot-retry', 'boot-status'].map(id => [id, {}]));
  let timer;
  let removed = false;
  nodes['boot-status'].parentNode = { removeChild: () => { removed = true; } };
  const context = {
    window: {
      addEventListener: (event, fn) => { handlers[event] = fn; },
      removeEventListener: (event) => { delete handlers[event]; },
    },
    document: { getElementById: id => nodes[id], addEventListener: () => {} },
    navigator: { userAgent: 'test WebView' },
    location: { protocol: 'https:', reload: () => {} },
    setTimeout: fn => { timer = fn; return 1; },
    clearTimeout: () => { timer = null; },
  };
  vm.runInNewContext(fs.readFileSync('public/boot.js', 'utf8'), context);
  handlers.error({ target: { tagName: 'SCRIPT' } });
  assert.equal(nodes['boot-retry'].hidden, false);
  assert.match(nodes['boot-details'].textContent, /entry-resource-failed/);
  assert.match(nodes['boot-message'].textContent, /未能完整加载/);
  handlers['arch-app-started']();
  assert.equal(removed, true);
  assert.equal(timer, null);
  assert.equal(handlers.error, undefined);
});
