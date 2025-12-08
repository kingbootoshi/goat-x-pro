/**
 * XProClient - Main client for X Pro API
 */

import type {
  XProClientConfig,
  Cookie,
  AuthCredentials,
  Profile,
  Tweet,
  TimelineResponse,
  SearchOptions,
  ListTimelineOptions,
  RateLimitInfo,
} from './types';
import { BASE_HEADERS, GRAPHQL_FEATURES, ENDPOINTS } from './constants';
import { loadCookiesFromFile, extractAuthCredentials, extractCsrfFromSetCookie } from './auth/cookies';
import { parseTimeline, extractInstructions } from './parsers/timeline';
import { parseUser } from './parsers/user';
import { createLogger } from './logger';

const log = createLogger('XProClient');

/**
 * Parse proxy string in format: host:port:username:password
 * Returns URL format: http://username:password@host:port
 */
function parseProxyString(proxy: string): string {
  // If already in URL format, return as-is
  if (proxy.startsWith('http://') || proxy.startsWith('https://')) {
    return proxy;
  }

  const parts = proxy.split(':');

  // Format: host:port
  if (parts.length === 2) {
    return `http://${parts[0]}:${parts[1]}`;
  }

  // Format: host:port:username:password
  if (parts.length === 4) {
    const [host, port, username, password] = parts;
    return `http://${username}:${password}@${host}:${port}`;
  }

  // Format: host:port:username:password (with password containing colons)
  if (parts.length > 4) {
    const host = parts[0];
    const port = parts[1];
    const username = parts[2];
    const password = parts.slice(3).join(':');
    return `http://${username}:${password}@${host}:${port}`;
  }

  throw new Error(`Invalid proxy format: ${proxy}. Expected host:port or host:port:username:password`);
}

export class XProClient {
  private cookies: Cookie[] = [];
  private auth: AuthCredentials | null = null;
  private proxyUrl?: string;
  private debug: boolean;
  private rateLimits: Map<string, RateLimitInfo> = new Map();

  public user: Profile | null = null;

  constructor(config: XProClientConfig = {}) {
    if (config.proxy) {
      this.proxyUrl = parseProxyString(config.proxy);
      log.debug('Proxy configured', { proxy: this.proxyUrl.replace(/:[^:@]+@/, ':***@') });
    }
    this.debug = config.debug ?? false;

    if (config.cookies) {
      this.cookies = config.cookies;
    }

    // Store cookies path for lazy loading
    if (config.cookiesPath) {
      this._cookiesPath = config.cookiesPath;
    }
  }

  private _cookiesPath?: string;

  /**
   * Initialize authentication and verify session
   */
  async login(): Promise<Profile> {
    // Load cookies if path was provided
    if (this._cookiesPath && this.cookies.length === 0) {
      log.debug('Loading cookies from file', { path: this._cookiesPath });
      this.cookies = await loadCookiesFromFile(this._cookiesPath);
    }

    if (this.cookies.length === 0) {
      throw new Error('No cookies provided. Pass cookiesPath or cookies in config.');
    }

    // Extract auth credentials
    this.auth = extractAuthCredentials(this.cookies);
    log.debug('Extracted auth credentials');

    // Fetch X Pro home to validate session and get fresh CSRF token
    const response = await this.rawFetch(ENDPOINTS.PRO_HOME, {
      method: 'GET',
      headers: {
        accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9',
        cookie: this.auth.cookieString,
        'user-agent': BASE_HEADERS['user-agent'],
      },
    });

    if (!response.ok) {
      throw new Error(`Login failed: ${response.status} ${response.statusText}`);
    }

    // Extract fresh CSRF token from Set-Cookie header
    const setCookie = response.headers.get('set-cookie');
    const freshCsrf = extractCsrfFromSetCookie(setCookie);
    if (freshCsrf) {
      this.auth.csrfToken = freshCsrf;
      // Update cookie string with fresh CSRF
      this.auth.cookieString = `auth_token=${this.auth.authToken}; ct0=${freshCsrf}`;
      log.debug('Updated CSRF token from response');
    }

    // Parse initial state to get user info
    const html = await response.text();
    const user = this.parseInitialState(html);

    if (user) {
      this.user = user;
      log.info('Logged in successfully', { username: user.username });
    } else {
      log.warn('Logged in but could not parse user info');
    }

    return user ?? ({} as Profile);
  }

