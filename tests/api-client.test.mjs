import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/api-client.js', import.meta.url), 'utf8');

function createClient({ origin = 'https://gocdesk.example', apiBase, fetchImpl } = {}) {
  const pageUrl = new URL('/account.html', origin);
  const window = {
    location: {
      protocol: pageUrl.protocol,
      origin: pageUrl.origin,
      hostname: pageUrl.hostname,
      port: pageUrl.port,
      href: pageUrl.href,
    },
    fetch: fetchImpl || (async () => new Response('{}')),
  };
  if (apiBase) window.GOCDESK_API_BASE_URL = apiBase;
  vm.runInNewContext(source, { window, URL, Headers, AbortController, DOMException, setTimeout, clearTimeout });
  return window.GocDeskApi;
}

test('API client defaults to same HTTPS origin and keeps routes under /api', () => {
  const api = createClient();
  assert.equal(api.url('auth/me').href, 'https://gocdesk.example/api/auth/me');
  assert.equal(api.url('/api/users/me').href, 'https://gocdesk.example/api/users/me');
});

test('API client uses the local backend in development and honors configured API base', () => {
  assert.equal(createClient({ origin: 'http://localhost:5500' }).url('auth/me').href, 'http://localhost:3000/api/auth/me');
  assert.equal(createClient({ origin: 'http://localhost:3010', apiBase: 'http://localhost:3010' }).url('auth/me').href, 'http://localhost:3010/api/auth/me');
  assert.equal(createClient({ apiBase: 'https://api.gocdesk.example/root' }).url('auth/me').href, 'https://api.gocdesk.example/api/auth/me');
});

test('API client rejects endpoints outside the configured origin', () => {
  const api = createClient();
  assert.throws(() => api.url('https://attacker.example/api/auth/me'), /configured API origin/);
  assert.throws(() => api.url(new URL('/account.html', 'https://gocdesk.example')), /stay under \/api/);
  assert.equal(api.url('docs/REQUIREMENTS.md').pathname, '/api/docs/REQUIREMENTS.md');
});

test('API requests include the session cookie and JSON headers while preserving request options', async () => {
  let captured;
  const api = createClient({ fetchImpl: async (target, options) => {
    captured = { target: target.href, options };
    return new Response('{"success":true}');
  } });

  await api.request('auth/login', { method: 'POST', body: '{"identity":"member"}', credentials: 'omit' });

  assert.equal(captured.target, 'https://gocdesk.example/api/auth/login');
  assert.equal(captured.options.credentials, 'include');
  assert.equal(captured.options.headers.get('Accept'), 'application/json');
  assert.equal(captured.options.headers.get('Content-Type'), 'application/json');
});

test('API client gives a readable network error and preserves explicit aborts', async () => {
  const offlineApi = createClient({ fetchImpl: async () => { throw new TypeError('socket details'); } });
  await assert.rejects(offlineApi.request('health'), /Không thể kết nối máy chủ/);

  const abortedApi = createClient({ fetchImpl: async () => { throw new DOMException('aborted', 'AbortError'); } });
  await assert.rejects(abortedApi.request('health'), (error) => error.name === 'AbortError');
});

test('API client times out stalled requests with a readable message', async () => {
  const stalledApi = createClient({ fetchImpl: (_target, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
  }) });

  await assert.rejects(stalledApi.request('health', { timeoutMs: 5 }), /quá nhiều thời gian/);
});

test('API client parses JSON and reports malformed JSON responses safely', async () => {
  const api = createClient();
  assert.deepEqual(await api.json(new Response('{"success":true}', { headers: { 'content-type': 'application/json' } })), { success: true });
  await assert.rejects(
    api.json(new Response('not-json', { headers: { 'content-type': 'application/json' } })),
    /dữ liệu không hợp lệ/,
  );
  assert.equal(Object.keys(await api.json(new Response(null, { status: 204 }))).length, 0);
});
