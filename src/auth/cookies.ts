/**
 * Cookie loading and parsing utilities
 */

import type { Cookie, AuthCredentials } from '../types';

/**
 * Load cookies from a JSON file (EditThisCookie format or simple array)
 */
export async function loadCookiesFromFile(path: string): Promise<Cookie[]> {
  const file = Bun.file(path);
  const exists = await file.exists();

  if (!exists) {
    throw new Error(`Cookie file not found: ${path}`);
  }

  const content = await file.text();
  const parsed = JSON.parse(content);

  // Handle both array format and object format
  if (Array.isArray(parsed)) {
    return parsed.map(normalizeCookie);
  }

  // Handle object format { cookies: [...] }
  if (parsed.cookies && Array.isArray(parsed.cookies)) {
    return parsed.cookies.map(normalizeCookie);
  }

  throw new Error('Invalid cookie file format. Expected array or { cookies: [...] }');
}

/**
 * Normalize cookie object from various formats
 */
function normalizeCookie(cookie: Record<string, unknown>): Cookie {
  return {
    name: String(cookie.name ?? cookie.key ?? ''),
    value: String(cookie.value ?? ''),
    domain: String(cookie.domain ?? '.x.com'),
    path: String(cookie.path ?? '/'),
    expires: typeof cookie.expires === 'number' ? cookie.expires : undefined,
    httpOnly: Boolean(cookie.httpOnly ?? cookie.http_only ?? false),
    secure: Boolean(cookie.secure ?? true),
    sameSite: String(cookie.sameSite ?? cookie.same_site ?? 'None'),
  };
}

/**
 * Convert cookies array to header string format
 */
export function cookiesToString(cookies: Cookie[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

/**
 * Extract auth credentials from cookies
 */
export function extractAuthCredentials(cookies: Cookie[]): AuthCredentials {
  const authTokenCookie = cookies.find((c) => c.name === 'auth_token');
  const csrfTokenCookie = cookies.find((c) => c.name === 'ct0');

  if (!authTokenCookie) {
    throw new Error('auth_token cookie not found');
  }

  if (!csrfTokenCookie) {
    throw new Error('ct0 (CSRF token) cookie not found');
  }

  return {
    authToken: authTokenCookie.value,
    csrfToken: csrfTokenCookie.value,
    cookieString: cookiesToString(cookies),
  };
}

/**
 * Parse Set-Cookie header to extract ct0 token
 */
export function extractCsrfFromSetCookie(setCookieHeader: string | null): string | null {
  if (!setCookieHeader) {
    return null;
  }

  // Handle multiple Set-Cookie values (comma-separated or array)
  const cookies = setCookieHeader.split(', ct0=');
  if (cookies.length > 1) {
    const ct0Value = cookies[1].split(';')[0];
    return ct0Value || null;
  }

  // Try direct match
  const match = setCookieHeader.match(/ct0=([^;]+)/);
  return match ? match[1] : null;
}

/**
 * Create a minimal cookie set for authentication
 */
export function createAuthCookies(authToken: string, csrfToken: string): Cookie[] {
  return [
    {
      name: 'auth_token',
      value: authToken,
      domain: '.x.com',
      path: '/',
      secure: true,
      httpOnly: true,
    },
    {
      name: 'ct0',
      value: csrfToken,
      domain: '.x.com',
      path: '/',
      secure: true,
      httpOnly: false,
    },
  ];
}
