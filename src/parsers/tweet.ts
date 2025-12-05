/**
 * Tweet parser for X Pro API
 */

import type {
  Tweet,
  RawTweetResult,
  Mention,
  Photo,
  Video,
  VideoVariant,
} from '../types';
import { parseUser } from './user';

/**
 * Parse raw tweet result into Tweet
 */
export function parseTweet(raw: RawTweetResult | undefined): Tweet | null {
  if (!raw) {
    return null;
  }

  // Handle TweetWithVisibilityResults wrapper
  const data = raw.__typename === 'TweetWithVisibilityResults' && raw.tweet ? raw.tweet : raw;

  const tweetId = data.rest_id;
  if (!tweetId) {
    return null;
  }

  const legacy = data.legacy;
  const user = parseUser(data.core?.user_results?.result);

  // Get text (prefer note_tweet for long posts)
  const text = data.note_tweet?.note_tweet_results?.result?.text ?? legacy?.full_text ?? '';

  // Parse timestamp
  const createdAt = legacy?.created_at ?? '';
  const timestamp = createdAt ? new Date(createdAt).getTime() : 0;

  // Parse views
  const views = parseInt(data.views?.count ?? '0', 10);

  // Parse entities
  const entities = legacy?.entities;
  const extendedEntities = legacy?.extended_entities;

  // Parse URLs
  const urls: string[] = [];
  if (entities?.urls) {
    for (const u of entities.urls) {
      const url = u.expanded_url ?? u.url;
      if (url) urls.push(url);
    }
  }

  // Parse hashtags
  const hashtags: string[] = [];
  if (entities?.hashtags) {
    for (const h of entities.hashtags) {
      if (h.text) hashtags.push(h.text);
    }
  }

  // Parse mentions
  const mentions: Mention[] = [];
  if (entities?.user_mentions) {
    for (const m of entities.user_mentions) {
      if (m.id_str) {
        mentions.push({
          id: m.id_str,
          username: m.screen_name ?? '',
          name: m.name,
        });
      }
    }
  }

  // Parse media (extended_entities has video_info and alt_text)
  const photos: Photo[] = [];
  const videos: Video[] = [];

  if (extendedEntities?.media) {
    for (const media of extendedEntities.media) {
      if (media.type === 'photo') {
        photos.push({
          id: media.id_str ?? '',
          url: media.media_url_https ?? '',
          altText: media.ext_alt_text,
        });
      } else if (media.type === 'video' || media.type === 'animated_gif') {
        const variants: VideoVariant[] = [];
        if (media.video_info?.variants) {
          for (const v of media.video_info.variants) {
            variants.push({
              bitrate: v.bitrate,
              contentType: v.content_type ?? '',
              url: v.url ?? '',
            });
          }
        }

        const bestVariant = variants
          .filter((v) => v.contentType === 'video/mp4')
          .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];

        videos.push({
          id: media.id_str ?? '',
          url: bestVariant?.url,
          preview: media.media_url_https ?? '',
          variants,
        });
      }
    }
  } else if (entities?.media) {
    for (const media of entities.media) {
      if (media.type === 'photo') {
        photos.push({
          id: media.id_str ?? '',
          url: media.media_url_https ?? '',
        });
      }
    }
  }

  // Parse quoted tweet
  let quotedTweet: Tweet | undefined;
  if (data.quoted_status_result?.result) {
    const parsed = parseTweet(data.quoted_status_result.result);
    if (parsed) quotedTweet = parsed;
  }

  // Parse retweet
  let retweetedTweet: Tweet | undefined;
  if (legacy?.retweeted_status_result?.result) {
    const parsed = parseTweet(legacy.retweeted_status_result.result);
    if (parsed) retweetedTweet = parsed;
  }

  return {
    id: tweetId,
    text,
    username: user?.username ?? '',
    name: user?.name ?? '',
    userId: user?.id ?? legacy?.user_id_str ?? '',
    createdAt,
    timestamp,

    likes: legacy?.favorite_count ?? 0,
    retweets: legacy?.retweet_count ?? 0,
    replies: legacy?.reply_count ?? 0,
    quotes: legacy?.quote_count ?? 0,
    bookmarks: legacy?.bookmark_count ?? 0,
    views,

    isLiked: legacy?.favorited ?? false,
    isRetweeted: legacy?.retweeted ?? false,
    isBookmarked: legacy?.bookmarked ?? false,

    conversationId: legacy?.conversation_id_str,
    inReplyToStatusId: legacy?.in_reply_to_status_id_str,
    inReplyToUserId: legacy?.in_reply_to_user_id_str,
    inReplyToUsername: legacy?.in_reply_to_screen_name,
    isReply: !!legacy?.in_reply_to_status_id_str,
    isRetweet: !!retweetedTweet,
    isQuoted: !!quotedTweet,

    urls,
    hashtags,
    mentions,
    photos,
    videos,

    quotedTweet,
    retweetedTweet,

    source: legacy?.source,
    lang: legacy?.lang,
    sensitiveContent: legacy?.possibly_sensitive ?? false,
  };
}

/**
 * Parse array of raw tweet results
 */
export function parseTweets(results: (RawTweetResult | undefined)[]): Tweet[] {
  return results.map(parseTweet).filter((t): t is Tweet => t !== null);
}
