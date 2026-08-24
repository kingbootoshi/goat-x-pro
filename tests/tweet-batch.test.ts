import { describe, expect, test } from 'bun:test';
import { ENDPOINTS, QUERY_IDS } from '../src/constants';
import {
  parseTweetBatchResponse,
  validateTweetBatchIds,
} from '../src/parsers/tweet-batch';

function rawTweet(id: string): Record<string, unknown> {
  return {
    __typename: 'Tweet',
    rest_id: id,
    legacy: {
      id_str: id,
      full_text: `tweet ${id}`,
      created_at: 'Wed Jul 29 12:00:00 +0000 2026',
      user_id_str: '42',
    },
    core: {
      user_results: {
        result: {
          __typename: 'User',
          rest_id: '42',
          core: {
            name: 'Example',
            screen_name: 'example',
          },
        },
      },
    },
  };
}

function wrappedTweet(id: string): Record<string, unknown> {
  return {
    __typename: 'TweetWithVisibilityResults',
    tweet: rawTweet(id),
  };
}

describe('TweetResultsByRestIds registry contract', () => {
  test('pins the July 27 read-only operation on x.com', () => {
    expect(QUERY_IDS.TWEETS_BY_IDS).toBe('Tbh_EBpWw_VUFu5tMYAuNQ');
    expect(ENDPOINTS.TWEETS_BY_IDS).toBe(
      'https://x.com/i/api/graphql/Tbh_EBpWw_VUFu5tMYAuNQ/TweetResultsByRestIds'
    );
  });
});

describe('validateTweetBatchIds', () => {
  test('accepts up to 40 unique unsigned 64-bit snowflake IDs', () => {
    const ids = Array.from({ length: 40 }, (_, index) => String(index + 1));

    expect(validateTweetBatchIds(ids)).toEqual(ids);
    expect(validateTweetBatchIds(['18446744073709551615'])).toEqual([
      '18446744073709551615',
    ]);
  });

  test.each([
    { ids: [], message: 'at least one' },
    { ids: ['0'], message: 'positive' },
    { ids: ['01'], message: 'decimal snowflake' },
    { ids: ['1.5'], message: 'decimal snowflake' },
    { ids: ['abc'], message: 'decimal snowflake' },
    { ids: ['18446744073709551616'], message: 'unsigned 64-bit' },
    { ids: ['1', '1'], message: 'duplicate' },
    {
      ids: Array.from({ length: 41 }, (_, index) => String(index + 1)),
      message: 'at most 40',
    },
  ])('rejects invalid batches: $message', ({ ids, message }) => {
    expect(() => validateTweetBatchIds(ids)).toThrow(message);
  });
});

