const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { google } = require('googleapis');
const {
  buildAuthorizationUrl,
  hasExpectedState,
  updateLocalEnvironment,
  waitForAuthorizationCode,
} = require('../scripts/authorize-gmail');

test('Gmail OAuth requests only the send scope with offline access and PKCE', () => {
  const oauth = new google.auth.OAuth2('client-id', 'client-secret', 'http://127.0.0.1:43210/oauth2callback');
  const authorizationUrl = new URL(buildAuthorizationUrl(oauth, {
    senderEmail: 'sender@gmail.com',
    state: 'random-state-value',
    codeChallenge: 'pkce-challenge-value',
  }));

  assert.equal(authorizationUrl.searchParams.get('access_type'), 'offline');
  assert.equal(authorizationUrl.searchParams.get('prompt'), 'consent');
  assert.equal(authorizationUrl.searchParams.get('scope'), 'https://www.googleapis.com/auth/gmail.send');
  assert.equal(authorizationUrl.searchParams.get('state'), 'random-state-value');
  assert.equal(authorizationUrl.searchParams.get('code_challenge'), 'pkce-challenge-value');
  assert.equal(authorizationUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorizationUrl.searchParams.get('login_hint'), 'sender@gmail.com');
});

test('Gmail OAuth callback state must match the generated value', () => {
  assert.equal(hasExpectedState('expected-state', 'expected-state'), true);
  assert.equal(hasExpectedState('unexpected-state', 'expected-state'), false);
  assert.equal(hasExpectedState(undefined, 'expected-state'), false);
});

test('Gmail OAuth loopback callback accepts the matching state and rejects a forged state', async () => {
  const server = require('node:http').createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}/oauth2callback`;
    const acceptedCode = waitForAuthorizationCode(server, 'expected-state');
    const acceptedResponse = await fetch(`${baseUrl}?state=expected-state&code=authorization-code`);
    assert.equal(acceptedResponse.status, 200);
    assert.equal(await acceptedCode, 'authorization-code');

    const rejectedCode = waitForAuthorizationCode(server, 'expected-state');
    const rejectedCodeAssertion = assert.rejects(rejectedCode, /state validation failed/);
    const rejectedResponse = await fetch(`${baseUrl}?state=forged-state&code=authorization-code`);
    assert.equal(rejectedResponse.status, 400);
    await rejectedCodeAssertion;
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Gmail OAuth saves only configured variables and preserves the rest of local .env', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gocdesk-gmail-oauth-'));
  const envPath = path.join(directory, '.env');
  try {
    fs.writeFileSync(envPath, [
      'DB_HOST=localhost',
      'EMAIL_PROVIDER=smtp',
      'GMAIL_REFRESH_TOKEN=old-token',
      'GMAIL_REFRESH_TOKEN=duplicate-token',
      '',
    ].join('\r\n'));

    updateLocalEnvironment({
      EMAIL_PROVIDER: 'gmail_api',
      GMAIL_REFRESH_TOKEN: 'new-token',
    }, envPath);

    const contents = fs.readFileSync(envPath, 'utf8');
    assert.match(contents, /DB_HOST=localhost/);
    assert.match(contents, /EMAIL_PROVIDER=gmail_api/);
    assert.match(contents, /GMAIL_REFRESH_TOKEN=new-token/);
    assert.equal((contents.match(/^GMAIL_REFRESH_TOKEN=/gm) || []).length, 1);
    assert.doesNotMatch(contents, /old-token|duplicate-token/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
