const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { promisify } = require('node:util');

const { google } = require('googleapis');
const { GMAIL_SEND_SCOPE } = require('../src/modules/auth/email.service');

const execFileAsync = promisify(execFile);
const backendDirectory = path.resolve(__dirname, '..');
const envPath = path.join(backendDirectory, '.env');
const AUTH_TIMEOUT_MS = 5 * 60 * 1000;

function readRequiredConfiguration() {
  const clientId = process.env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = process.env.GMAIL_CLIENT_SECRET?.trim();
  const senderEmail = process.env.GMAIL_SENDER_EMAIL?.trim();
  const missing = [];
  if (!clientId) missing.push('GMAIL_CLIENT_ID');
  if (!clientSecret) missing.push('GMAIL_CLIENT_SECRET');
  if (!senderEmail) missing.push('GMAIL_SENDER_EMAIL');
  if (missing.length) {
    throw new Error(`Set ${missing.join(', ')} in backend/.env before authorizing Gmail.`);
  }
  return { clientId, clientSecret, senderEmail };
}

function hasExpectedState(receivedState, expectedState) {
  if (typeof receivedState !== 'string') return false;
  const received = Buffer.from(receivedState);
  const expected = Buffer.from(expectedState);
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

function waitForAuthorizationCode(server, expectedState) {
  return new Promise((resolve, reject) => {
    const onRequest = (request, response) => {
      const callbackUrl = new URL(request.url, 'http://127.0.0.1');
      if (callbackUrl.pathname !== '/oauth2callback') {
        response.writeHead(404).end('Not found.');
        return;
      }

      if (!hasExpectedState(callbackUrl.searchParams.get('state'), expectedState)) {
        server.removeListener('request', onRequest);
        response.writeHead(400).end('Authorization state did not match. Close this tab and retry.');
        clearTimeout(timeout);
        reject(new Error('Google authorization state validation failed.'));
        return;
      }

      const providerError = callbackUrl.searchParams.get('error');
      if (providerError) {
        server.removeListener('request', onRequest);
        response.writeHead(400).end('Google authorization was not completed. Close this tab and retry.');
        clearTimeout(timeout);
        reject(new Error(providerError === 'access_denied'
          ? 'Google account consent was declined.'
          : 'Google authorization failed.'));
        return;
      }

      const code = callbackUrl.searchParams.get('code');
      if (!code) {
        server.removeListener('request', onRequest);
        response.writeHead(400).end('Google did not return an authorization code. Close this tab and retry.');
        clearTimeout(timeout);
        reject(new Error('Google did not return an authorization code.'));
        return;
      }

      server.removeListener('request', onRequest);
      response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Góc Desk mail authorization received. Return to the terminal.');
      clearTimeout(timeout);
      resolve(code);
    };
    const timeout = setTimeout(() => {
      server.removeListener('request', onRequest);
      reject(new Error('Google authorization timed out.'));
    }, AUTH_TIMEOUT_MS);
    server.on('request', onRequest);
  });
}

function buildAuthorizationUrl(oauth, { senderEmail, state, codeChallenge }) {
  return oauth.generateAuthUrl({
    access_type: 'offline',
    include_granted_scopes: false,
    login_hint: senderEmail,
    prompt: 'consent',
    scope: [GMAIL_SEND_SCOPE],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
}

async function openAuthorizationPage(url) {
  if (process.platform === 'win32') {
    await execFileAsync('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true });
    return;
  }
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  await execFileAsync(command, [url]);
}

function updateLocalEnvironment(values, destination = envPath) {
  if (!fs.existsSync(destination)) {
    throw new Error('backend/.env is missing. Copy backend/.env.example to backend/.env, then retry.');
  }

  const original = fs.readFileSync(destination, 'utf8').replace(/^\uFEFF/, '');
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original.split(/\r?\n/);
  const seen = new Set();
  const updated = lines.filter((line) => {
    const match = line.match(/^\s*(?:export\s+)?(EMAIL_PROVIDER|GMAIL_REFRESH_TOKEN)\s*=/);
    if (!match) return true;
    if (seen.has(match[1])) return false;
    seen.add(match[1]);
    return true;
  }).map((line) => {
    const match = line.match(/^\s*(?:export\s+)?(EMAIL_PROVIDER|GMAIL_REFRESH_TOKEN)\s*=/);
    if (!match) return line;
    return `${match[1]}=${values[match[1]]}`;
  });

  for (const [name, value] of Object.entries(values)) {
    if (!seen.has(name)) updated.push(`${name}=${value}`);
  }
  fs.writeFileSync(destination, `${updated.join(newline).replace(/\n*$/, '')}${newline}`, 'utf8');
}

async function main() {
  const configuration = readRequiredConfiguration();
  const server = http.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    const redirectUri = `http://127.0.0.1:${address.port}/oauth2callback`;
    const oauth = new google.auth.OAuth2(configuration.clientId, configuration.clientSecret, redirectUri);
    const { codeVerifier, codeChallenge } = await oauth.generateCodeVerifierAsync();
    const state = crypto.randomBytes(32).toString('base64url');
    const authorizationUrl = buildAuthorizationUrl(oauth, {
      senderEmail: configuration.senderEmail,
      state,
      codeChallenge,
    });
    const authorizationCodePromise = waitForAuthorizationCode(server, state);

    process.stdout.write(`Opening Google sign-in for ${configuration.senderEmail}. Approve the Gmail send permission in the browser.\n`);
    try {
      await openAuthorizationPage(authorizationUrl);
    } catch {
      process.stdout.write(`If the browser did not open, visit this authorization page: ${authorizationUrl}\n`);
    }

    const code = await authorizationCodePromise;
    let tokens;
    try {
      ({ tokens } = await oauth.getToken({ code, codeVerifier }));
    } catch {
      throw new Error('Google token exchange failed. Check the OAuth Desktop client configuration and retry.');
    }
    if (!tokens.refresh_token) {
      throw new Error('Google did not issue a refresh token. Revoke the existing app grant and authorize again.');
    }

    updateLocalEnvironment({
      EMAIL_PROVIDER: 'gmail_api',
      GMAIL_REFRESH_TOKEN: tokens.refresh_token,
    });
    process.stdout.write('Gmail authorization completed. The refresh token was saved to ignored backend/.env without displaying it.\n');
    process.stdout.write('Confirm the selected Google account matches GMAIL_SENDER_EMAIL before sending a test message.\n');
  } finally {
    server.close();
  }
}

if (require.main === module) {
  require('dotenv').config({ path: envPath, quiet: true });
  main().catch((error) => {
    process.stderr.write(`Gmail authorization failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildAuthorizationUrl,
  hasExpectedState,
  updateLocalEnvironment,
  waitForAuthorizationCode,
};
