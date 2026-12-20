const test = require('node:test');
const assert = require('node:assert/strict');
const { workspaceSchema } = require('../src/modules/saved-setups/saved-setups.schemas');

function workspace() {
  const scene = { version: 2, deskColor: 'oak', cabinetColor: 'oak', present: ['desk'], products: {},
    furniture: Object.fromEntries(['desk', 'cabinet', 'bed', 'chair', 'rug', 'plant'].map(key => [key, { x: 0, z: 0, rotation: 0 }])) };
  return { version: 2, activeSceneId: 'bedroom', scenes: Object.fromEntries(['bedroom', 'window', 'balcony'].map(id => [id, structuredClone(scene)])) };
}

test('old v2 cloud workspaces receive a wall color for every scene without changing input', () => {
  const input = workspace();
  const parsed = workspaceSchema.parse(input);
  for (const id of Object.keys(parsed.scenes)) {
    assert.equal(parsed.scenes[id].wallColor, '#e9e2d9');
    assert.equal(Object.hasOwn(input.scenes[id], 'wallColor'), false);
  }
});

test('cloud wall colors preserve independently selected scenes', () => {
  const input = workspace();
  input.scenes.bedroom.wallColor = '#12ABef';
  input.scenes.window.wallColor = '#000000';
  const parsed = workspaceSchema.parse(input);
  assert.equal(parsed.scenes.bedroom.wallColor.toLowerCase(), '#12abef');
  assert.equal(parsed.scenes.window.wallColor, '#000000');
  assert.equal(parsed.scenes.balcony.wallColor, '#e9e2d9');
});

test('cloud rejects malformed wall colors instead of persisting invalid material input', () => {
  for (const color of ['red', '#abc', '#abcdef00', ' #abcdef', '#gggggg', '', null, 123, [], {}, ['#abcdef']]) {
    const input = workspace(); input.scenes.window.wallColor = color;
    assert.equal(workspaceSchema.safeParse(input).success, false, JSON.stringify(color));
  }
});
