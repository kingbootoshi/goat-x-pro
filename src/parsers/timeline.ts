/**
 * Timeline parser - handles cursor extraction and instruction parsing
 */

import type { Tweet, RawTimelineInstruction, RawTimelineEntry, TimelineResponse } from '../types';
import { parseTweet } from './tweet';
import { createLogger } from '../logger';

const log = createLogger('timeline-parser');

/**
 * Parse timeline instructions into tweets and cursors
 */
export function parseTimeline(instructions: RawTimelineInstruction[]): TimelineResponse {
  const tweets: Tweet[] = [];
  let nextCursor: string | undefined;
  let previousCursor: string | undefined;

  for (const instruction of instructions) {
    const { type, entries, entry } = instruction;

    // Handle TimelineAddEntries (standard append - Page 1 and Lists)
    if (type === 'TimelineAddEntries' && entries) {
      for (const e of entries) {
        const result = processEntry(e);
        if (result.tweet) {
          tweets.push(result.tweet);
        }
        if (result.tweets) {
          tweets.push(...result.tweets);
        }
        if (result.bottomCursor) {
          nextCursor = result.bottomCursor;
        }
        if (result.topCursor) {
          previousCursor = result.topCursor;
        }
      }
    }

    // Handle TimelineReplaceEntry (Search Page 2+ - replaces bottom spinner)
    if (type === 'TimelineReplaceEntry' && entry) {
      const result = processEntry(entry);
      if (result.bottomCursor) {
        nextCursor = result.bottomCursor;
      }
      if (result.topCursor) {
        previousCursor = result.topCursor;
      }
    }

    // Handle TimelinePinEntry (pinned tweets)
    if (type === 'TimelinePinEntry' && entry) {
      const result = processEntry(entry);
      if (result.tweet) {
        tweets.unshift(result.tweet); // Pinned goes first
      }
    }
  }

  log.debug('Parsed timeline', {
    tweetsCount: tweets.length,
    hasNextCursor: !!nextCursor,
    hasPreviousCursor: !!previousCursor,
  });

  return {
    tweets,
    nextCursor,
    previousCursor,
  };
}

interface ProcessedEntry {
  tweet?: Tweet;
  tweets?: Tweet[];
  bottomCursor?: string;
  topCursor?: string;
}

/**
 * Process a single timeline entry
 */
function processEntry(entry: RawTimelineEntry): ProcessedEntry {
  const { entryId, content } = entry;
  const result: ProcessedEntry = {};

  if (!content) {
    return result;
  }

  // Handle cursor entries
  if (entryId.startsWith('cursor-bottom-') || content.cursorType === 'Bottom') {
    result.bottomCursor = content.value;
    return result;
  }

  if (entryId.startsWith('cursor-top-') || content.cursorType === 'Top') {
    result.topCursor = content.value;
    return result;
  }

  // Handle tweet entries
  if (entryId.startsWith('tweet-') || entryId.startsWith('promoted-tweet-')) {
    const tweetResult = content.itemContent?.tweet_results?.result;
    if (tweetResult) {
      const tweet = parseTweet(tweetResult);
      if (tweet) {
        result.tweet = tweet;
      }
    }
    return result;
  }

  // Handle conversation entries (home timeline threads, profile reply threads)
  if (
    entryId.startsWith('home-conversation-') ||
    entryId.startsWith('conversationthread-') ||
    entryId.startsWith('profile-conversation-')
  ) {
    const items = content.items ?? [];
    const tweets: Tweet[] = [];

    for (const item of items) {
      const tweetResult = item.item?.itemContent?.tweet_results?.result;
      if (tweetResult) {
        const tweet = parseTweet(tweetResult);
        if (tweet) {
          tweets.push(tweet);
        }
      }
    }

    if (tweets.length > 0) {
      result.tweets = tweets;
    }
    return result;
  }

  // Handle module entries (e.g., "who to follow" - skip these)
  if (entryId.startsWith('who-to-follow-') || entryId.startsWith('module-')) {
    return result;
  }

  // Handle list tweet entries
  if (entryId.startsWith('list-conversation-') || entryId.includes('-tweet-')) {
    // Check for direct itemContent
    if (content.itemContent?.tweet_results?.result) {
      const tweet = parseTweet(content.itemContent.tweet_results.result);
      if (tweet) {
        result.tweet = tweet;
      }
      return result;
    }

    // Check for items array
    const items = content.items ?? [];
    const tweets: Tweet[] = [];

    for (const item of items) {
      const tweetResult = item.item?.itemContent?.tweet_results?.result;
      if (tweetResult) {
        const tweet = parseTweet(tweetResult);
        if (tweet) {
          tweets.push(tweet);
        }
      }
    }

    if (tweets.length > 0) {
      result.tweets = tweets;
    }
    return result;
  }

  return result;
}

/**
 * Extract instructions from various API response structures
 */
export function extractInstructions(data: unknown): RawTimelineInstruction[] {
  if (!data || typeof data !== 'object') {
    return [];
  }

  const d = data as Record<string, unknown>;

  // Search timeline path
  // data.search_by_raw_query.search_timeline.timeline.instructions
  const searchPath = getNestedValue(d, [
    'data',
    'search_by_raw_query',
    'search_timeline',
    'timeline',
    'instructions',
  ]);
  if (Array.isArray(searchPath)) {
    return searchPath;
  }

  // List timeline path
  // data.list.tweets_timeline.timeline.instructions
  const listPath = getNestedValue(d, [
    'data',
    'list',
    'tweets_timeline',
    'timeline',
    'instructions',
  ]);
  if (Array.isArray(listPath)) {
    return listPath;
  }

  // User tweets path
  // data.user.result.timeline_v2.timeline.instructions
  // or data.user.result.timeline.timeline.instructions
  const userPathV2 = getNestedValue(d, [
    'data',
    'user',
    'result',
    'timeline_v2',
    'timeline',
    'instructions',
  ]);
  if (Array.isArray(userPathV2)) {
    return userPathV2;
  }

  const userPath = getNestedValue(d, [
    'data',
    'user',
    'result',
    'timeline',
    'timeline',
    'instructions',
  ]);
  if (Array.isArray(userPath)) {
    return userPath;
  }

  // Home timeline path
  // data.home.home_timeline_urt.instructions
  const homePath = getNestedValue(d, ['data', 'home', 'home_timeline_urt', 'instructions']);
  if (Array.isArray(homePath)) {
    return homePath;
  }

  // Tweet detail path
  // data.threaded_conversation_with_injections_v2.instructions
  const tweetDetailPath = getNestedValue(d, [
    'data',
    'threaded_conversation_with_injections_v2',
    'instructions',
  ]);
  if (Array.isArray(tweetDetailPath)) {
    return tweetDetailPath;
  }

  // Notifications path
  // data.viewer_v2.user_results.result.notification_timeline.timeline.instructions
  const notificationsPath = getNestedValue(d, [
    'data',
    'viewer_v2',
    'user_results',
    'result',
    'notification_timeline',
    'timeline',
    'instructions',
  ]);
  if (Array.isArray(notificationsPath)) {
    return notificationsPath;
  }

  log.warn('Could not find instructions in response');
  return [];
}

/**
 * Safely get nested value from object
 */
function getNestedValue(obj: Record<string, unknown>, path: string[]): unknown {
  let current: unknown = obj;

  for (const key of path) {
    if (current && typeof current === 'object' && key in current) {
      current = (current as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }

  return current;
}
