import { ClientTransaction, handleXMigration } from 'x-client-transaction-id';
/**
 * XProClient - Main client for X Pro API
 */

import type {
  XProClientConfig,
  Cookie,
  AuthCredentials,
  Profile,
  Tweet,
  CreateTweetOptions,
  TimelineResponse,
  SearchOptions,
  ListTimelineOptions,
  TimelineOptions,
  UserTweetsOptions,
  UserTweetsAndRepliesOptions,
  TweetDetailResponse,
  TweetBatchResult,
  Notification,
  NotificationOptions,
  RateLimitInfo,
  RawLegacyUser,
  RawUserResult,
  RawTweetResult,
} from './types';
import {
  BASE_HEADERS,
  GRAPHQL_FEATURES,
  ENDPOINTS,
  TIMELINE_FEATURES,
  TWEETS_BY_IDS_FEATURES,
  TWEETS_BY_IDS_FIELD_TOGGLES,
} from './constants';
import { loadCookiesFromFile, extractAuthCredentials, extractCsrfFromSetCookie } from './auth/cookies';
import { parseTimeline, extractInstructions } from './parsers/timeline';
import { parseNotifications } from './parsers/notification';
import { parseUser } from './parsers/user';
import { parseTweet } from './parsers/tweet';
import {
  parseTweetBatchResponse,
  validateTweetBatchIds,
} from './parsers/tweet-batch';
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

type LegacyUserResponse = RawLegacyUser & {
  id?: string | number;
  profile_image_shape?: string;
  is_blue_verified?: boolean;
  ext_is_blue_verified?: boolean;
};

interface GraphqlRequestOptions {
  features?: Readonly<Record<string, boolean>>;
  fieldToggles?: Readonly<Record<string, boolean>>;
  origin?: string;
  referer?: string;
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
  private txGenerator: ClientTransaction | null = null;
  private txGeneratorCreatedAt = 0;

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

      const data = await this.graphqlRequest(ENDPOINTS.SEARCH_TIMELINE, variables, {
      features: TIMELINE_FEATURES,
    });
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

    const data = await this.graphqlRequest(ENDPOINTS.SEARCH_TIMELINE, variables, {
      features: TIMELINE_FEATURES,
    });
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
   * Get user profile by username
   */
  async getUserByUsername(username: string): Promise<Profile> {
    const variables: Record<string, unknown> = {
      screen_name: username,
      withSafetyModeUserFields: true,
      withHighlightedLabel: true,
    };

    const data = await this.graphqlRequest(ENDPOINTS.USER_BY_SCREEN_NAME, variables);

    const result =
      (data as { data?: { user?: { result?: RawUserResult } } })?.data?.user?.result ??
      (data as { data?: { user_result?: { result?: RawUserResult } } })?.data?.user_result?.result;

    const profile = parseUser(result);
    if (!profile) {
      throw new Error(`Failed to parse user profile for @${username}`);
    }

    return profile;
  }

  /**
   * Get tweets from a user
   */
  async getUserTweets(userId: string, options: UserTweetsOptions = {}): Promise<Tweet[]> {
    const { count = 20, includeReplies = false } = options;
    const allTweets: Tweet[] = [];
    let cursor = options.cursor;

    log.debug('Starting user tweets fetch', { userId, count, includeReplies });

    while (allTweets.length < count) {
      const remaining = count - allTweets.length;
      const batchSize = Math.min(remaining, 20);

      const variables: Record<string, unknown> = {
        userId,
        count: batchSize,
        includePromotedContent: false,
        withQuickPromoteEligibilityTweetFields: true,
        withSuperFollowsUserFields: true,
        withDownvotePerspective: false,
        withReactionsMetadata: false,
        withReactionsPerspective: false,
        withSuperFollowsTweetFields: true,
        withVoice: true,
        withV2Timeline: true,
        withCommunity: true,
      };

      if (cursor) {
        variables.cursor = cursor;
      }

      const data = await this.graphqlRequest(ENDPOINTS.USER_TWEETS, variables);
      const instructions = extractInstructions(data);
      const result = parseTimeline(instructions);

      let batchTweets = result.tweets;
      if (!includeReplies) {
        batchTweets = batchTweets.filter((tweet) => !tweet.isReply);
      }

      if (batchTweets.length > 0) {
        allTweets.push(...batchTweets);
        log.debug('Fetched batch', { batchSize: batchTweets.length, total: allTweets.length });
      }

      if (!result.nextCursor) {
        log.debug('No next cursor, stopping pagination');
        break;
      }

      cursor = result.nextCursor;
    }

    const tweets = allTweets.slice(0, count);
    log.info('User tweets fetch completed', { userId, found: tweets.length });

    return tweets;
  }

