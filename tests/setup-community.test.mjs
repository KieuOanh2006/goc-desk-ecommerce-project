import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = name => readFileSync(new URL(`../js/setup-3d-${name}.js`, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
function stateContext(extra = {}) {
  const context = vm.createContext(extra);
  for (const name of ['presets', 'state']) vm.runInContext(source(name), context);
  return context;
}

test('wall colors normalize and survive round trips independently per room', () => {
  const state = stateContext().GocDeskStudioStateV1;
  const workspace = state.normalizeWorkspace(null);
  for (const scene of Object.values(workspace.scenes)) assert.equal(scene.wallColor, '#e9e2d9');
  workspace.scenes.bedroom.wallColor = '#ABCdef';
  workspace.scenes.window.wallColor = '#123456';
  const restored = state.normalizeWorkspace(plain(workspace));
  assert.equal(restored.scenes.bedroom.wallColor, '#abcdef');
  assert.equal(restored.scenes.window.wallColor, '#123456');
  assert.equal(restored.scenes.balcony.wallColor, '#e9e2d9');
  restored.scenes.bedroom.wallColor = '#ffffff';
  assert.equal(restored.scenes.window.wallColor, '#123456');
});

test('old v2 and legacy workspaces retain furniture/products with default walls', () => {
  const state = stateContext().GocDeskStudioStateV1;
  for (const input of [
    { version: 2, activeSceneId: 'window', scenes: { window: { deskColor: 'walnut', products: { 'keyboard:1': { x: .2, z: 0, surface: 'desk' } } } } },
    { version: 1, deskColor: 'walnut', products: { 'keyboard:1': { x: .2, z: 0, surface: 'desk' } } },
  ]) {
    const workspace = state.normalizeWorkspace(input);
    const scene = workspace.scenes[workspace.activeSceneId];
    assert.equal(scene.wallColor, '#e9e2d9');
    assert.equal(scene.deskColor, 'walnut');
    assert.equal(scene.products['keyboard:1'].x, .2);
  }
});

test('malformed local wall colors fall back safely', () => {
  const state = stateContext().GocDeskStudioStateV1;
  for (const wallColor of [null, '', 'red', '#abc', '#gggggg', 123, {}, ['#abcdef']]) {
    const input = { version: 2, scenes: { bedroom: { wallColor } } };
    assert.equal(state.normalizeWorkspace(input).scenes.bedroom.wallColor, '#e9e2d9', JSON.stringify(wallColor));
  }
});

async function publicViewer() {
  const calls = [], observations = [], storageCalls = [], normalizations = [];
  const listeners = new Map(), elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { id, hidden: false, disabled: false, classList: { add() {}, toggle() {} },
      addEventListener(type, fn) { listeners.set(`${id}:${type}`, fn); }, scrollIntoView() {}, querySelector() { return null; } });
    return elements.get(id);
  };
  const id = '12345678-1234-4234-8234-123456789abc';
  const snapshot = { sceneId: 'window', scene: { wallColor: '#123456', products: {} }, products: [{ id: 'snapshot-only', colors: [{ id: '1' }] }], metadata: { rooms: [], furnitureAssets: [], productModels: [] } };
  const context = stateContext({ URLSearchParams, location: { search: `?share=${id}`, origin: 'http://example.test', pathname: '/setup-3d.html' },
    document: { body: element('body'), createElement() { return element('panel'); }, getElementById: element,
      querySelector(selector) { if (selector === 'main') return { prepend() {} }; if (selector === '.studio-workspace') return element('workspace'); return null; }, querySelectorAll() { return []; } },
    localStorage: Object.fromEntries(['getItem', 'setItem', 'removeItem', 'clear'].map(method => [method, (...args) => { storageCalls.push([method, ...args]); throw Error('Private storage forbidden'); }])),
    GocDeskCatalog: { apiAvailable: true, products: [] },
    GocDeskApi: { url: path => path, async request(path) { calls.push(path); return { ok: path !== 'auth/me', path }; }, async json(response) {
      if (response.path.endsWith('/scene')) return { data: { snapshot } };
      return { data: { share: { title: 'Snapshot', authorName: 'Author', description: 'Saved scene', previewUrl: '/preview' } } };
    } },
    IntersectionObserver: class { observe(value) { observations.push(value); } },
  });
  const normalize = context.GocDeskStudioStateV1.normalizeWorkspace;
  context.GocDeskStudioStateV1.normalizeWorkspace = (...args) => { const value = normalize(...args); normalizations.push(plain(value)); return value; };
  for (const name of ['public', 'cloud', 'scene']) vm.runInContext(source(name), context, { filename: `${name}.js` });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(observations.length, 0, 'No renderer before viewer click');
  assert.equal(calls.some(path => path.endsWith('/scene')), false);
  await listeners.get('public-setup-view:click')();
  await new Promise(resolve => setImmediate(resolve));
  return { context, calls, observations, storageCalls, normalizations, snapshot };
}

