/**
 * Security Sanitizer, Origin/CORS Guard, SameSite Cookie Policy,
 * Anti-Framing (Clickjacking/Tapjacking) & Mobile/Web Redirect/Intent Validator
 *
 * Protects against:
 * 1. SQL Injection (SQLi) - union-based, boolean-based, comment truncation, stacked queries
 * 2. NoSQL Injection - MongoDB operator injection ($ne, $gt, $where, $regex, $or)
 * 3. Parameter Pollution and Type Confusion
 * 4. Cross-Site Request Forgery (CSRF) & Cross-Site Cookie Leakage (SameSite=Strict/Lax, Secure)
 * 5. Cross-Origin Resource Sharing (CORS) Misconfiguration & Credential Leakage
 * 6. Iframe Clickjacking (Web X-Frame-Options / frame-ancestors) & Mobile Overlay Tapjacking
 * 7. Open Redirects, Malicious URI Schemes (javascript:, data:, intent:, file:), and
 *    Inter-App Mobile Share-Intent / Sandbox File Exfiltration Attacks
 */

// Regex matching common SQL injection signatures
const SQL_INJECTION_PATTERN = /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXEC|UNION|MERGE|TRUNCATE)\b|\bOR\b\s+['"\d\w]+\s*=\s*['"\d\w]+|--|;|\/\*|\*\/)/i;

// Regex matching MongoDB / NoSQL operator keys
const NOSQL_KEY_PATTERN = /^\$|\./;

// Default allowlist of trusted first-party API and app origins
export const TRUSTED_API_ORIGINS = [
  'https://task-manager-v2-indol.vercel.app',
  'http://localhost:8081',
  'http://localhost:3000',
  'http://127.0.0.1:8081',
  'http://127.0.0.1:3000',
];

// Allowed custom mobile deep-link schemes for this application
export const ALLOWED_APP_SCHEMES = ['taskcalendar:', 'taskmanager:', 'exp+taskcalendar:'];

// Dangerous URI schemes that must never be executed or followed from browsers or external apps
const DANGEROUS_URI_SCHEMES = /^(?:javascript|data|vbscript|blob|about|chrome|ms-appx|jar|filesystem):/i;

// Android Intent URI injection / component hijacking signatures
const ANDROID_INTENT_HIJACK_PATTERN = /(?:^intent:\/\/|#Intent\b|;\s*(?:component|package|action|category|launchFlags|S\.browser_fallback_url)\s*=)/i;

// Private mobile app sandbox paths that external apps must never access via file:// or content:// share intents
const PRIVATE_SANDBOX_PATH_PATTERN = /(?:^|[\/\\])(?:\.\.[\/\\]|data[\/\\](?:data|user[\/\\]\d+)[\/\\]com\.vitvalef\.taskcalendar|shared_prefs|mmkv|databases|keystore)/i;

// Legitimate flat cache files staged by expo-share-intent (File(context.cacheDir, fileName)) on Android/iOS.
// Must NOT contain path traversal (`..`) or touch sensitive subdirectories (`shared_prefs`, `databases`, `files`, etc.).
const SAFE_SHARE_STAGING_CACHE_PATTERN = /^(?:file:\/\/)?\/data\/(?:data|user\/\d+)\/com\.vitvalef\.taskcalendar\/cache\/[^\/\\]+$/i;

/**
 * Validates that an email is a clean, well-formed string (preventing SQL/NoSQL injection in auth)
 */
export function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return false;
  
  // Strict standard email regex
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(trimmed);
}

/**
 * Checks whether a given string contains suspicious SQL injection vectors
 */
export function containsSqlInjection(str) {
  if (typeof str !== 'string') return false;
  return SQL_INJECTION_PATTERN.test(str);
}

/**
 * Sanitizes an ID (e.g. taskId, boardId) to ensure it is strictly a safe alphanumeric string
 */
export function sanitizeId(id) {
  if (id === null || id === undefined) return '';
  return String(id).replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
}

/**
 * Deeply sanitizes an object or value to strip NoSQL operators (keys starting with $)
 * and remove dangerous injection characters.
 */
export function sanitizeForStorage(data, seen = new WeakSet()) {
  if (data === null || data === undefined) {
    return data;
  }

  // Primitive types
  if (typeof data === 'boolean' || typeof data === 'number') {
    return data;
  }

  if (typeof data === 'string') {
    // Strip null byte injections
    return data.replace(/\0/g, '');
  }

  // Handle arrays
  if (Array.isArray(data)) {
    return data.map(item => sanitizeForStorage(item, seen));
  }

  // Handle objects
  if (typeof data === 'object') {
    if (seen.has(data)) return null;
    seen.add(data);

    const sanitized = {};
    for (const [key, value] of Object.entries(data)) {
      // Reject / strip any key starting with '$' (NoSQL operator injection) or containing '.' (field traversing)
      if (NOSQL_KEY_PATTERN.test(key)) {
        continue;
      }
      sanitized[key] = sanitizeForStorage(value, seen);
    }
    return sanitized;
  }

  return data;
}

/**
 * Prepares and sanitizes user authentication credentials
 */
export function sanitizeAuthCredentials({ email, password, rememberMe }) {
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw new Error('Invalid input: email and password must be strings');
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Invalid email format');
  }

  // Strip null bytes from password
  const cleanPassword = password.replace(/\0/g, '');
  if (cleanPassword.length === 0) {
    throw new Error('Password cannot be empty');
  }

  return {
    email: cleanEmail,
    password: cleanPassword,
    rememberMe: Boolean(rememberMe)
  };
}