  /**
   * Parse __INITIAL_STATE__ from HTML to extract user data
   */
  private parseInitialState(html: string): Profile | null {
    // Try to find the __INITIAL_STATE__ variable
    const startMarker = 'window.__INITIAL_STATE__=';
    const altStartMarker = 'window.__INITIAL_STATE__ = ';

    let startIdx = html.indexOf(startMarker);
    let offset = startMarker.length;

    if (startIdx === -1) {
      startIdx = html.indexOf(altStartMarker);
      offset = altStartMarker.length;
    }

    if (startIdx === -1) {
      log.debug('No __INITIAL_STATE__ found in HTML');
      return null;
    }

    // Find the JSON object by counting braces
    const jsonStart = startIdx + offset;
    let braceCount = 0;
    let jsonEnd = jsonStart;
    let inString = false;
    let escape = false;

    for (let i = jsonStart; i < html.length; i++) {
      const char = html[i];

      if (escape) {
        escape = false;
        continue;
      }

      if (char === '\\') {
        escape = true;
        continue;
      }

      if (char === '"') {
        inString = !inString;
        continue;
      }

      if (inString) continue;

      if (char === '{') {
        braceCount++;
      } else if (char === '}') {
        braceCount--;
        if (braceCount === 0) {
          jsonEnd = i + 1;
          break;
        }
      }
    }

    if (braceCount !== 0) {
      log.debug('Failed to find complete JSON in __INITIAL_STATE__');
      return null;
    }

    const jsonStr = html.slice(jsonStart, jsonEnd);

    try {
      const state = JSON.parse(jsonStr);
      const usersEntities = state?.entities?.users?.entities;

      if (!usersEntities) {
        log.debug('No users entities in initial state', {
          hasEntities: !!state?.entities,
          hasUsers: !!state?.entities?.users
        });
        return null;
      }

      const firstUser = Object.values(usersEntities)[0] as Record<string, unknown>;
      if (!firstUser) {
        log.debug('No user found in entities');
        return null;
      }

      // The initial state user has a different structure - extract directly
      // Structure: { id_str, screen_name, name, ... } at top level
      const profile: Profile = {
        id: String(firstUser.id_str ?? firstUser.id ?? ''),
        username: String(firstUser.screen_name ?? ''),
        name: String(firstUser.name ?? ''),
        description: firstUser.description as string | undefined,
        location: firstUser.location as string | undefined,
        url: firstUser.url as string | undefined,
        avatarUrl:
          String(firstUser.profile_image_url_https ?? '') ||
          'https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png',
        avatarShape: 'Circle',
        bannerUrl: firstUser.profile_banner_url as string | undefined,
        createdAt: firstUser.created_at as string | undefined,
        isProtected: Boolean(firstUser.protected),
        isVerified: Boolean(firstUser.verified),
        isBlueVerified: Boolean(firstUser.is_blue_verified || firstUser.ext_is_blue_verified),
        followersCount: Number(firstUser.followers_count ?? 0),
        followingCount: Number(firstUser.friends_count ?? 0),
        tweetsCount: Number(firstUser.statuses_count ?? 0),
        likesCount: Number(firstUser.favourites_count ?? 0),
        listedCount: Number(firstUser.listed_count ?? 0),
        mediaCount: Number(firstUser.media_count ?? 0),
        following: firstUser.following as boolean | undefined,
        followedBy: firstUser.followed_by as boolean | undefined,
        blocking: firstUser.blocking as boolean | undefined,
        muting: firstUser.muting as boolean | undefined,
        canDm: firstUser.can_dm as boolean | undefined,
        pinnedTweetIds: (firstUser.pinned_tweet_ids_str as string[]) ?? [],
      };

      log.debug('Parsed user from initial state', { username: profile.username, id: profile.id });
      return profile;
    } catch (err) {
      log.debug('Failed to parse initial state JSON', { error: (err as Error).message });
      return null;
    }
  }