test('public viewer starts lazily from snapshot without accessing private workspace or live metadata', async () => {
  const { context, calls, observations, storageCalls, normalizations } = await publicViewer();
  assert.equal(observations.length, 1, 'Scene reaches lazy renderer initialization');
  assert.deepEqual(storageCalls, []);
  assert.equal(calls.some(path => path.startsWith('studio/')), false);
  assert.equal(normalizations.length, 1);
  assert.equal(normalizations[0].activeSceneId, 'window');
  assert.equal(normalizations[0].scenes.window.wallColor, '#123456');
  assert.equal(context.GocDeskCatalog.products[0].id, 'snapshot-only');
  assert.equal(context.GocDeskStudioCloud, undefined, 'Cloud sync skips public mode');
  assert.throws(() => context.GocDeskStudioScene.getState());
  await assert.rejects(context.GocDeskStudioScene.capture());
});

test('canonical share preview trusts only its parent and renders the saved snapshot without private storage or API traffic', async () => {
  const listeners = new Map(), elements = new Map(), scripts = [], calls = [], normalizations = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, { id, style: {}, dataset: {}, classList: { add() {}, toggle() {} },
      addEventListener() {}, querySelector() { return null; } });
    return elements.get(id);
  };
  const parentWindow = {};
  const context = stateContext({ URLSearchParams,
    location: { search: '?share-preview=1', pathname: '/setup-3d.html', origin: 'https://shop.test' }, parent: parentWindow,
    addEventListener(type, callback) { listeners.set(type, callback); },
    removeEventListener(type, callback) { if (listeners.get(type) === callback) listeners.delete(type); },
    document: { body: element('body'), getElementById: element, querySelector() { return null; }, querySelectorAll() { return []; },
      createElement: element, head: { appendChild(script) { scripts.push(script); } } },
    localStorage: Object.fromEntries(['getItem', 'setItem', 'removeItem', 'clear'].map(method => [method, () => { calls.push(`storage:${method}`); throw Error('Private storage forbidden'); }])),
    GocDeskCatalog: { products: [{ id: 'live-catalog', colors: [] }] },
    GocDeskApi: { request(path) { calls.push(path); throw Error('Live API forbidden'); } },
    setTimeout() { return 1; }, clearTimeout() {},
  });
  const normalize = context.GocDeskStudioStateV1.normalizeWorkspace;
  context.GocDeskStudioStateV1.normalizeWorkspace = (...args) => { const value = normalize(...args); normalizations.push(plain(value)); return value; };
  vm.runInContext(readFileSync(new URL('../js/api-catalog.js', import.meta.url), 'utf8'), context);
  for (const name of ['public', 'cloud', 'sharing', 'scene']) vm.runInContext(source(name), context);
  let resolved = false;
  context.GocDeskStudioPublic.ready.then(() => { resolved = true; });
  const snapshot = { sceneId: 'balcony', scene: { wallColor: '#789abc', products: {} },
    products: [{ id: 'saved-catalog', colors: [] }], metadata: { rooms: [], furnitureAssets: [], productModels: [] } };
  const receive = listeners.get('message');
  for (const event of [
    { source: {}, origin: 'https://shop.test', data: { type: 'gocdesk-setup-preview', snapshot } },
    { source: parentWindow, origin: 'https://attacker.test', data: { type: 'gocdesk-setup-preview', snapshot } },
    { source: parentWindow, origin: 'https://shop.test', data: { type: 'other', snapshot } },
  ]) receive(event);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resolved, false, 'Untrusted messages cannot start preview');
  assert.equal(scripts.length, 0);
  receive({ source: parentWindow, origin: 'https://shop.test', data: { type: 'gocdesk-setup-preview', snapshot } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resolved, true);
  assert.equal(listeners.has('message'), false, 'Snapshot is accepted once');
  assert.equal(scripts.length, 1, 'Preview starts renderer without relying on hidden iframe intersection');
  assert.equal(scripts[0].src, 'js/vendor/three/three.min.js');
  assert.equal(normalizations[0].activeSceneId, 'balcony');
  assert.equal(normalizations[0].scenes.balcony.wallColor, '#789abc');
  assert.equal(context.GocDeskCatalog.products[0].id, 'saved-catalog');
  assert.deepEqual(calls, [], 'Catalog, metadata and cloud must not access live APIs or private storage');
  assert.equal(context.GocDeskStudioCloud, undefined);
});