/**
 * Zero-dependency RFC-3986 URL parser that works identically in Web browsers,
 * Node.js VM contexts, and React Native Hermes (where global.URL may be partial).
 */
export function parseUrlComponents(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.\-]*:)(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/);
  if (!match) return null;

  const protocol = match[1].toLowerCase();
  const authority = match[2] || '';
  const pathname = match[3] || '';
  const query = match[4] || '';
  const hash = match[5] || '';

  let username = '';
  let password = '';
  let hostPort = authority;
  if (authority.includes('@')) {
    const atIdx = authority.lastIndexOf('@');
    const userInfo = authority.slice(0, atIdx);
    hostPort = authority.slice(atIdx + 1);
    const colonIdx = userInfo.indexOf(':');
    if (colonIdx >= 0) {
      username = userInfo.slice(0, colonIdx);
      password = userInfo.slice(colonIdx + 1);
    } else {
      username = userInfo;
    }
  }

  const hostLower = hostPort.toLowerCase();
  const hostname = hostLower.replace(/:\d+$/, '');
  const origin = hostLower ? `${protocol}//${hostLower}` : null;

  const searchEntries = [];
  if (query) {
    for (const part of query.split('&')) {
      if (!part) continue;
      const eqIdx = part.indexOf('=');
      const rawK = eqIdx >= 0 ? part.slice(0, eqIdx) : part;
      const rawV = eqIdx >= 0 ? part.slice(eqIdx + 1) : '';
      try {
        searchEntries.push([
          decodeURIComponent(rawK.replace(/\+/g, ' ')),
          decodeURIComponent(rawV.replace(/\+/g, ' ')),
        ]);
      } catch (e) {
        searchEntries.push([rawK, rawV]);
      }
    }
  }

  return {
    protocol,
    authority,
    username,
    password,
    host: hostLower,
    hostname,
    origin,
    pathname,
    query,
    hash,
    searchEntries,
    href: trimmed,
  };
}

/**
 * Extracts and normalizes the origin (`scheme://host[:port]`) of a URL string.
 */
export function extractUrlOrigin(rawUrl) {
  const parsed = parseUrlComponents(rawUrl);
  return parsed?.origin || null;
}

/**
 * Checks whether a target URL or origin belongs to the trusted first-party API origin allowlist.
 * Relative paths (starting with `/` and not `//` or `/\`) are treated as same-origin requests.
 */
export function isTrustedApiOrigin(targetUrl, customAllowedOrigins = []) {
  if (typeof targetUrl !== 'string') return false;
  const trimmed = targetUrl.trim();
  if (!trimmed) return false;

  // Reject CRLF or null-byte injection
  if (/[\r\n\0]/.test(trimmed)) return false;

  // Relative path on the configured baseURL (must start with single `/` and not `//` or `/\`)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return true;
  }

  const origin = extractUrlOrigin(trimmed);
  if (!origin) return false;

  const envOrigin =
    typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
      ? extractUrlOrigin(process.env.EXPO_PUBLIC_API_URL)
      : null;

  const allowlist = new Set(
    [...TRUSTED_API_ORIGINS, envOrigin, ...(Array.isArray(customAllowedOrigins) ? customAllowedOrigins : [])]
      .filter(Boolean)
      .map((o) => String(o).toLowerCase().replace(/\/+$/, ''))
  );

  return allowlist.has(origin);
}