  /**
   * Get a user's posts AND replies (the profile "Replies" tab, UserTweetsAndReplies).
   * Unlike getUserTweets, replies are always included; each reply carries
   * inReplyToStatusId / inReplyToUsername / conversationId.
   */
  async getUserTweetsAndReplies(
    userId: string,
    options: UserTweetsAndRepliesOptions = {}
  ): Promise<TimelineResponse> {
    const { count = 20 } = options;
    const allTweets: Tweet[] = [];
    const seen = new Set<string>();
    let cursor = options.cursor;
    let nextCursor: string | undefined;

    log.debug('Starting user tweets and replies fetch', { userId, count });

    while (allTweets.length < count) {
      const remaining = count - allTweets.length;
      const page = await this.getUserTweetsAndRepliesPage(userId, {
        count: Math.min(remaining, 20),
        cursor,
      });

      // Reply threads include the parent posts by other users; keep the user's own posts.
      const batchTweets = page.tweets.filter(
        (tweet) => tweet.userId === userId && !seen.has(tweet.id)
      );
      for (const tweet of batchTweets) {
        seen.add(tweet.id);
      }
      allTweets.push(...batchTweets);
      log.debug('Fetched batch', { batchSize: batchTweets.length, total: allTweets.length });

      if (!page.nextCursor || page.nextCursor === cursor || page.tweets.length === 0) {
        nextCursor = undefined;
        log.debug('No next cursor, stopping pagination');
        break;
      }

      nextCursor = page.nextCursor;
      cursor = page.nextCursor;
    }

    const tweets = allTweets.slice(0, count);
    log.info('User tweets and replies fetch completed', { userId, found: tweets.length });

    return { tweets, nextCursor };
  }

  /**
   * Get a single raw page of UserTweetsAndReplies (for manual pagination).
   * Includes the parent posts shown above each reply.
   */
  async getUserTweetsAndRepliesPage(
    userId: string,
    options: UserTweetsAndRepliesOptions = {}
  ): Promise<TimelineResponse> {
    const { count = 20, cursor } = options;

    const variables: Record<string, unknown> = {
      userId,
      count,
      includePromotedContent: false,
      withCommunity: true,
      withVoice: true,
    };

    if (cursor) {
      variables.cursor = cursor;
    }

    const data = await this.graphqlRequest(ENDPOINTS.USER_TWEETS_AND_REPLIES, variables, {
      features: TIMELINE_FEATURES,
      fieldToggles: { withArticlePlainText: false },
    });
    const instructions = extractInstructions(data);
    return parseTimeline(instructions);
  }

