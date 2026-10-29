/**
 * Core type definitions for goat-x-pro
 */

// =============================================================================
// Tweet Types
// =============================================================================

export interface Tweet {
  id: string;
  text: string;
  username: string;
  name: string;
  userId: string;
  createdAt: string;
  timestamp: number;

  // Metrics
  likes: number;
  retweets: number;
  replies: number;
  quotes: number;
  bookmarks: number;
  views: number;

  // Engagement state
  isLiked: boolean;
  isRetweeted: boolean;
  isBookmarked: boolean;

  // Context
  conversationId?: string;
  inReplyToStatusId?: string;
  inReplyToUserId?: string;
  inReplyToUsername?: string;
  isReply: boolean;
  isRetweet: boolean;
  isQuoted: boolean;

  // Attachments
  urls: string[];
  hashtags: string[];
  mentions: Mention[];
  photos: Photo[];
  videos: Video[];

  // Related tweets
  quotedTweet?: Tweet;
  retweetedTweet?: Tweet;

  // Source & metadata
  source?: string;
  lang?: string;
  sensitiveContent: boolean;
}

export interface Mention {
  id: string;
  username: string;
  name?: string;
}

export interface Photo {
  id: string;
  url: string;
  altText?: string;
}

export interface Video {
  id: string;
  url?: string;
  preview: string;
  variants?: VideoVariant[];
}

export interface VideoVariant {
  bitrate?: number;
  contentType: string;
  url: string;
}

// =============================================================================
// User/Profile Types
// =============================================================================

export interface Profile {
  id: string;
  username: string;
  name: string;
  description?: string;
  location?: string;
  url?: string;
  avatarUrl: string;
  avatarShape: 'Circle' | 'Square';
  bannerUrl?: string;
  createdAt?: string;
  isProtected: boolean;
  isVerified: boolean;
  isBlueVerified: boolean;

  // Stats
  followersCount: number;
  followingCount: number;
  tweetsCount: number;
  likesCount: number;
  listedCount: number;
  mediaCount: number;

  // Relationship state
  following?: boolean;
  followedBy?: boolean;
  blocking?: boolean;
  muting?: boolean;
  canDm?: boolean;

  pinnedTweetIds: string[];
}

// =============================================================================
// Cookie Types
// =============================================================================

export interface Cookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
}

export interface AuthCredentials {
  authToken: string;
  csrfToken: string;
  cookieString: string;
}

// =============================================================================
// Client Configuration
// =============================================================================

export interface XProClientConfig {
  /** Path to cookies.json file */
  cookiesPath?: string;
  /** Direct cookies array (alternative to cookiesPath) */
  cookies?: Cookie[];
  /**
   * Proxy URL in one of these formats:
   * - host:port (no auth)
   * - host:port:username:password
   * - http://username:password@host:port (full URL)
   */
  proxy?: string;
  /** Enable debug logging */
  debug?: boolean;
}

// =============================================================================
// Timeline Response Types
// =============================================================================

export interface TimelineResponse {
  tweets: Tweet[];
  nextCursor?: string;
  previousCursor?: string;
}

export interface SearchOptions {
  count?: number;
  product?: 'Top' | 'Latest' | 'People' | 'Photos' | 'Videos';
  cursor?: string;
}

export interface ListTimelineOptions {
  count?: number;
  includePromotedContent?: boolean;
  cursor?: string;
}

export interface TimelineOptions {
  count?: number;
  cursor?: string;
}

export interface UserTweetsOptions {
  count?: number;
  cursor?: string;
  includeReplies?: boolean;
}

export interface UserTweetsAndRepliesOptions {
  count?: number;
  cursor?: string;
}

export interface NotificationOptions {
  count?: number;
  cursor?: string;
}

export interface TweetDetailResponse {
  tweet: Tweet;
  replies: Tweet[];
  nextCursor?: string;
}

export interface TweetBatchResult {
  tweets: Tweet[];
  unavailableIds: string[];
  unresolvedIds: string[];
}

export interface Notification {
  id: string;
  type: 'like' | 'retweet' | 'reply' | 'follow' | 'mention';
  timestamp: number;
  fromUser: Profile;
  tweet?: Tweet;
}

// =============================================================================
// Tweet Action Options
// =============================================================================

export interface CreateTweetOptions {
  text: string;
  replyTo?: string;
  mediaIds?: string[];
  quoteTweetId?: string;
}

