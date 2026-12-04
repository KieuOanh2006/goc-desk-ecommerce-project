(() => {
  const pageLocation = window.location;
  const defaultApiBase = pageLocation.protocol === 'https:'
    ? pageLocation.origin
    : `http://${pageLocation.hostname || '127.0.0.1'}:3000`;
  const configuredApiBase = window.GOCDESK_API_BASE_URL || defaultApiBase;
  const apiOrigin = new URL(configuredApiBase, pageLocation.href).origin;
  const DEFAULT_TIMEOUT_MS = 15000;

  function assertApiPath(target) {
    if (target.origin !== apiOrigin) throw new TypeError('API requests must use the configured API origin.');
    if (target.pathname !== '/api' && !target.pathname.startsWith('/api/')) {
      throw new TypeError('API requests must stay under /api.');
    }
    return target;
  }

  function url(path) {
    if (path instanceof URL) {
      return assertApiPath(path);
    }
    if (typeof path !== 'string' || !path.trim()) throw new TypeError('An API path is required.');

    const value = path.trim();
    const isAbsolute = /^[a-z][a-z\d+.-]*:\/\//i.test(value);
    const target = new URL(isAbsolute ? value : `/${value.replace(/^\/+/, '')}`, `${apiOrigin}/`);
    if (target.pathname !== '/api' && !target.pathname.startsWith('/api/')) {
      target.pathname = `/api/${target.pathname.replace(/^\/+/, '')}`;
    }
    return assertApiPath(target);
  }

  async function json(response) {
    if (response.status === 204) return {};
    try {
      return await response.json();
    } catch (error) {
      const contentType = response.headers?.get('content-type') || '';
      if (!contentType.toLowerCase().includes('json')) return {};
      throw new Error('Máy chủ trả về dữ liệu không hợp lệ. Vui lòng thử lại.');
    }
  }

  async function request(path, options = {}) {
    const target = url(path);
    const headers = new Headers(options.headers || {});
    const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const relayAbort = () => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) relayAbort();
    else options.signal?.addEventListener('abort', relayAbort, { once: true });
    const requestOptions = { ...options, credentials: 'include', headers, signal: controller.signal };
    delete requestOptions.timeoutMs;
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    if (typeof options.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    try {
      return await window.fetch(target, requestOptions);
    } catch (error) {
      if (timedOut) throw new Error('Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.');
      if (error?.name === 'AbortError') throw error;
      throw new Error('Không thể kết nối máy chủ. Vui lòng kiểm tra mạng rồi thử lại.');
    } finally {
      clearTimeout(timeoutId);
      options.signal?.removeEventListener('abort', relayAbort);
    }
  }

  window.GocDeskApi = Object.freeze({ json, request, url });
})();