  /**
   * Get tweet detail with replies
   */
  async getTweetDetail(tweetId: string): Promise<TweetDetailResponse> {
    const variables: Record<string, unknown> = {
      focalTweetId: tweetId,
      includePromotedContent: false,
      withCommunity: true,
      includeHasBirdwatchNotes: false,
      withBirdwatchNotes: false,
      withVoice: true,
      withV2Timeline: true,
    };

    const data = await this.graphqlRequest(ENDPOINTS.TWEET_DETAIL, variables);
    const instructions = extractInstructions(data);
    const result = parseTimeline(instructions);

    const rootTweet = result.tweets.find((tweet) => tweet.id === tweetId) ?? result.tweets[0];
    if (!rootTweet) {
      throw new Error(`Tweet ${tweetId} not found in response`);
    }

    const replies = result.tweets.filter(
      (tweet) =>
        tweet.id !== rootTweet.id &&
        (tweet.conversationId === rootTweet.conversationId || tweet.isReply)
    );

    return {
      tweet: rootTweet,
      replies,
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Get up to 40 tweets in one read-only request.
   *
   * Results are reconciled by tweet ID and returned in requested order.
   * Unknown or unattributable upstream entries remain unresolved.
   */
  async getTweetsByIds(tweetIds: readonly string[]): Promise<TweetBatchResult> {
    const validatedIds = validateTweetBatchIds(tweetIds);
    const data = await this.graphqlRequest(
      ENDPOINTS.TWEETS_BY_IDS,
      {
        tweetIds: validatedIds,
        includePromotedContent: false,
        withBirdwatchNotes: true,
        withVoice: true,
        withCommunity: true,
      },
      {
        features: TWEETS_BY_IDS_FEATURES,
        fieldToggles: TWEETS_BY_IDS_FIELD_TOGGLES,
        origin: 'https://x.com',
        referer: 'https://x.com/',
      }
    );

    return parseTweetBatchResponse(data, validatedIds);
  }

  /**
   * Get home timeline (ranked)
   */
  async getHomeTimeline(options: TimelineOptions = {}): Promise<Tweet[]> {
    const { count = 20 } = options;
    const allTweets: Tweet[] = [];
    let cursor = options.cursor;

    log.debug('Starting home timeline fetch', { count });

    while (allTweets.length < count) {
      const remaining = count - allTweets.length;
      const batchSize = Math.min(remaining, 20);

      const variables: Record<string, unknown> = {
        count: batchSize,
        includePromotedContent: false,
        withQuickPromoteEligibilityTweetFields: true,
        withSuperFollowsUserFields: true,
        withDownvotePerspective: false,
        withReactionsMetadata: false,
        withReactionsPerspective: false,
        withSuperFollowsTweetFields: true,
        withVoice: true,
        withV2Timeline: true,
        withCommunity: true,
      };

      if (cursor) {
        variables.cursor = cursor;
      }

      const data = await this.graphqlRequest(ENDPOINTS.HOME_TIMELINE, variables);
      const instructions = extractInstructions(data);
      const result = parseTimeline(instructions);

      if (result.tweets.length > 0) {
        allTweets.push(...result.tweets);
        log.debug('Fetched batch', { batchSize: result.tweets.length, total: allTweets.length });
      }

      if (!result.nextCursor) {
        log.debug('No next cursor, stopping pagination');
        break;
      }

      cursor = result.nextCursor;
    }

    const tweets = allTweets.slice(0, count);
    log.info('Home timeline fetch completed', { found: tweets.length });

    return tweets;
  }

  /**
   * Get home timeline (latest)
   */
  async getHomeLatestTimeline(options: TimelineOptions = {}): Promise<Tweet[]> {
    const { count = 20 } = options;
    const allTweets: Tweet[] = [];
    let cursor = options.cursor;

    log.debug('Starting home latest timeline fetch', { count });

    while (allTweets.length < count) {
      const remaining = count - allTweets.length;
      const batchSize = Math.min(remaining, 20);

      const variables: Record<string, unknown> = {
        count: batchSize,
        includePromotedContent: false,
        withQuickPromoteEligibilityTweetFields: true,
        withSuperFollowsUserFields: true,
        withDownvotePerspective: false,
        withReactionsMetadata: false,
        withReactionsPerspective: false,
        withSuperFollowsTweetFields: true,
        withVoice: true,
        withV2Timeline: true,
        withCommunity: true,
      };

      if (cursor) {
        variables.cursor = cursor;
      }

      const data = await this.graphqlRequest(ENDPOINTS.HOME_LATEST_TIMELINE, variables);
      const instructions = extractInstructions(data);
      const result = parseTimeline(instructions);

      if (result.tweets.length > 0) {
        allTweets.push(...result.tweets);
        log.debug('Fetched batch', { batchSize: result.tweets.length, total: allTweets.length });
      }

      if (!result.nextCursor) {
        log.debug('No next cursor, stopping pagination');
        break;
      }

      cursor = result.nextCursor;
    }

    const tweets = allTweets.slice(0, count);
    log.info('Home latest timeline fetch completed', { found: tweets.length });

    return tweets;
  }

  /**
   * Get notifications
   */
  async getNotifications(options: NotificationOptions = {}): Promise<Notification[]> {
    const { count = 20 } = options;
    const allNotifications: Notification[] = [];
    let cursor = options.cursor;

    log.debug('Starting notifications fetch', { count });

    while (allNotifications.length < count) {
      const remaining = count - allNotifications.length;
      const batchSize = Math.min(remaining, 20);

      const variables: Record<string, unknown> = {
        count: batchSize,
      };

      if (cursor) {
        variables.cursor = cursor;
      }

      const data = await this.graphqlRequest(ENDPOINTS.NOTIFICATIONS, variables);
      const instructions = extractInstructions(data);
      const result = parseNotifications(instructions);

      if (result.notifications.length > 0) {
        allNotifications.push(...result.notifications);
        log.debug('Fetched batch', {
          batchSize: result.notifications.length,
          total: allNotifications.length,
        });
      }

      if (!result.nextCursor) {
        log.debug('No next cursor, stopping pagination');
        break;
      }

      cursor = result.nextCursor;
    }

    const notifications = allNotifications.slice(0, count);
    log.info('Notifications fetch completed', { found: notifications.length });

    return notifications;
  }

  /**
   * Like a tweet
   */
  async likeTweet(tweetId: string): Promise<boolean> {
    await this.graphqlMutation(ENDPOINTS.LIKE_TWEET, { tweet_id: tweetId });
    return true;
  }

  /**
   * Unlike a tweet
   */
  async unlikeTweet(tweetId: string): Promise<boolean> {
    await this.graphqlMutation(ENDPOINTS.UNLIKE_TWEET, { tweet_id: tweetId });
    return true;
  }

  /**
   * Retweet a tweet
   */
  async retweet(tweetId: string): Promise<boolean> {
    await this.graphqlMutation(ENDPOINTS.RETWEET, { tweet_id: tweetId, dark_request: false });
    return true;
  }

  /**
   * Remove a retweet
   */
  async unretweet(tweetId: string): Promise<boolean> {
    await this.graphqlMutation(ENDPOINTS.UNRETWEET, {
      source_tweet_id: tweetId,
      dark_request: false,
    });
    return true;
  }

  /**
   * Bookmark a tweet
   */
  async bookmarkTweet(tweetId: string): Promise<boolean> {
    await this.graphqlMutation(ENDPOINTS.BOOKMARK, { tweet_id: tweetId });
    return true;
  }

  /**
   * Remove a bookmark
   */
  async unbookmarkTweet(tweetId: string): Promise<boolean> {
    await this.graphqlMutation(ENDPOINTS.UNBOOKMARK, { tweet_id: tweetId });
    return true;
  }

  /**
   * Create a tweet
   */
  async createTweet(options: CreateTweetOptions): Promise<Tweet> {
    const { text, replyTo, mediaIds, quoteTweetId } = options;

    const variables: Record<string, unknown> = {
      tweet_text: text,
      dark_request: false,
      media: {
        media_entities: (mediaIds ?? []).map((id) => ({
          media_id: id,
          tagged_users: [],
        })),
        possibly_sensitive: false,
      },
      semantic_annotation_ids: [],
    };

    if (replyTo) {
      variables.reply = {
        in_reply_to_tweet_id: replyTo,
        exclude_reply_user_ids: [],
      };
    }

    if (quoteTweetId) {
      variables.attachment_url = `https://twitter.com/i/status/${quoteTweetId}`;
    }

    const data = await this.graphqlMutation(ENDPOINTS.CREATE_TWEET, variables);
    const result = (data as { data?: { create_tweet?: { tweet_results?: { result?: RawTweetResult } } } })
      .data?.create_tweet?.tweet_results?.result;

    const tweet = parseTweet(result);
    if (!tweet) {
      log.error('Failed to parse create tweet response');
      throw new Error('Failed to parse created tweet');
    }

    return tweet;
  }

  /**
   * Delete a tweet
   */
  async deleteTweet(tweetId: string): Promise<boolean> {
    const variables = {
      tweet_id: tweetId,
      dark_request: false,
    };

    const data = await this.graphqlMutation(ENDPOINTS.DELETE_TWEET, variables);
    const result = (data as { data?: { delete_tweet?: { tweet_results?: { result?: RawTweetResult } } } })
      .data?.delete_tweet?.tweet_results?.result;

    if (!result) {
      log.error('Delete tweet response missing tweet data', { tweetId });
      return false;
    }

    return true;
  }

  /**
   * Reply to a tweet
   */
  async reply(tweetId: string, text: string): Promise<Tweet> {
    return this.createTweet({ text, replyTo: tweetId });
  }

  /**
   * Follow a user
   */
  async followUser(userId: string): Promise<Profile> {
    if (!this.auth) {
      throw new Error('Not authenticated. Call login() first.');
    }

    const body = new URLSearchParams({ user_id: userId });
    const response = await this.rawFetch(ENDPOINTS.FOLLOW, {
      method: 'POST',
      headers: {
        ...BASE_HEADERS,
        'content-type': 'application/x-www-form-urlencoded',
        'x-csrf-token': this.auth.csrfToken,
        cookie: this.auth.cookieString,
        'x-client-transaction-id': await this.getTransactionId('POST', ENDPOINTS.FOLLOW),
      },
      body: body.toString(),
    });

    this.updateRateLimits(ENDPOINTS.FOLLOW, response.headers);

    if (!response.ok) {
      const text = await response.text();
      log.error('Follow request failed', {
        status: response.status,
        response: text.slice(0, 500),
      });
      throw new Error(`Request failed: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as LegacyUserResponse & {
      errors?: Array<{ message?: string }>;
    };

    if (Array.isArray(data.errors) && data.errors.length > 0) {
      throw new Error(data.errors[0]?.message ?? 'Follow request failed');
    }

    return this.parseLegacyUserResponse(data);
  }

  /**
   * Unfollow a user
   */
  async unfollowUser(userId: string): Promise<Profile> {
    if (!this.auth) {
      throw new Error('Not authenticated. Call login() first.');
    }

    const body = new URLSearchParams({ user_id: userId });
    const response = await this.rawFetch(ENDPOINTS.UNFOLLOW, {
      method: 'POST',
      headers: {
        ...BASE_HEADERS,
        'content-type': 'application/x-www-form-urlencoded',
        'x-csrf-token': this.auth.csrfToken,
        cookie: this.auth.cookieString,
        'x-client-transaction-id': await this.getTransactionId('POST', ENDPOINTS.UNFOLLOW),
      },
      body: body.toString(),
    });

    this.updateRateLimits(ENDPOINTS.UNFOLLOW, response.headers);

    if (!response.ok) {
      const text = await response.text();
      log.error('Unfollow request failed', {
        status: response.status,
        response: text.slice(0, 500),
      });
      throw new Error(`Request failed: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as LegacyUserResponse & {
      errors?: Array<{ message?: string }>;
    };

    if (Array.isArray(data.errors) && data.errors.length > 0) {
      throw new Error(data.errors[0]?.message ?? 'Unfollow request failed');
    }

    return this.parseLegacyUserResponse(data);
  }

  /**
   * Make a GraphQL request
   */
  private async graphqlRequest(
    endpoint: string,
    variables: Record<string, unknown>,
    options: GraphqlRequestOptions = {}
  ): Promise<unknown> {
    if (!this.auth) {
      throw new Error('Not authenticated. Call login() first.');
    }

    // Build URL with encoded parameters
    const params = new URLSearchParams({
      variables: JSON.stringify(variables),
      features: JSON.stringify(options.features ?? GRAPHQL_FEATURES),
    });
    if (options.fieldToggles) {
      params.set('fieldToggles', JSON.stringify(options.fieldToggles));
    }

    const url = `${endpoint}?${params.toString()}`;

    const response = await this.rawFetch(url, {
      method: 'GET',
      headers: {
        ...BASE_HEADERS,
        ...(options.origin ? { origin: options.origin } : {}),
        ...(options.referer ? { referer: options.referer } : {}),
        'x-csrf-token': this.auth.csrfToken,
        cookie: this.auth.cookieString,
        'x-client-transaction-id': await this.getTransactionId('GET', endpoint),
      },
    });

    // Track rate limits
    this.updateRateLimits(endpoint, response.headers);

    // Refresh CSRF token if X rotated it
    const setCookie = response.headers.get('set-cookie');
    if (setCookie && this.auth) {
      const freshCsrf = extractCsrfFromSetCookie(setCookie);
      if (freshCsrf && freshCsrf !== this.auth.csrfToken) {
        this.auth.csrfToken = freshCsrf;
        this.auth.cookieString = `auth_token=${this.auth.authToken}; ct0=${freshCsrf}`;
        log.debug('Refreshed CSRF token from GraphQL response');
      }
    }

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
   * Make a GraphQL mutation
   */
  private async graphqlMutation(
    endpoint: string,
    variables: Record<string, unknown>,
    features: Record<string, boolean> = GRAPHQL_FEATURES
  ): Promise<unknown> {
    if (!this.auth) {
      throw new Error('Not authenticated. Call login() first.');
    }

    const match = endpoint.match(/\/graphql\/([^/]+)\//);
    if (!match) {
      throw new Error(`Invalid GraphQL endpoint: ${endpoint}`);
    }

    const queryId = match[1];

    const response = await this.rawFetch(endpoint, {
      method: 'POST',
      headers: {
        ...BASE_HEADERS,
        'x-csrf-token': this.auth.csrfToken,
        cookie: this.auth.cookieString,
        'x-client-transaction-id': await this.getTransactionId('POST', endpoint),
      },
      body: JSON.stringify({
        variables,
        features,
        queryId,
      }),
    });

    this.updateRateLimits(endpoint, response.headers);

    // Refresh CSRF token if X rotated it
    const setCookie = response.headers.get('set-cookie');
    if (setCookie && this.auth) {
      const freshCsrf = extractCsrfFromSetCookie(setCookie);
      if (freshCsrf && freshCsrf !== this.auth.csrfToken) {
        this.auth.csrfToken = freshCsrf;
        this.auth.cookieString = `auth_token=${this.auth.authToken}; ct0=${freshCsrf}`;
        log.debug('Refreshed CSRF token from GraphQL mutation response');
      }
    }

    if (!response.ok) {
      const text = await response.text();
      log.error('GraphQL mutation failed', {
        status: response.status,
        endpoint,
        response: text.slice(0, 500),
      });
      throw new Error(`Request failed: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
      const fatalError = data.errors.find((e: { kind?: string }) => e.kind !== 'NonFatal');
      if (fatalError) {
        log.error('GraphQL mutation error', { error: fatalError });
        throw new Error(fatalError.message ?? 'GraphQL mutation failed');
      }
      log.debug('GraphQL mutation non-fatal errors ignored', {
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
   * Parse REST v1.1 user response into Profile
   */
  private parseLegacyUserResponse(raw: LegacyUserResponse): Profile {
    const id = raw.id_str ?? (raw.id !== undefined ? String(raw.id) : '');
    if (!id) {
      throw new Error('User id missing in response');
    }

    const rawUser: RawUserResult = {
      rest_id: id,
      core: {
        screen_name: raw.screen_name,
        name: raw.name,
        created_at: raw.created_at,
      },
      avatar: {
        image_url: raw.profile_image_url_https,
      },
      profile_image_shape: raw.profile_image_shape,
      privacy: {
        protected: raw.protected,
      },
      verification: {
        verified: raw.verified,
      },
      is_blue_verified: raw.is_blue_verified ?? raw.ext_is_blue_verified,
      dm_permissions: {
        can_dm: raw.can_dm,
      },
      relationship_perspectives: {
        following: raw.following,
        followed_by: raw.followed_by,
        blocking: raw.blocking,
        muting: raw.muting,
      },
      legacy: raw,
    };

    const profile = parseUser(rawUser);
    if (!profile) {
      throw new Error('Failed to parse user response');
    }

    return profile;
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
   * Generate a valid x-client-transaction-id for the request.
   * X enforces cryptographic transaction ids on some endpoints (SearchTimeline
   * returns 404 with a dummy). Generator state is derived from x.com's home
   * page + ondemand script and cached for 30 minutes.
   */
  private async getTransactionId(method: string, url: string): Promise<string> {
    try {
      const TTL_MS = 30 * 60 * 1000;
      if (!this.txGenerator || Date.now() - this.txGeneratorCreatedAt > TTL_MS) {
        const homeDocument = await handleXMigration();
        this.txGenerator = await ClientTransaction.create(homeDocument);
        this.txGeneratorCreatedAt = Date.now();
        log.debug('Initialized x-client-transaction-id generator');
      }
      return await this.txGenerator.generateTransactionId(method, new URL(url).pathname);
    } catch (err) {
      this.txGenerator = null;
      log.warn('Transaction id generation failed; falling back to dummy id', {
        error: (err as Error).message,
      });
      return Math.random().toString().replace('0.', '');
    }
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