// =============================================================================
// Raw API Response Types (for internal parsing)
// =============================================================================

export interface RawTimelineInstruction {
  type: string;
  entries?: RawTimelineEntry[];
  entry?: RawTimelineEntry;
}

export interface RawTimelineEntry {
  entryId: string;
  sortIndex?: string;
  content?: {
    entryType?: string;
    __typename?: string;
    cursorType?: string;
    value?: string;
    itemContent?: RawItemContent;
    items?: Array<{
      entryId?: string;
      item?: {
        itemContent?: RawItemContent;
      };
    }>;
  };
}

export interface RawItemContent {
  itemType?: string;
  __typename?: string;
  tweet_results?: {
    result?: RawTweetResult;
  };
  tweetDisplayType?: string;
  user_results?: {
    result?: RawUserResult;
  };
  userDisplayType?: string;
}

export interface RawTweetResult {
  __typename?: string;
  rest_id?: string;
  core?: {
    user_results?: {
      result?: RawUserResult;
    };
  };
  views?: {
    count?: string;
    state?: string;
  };
  legacy?: RawLegacyTweet;
  quoted_status_result?: {
    result?: RawTweetResult;
  };
  note_tweet?: {
    note_tweet_results?: {
      result?: {
        text?: string;
      };
    };
  };
  // For TweetWithVisibilityResults wrapper
  tweet?: RawTweetResult;
}

export interface RawUserResult {
  __typename?: string;
  id?: string;
  rest_id?: string;
  is_blue_verified?: boolean;
  profile_image_shape?: string;
  core?: {
    created_at?: string;
    name?: string;
    screen_name?: string;
  };
  avatar?: {
    image_url?: string;
  };
  privacy?: {
    protected?: boolean;
  };
  verification?: {
    verified?: boolean;
  };
  dm_permissions?: {
    can_dm?: boolean;
  };
  relationship_perspectives?: {
    following?: boolean;
    followed_by?: boolean;
    blocking?: boolean;
    muting?: boolean;
  };
  legacy?: RawLegacyUser;
}

export interface RawLegacyTweet {
  id_str?: string;
  full_text?: string;
  text?: string;
  created_at?: string;
  conversation_id_str?: string;
  in_reply_to_status_id_str?: string;
  in_reply_to_user_id_str?: string;
  in_reply_to_screen_name?: string;
  user_id_str?: string;

  // Metrics
  favorite_count?: number;
  retweet_count?: number;
  reply_count?: number;
  quote_count?: number;
  bookmark_count?: number;

  // Engagement state
  favorited?: boolean;
  retweeted?: boolean;
  bookmarked?: boolean;

  // Entities
  entities?: {
    hashtags?: Array<{ text?: string }>;
    urls?: Array<{ expanded_url?: string; url?: string }>;
    user_mentions?: Array<{
      id_str?: string;
      name?: string;
      screen_name?: string;
    }>;
    media?: Array<{
      id_str?: string;
      media_url_https?: string;
      type?: string;
      url?: string;
    }>;
  };
  extended_entities?: {
    media?: Array<{
      id_str?: string;
      media_url_https?: string;
      type?: string;
      url?: string;
      video_info?: {
        variants?: Array<{
          bitrate?: number;
          content_type?: string;
          url?: string;
        }>;
      };
      ext_alt_text?: string;
    }>;
  };

  // Retweet
  retweeted_status_result?: {
    result?: RawTweetResult;
  };
  retweeted_status_id_str?: string;
  quoted_status_id_str?: string;

  // Metadata
  source?: string;
  lang?: string;
  possibly_sensitive?: boolean;
}

export interface RawLegacyUser {
  id_str?: string;
  screen_name?: string;
  name?: string;
  description?: string;
  location?: string;
  url?: string;
  profile_image_url_https?: string;
  profile_banner_url?: string;
  created_at?: string;
  protected?: boolean;
  verified?: boolean;
  followers_count?: number;
  friends_count?: number;
  statuses_count?: number;
  favourites_count?: number;
  listed_count?: number;
  media_count?: number;
  following?: boolean;
  followed_by?: boolean;
  blocking?: boolean;
  muting?: boolean;
  can_dm?: boolean;
  pinned_tweet_ids_str?: string[];
}

// =============================================================================
// API Error Types
// =============================================================================

export interface ApiError {
  message: string;
  code?: number;
  kind?: string;
  name?: string;
  source?: string;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number;
}
