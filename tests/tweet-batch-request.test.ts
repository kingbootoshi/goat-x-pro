import { describe, expect, test } from 'bun:test';
import { XProClient } from '../src/client';
import {
  ENDPOINTS,
  TWEETS_BY_IDS_FEATURES,
  TWEETS_BY_IDS_FIELD_TOGGLES,
} from '../src/constants';

describe('XProClient.getTweetsByIds', () => {
  test('sends the exact registry request and keeps a 40-ID URL under 4200 characters', async () => {
    let requestedUrl: URL | undefined;
    let requestedInit: RequestInit | undefined;
    const client = new XProClient();
    Reflect.set(client, 'auth', {
      authToken: 'test-auth',
      csrfToken: 'test-csrf',
      cookieString: 'auth_token=test-auth; ct0=test-csrf',
    });
    Reflect.set(
      client,
      'rawFetch',
      async (url: string, init: RequestInit): Promise<Response> => {
        requestedUrl = new URL(url);
        requestedInit = init;
        return Response.json({ data: { tweetResult: [] } });
      }
    );
    const ids = Array.from(
      { length: 40 },
      (_, index) => String(1_900_000_000_000_000_000n + BigInt(index))
    );

    const result = await client.getTweetsByIds(ids);
    const headers = new Headers(requestedInit?.headers);

    expect(requestedUrl?.origin + requestedUrl?.pathname).toBe(
      ENDPOINTS.TWEETS_BY_IDS
    );
    expect(requestedUrl?.toString().length).toBeLessThanOrEqual(4200);
    expect(requestedInit?.method).toBe('GET');
    expect(requestedInit?.body).toBeUndefined();
    expect(headers.get('origin')).toBe('https://x.com');
    expect(headers.get('referer')).toBe('https://x.com/');
    expect(JSON.parse(requestedUrl?.searchParams.get('variables') ?? '')).toEqual({
      tweetIds: ids,
      includePromotedContent: false,
      withBirdwatchNotes: true,
      withVoice: true,
      withCommunity: true,
    });
    expect(JSON.parse(requestedUrl?.searchParams.get('features') ?? '')).toEqual(
      TWEETS_BY_IDS_FEATURES
    );
    expect(JSON.parse(requestedUrl?.searchParams.get('fieldToggles') ?? '')).toEqual(
      TWEETS_BY_IDS_FIELD_TOGGLES
    );
    expect(result).toEqual({
      tweets: [],
      unavailableIds: [],
      unresolvedIds: ids,
    });
  });
});