/**
 * Validates and formats a SameSite-compliant cookie string to prevent CSRF and cross-site leakage.
 * - Rejects CRLF / semicolon injection in name or value
 * - Enforces `SameSite=Strict` (default) or `SameSite=Lax`
 * - Rejects `SameSite=None` unless `secure: true` is explicitly active
 * - Appends `Secure` automatically on HTTPS / production
 */
export function validateAndFormatSameSiteCookie(name, value, options = {}) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_\-.]+$/.test(name.trim())) {
    throw new Error('Invalid cookie name');
  }
  const strVal = String(value ?? '');
  if (/[\r\n\0;]/.test(strVal)) {
    throw new Error('Invalid cookie value: contains forbidden control or separator characters');
  }

  const rawSameSite = String(options.sameSite || 'Strict').trim();
  const normalizedSameSite =
    rawSameSite.toLowerCase() === 'lax'
      ? 'Lax'
      : rawSameSite.toLowerCase() === 'none'
      ? 'None'
      : 'Strict';

  const isHttps =
    options.secure !== undefined
      ? Boolean(options.secure)
      : typeof window !== 'undefined' && window.location?.protocol
      ? window.location.protocol === 'https:'
      : true;

  if (normalizedSameSite === 'None' && !isHttps) {
    throw new Error('SameSite=None cookies require the Secure attribute over HTTPS');
  }

  const pathAttr =
    typeof options.path === 'string' && /^\/[A-Za-z0-9_\-\/]*$/.test(options.path)
      ? options.path
      : '/';

  const parts = [`${name.trim()}=${encodeURIComponent(strVal)}`, `Path=${pathAttr}`, `SameSite=${normalizedSameSite}`];

  if (typeof options.maxAge === 'number' && Number.isFinite(options.maxAge)) {
    parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  }
  if (isHttps) {
    parts.push('Secure');
  }
  if (options.httpOnly) {
    parts.push('HttpOnly');
  }

  return parts.join('; ');
}

/**
 * Hardens an Axios request configuration for CORS, SameSite credential isolation, and redirect safety:
 * - Only allows `withCredentials: true` when the target URL AND baseURL belong to `TRUSTED_API_ORIGINS`.
 * - Strips `withCredentials`, `Cookie`, and `Authorization` headers if a request points to an untrusted origin.
 * - Attaches `X-Requested-With: XMLHttpRequest` to satisfy backend SameSite/CSRF preflight verification.
 * - Sets `maxRedirects: 0` on state-mutating API calls so a 301/302/307 redirect cannot leak credentials across origins.
 */
export function validateCorsRequestConfig(config = {}, customAllowedOrigins = []) {
  const safeConfig = { ...config, headers: { ...(config.headers || {}) } };
  const baseUrl = safeConfig.baseURL || 'https://task-manager-v2-indol.vercel.app';
  const reqUrl = safeConfig.url || '/';

  // Combine baseURL and relative url to verify final destination origin
  let resolvedUrl = reqUrl;
  if (typeof reqUrl === 'string' && reqUrl.startsWith('/') && !reqUrl.startsWith('//') && !reqUrl.startsWith('/\\')) {
    resolvedUrl = `${String(baseUrl).replace(/\/+$/, '')}${reqUrl}`;
  }

  const isTrusted = isTrustedApiOrigin(resolvedUrl, customAllowedOrigins) && isTrustedApiOrigin(baseUrl, customAllowedOrigins);

  if (!isTrusted) {
    // Strip credentials and sensitive auth headers for any untrusted cross-origin destination
    safeConfig.withCredentials = false;
    delete safeConfig.headers.Authorization;
    delete safeConfig.headers.authorization;
    delete safeConfig.headers.Cookie;
    delete safeConfig.headers.cookie;
  } else {
    safeConfig.headers['X-Requested-With'] = 'XMLHttpRequest';
  }

  // Prevent automatic credential-carrying redirects on API requests
  if (safeConfig.maxRedirects === undefined) {
    safeConfig.maxRedirects = 0;
  }

  return { config: safeConfig, isTrustedOrigin: isTrusted, resolvedUrl };
}

