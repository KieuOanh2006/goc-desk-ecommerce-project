import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../js/setup-3d-scene.js', import.meta.url), 'utf8');
const runtime = readFileSync(new URL('../js/vendor/three/three.min.js', import.meta.url));
const license = readFileSync(new URL('../third_party/three/LICENSE.txt', import.meta.url), 'utf8');

test('Studio loads the pinned Three.js browser runtime from the local bundle with matching integrity', () => {
  assert.match(source, /script\.src\s*=\s*['"]js\/vendor\/three\/three\.min\.js['"]/);
  const integrity = source.match(/script\.integrity\s*=\s*['"](sha384-[^'"]+)['"]/);
  assert.ok(integrity);
  assert.equal(integrity[1], `sha384-${createHash('sha384').update(runtime).digest('base64')}`);
  assert.doesNotMatch(source, /https:\/\/cdn\.jsdelivr\.net\/npm\/three@/);
  assert.match(license, /MIT License/);
});
