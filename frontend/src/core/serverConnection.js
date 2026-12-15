// Shared server-address validation and mobile bootstrap compatibility checks.

export const MOBILE_BOOTSTRAP_SCHEMA = 'homenavi.mobile.bootstrap.v1';
export const MOBILE_VALIDATION_SCHEMA = 'homenavi.mobile.validation.v1';

export function normalizeServerUrl(input, { allowHttp = false } = {}) {
  const value = String(input || '').trim();
  if (!value) return { ok: false, error: 'Enter your HomeNavi server address.' };
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
    return { ok: false, error: 'Include https:// at the start of the address.' };
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: 'Enter a valid server address.' };
  }
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) {
    return { ok: false, error: allowHttp ? 'Use an http:// or https:// address.' : 'Use a secure https:// address.' };
  }
  if (url.protocol === 'http:' && !isPrivateNetworkHost(url.hostname)) {
    return { ok: false, error: 'Unencrypted HTTP is only allowed for local network addresses.' };
  }
  if (url.username || url.password || url.search || url.hash) {
    return { ok: false, error: 'Remove credentials, query strings and fragments from the address.' };
  }
  if (!url.hostname) return { ok: false, error: 'Enter a valid server address.' };
  const path = url.pathname.replace(/\/+$/, '');
  return { ok: true, url: `${url.protocol}//${url.host}${path}` };
}

export function isPrivateNetworkHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host === '::1') return true;
  if (/^(?:fc|fd)[0-9a-f]{0,2}:/i.test(host) || /^fe[89ab][0-9a-f]:/i.test(host)) return true;
  const octets = host.split('.');
  if (octets.length !== 4 || octets.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return false;
  const [a, b] = octets.map(Number);
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

export function compareVersions(left, right) {
  const parse = (value) => String(value || '0').replace(/^v/i, '').split(/[.+-]/).slice(0, 3).map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    if ((a[index] || 0) !== (b[index] || 0)) return (a[index] || 0) > (b[index] || 0) ? 1 : -1;
  }
  return 0;
}

function sameOrigin(left, right) {
  try {
    const a = new URL(left);
    const b = new URL(right);
    return a.protocol === b.protocol && a.host.toLowerCase() === b.host.toLowerCase();
  } catch {
    return false;
  }
}

export function interpretBootstrap(payload, requestedUrl, { appVersion = '1.0.0', discoveredServerId = '' } = {}) {
  if (!payload || typeof payload !== 'object' || payload.schema !== MOBILE_BOOTSTRAP_SCHEMA) {
    return { ok: false, code: 'not-homenavi', error: 'This address is not a compatible HomeNavi server.' };
  }
  const server = payload.server || {};
  const serverId = String(server.id || '').trim();
  if (!serverId) return { ok: false, code: 'not-homenavi', error: 'The server did not identify itself.' };
  if (discoveredServerId && discoveredServerId !== serverId) {
    return { ok: false, code: 'server-mismatch', error: 'The discovered server identity did not match.' };
  }
  if (server.api_version !== '1') {
    return { ok: false, code: 'unsupported-version', error: 'This server version is not supported. Update the app or server.' };
  }
  if (server.min_mobile_app_version && compareVersions(appVersion, server.min_mobile_app_version) < 0) {
    return { ok: false, code: 'app-update-required', error: 'Update the HomeNavi app to connect to this server.' };
  }
  const canonicalUrl = String(payload.origin?.canonical_url || '').replace(/\/+$/, '');
  if (canonicalUrl && !sameOrigin(canonicalUrl, requestedUrl)) {
    return { ok: false, code: 'origin-mismatch', error: `This server expects to be reached at ${canonicalUrl}.`, canonicalUrl };
  }
  const auth = payload.auth || {};
  if (auth.mobile_session_mode && auth.mobile_session_mode !== 'native-cookie' && !(auth.mobile_session_mode === 'demo' && requestedUrl === 'demo://homenavi')) {
    return { ok: false, code: 'unsupported-session', error: 'This server uses an unsupported mobile sign-in method.' };
  }
  return {
    ok: true,
    profile: {
      id: serverId,
      displayName: String(server.name || 'HomeNavi'),
      baseUrl: requestedUrl,
      version: String(server.version || ''),
      lastConnectedAt: new Date().toISOString(),
      authMode: auth.mobile_session_mode || 'native-cookie',
      auth: {
        password: auth.password?.enabled !== false,
        passwordReset: Boolean(auth.password?.password_reset_enabled),
        google: Boolean(auth.google?.enabled),
        twoFactorMethods: Array.isArray(auth.two_factor?.methods) ? auth.two_factor.methods : [],
      },
      features: payload.features || {},
    },
  };
}

export function interpretMobileValidation(payload, serverId) {
  if (!payload || typeof payload !== 'object' || payload.schema !== MOBILE_VALIDATION_SCHEMA || typeof payload.server_id !== 'string' || !payload.server_id.trim() || typeof payload.ok !== 'boolean' || typeof payload.compatible !== 'boolean') {
    return { ok: false, code: 'invalid-validation', error: 'This server returned an invalid mobile validation response.' };
  }
  if (payload.server_id !== serverId) return { ok: false, code: 'server-mismatch', error: 'The server identity changed during validation.' };
  if (!payload.compatible) return { ok: false, code: 'unsupported-version', error: 'This server version is not supported. Update the app or server.' };
  if (!payload.ok) return { ok: false, code: 'not-ready', error: 'HomeNavi is reachable but not ready. Try again later.' };
  return { ok: true };
}

export function describeConnectionFailure(result) {
  if (result?.timedOut) return 'The server did not respond. Check the address and your network.';
  if (result?.networkError) return 'The server could not be reached, or its secure connection could not be verified.';
  if (result?.status === 404) return 'This address is not a HomeNavi server, or the server needs to be updated.';
  if (result?.status >= 500) return 'HomeNavi is reachable but not ready. Try again later.';
  return result?.error || 'The server could not be validated.';
}
