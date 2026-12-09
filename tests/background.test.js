import test from 'node:test';
import assert from 'node:assert/strict';

test('toolbar opens panel immediately, then captures; messaging grants no broad host access', async () => {
  let clicked, messageHandler;
  const calls = [];
  const product = { id: 'product', title: 'Test item', price: 108.55, currency: 'USD' };
  globalThis.chrome = {
    action: { onClicked: { addListener: handler => { clicked = handler; } } },
    sidePanel: { open: async options => { calls.push(['open', options]); } },
    scripting: { executeScript: async options => { calls.push(['capture', options.target.tabId]); return [{ result: product }]; } },
    storage: { local: { set: async values => { calls.push(['store', values]); } } },
    runtime: { id: 'test-extension', onMessage: { addListener: handler => { messageHandler = handler; } } },
    tabs: { query: async () => [{ id: 7, url: 'https://example.com/item' }] }
  };
  try {
    await import('../background.js');
    clicked({ id: 7, windowId: 3, url: 'https://example.com/item' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls[0][0], 'open');
    assert.deepEqual(calls[0][1], { windowId: 3 });
    assert.equal(calls[1][0], 'capture');
    assert.equal(calls[2][1].pendingCapture, product);
    const response = await new Promise(resolve => {
      assert.equal(messageHandler({ type: 'CAPTURE_ACTIVE_TAB' }, { id: 'test-extension' }, resolve), true);
    });
    assert.equal(response.product, product);
    assert.equal(messageHandler({ type: 'CAPTURE_ACTIVE_TAB' }, { id: 'other-extension' }, () => assert.fail()), undefined);
    calls.length = 0;
    clicked({ id: 9, windowId: 3, url: 'chrome://extensions' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.some(call => call[0] === 'capture'), false);
    assert.match(calls.find(call => call[1]?.captureError)?.[1].captureError.message, /regular website/);
  } finally { delete globalThis.chrome; }
});

test('manifest declares only user-triggered page access and local assets', async () => {
  const { readFile, access } = await import('node:fs/promises');
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url)));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['sidePanel', 'storage', 'activeTab', 'scripting']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  await access(new URL(`../${manifest.background.service_worker}`, import.meta.url));
  await access(new URL(`../${manifest.side_panel.default_path}`, import.meta.url));
});
