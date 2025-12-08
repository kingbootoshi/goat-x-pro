/**
 * Test script for goat-x-pro search
 *
 * Usage:
 *   bun run tests/search.test.ts
 *
 * With proxy:
 *   PROXY="host:port:user:pass" bun run tests/search.test.ts
 *
 * With custom search query:
 *   QUERY="your search term" bun run tests/search.test.ts
 */

import { XProClient, setLogLevel } from '../src';

// Configuration
const SEARCH_QUERY = process.env.QUERY ?? '$SURGE';
const SEARCH_COUNT = 50;
const PROXY = process.env.PROXY; // Format: host:port:username:password
const DEBUG_MODE = process.env.DEBUG !== '0'; // Enable debug by default, set DEBUG=0 to disable

async function main() {
  console.log('='.repeat(60));
  console.log('goat-x-pro Test Script');
  console.log('='.repeat(60));
  console.log();

  // Enable debug logging
  if (DEBUG_MODE) {
    setLogLevel('debug');
  }

  // Create client
  const clientConfig: { cookiesPath: string; proxy?: string; debug?: boolean } = {
    cookiesPath: './cookies.json',
    debug: DEBUG_MODE,
  };

  if (PROXY) {
    clientConfig.proxy = PROXY;
    console.log(`Proxy: ${PROXY.split(':').slice(0, 2).join(':')}:****`);
  } else {
    console.log('Proxy: None (set PROXY env var to use)');
  }

  console.log(`Search Query: "${SEARCH_QUERY}"`);
  console.log(`Count: ${SEARCH_COUNT}`);
  console.log(`Debug: ${DEBUG_MODE ? 'Enabled (set DEBUG=0 to disable)' : 'Disabled'}`);
  console.log();

  const client = new XProClient(clientConfig);

  // Login
  console.log('Logging in...');
  const startLogin = Date.now();

  try {
    await client.login();
  } catch (error) {
    console.error('Login failed:', (error as Error).message);
    console.error('\nMake sure cookies.json exists with valid auth_token and ct0 cookies.');
    process.exit(1);
  }

  const loginTime = Date.now() - startLogin;
  console.log(`Logged in as @${client.user?.username} (${loginTime}ms)`);
  console.log();

  // Search with auto-pagination
  console.log(`Searching for "${SEARCH_QUERY}" (${SEARCH_COUNT} tweets)...`);
  console.log('-'.repeat(60));

  const startSearch = Date.now();
  const tweets = await client.search(SEARCH_QUERY, {
    count: SEARCH_COUNT,
    product: 'Latest',
  });
  const searchTime = Date.now() - startSearch;

  console.log();
  console.log(`Found ${tweets.length} tweets in ${searchTime}ms`);
  console.log(`Rate: ${(tweets.length / (searchTime / 1000)).toFixed(1)} tweets/sec`);
  console.log();

  // Display tweets
  console.log('='.repeat(60));
  console.log('TWEETS');
  console.log('='.repeat(60));

  for (let i = 0; i < tweets.length; i++) {
    const tweet = tweets[i];
    const text = tweet.text.replace(/\n/g, ' ').slice(0, 100);

    console.log();
    console.log(`[${i + 1}] @${tweet.username} (${tweet.name})`);
    console.log(`    ${text}${tweet.text.length > 100 ? '...' : ''}`);
    console.log(`    ${tweet.likes} | ${tweet.retweets} | ${tweet.replies} replies | ${tweet.views} views`);
    console.log(`    ${tweet.createdAt}`);

    if (tweet.photos.length > 0) {
      console.log(`    [${tweet.photos.length} photo(s)]`);
    }
    if (tweet.videos.length > 0) {
      console.log(`    [${tweet.videos.length} video(s)]`);
    }
    if (tweet.isRetweet) {
      console.log(`    [Retweet of @${tweet.retweetedTweet?.username}]`);
    }
    if (tweet.isQuoted) {
      console.log(`    [Quote of @${tweet.quotedTweet?.username}]`);
    }
  }

  console.log();
  console.log('='.repeat(60));
  console.log('SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total tweets: ${tweets.length}`);
  console.log(`Retweets: ${tweets.filter((t) => t.isRetweet).length}`);
  console.log(`Replies: ${tweets.filter((t) => t.isReply).length}`);
  console.log(`With photos: ${tweets.filter((t) => t.photos.length > 0).length}`);
  console.log(`With videos: ${tweets.filter((t) => t.videos.length > 0).length}`);
  console.log(`Total likes: ${tweets.reduce((sum, t) => sum + t.likes, 0)}`);
  console.log(`Total retweets: ${tweets.reduce((sum, t) => sum + t.retweets, 0)}`);
  console.log();
  console.log('Done!');
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