describe('parseTweetBatchResponse', () => {
  test('reconciles shuffled and partial results by ID in requested order', () => {
    const requested = ['111', '222', '333', '444', '555'];
    const response = {
      data: {
        tweetResult: [
          { result: rawTweet('333') },
          null,
          { result: { __typename: 'TweetUnavailable', rest_id: '222' } },
          { result: wrappedTweet('111') },
          { result: { __typename: 'TweetPreviewDisplay', rest_id: '444' } },
        ],
      },
    };

    expect(parseTweetBatchResponse(response, requested)).toEqual({
      tweets: [
        expect.objectContaining({ id: '111', text: 'tweet 111' }),
        expect.objectContaining({ id: '333', text: 'tweet 333' }),
      ],
      unavailableIds: ['222'],
      unresolvedIds: ['444', '555'],
    });
  });

  test('marks safely attributable tombstones unavailable', () => {
    expect(
      parseTweetBatchResponse(
        {
          data: {
            tweetResult: [
              { result: { __typename: 'TweetTombstone', rest_id: '111' } },
            ],
          },
        },
        ['111']
      )
    ).toEqual({
      tweets: [],
      unavailableIds: ['111'],
      unresolvedIds: [],
    });
  });

  test('attributes an ID-less explicit unavailable result for a singleton request', () => {
    expect(
      parseTweetBatchResponse(
        {
          data: {
            tweetResult: [{ result: { __typename: 'TweetUnavailable' } }],
          },
        },
        ['111']
      )
    ).toEqual({
      tweets: [],
      unavailableIds: ['111'],
      unresolvedIds: [],
    });
  });

  test('keeps an ID-less explicit unavailable result ambiguous for a batch', () => {
    expect(
      parseTweetBatchResponse(
        {
          data: {
            tweetResult: [{ result: { __typename: 'TweetUnavailable' } }],
          },
        },
        ['111', '222']
      )
    ).toEqual({
      tweets: [],
      unavailableIds: [],
      unresolvedIds: ['111', '222'],
    });
  });

  test.each([
    {
      name: 'null result',
      response: { data: { tweetResult: [{ result: null }] } },
    },
    {
      name: 'missing result',
      response: { data: { tweetResult: [{}] } },
    },
    {
      name: 'preview result',
      response: {
        data: {
          tweetResult: [
            { result: { __typename: 'TweetPreviewDisplay', rest_id: '111' } },
          ],
        },
      },
    },
    {
      name: 'unknown result',
      response: {
        data: {
          tweetResult: [
            { result: { __typename: 'FutureTweetResult', rest_id: '111' } },
          ],
        },
      },
    },
    {
      name: 'malformed visibility result',
      response: {
        data: {
          tweetResult: [
            { result: { __typename: 'TweetWithVisibilityResults' } },
          ],
        },
      },
    },
    {
      name: 'empty partial response',
      response: { data: { tweetResult: [] } },
    },
  ])('leaves $name unresolved', ({ response }) => {
    expect(parseTweetBatchResponse(response, ['111'])).toEqual({
      tweets: [],
      unavailableIds: [],
      unresolvedIds: ['111'],
    });
  });

  test.each([
    {
      name: 'foreign tweet',
      response: { data: { tweetResult: [{ result: rawTweet('999') }] } },
    },
    {
      name: 'foreign unavailable result',
      response: {
        data: {
          tweetResult: [
            { result: { __typename: 'TweetUnavailable', rest_id: '999' } },
          ],
        },
      },
    },
    {
      name: 'foreign unknown result',
      response: {
        data: {
          tweetResult: [
            { result: { __typename: 'FutureTweetResult', rest_id: '999' } },
          ],
        },
      },
    },
  ])('rejects $name', ({ response }) => {
    expect(() => parseTweetBatchResponse(response, ['111'])).toThrow('foreign');
  });

  test.each([
    {
      name: 'duplicate tweets',
      response: {
        data: {
          tweetResult: [
            { result: rawTweet('111') },
            { result: rawTweet('111') },
          ],
        },
      },
    },
    {
      name: 'tweet and unavailable collision',
      response: {
        data: {
          tweetResult: [
            { result: rawTweet('111') },
            { result: { __typename: 'TweetUnavailable', rest_id: '111' } },
          ],
        },
      },
    },
    {
      name: 'singleton unavailable and tweet collision',
      response: {
        data: {
          tweetResult: [
            { result: { __typename: 'TweetUnavailable' } },
            { result: rawTweet('111') },
          ],
        },
      },
    },
  ])('rejects $name', ({ response }) => {
    expect(() => parseTweetBatchResponse(response, ['111'])).toThrow('duplicate');
  });

  test.each([
    { name: 'missing root data', response: {} },
    { name: 'missing result array', response: { data: {} } },
    { name: 'non-array result envelope', response: { data: { tweetResult: {} } } },
    {
      name: 'primitive array entry',
      response: { data: { tweetResult: ['bad'] } },
    },
    {
      name: 'primitive entry result',
      response: { data: { tweetResult: [{ result: 'bad' }] } },
    },
  ])('rejects malformed envelope: $name', ({ response }) => {
    expect(() => parseTweetBatchResponse(response, ['111'])).toThrow('Malformed');
  });
});