/**
 * Validates a redirect or external navigation URL on both Web and Mobile (from browsers or other apps):
 * - Blocks `javascript:`, `data:`, `vbscript:`, `file:`, `intent:`, `content:`, and CRLF injections
 * - Blocks protocol-relative open redirects (`//evil.com`) and backslash bypasses (`https:\\evil.com`)
 * - Blocks URLs containing embedded user:password@ credentials
 * - When `requireTrustedOrigin` is true (e.g. post-login / internal redirect), enforces `isTrustedApiOrigin`
 *   or relative internal paths (`/board`, `/calendar`).
 */
export function validateSafeRedirectUrl(rawUrl, options = {}) {
  const { requireTrustedOrigin = false, allowAppScheme = false, allowedOrigins = [] } = options;

  if (typeof rawUrl !== 'string') {
    return { isValid: false, safeUrl: null, reason: 'URL must be a string' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { isValid: false, safeUrl: null, reason: 'Empty or excessively long URL' };
  }

  // Reject control characters, null bytes, CRLF, or encoded CRLF (%0d, %0a)
  if (/[\x00-\x1F\x7F]/.test(trimmed) || /%0[da]/i.test(trimmed)) {
    return { isValid: false, safeUrl: null, reason: 'Contains control characters or CRLF injection' };
  }

  // Reject backslash URL confusion (`https:\\evil.com`, `/\evil.com`)
  if (trimmed.includes('\\') || /%5c/i.test(trimmed)) {
    return { isValid: false, safeUrl: null, reason: 'Contains backslash confusion characters' };
  }

  // Reject protocol-relative open redirects (`//evil.com`)
  if (trimmed.startsWith('//')) {
    return { isValid: false, safeUrl: null, reason: 'Protocol-relative open redirect is blocked' };
  }

  // Reject dangerous executable schemes (`javascript:`, `data:`, `vbscript:`, etc.)
  if (DANGEROUS_URI_SCHEMES.test(trimmed)) {
    return { isValid: false, safeUrl: null, reason: 'Executable or dangerous URI scheme is blocked' };
  }

  // Reject Android intent:// URI spoofing and local file:// / content:// access in redirects
  if (ANDROID_INTENT_HIJACK_PATTERN.test(trimmed) || /^(?:file|content):/i.test(trimmed)) {
    return { isValid: false, safeUrl: null, reason: 'Local file or Android Intent URI scheme is blocked in redirects' };
  }

  // Internal relative path (e.g. `/board`, `/calendar`)
  if (trimmed.startsWith('/')) {
    return { isValid: true, safeUrl: trimmed, reason: null };
  }

  const parsed = parseUrlComponents(trimmed);
  if (!parsed) {
    return { isValid: false, safeUrl: null, reason: 'Malformed URL' };
  }

  // Block embedded credentials (`https://admin:secret@host.com`)
  if (parsed.username || parsed.password) {
    return { isValid: false, safeUrl: null, reason: 'Embedded credentials in URL are blocked' };
  }

  const protocol = parsed.protocol;
  if (allowAppScheme && ALLOWED_APP_SCHEMES.includes(protocol)) {
    return { isValid: true, safeUrl: trimmed, reason: null };
  }

  if (protocol !== 'https:' && protocol !== 'http:') {
    return { isValid: false, safeUrl: null, reason: `Unsupported protocol: ${protocol}` };
  }

  if (!parsed.hostname) {
    return { isValid: false, safeUrl: null, reason: 'Missing hostname in URL' };
  }

  // Only allow plain HTTP for localhost/loopback during development
  if (
    protocol === 'http:' &&
    parsed.hostname !== 'localhost' &&
    parsed.hostname !== '127.0.0.1'
  ) {
    return { isValid: false, safeUrl: null, reason: 'Insecure HTTP redirect to non-local host is blocked' };
  }

  if (requireTrustedOrigin && !isTrustedApiOrigin(trimmed, allowedOrigins)) {
    return { isValid: false, safeUrl: null, reason: 'Redirect target is outside trusted origins' };
  }

  return { isValid: true, safeUrl: parsed.href, reason: null };
}

/**
 * Validates incoming mobile deep links and inter-app intents from mobile browsers or other apps.
 * Ensures that external apps cannot:
 * 1. Inject Android `intent://...#Intent;component=...` parameters
 * 2. Navigate to unauthorized screens or inject NoSQL/SQL operators via query parameters
 * 3. Trigger open redirects when the app finishes processing the deep link
 */
export function validateIncomingDeepLinkOrIntent(rawDeepLink) {
  if (typeof rawDeepLink !== 'string') {
    return { isValid: false, route: null, params: {}, reason: 'Deep link must be a string' };
  }
  const trimmed = rawDeepLink.trim();
  if (!trimmed || trimmed.length > 2048 || /[\x00-\x1F\x7F]/.test(trimmed)) {
    return { isValid: false, route: null, params: {}, reason: 'Invalid or control-character deep link' };
  }

  if (ANDROID_INTENT_HIJACK_PATTERN.test(trimmed) || DANGEROUS_URI_SCHEMES.test(trimmed)) {
    return { isValid: false, route: null, params: {}, reason: 'Blocked Android Intent URI or dangerous scheme' };
  }

  const parsed = parseUrlComponents(trimmed);
  if (!parsed) {
    return { isValid: false, route: null, params: {}, reason: 'Malformed deep link URL' };
  }

  const protocol = parsed.protocol;
  const isAppScheme = ALLOWED_APP_SCHEMES.includes(protocol);
  const isTrustedWebLink = (protocol === 'https:' || protocol === 'http:') && isTrustedApiOrigin(trimmed);

  if (!isAppScheme && !isTrustedWebLink) {
    return { isValid: false, route: null, params: {}, reason: 'Untrusted deep link scheme or origin' };
  }

  const rawRoute = (parsed.hostname || parsed.pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
  const allowedRoutes = new Set(['', 'board', 'calendar', 'dashboard', 'pomodoro', 'settings', 'task']);
  const route = allowedRoutes.has(rawRoute) ? (rawRoute || 'board') : null;
  if (!route) {
    return { isValid: false, route: null, params: {}, reason: `Disallowed deep link route: ${rawRoute}` };
  }

  const safeParams = {};
  for (const [k, v] of parsed.searchEntries) {
    if (NOSQL_KEY_PATTERN.test(k)) continue;
    if (k === 'taskId' || k === 'editTaskId' || k === 'focusTaskId' || k === 'boardId' || k === 'sectionId') {
      safeParams[k] = sanitizeId(v);
    } else if (k === 'selectedDate' || k === 'dateKey') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
        safeParams[k] = v;
      }
    } else if (k === 'redirect' || k === 'returnUrl' || k === 'next') {
      // Strictly block untrusted external redirect params inside mobile deep links
      const redirCheck = validateSafeRedirectUrl(v, { requireTrustedOrigin: true });
      if (redirCheck.isValid) {
        safeParams[k] = redirCheck.safeUrl;
      }
    }
  }

  return { isValid: true, route, params: safeParams, reason: null };
}

