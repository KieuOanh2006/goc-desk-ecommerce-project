const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const { assertSafeOutputPath, buildFrontend, pages } = require('../scripts/build-frontend');

test('frontend build rejects an output path routed through a junction', (t) => {
  const outside = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'gocdesk-build-'));
  const junction = path.join(__dirname, '..', 'test-output-junction');
  t.after(() => {
    fs.rmSync(junction, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  });

  fs.symlinkSync(outside, junction, 'junction');
  assert.throws(() => assertSafeOutputPath(path.join(junction, 'public')), /symbolic link or junction/);
});

function assertReferencedAssetsExist(outputRoot) {
  for (const page of pages) {
    const html = fs.readFileSync(path.join(outputRoot, page), 'utf8');
    assert.ok(html.includes('<script src="/js/api-config.js"></script>'), `${page} must set the same-origin API base`);
    const references = html.matchAll(/\b(?:src|href)=["']([^"']+)["']/gi);
    for (const [, reference] of references) {
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference)) continue;
      const pathname = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
      if (!pathname) continue;
      const resolved = path.resolve(outputRoot, pathname.replace(/^\//, ''));
      const relative = path.relative(outputRoot, resolved);
      assert.ok(!relative.startsWith('..') && !path.isAbsolute(relative), `${page} references outside the public artifact: ${reference}`);
      assert.ok(fs.existsSync(resolved), `${page} references a missing asset: ${reference}`);
    }
  }
}

test('frontend build contains only approved pages and public asset types', async (t) => {
  const { outputRoot } = buildFrontend();
  const files = [];
  function collect(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) collect(fullPath);
      else files.push(path.relative(outputRoot, fullPath).replaceAll(path.sep, '/'));
    }
  }
  collect(outputRoot);

  assertReferencedAssetsExist(outputRoot);
  for (const page of pages) assert.ok(files.includes(page), `missing ${page}`);
  for (const [page, script] of [
    ['checkout.html', 'js/checkout.js'],
    ['admin-commerce.html', 'js/admin-commerce.js'],
    ['admin-orders.html', 'js/admin-orders.js'],
    ['admin-support.html', 'js/admin-support.js'],
    ['admin-support-requests.html', 'js/admin-support-requests.js'],
    ['setup-3d.html', 'js/setup-3d-cloud.js'],
  ]) {
    assert.ok(fs.readFileSync(path.join(outputRoot, page), 'utf8').includes(script), `${page} must load ${script}`);
    assert.ok(files.includes(script), `missing ${script}`);
  }
  assert.ok(fs.readFileSync(path.join(outputRoot, 'account.html'), 'utf8').includes('data-account-panel="support"'));
  assert.ok(files.includes('js/api-client.js'));
  assert.ok(files.includes('js/api-config.js'));
  assert.equal(
    fs.readFileSync(path.join(outputRoot, 'js/api-config.js'), 'utf8'),
    'window.GOCDESK_API_BASE_URL = window.GOCDESK_API_BASE_URL || window.location.origin;\n',
  );
  assert.ok(files.includes('fonts/product-pages/fonts.css'));
  for (let index = 0; index < 5; index += 1) {
    assert.ok(files.includes(`fonts/product-pages/roboto-${index}.ttf`));
  }
  assert.ok(!files.includes('__codex-figma-scene.html'));
  assert.ok(!files.includes('backend.md'));
  assert.ok(!files.includes('database/schema.sql'));
  assert.ok(!files.some((file) => /(^|\/)(\.env|\.git)(\/|$)/i.test(file)));
  assert.ok(!files.some((file) => /\.(json|txt|md|sql|ya?ml)$/i.test(file)));
  assert.ok(files.every((file) => pages.includes(file) || /^(js|css|images|fonts|Videos)\//.test(file)));
});

test('Express serves built pages and API on one origin without exposing repository files', async (t) => {
  buildFrontend();
  const app = require('../src/app');
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;

  for (const resource of ['/', '/account.html', '/js/api-client.js', '/css/style.css']) {
    const response = await fetch(`${base}${resource}`);
    assert.equal(response.status, 200, resource);
  }
  const health = await fetch(`${base}/api/health`);
  assert.equal(health.status, 200);
  for (const privateResource of ['/backend.md', '/AGENTS.md', '/database/schema.sql', '/plans/', '/__codex-figma-scene.html']) {
    const response = await fetch(`${base}${privateResource}`);
    assert.equal(response.status, 404, privateResource);
  }
});
