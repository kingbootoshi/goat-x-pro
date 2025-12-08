/**
 * Raw API response debug script
 * Logs the actual response structure to understand user data path
 */

import { XProClient, GRAPHQL_FEATURES, BASE_HEADERS, ENDPOINTS } from '../src';

async function main() {
  console.log('='.repeat(60));
  console.log('Raw API Response Debug');
  console.log('='.repeat(60));
  console.log();

  const client = new XProClient({
    cookiesPath: './cookies.json',
  });

  await client.login();
  console.log(`Logged in as @${client.user?.username}`);
  console.log();

  // Make a raw search request
  const variables = {
    rawQuery: 'SpaceX',
    count: 2,
    querySource: 'advanced_search_page',
    product: 'Latest',
    includePromotedContent: false,
  };

  const params = new URLSearchParams({
    variables: JSON.stringify(variables),
    features: JSON.stringify(GRAPHQL_FEATURES),
  });

  const url = `${ENDPOINTS.SEARCH_TIMELINE}?${params.toString()}`;

  // Access private auth via casting
  const auth = (client as any).auth;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      ...BASE_HEADERS,
      'x-csrf-token': auth.csrfToken,
      cookie: auth.cookieString,
    },
  });

  const data = await response.json();

  // Navigate to first tweet
  const instructions = data?.data?.search_by_raw_query?.search_timeline?.timeline?.instructions ?? [];
  const addEntries = instructions.find((i: any) => i.type === 'TimelineAddEntries');
  const entries = addEntries?.entries ?? [];

  console.log('='.repeat(60));
  console.log('FIRST TWEET ENTRY (RAW):');
  console.log('='.repeat(60));

  for (const entry of entries) {
    if (entry.entryId?.startsWith('tweet-')) {
      const tweetResult = entry.content?.itemContent?.tweet_results?.result;

      console.log('\n--- Entry ID:', entry.entryId);
      console.log('\n--- __typename:', tweetResult?.__typename);
      console.log('\n--- rest_id:', tweetResult?.rest_id);

      console.log('\n--- core.user_results.result:');
      console.log(JSON.stringify(tweetResult?.core?.user_results?.result, null, 2));

      console.log('\n--- legacy (partial):');
      const legacy = tweetResult?.legacy;
      console.log({
        id_str: legacy?.id_str,
        full_text: legacy?.full_text?.slice(0, 100),
        user_id_str: legacy?.user_id_str,
        created_at: legacy?.created_at,
      });

      // Check if there's a different user path
      console.log('\n--- All keys in tweetResult:');
      console.log(Object.keys(tweetResult ?? {}));

      console.log('\n--- Full tweetResult.core:');
      console.log(JSON.stringify(tweetResult?.core, null, 2));

      break; // Just show first tweet
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log('Done!');
}

main().catch(console.error);
