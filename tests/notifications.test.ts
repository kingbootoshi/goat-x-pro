import { describe, expect, test } from 'bun:test';
import type { RawTimelineInstruction } from '../src/types';
import { parseNotifications } from '../src/parsers/notification';

describe('parseNotifications', () => {
  test('parses notification entries and cursors', () => {
    const instructions: RawTimelineInstruction[] = [
      {
        type: 'TimelineAddEntries',
        entries: [
          {
            entryId: 'notification-1',
            content: {
              itemContent: {
                itemType: 'TimelineNotification',
                notification: {
                  id: 'notif-1',
                  timestamp_ms: '1700000000000',
                  icon: { id: 'favorite' },
                  notification_users: {
                    users: [
                      {
                        user_results: {
                          result: {
                            rest_id: '1',
                            core: { screen_name: 'alice', name: 'Alice' },
                          },
                        },
                      },
                    ],
                  },
                },
                tweet_results: {
                  result: {
                    rest_id: '100',
                    core: {
                      user_results: {
                        result: {
                          rest_id: '2',
                          core: { screen_name: 'bob', name: 'Bob' },
                        },
                      },
                    },
                    legacy: {
                      full_text: 'hello',
                      created_at: 'Mon Jan 01 00:00:00 +0000 2024',
                      favorite_count: 1,
                      retweet_count: 0,
                      reply_count: 0,
                      quote_count: 0,
                      bookmark_count: 0,
                    },
                  },
                },
              },
            },
          },
          {
            entryId: 'cursor-bottom-1',
            content: {
              cursorType: 'Bottom',
              value: 'next-cursor',
            },
          },
        ],
      },
    ];

    const result = parseNotifications(instructions);

    expect(result.notifications.length).toBe(1);
    expect(result.notifications[0].id).toBe('notif-1');
    expect(result.notifications[0].type).toBe('like');
    expect(result.notifications[0].fromUser.username).toBe('alice');
    expect(result.notifications[0].tweet?.id).toBe('100');
    expect(result.nextCursor).toBe('next-cursor');
  });
});