  /**
   * Check if client is authenticated
   */
  isLoggedIn(): boolean {
    return this.auth !== null && this.user !== null;
  }

  /**
   * Search for tweets
   */
  async search(query: string, options: SearchOptions = {}): Promise<Tweet[]> {
    const { count = 20, product = 'Latest' } = options;
    const allTweets: Tweet[] = [];
    let cursor = options.cursor;

    log.debug('Starting search', { query, count, product });

    while (allTweets.length < count) {
      const remaining = count - allTweets.length;
      const batchSize = Math.min(remaining, 20);

      const variables: Record<string, unknown> = {
        rawQuery: query,
        count: batchSize,
        querySource: 'advanced_search_page',
        product,
        includePromotedContent: false,
      };

      if (cursor) {
        variables.cursor = cursor;
      }

      const data = await this.graphqlRequest(ENDPOINTS.SEARCH_TIMELINE, variables);
      const instructions = extractInstructions(data);
      const result = parseTimeline(instructions);

      if (result.tweets.length === 0) {
        log.debug('No more tweets found, stopping pagination');
        break;
      }

      allTweets.push(...result.tweets);
      log.debug('Fetched batch', { batchSize: result.tweets.length, total: allTweets.length });

      if (!result.nextCursor) {
        log.debug('No next cursor, stopping pagination');
        break;
      }

      cursor = result.nextCursor;
    }

    // Trim to exact count
    const tweets = allTweets.slice(0, count);
    log.info('Search completed', { query, found: tweets.length });

    return tweets;
  }

  /**
   * Get tweets from a list
   */
  async getListTimeline(listId: string, options: ListTimelineOptions = {}): Promise<Tweet[]> {
    const { count = 20, includePromotedContent = false } = options;
    const allTweets: Tweet[] = [];
    let cursor = options.cursor;

    log.debug('Starting list timeline fetch', { listId, count });

    while (allTweets.length < count) {
      const remaining = count - allTweets.length;
      const batchSize = Math.min(remaining, 20);

      const variables: Record<string, unknown> = {
        listId,
        count: batchSize,
        includePromotedContent,
      };

      if (cursor) {
        variables.cursor = cursor;
      }

      const data = await this.graphqlRequest(ENDPOINTS.LIST_TIMELINE, variables);
      const instructions = extractInstructions(data);
      const result = parseTimeline(instructions);

      if (result.tweets.length === 0) {
        log.debug('No more tweets found, stopping pagination');
        break;
      }

      allTweets.push(...result.tweets);
      log.debug('Fetched batch', { batchSize: result.tweets.length, total: allTweets.length });

      if (!result.nextCursor) {
        log.debug('No next cursor, stopping pagination');
        break;
      }

      cursor = result.nextCursor;
    }

    // Trim to exact count
    const tweets = allTweets.slice(0, count);
    log.info('List timeline fetch completed', { listId, found: tweets.length });

    return tweets;
  }

  /**
   * Get a single page of search results (for manual pagination)
   */
  async searchPage(query: string, options: SearchOptions = {}): Promise<TimelineResponse> {
    const { count = 20, product = 'Latest', cursor } = options;

    const variables: Record<string, unknown> = {
      rawQuery: query,
      count,
      querySource: 'advanced_search_page',
      product,
      includePromotedContent: false,
    };

    if (cursor) {
      variables.cursor = cursor;
    }

    const data = await this.graphqlRequest(ENDPOINTS.SEARCH_TIMELINE, variables);
    const instructions = extractInstructions(data);
    return parseTimeline(instructions);
  }

