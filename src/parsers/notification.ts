/**
 * Notification parser - handles notification timeline entries
 */

import type {
  Notification,
  RawTimelineInstruction,
  RawTimelineEntry,
  RawItemContent,
  RawUserResult,
  RawTweetResult,
} from '../types';
import { parseUser } from './user';
import { parseTweet } from './tweet';
import { createLogger } from '../logger';

const log = createLogger('notification-parser');

export interface NotificationResponse {
  notifications: Notification[];
  nextCursor?: string;
  previousCursor?: string;
}

/**
 * Parse notification timeline instructions into notifications and cursors
 */
export function parseNotifications(instructions: RawTimelineInstruction[]): NotificationResponse {
  const notifications: Notification[] = [];
  let nextCursor: string | undefined;
  let previousCursor: string | undefined;

  for (const instruction of instructions) {
    const { type, entries, entry } = instruction;

    if (type === 'TimelineAddEntries' && entries) {
      for (const e of entries) {
        const result = processEntry(e);
        if (result.notification) {
          notifications.push(result.notification);
        }
        if (result.notifications) {
          notifications.push(...result.notifications);
        }
        if (result.bottomCursor) {
          nextCursor = result.bottomCursor;
        }
        if (result.topCursor) {
          previousCursor = result.topCursor;
        }
      }
    }

    if (type === 'TimelineReplaceEntry' && entry) {
      const result = processEntry(entry);
      if (result.bottomCursor) {
        nextCursor = result.bottomCursor;
      }
      if (result.topCursor) {
        previousCursor = result.topCursor;
      }
    }
  }

  log.debug('Parsed notifications', {
    notificationsCount: notifications.length,
    hasNextCursor: !!nextCursor,
    hasPreviousCursor: !!previousCursor,
  });

  return { notifications, nextCursor, previousCursor };
}

interface ProcessedEntry {
  notification?: Notification;
  notifications?: Notification[];
  bottomCursor?: string;
  topCursor?: string;
}

function processEntry(entry: RawTimelineEntry): ProcessedEntry {
  const { entryId, content } = entry;
  const result: ProcessedEntry = {};

  if (!content) {
    return result;
  }

  // Cursor entries
  if (entryId.startsWith('cursor-bottom-') || content.cursorType === 'Bottom') {
    result.bottomCursor = content.value;
    return result;
  }

  if (entryId.startsWith('cursor-top-') || content.cursorType === 'Top') {
    result.topCursor = content.value;
    return result;
  }

  // Direct notification item
  if (content.itemContent) {
    const notification = parseNotificationItem(content.itemContent, entryId);
    if (notification) {
      result.notification = notification;
    }
    return result;
  }

  // Module entries - iterate items
  if (content.items) {
    const notifications: Notification[] = [];

    for (const item of content.items) {
      const itemContent = item.item?.itemContent;
      if (!itemContent) continue;

      const notification = parseNotificationItem(itemContent, item.entryId ?? entryId);
      if (notification) {
        notifications.push(notification);
      }
    }

    if (notifications.length > 0) {
      result.notifications = notifications;
    }
    return result;
  }

  return result;
}

function parseNotificationItem(itemContent: RawItemContent, entryId: string): Notification | null {
  const content = itemContent as Record<string, unknown>;
  const notificationData = extractNotificationData(content);

  if (!notificationData) {
    return null;
  }

  const type = getNotificationType(notificationData, entryId);
  if (!type) {
    return null;
  }

  const fromUser = extractFromUser(content, notificationData);
  if (!fromUser) {
    return null;
  }

  const id =
    stringValue(notificationData.id) ??
    stringValue(notificationData.notification_id) ??
    stringValue(notificationData.notificationId) ??
    entryId;

  const timestamp = parseTimestamp(notificationData);

  const tweetResult = extractTweetResult(content, notificationData);
  const tweet = tweetResult ? parseTweet(tweetResult) : null;

  const notification: Notification = {
    id,
    type,
    timestamp,
    fromUser,
    tweet: tweet ?? undefined,
  };

  return notification;
}