/**
 * Sanitizes incoming OS share-sheet payloads (`expo-share-intent`) from mobile browsers and third-party apps.
 * Protects against:
 * - Inter-app file exfiltration (`file:///data/data/com.vitvalef.taskcalendar/...` or `../` traversal)
 * - Malicious `javascript:` / `intent:` / `data:text/html` URIs disguised as shared text or attachments
 * - Oversized payloads that could trigger denial-of-service / OOM
 */
export function sanitizeIncomingShareIntent(shareIntent) {
  if (!shareIntent || typeof shareIntent !== 'object') {
    return { isValid: false, cleanText: '', cleanUrl: '', metaTitle: '', safeFiles: [], blockedUris: [] };
  }

  const blockedUris = [];
  const safeFiles = [];

  const rawFiles = Array.isArray(shareIntent.files)
    ? shareIntent.files
    : Array.isArray(shareIntent.value)
    ? shareIntent.value
    : typeof shareIntent.value === 'object' && shareIntent.value
    ? [shareIntent.value]
    : [];

  for (const file of rawFiles) {
    if (!file || typeof file !== 'object') continue;
    const rawUri = String(file.path || file.filePath || file.uri || file.contentUri || '').trim();
    if (!rawUri) continue;

    let decodedUri = rawUri;
    try {
      decodedUri = decodeURIComponent(rawUri);
    } catch (e) {}

    const hasTraversal = /(?:^|[\/\\])\.\.(?:[\/\\]|$)/.test(rawUri) || /(?:^|[\/\\])\.\.(?:[\/\\]|$)/.test(decodedUri);
    const isShareStagingCacheFile =
      !hasTraversal &&
      SAFE_SHARE_STAGING_CACHE_PATTERN.test(rawUri) &&
      SAFE_SHARE_STAGING_CACHE_PATTERN.test(decodedUri);

    // Block path traversal (`../`), private sandbox directories (`/data/data/com.vitvalef.taskcalendar/shared_prefs`, etc.),
    // Android Intent URIs, or executable javascript:/data:text/html URIs — while allowing expo-share-intent's own flat cache staging file.
    if (
      hasTraversal ||
      (!isShareStagingCacheFile && (PRIVATE_SANDBOX_PATH_PATTERN.test(rawUri) || PRIVATE_SANDBOX_PATH_PATTERN.test(decodedUri))) ||
      ANDROID_INTENT_HIJACK_PATTERN.test(rawUri) ||
      DANGEROUS_URI_SCHEMES.test(rawUri)
    ) {
      blockedUris.push(rawUri);
      continue;
    }

    // Normalize bare POSIX absolute paths (returned by expo-share-intent Android File.path) to file:// URIs
    const normalizedUri = rawUri.startsWith('/') ? `file://${rawUri}` : rawUri;
    const fallbackName = rawUri.split(/[\/\\]/).pop() || '';
    const safeFileName = String(file.fileName || fallbackName)
      .replace(/[\/\\:*?"<>|\x00-\x1f]/g, '_')
      .slice(0, 120);

    safeFiles.push({
      ...file,
      uri: normalizedUri,
      fileName: safeFileName,
    });
  }

  // Extract shared link (expo-share-intent webUrl / iOS weburls[])
  const rawUrl =
    typeof shareIntent.webUrl === 'string' && shareIntent.webUrl.trim()
      ? shareIntent.webUrl.trim()
      : Array.isArray(shareIntent.weburls) && typeof shareIntent.weburls[0]?.url === 'string'
      ? shareIntent.weburls[0].url.trim()
      : '';

  let cleanUrl = '';
  if (rawUrl) {
    const isBlockedUrl =
      ANDROID_INTENT_HIJACK_PATTERN.test(rawUrl) ||
      DANGEROUS_URI_SCHEMES.test(rawUrl) ||
      PRIVATE_SANDBOX_PATH_PATTERN.test(rawUrl);
    if (isBlockedUrl) {
      blockedUris.push(rawUrl);
    } else if (/^https?:\/\//i.test(rawUrl)) {
      cleanUrl = rawUrl.replace(/\0/g, '').slice(0, 4096);
    }
  }

  const rawMetaTitle =
    typeof shareIntent.meta?.title === 'string'
      ? shareIntent.meta.title
      : typeof shareIntent.title === 'string'
      ? shareIntent.title
      : '';
  const metaTitle = rawMetaTitle
    .replace(/\0/g, '')
    .trim()
    .slice(0, 500)
    .replace(/\b(?:javascript|vbscript|intent):[^\s)\]]+/gi, '[blocked-unsafe-uri]');

  const rawText =
    typeof shareIntent.text === 'string'
      ? shareIntent.text
      : typeof shareIntent.value === 'string'
      ? shareIntent.value
      : typeof shareIntent.description === 'string'
      ? shareIntent.description
      : '';

  // Strip null bytes, cap size at 50KB, and neutralize inline javascript:/intent: links
  let cleanText = rawText
    .replace(/\0/g, '')
    .slice(0, 50000)
    .replace(/\b(?:javascript|vbscript|intent):[^\s)\]]+/gi, '[blocked-unsafe-uri]');

  return {
    isValid: Boolean(cleanText.trim().length > 0 || cleanUrl.length > 0 || safeFiles.length > 0),
    cleanText,
    cleanUrl,
    metaTitle,
    safeFiles,
    blockedUris,
  };
}

/**
 * Checks and enforces anti-clickjacking / iframe embedding protection on Web.
 * Returns `{ framed: boolean, allowed: boolean }`.
 */
export function enforceAntiFramingGuard(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return { framed: false, allowed: true };
  try {
    const isFramed = win.self !== win.top;
    if (!isFramed) {
      return { framed: false, allowed: true };
    }
    // Check if parent frame shares exact same origin; cross-origin access throws SecurityError
    const topOrigin = win.top?.location?.origin;
    const selfOrigin = win.self?.location?.origin;
    if (topOrigin && selfOrigin && topOrigin === selfOrigin) {
      return { framed: true, allowed: true };
    }
  } catch (e) {
    // Cross-origin iframe detected!
  }

  // Attempt frame-busting and hide sensitive UI inside untrusted iframe
  try {
    if (win.top && win.self?.location?.href) {
      win.top.location = win.self.location.href;
    }
  } catch (e) {}

  try {
    if (win.document?.documentElement) {
      win.document.documentElement.style.display = 'none';
    }
  } catch (e) {}

  return { framed: true, allowed: false };
}


