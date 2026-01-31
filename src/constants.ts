/**
 * Constants for X Pro API
 */

// X Pro (TweetDeck) Bearer Token - Required for all requests
export const BEARER_TOKEN =
  'Bearer AAAAAAAAAAAAAAAAAAAAAFQODgEAAAAAVHTp76lzh3rFzcHbmHVvQxYYpTw%3DckAlMINMjmCwxUcaXbAN4XqJVdgMJaHqNOFgPMK0zN1qLqLQCF';

// Base headers required for all X Pro requests
export const BASE_HEADERS: Record<string, string> = {
  'accept': '*/*',
  'accept-language': 'en-US,en;q=0.9',
  'authorization': BEARER_TOKEN,
  'content-type': 'application/json',
  'x-twitter-active-user': 'yes',
  'x-twitter-auth-type': 'OAuth2Session',
  'x-twitter-client-language': 'en',
  'sec-ch-ua': '"Chromium";v="137", "Not/A)Brand";v="24"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"macOS"',
  'sec-fetch-dest': 'empty',
  'sec-fetch-mode': 'cors',
  'sec-fetch-site': 'same-origin',
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36',
};

// Feature flags required by GraphQL endpoints (matching emusks exactly)
export const GRAPHQL_FEATURES: Record<string, boolean> = {
  rweb_video_screen_enabled: false,
  payments_enabled: false,
  profile_label_improvements_pcf_label_in_post_enabled: true,
  rweb_tipjar_consumption_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  premium_content_api_read_enabled: false,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  responsive_web_grok_analyze_button_fetch_trends_enabled: false,
  responsive_web_grok_analyze_post_followups_enabled: true,
  responsive_web_jetfuel_frame: false,
  responsive_web_grok_share_attachment_enabled: true,
  articles_preview_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  responsive_web_grok_show_grok_translated_post: false,
  responsive_web_grok_analysis_button_from_backend: false,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_grok_image_annotation_enabled: true,
  responsive_web_enhance_cards_enabled: false,
  // Additional features required by list timeline and other endpoints
  responsive_web_profile_redirect_enabled: false,
  responsive_web_grok_imagine_annotation_enabled: false,
  responsive_web_grok_community_note_auto_translation_is_enabled: false,
  // Features required by UserByScreenName
  hidden_profile_subscriptions_enabled: true,
  responsive_web_twitter_article_notes_tab_enabled: true,
  highlights_tweets_tab_ui_enabled: true,
  responsive_web_grok_bio_auto_translation_is_enabled: false,
  subscriptions_verification_info_verified_since_enabled: true,
  subscriptions_feature_can_gift_premium: true,
  subscriptions_verification_info_is_identity_verified_enabled: true,
};

// API Endpoints
export const ENDPOINTS = {
  // Authentication
  PRO_HOME: 'https://pro.x.com/',

  // Search
  SEARCH_TIMELINE: 'https://pro.x.com/i/api/graphql/EP_W_cLzULmRd5E_X-PJkA/SearchTimeline',

  // List Timeline
  LIST_TIMELINE: 'https://pro.x.com/i/api/graphql/FVWmROVvhgjRPC-4jAUh8A/ListLatestTweetsTimeline',

  // User Timeline
  USER_TWEETS: 'https://pro.x.com/i/api/graphql/2ItQrd86P8C0pDU6td3Z7Q/UserTweets',

  // User by Screen Name
  USER_BY_SCREEN_NAME: 'https://pro.x.com/i/api/graphql/jUKA--0QkqGIFhmfRZdWrQ/UserByScreenName',

  // Tweet Detail
  TWEET_DETAIL: 'https://pro.x.com/i/api/graphql/8IPrg-fiWPM4p735QRfGqA/TweetDetail',

  // Home Timelines
  HOME_TIMELINE: 'https://pro.x.com/i/api/graphql/Ri47TC1RogqkfaInTxucqA/HomeTimeline',
  HOME_LATEST_TIMELINE: 'https://pro.x.com/i/api/graphql/ewrSxRr-SMI1kW9gzg7JPg/HomeLatestTimeline',

  // Notifications
  NOTIFICATIONS: 'https://pro.x.com/i/api/graphql/WERRji0vXRGrMiQ8LPZ3sw/NotificationsTimeline',

  // Actions
  LIKE_TWEET: 'https://pro.x.com/i/api/graphql/lI07N6Otwv1PhnEgXILM7A/FavoriteTweet',
  UNLIKE_TWEET: 'https://pro.x.com/i/api/graphql/ZYKSe-w7KEslx3JhSIk5LA/UnfavoriteTweet',
  RETWEET: 'https://pro.x.com/i/api/graphql/ojPdsZsimiJrUGLR1sjUtA/CreateRetweet',
  UNRETWEET: 'https://pro.x.com/i/api/graphql/iQtK4dl5hBmXewYZuEOKVw/DeleteRetweet',
  CREATE_TWEET: 'https://pro.x.com/i/api/graphql/IVdJU2Vjw2llhmJOAZy9Ow/CreateTweet',
  DELETE_TWEET: 'https://pro.x.com/i/api/graphql/VaenaVgh5q5ih7kvyVjgtg/DeleteTweet',
  BOOKMARK: 'https://pro.x.com/i/api/graphql/aoDbu3RHznuiSkQ9aNM67Q/CreateBookmark',
  UNBOOKMARK: 'https://pro.x.com/i/api/graphql/Wlmlj2-xzyS1GN3a6cj-mQ/DeleteBookmark',

  // Follow
  FOLLOW: 'https://pro.x.com/i/api/1.1/friendships/create.json',
  UNFOLLOW: 'https://pro.x.com/i/api/1.1/friendships/destroy.json',

  // Syndication (no auth required)
  TWEET_SYNDICATION: 'https://cdn.syndication.twimg.com/tweet-result',
} as const;

// Query IDs for GraphQL operations
export const QUERY_IDS = {
  SEARCH_TIMELINE: 'EP_W_cLzULmRd5E_X-PJkA',
  LIST_TIMELINE: 'FVWmROVvhgjRPC-4jAUh8A',
  USER_TWEETS: '2ItQrd86P8C0pDU6td3Z7Q',
  USER_BY_SCREEN_NAME: 'jUKA--0QkqGIFhmfRZdWrQ',
  TWEET_DETAIL: '8IPrg-fiWPM4p735QRfGqA',
  HOME_TIMELINE: 'Ri47TC1RogqkfaInTxucqA',
  HOME_LATEST_TIMELINE: 'ewrSxRr-SMI1kW9gzg7JPg',
  NOTIFICATIONS: 'WERRji0vXRGrMiQ8LPZ3sw',
  LIKE_TWEET: 'lI07N6Otwv1PhnEgXILM7A',
  UNLIKE_TWEET: 'ZYKSe-w7KEslx3JhSIk5LA',
  RETWEET: 'ojPdsZsimiJrUGLR1sjUtA',
  UNRETWEET: 'iQtK4dl5hBmXewYZuEOKVw',
  CREATE_TWEET: 'IVdJU2Vjw2llhmJOAZy9Ow',
  DELETE_TWEET: 'VaenaVgh5q5ih7kvyVjgtg',
  BOOKMARK: 'aoDbu3RHznuiSkQ9aNM67Q',
  UNBOOKMARK: 'Wlmlj2-xzyS1GN3a6cj-mQ',
} as const;
