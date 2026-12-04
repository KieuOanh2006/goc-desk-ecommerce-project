function getTrustedProxyHops(environment = process.env) {
  const configuredHops = environment.TRUST_PROXY_HOPS;
  if (configuredHops !== undefined) {
    if (!/^(0|[1-9][0-9]*)$/.test(String(configuredHops))) {
      throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
    }
    return Number(configuredHops);
  }
  return environment.RAILWAY_ENVIRONMENT_NAME ? 1 : 0;
}

module.exports = { getTrustedProxyHops };
