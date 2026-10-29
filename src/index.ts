/**
 * goat-x-pro - X Pro (TweetDeck) Scraper Client
 *
 * A lightweight, fetch-based X (Twitter) scraper using the X Pro endpoints.
 *
 * @example
 * ```typescript
 * import { XProClient } from 'goat-x-pro';
 *
 * const client = new XProClient({
 *   cookiesPath: './cookies.json',
 * });
 *
 * await client.login();
 * console.log(`Logged in as @${client.user?.username}`);
 *
 * // Search for tweets
 * const tweets = await client.search('SpaceX', { count: 50 });
 * console.log(`Found ${tweets.length} tweets`);
 *
 * // Get list timeline
 * const listTweets = await client.getListTimeline('123456789', { count: 50 });
 * console.log(`Found ${listTweets.length} list tweets`);
 * ```
 */

// Main client
export { XProClient } from './client';

// Types
export type {
  // Core types
  Tweet,
  Profile,
  Mention,
  Photo,
  Video,
  VideoVariant,

  // Cookie types
  Cookie,
  AuthCredentials,

  // Config types
  XProClientConfig,
  SearchOptions,
  ListTimelineOptions,
  TimelineOptions,
  UserTweetsOptions,
  UserTweetsAndRepliesOptions,
  NotificationOptions,
  CreateTweetOptions,

  // Response types
  TimelineResponse,
  TweetDetailResponse,
  TweetBatchResult,
  Notification,
  RateLimitInfo,
  ApiError,

  // Raw types (for advanced usage)
  RawTimelineInstruction,
  RawTimelineEntry,
  RawItemContent,
  RawTweetResult,
  RawUserResult,
  RawLegacyTweet,
  RawLegacyUser,
} from './types';

// Constants (for advanced usage)
export {
  BEARER_TOKEN,
  BASE_HEADERS,
  GRAPHQL_FEATURES,
  ENDPOINTS,
  QUERY_IDS,
  TIMELINE_FEATURES,
  TWEETS_BY_IDS_FEATURES,
  TWEETS_BY_IDS_FIELD_TOGGLES,
} from './constants';

// Auth utilities
export {
  loadCookiesFromFile,
  cookiesToString,
  extractAuthCredentials,
  extractCsrfFromSetCookie,
  createAuthCookies,
} from './auth';

// Parsers (for custom parsing)
export {
  parseTweet,
  parseTweets,
  parseTweetBatchResponse,
  validateTweetBatchIds,
  parseUser,
  parseTimeline,
  extractInstructions,
  parseNotifications,
} from './parsers';

// Logger
export { logger, createLogger, setLogLevel } from './logger';

// Default export
export { XProClient as default } from './client';
