const assert = require('node:assert/strict');
const test = require('node:test');
const { getTrustedProxyHops } = require('../src/config/trust-proxy');

test('trust proxy uses Railway edge only by default and allows an explicit hop override', () => {
  assert.equal(getTrustedProxyHops({}), 0);
  assert.equal(getTrustedProxyHops({ RAILWAY_ENVIRONMENT_NAME: 'production' }), 1);
  assert.equal(getTrustedProxyHops({ RAILWAY_ENVIRONMENT_NAME: 'production', TRUST_PROXY_HOPS: '2' }), 2);
  assert.equal(getTrustedProxyHops({ TRUST_PROXY_HOPS: '0' }), 0);
  assert.throws(() => getTrustedProxyHops({ TRUST_PROXY_HOPS: 'yes' }), /non-negative integer/);
});
