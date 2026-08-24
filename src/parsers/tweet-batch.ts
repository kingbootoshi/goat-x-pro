import type { RawTweetResult, Tweet, TweetBatchResult } from '../types';
import { parseTweet } from './tweet';

const MAX_BATCH_SIZE = 40;
const MAX_UNSIGNED_64_BIT = 18_446_744_073_709_551_615n;
const SNOWFLAKE_PATTERN = /^[1-9]\d*$/;
const UNAVAILABLE_RESULT_TYPES = new Set(['TweetUnavailable', 'TweetTombstone']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`Malformed TweetResultsByRestIds response: ${label} must be an object`);
  }
  return value;
}

function collectResultIds(result: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  if (typeof result.rest_id === 'string') {
    ids.add(result.rest_id);
  }
  if (isRecord(result.tweet) && typeof result.tweet.rest_id === 'string') {
    ids.add(result.tweet.rest_id);
  }
  return [...ids];
}

function claimResultId(
  result: Record<string, unknown>,
  requestedIds: ReadonlySet<string>,
  claimedIds: Set<string>
): string | undefined {
  const resultIds = collectResultIds(result);
  if (resultIds.length > 1) {
    throw new Error('Malformed TweetResultsByRestIds response: conflicting result IDs');
  }

  const resultId = resultIds[0];
  if (!resultId) {
    return undefined;
  }
  if (!requestedIds.has(resultId)) {
    throw new Error(`TweetResultsByRestIds returned foreign tweet ID: ${resultId}`);
  }
  if (claimedIds.has(resultId)) {
    throw new Error(`TweetResultsByRestIds returned duplicate tweet ID: ${resultId}`);
  }

  claimedIds.add(resultId);
  return resultId;
}

function isParseableTweetResult(
  result: Record<string, unknown>,
  typename: unknown
): boolean {
  if (typename === 'Tweet') {
    return typeof result.rest_id === 'string';
  }
  if (typename !== 'TweetWithVisibilityResults' || !isRecord(result.tweet)) {
    return false;
  }
  return result.tweet.__typename === 'Tweet' && typeof result.tweet.rest_id === 'string';
}

/**
 * Validate and defensively copy IDs accepted by TweetResultsByRestIds.
 */
export function validateTweetBatchIds(tweetIds: readonly string[]): string[] {
  if (tweetIds.length === 0) {
    throw new Error('Tweet batch must contain at least one ID');
  }
  if (tweetIds.length > MAX_BATCH_SIZE) {
    throw new Error(`Tweet batch may contain at most ${MAX_BATCH_SIZE} IDs`);
  }

  const uniqueIds = new Set<string>();
  for (const id of tweetIds) {
    if (!SNOWFLAKE_PATTERN.test(id)) {
      throw new Error(`Tweet ID must be a positive decimal snowflake: ${id}`);
    }
    if (BigInt(id) > MAX_UNSIGNED_64_BIT) {
      throw new Error(`Tweet ID exceeds the unsigned 64-bit snowflake range: ${id}`);
    }
    if (uniqueIds.has(id)) {
      throw new Error(`Tweet batch contains duplicate ID: ${id}`);
    }
    uniqueIds.add(id);
  }

  return [...tweetIds];
}

/**
 * Reconcile TweetResultsByRestIds by explicit IDs. Upstream order and
 * cardinality are not trusted, and unattributable entries remain unresolved.
 */
export function parseTweetBatchResponse(
  response: unknown,
  requestedTweetIds: readonly string[]
): TweetBatchResult {
  const requestedIds = validateTweetBatchIds(requestedTweetIds);
  const requestedIdSet = new Set(requestedIds);
  const root = requireRecord(response, 'root');
  const data = requireRecord(root.data, 'data');
  const rawResults = data.tweetResult;

  if (!Array.isArray(rawResults)) {
    throw new Error(
      'Malformed TweetResultsByRestIds response: data.tweetResult must be an array'
    );
  }

  const tweetsById = new Map<string, Tweet>();
  const unavailableIdSet = new Set<string>();
  const claimedIds = new Set<string>();

  for (let index = 0; index < rawResults.length; index++) {
    const rawEntry = rawResults[index];
    if (rawEntry === null) {
      continue;
    }

    const entry = requireRecord(rawEntry, `data.tweetResult[${index}]`);
    if (entry.result === null || entry.result === undefined) {
      continue;
    }

    const result = requireRecord(entry.result, `data.tweetResult[${index}].result`);
    const resultId = claimResultId(result, requestedIdSet, claimedIds);
    const typename = result.__typename;

    if (
      typeof typename === 'string' &&
      UNAVAILABLE_RESULT_TYPES.has(typename)
    ) {
      let unavailableId = resultId;
      if (!unavailableId && requestedIds.length === 1) {
        unavailableId = requestedIds[0];
        if (claimedIds.has(unavailableId)) {
          throw new Error(
            `TweetResultsByRestIds returned duplicate tweet ID: ${unavailableId}`
          );
        }
        claimedIds.add(unavailableId);
      }
      if (unavailableId) {
        unavailableIdSet.add(unavailableId);
      }
      continue;
    }

    if (!resultId || !isParseableTweetResult(result, typename)) {
      continue;
    }

    const tweet = parseTweet(result as RawTweetResult);
    if (!tweet || tweet.id !== resultId) {
      continue;
    }
    tweetsById.set(tweet.id, tweet);
  }

  const tweets = requestedIds
    .map((id) => tweetsById.get(id))
    .filter((tweet): tweet is Tweet => tweet !== undefined);
  const unavailableIds = requestedIds.filter((id) => unavailableIdSet.has(id));
  const unresolvedIds = requestedIds.filter(
    (id) => !tweetsById.has(id) && !unavailableIdSet.has(id)
  );

  return { tweets, unavailableIds, unresolvedIds };
}