function extractNotificationData(content: Record<string, unknown>): Record<string, unknown> | null {
  const direct = asRecord(content['notification']);
  if (direct) return direct;

  const notificationResults = asRecord(content['notification_results']);
  const nested =
    asRecord(notificationResults?.['result']) ??
    notificationResults ??
    asRecord(content['notificationInfo']) ??
    asRecord(content['notification_info']);

  if (nested) return nested;

  return null;
}

function getNotificationType(
  notificationData: Record<string, unknown>,
  entryId: string
): Notification['type'] | null {
  const icon = asRecord(notificationData['icon']);
  const message = asRecord(notificationData['message']);

  const rawType =
    stringValue(icon?.['id']) ??
    stringValue(icon?.['name']) ??
    stringValue(notificationData['iconId']) ??
    stringValue(notificationData['type']) ??
    stringValue(notificationData['notification_type']) ??
    stringValue(message?.['type']) ??
    entryId;

  const normalized = rawType.toLowerCase();

  if (normalized.includes('favorite') || normalized.includes('like')) {
    return 'like';
  }
  if (normalized.includes('retweet')) {
    return 'retweet';
  }
  if (normalized.includes('reply')) {
    return 'reply';
  }
  if (normalized.includes('mention')) {
    return 'mention';
  }
  if (normalized.includes('follow')) {
    return 'follow';
  }

  return null;
}

function extractFromUser(
  content: Record<string, unknown>,
  notificationData: Record<string, unknown>
): ReturnType<typeof parseUser> {
  const template = asRecord(notificationData['template']);
  const aggregate = template ? asRecord(template['aggregateUserActionsV1']) : null;
  const notificationUsers = asRecord(notificationData['notification_users']);
  const contentNotificationUsers = asRecord(content['notification_users']);

  const userCandidates = [
    aggregate ? aggregate['users'] : undefined,
    notificationUsers ? notificationUsers['users'] : undefined,
    notificationData['users'],
    contentNotificationUsers ? contentNotificationUsers['users'] : undefined,
    content['users'],
    content['user_results'],
    notificationData['user_results'],
  ];

  for (const candidate of userCandidates) {
    const usersArray = Array.isArray(candidate) ? candidate : candidate ? [candidate] : [];

    for (const userEntry of usersArray) {
      const parsed = parseUserFromCandidate(userEntry);
      if (parsed) {
        return parsed;
      }
    }
  }

  return null;
}

function parseUserFromCandidate(candidate: unknown): ReturnType<typeof parseUser> {
  const record = asRecord(candidate);
  if (!record) return null;

  const userResults = asRecord(record['user_results']);
  const rawUser =
    asRecord(userResults?.['result']) ??
    asRecord(record['result']) ??
    userResults ??
    record;

  return parseUser(rawUser as RawUserResult | undefined);
}

function extractTweetResult(
  content: Record<string, unknown>,
  notificationData: Record<string, unknown>
): RawTweetResult | undefined {
  const targetObject = asRecord(notificationData['target_object']);
  const targetTweet = asRecord(notificationData['target_tweet']);

  const candidates = [
    content['tweet_results'],
    notificationData['tweet_results'],
    targetObject ? targetObject['tweet_results'] : undefined,
    targetObject ? targetObject['tweet_result'] : undefined,
    targetTweet ? targetTweet['tweet_results'] : undefined,
    targetTweet ? targetTweet['tweet_result'] : undefined,
  ];

  for (const candidate of candidates) {
    const record = asRecord(candidate);
    const result =
      record?.['result'] ?? asRecord(record?.['tweet_results'])?.['result'] ?? asRecord(record?.['tweet_result'])?.['result'];
    if (result && typeof result === 'object') {
      return result as RawTweetResult;
    }
  }

  return undefined;
}

function parseTimestamp(notificationData: Record<string, unknown>): number {
  const raw =
    notificationData['timestamp_ms'] ??
    notificationData['timestampMs'] ??
    notificationData['timestamp'] ??
    notificationData['time'];

  if (typeof raw === 'number') {
    return raw;
  }

  if (typeof raw === 'string') {
    const parsed = parseInt(raw, 10);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  return 0;
}

function stringValue(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  return value as Record<string, unknown>;
}