  /**
   * Get a single page of list timeline (for manual pagination)
   */
  async getListTimelinePage(
    listId: string,
    options: ListTimelineOptions = {}
  ): Promise<TimelineResponse> {
    const { count = 20, includePromotedContent = false, cursor } = options;

    const variables: Record<string, unknown> = {
      listId,
      count,
      includePromotedContent,
    };

    if (cursor) {
      variables.cursor = cursor;
    }

    const data = await this.graphqlRequest(ENDPOINTS.LIST_TIMELINE, variables);
    const instructions = extractInstructions(data);
    return parseTimeline(instructions);
  }

  /**
   * Make a GraphQL request
   */
  private async graphqlRequest(
    endpoint: string,
    variables: Record<string, unknown>
  ): Promise<unknown> {
    if (!this.auth) {
      throw new Error('Not authenticated. Call login() first.');
    }

    // Build URL with encoded parameters
    const params = new URLSearchParams({
      variables: JSON.stringify(variables),
      features: JSON.stringify(GRAPHQL_FEATURES),
    });

    const url = `${endpoint}?${params.toString()}`;

    const response = await this.rawFetch(url, {
      method: 'GET',
      headers: {
        ...BASE_HEADERS,
        'x-csrf-token': this.auth.csrfToken,
        cookie: this.auth.cookieString,
        'x-client-transaction-id': this.generateTransactionId(),
      },
    });

    // Track rate limits
    this.updateRateLimits(endpoint, response.headers);

    if (!response.ok) {
      const text = await response.text();
      log.error('GraphQL request failed', {
        status: response.status,
        endpoint,
        response: text.slice(0, 500),
      });
      throw new Error(`Request failed: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    // Check for GraphQL errors - only throw on fatal ones
    if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
      const fatalError = data.errors.find((e: { kind?: string }) => e.kind !== 'NonFatal');
      if (fatalError) {
        log.error('GraphQL error', { error: fatalError });
        throw new Error(fatalError.message ?? 'GraphQL request failed');
      }
      // Log non-fatal errors at debug level but continue - X couldn't fetch optional data
      log.debug('GraphQL non-fatal errors ignored', {
        count: data.errors.length,
        errors: data.errors.map((e: { message?: string; path?: string[]; kind?: string }) => ({
          message: e.message,
          path: e.path?.join('.'),
          kind: e.kind,
        })),
      });
    }

    return data;
  }

  /**
   * Raw fetch with optional proxy support
   */
  private async rawFetch(url: string, init: RequestInit): Promise<Response> {
    if (this.debug) {
      log.debug('Fetching', { url, method: init.method, proxy: !!this.proxyUrl });
    }

    // Bun supports proxy via the proxy option
    if (this.proxyUrl) {
      return fetch(url, {
        ...init,
        proxy: this.proxyUrl,
      } as RequestInit & { proxy: string });
    }

    return fetch(url, init);
  }

  /**
   * Generate random transaction ID
   */
  private generateTransactionId(): string {
    return Math.random().toString().replace('0.', '');
  }

  /**
   * Update rate limit tracking from response headers
   */
  private updateRateLimits(endpoint: string, headers: Headers): void {
    const limit = headers.get('x-rate-limit-limit');
    const remaining = headers.get('x-rate-limit-remaining');
    const reset = headers.get('x-rate-limit-reset');

    if (limit && remaining && reset) {
      this.rateLimits.set(endpoint, {
        limit: parseInt(limit, 10),
        remaining: parseInt(remaining, 10),
        reset: parseInt(reset, 10),
      });

      if (parseInt(remaining, 10) < 5) {
        log.warn('Rate limit low', {
          endpoint,
          remaining,
          resetAt: new Date(parseInt(reset, 10) * 1000).toISOString(),
        });
      }
    }
  }

  /**
   * Get current rate limit info for an endpoint
   */
  getRateLimit(endpoint: string): RateLimitInfo | undefined {
    return this.rateLimits.get(endpoint);
  }
}
