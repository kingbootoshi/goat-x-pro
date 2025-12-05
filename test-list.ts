/**
 * Test script for list timeline
 */

import { XProClient, setLogLevel } from './src';

const LIST_ID = process.env.LIST_ID ?? '1697015778342785371';
const COUNT = 50;
const DEBUG_MODE = process.env.DEBUG !== '0';

async function main() {
  console.log('='.repeat(60));
  console.log('goat-x-pro List Timeline Test');
  console.log('='.repeat(60));
  console.log();

  if (DEBUG_MODE) {
    setLogLevel('debug');
  }

  const client = new XProClient({
    cookiesPath: './cookies.json',
    debug: DEBUG_MODE,
  });

  // Login
  console.log('Logging in...');
  await client.login();
  console.log(`Logged in as @${client.user?.username}`);
  console.log();

  // Get list timeline
  console.log(`Fetching ${COUNT} tweets from list ${LIST_ID}...`);
  console.log('-'.repeat(60));

  const startTime = Date.now();
  const tweets = await client.getListTimeline(LIST_ID, { count: COUNT });
  const elapsed = Date.now() - startTime;

  console.log();
  console.log(`Found ${tweets.length} tweets in ${elapsed}ms`);
  console.log();

  // Log first tweet raw data for debugging
  if (tweets.length > 0) {
    console.log('='.repeat(60));
    console.log('RAW TWEET DATA (first tweet for debugging):');
    console.log('='.repeat(60));
    console.log(JSON.stringify(tweets[0], null, 2));
    console.log();
  }

  // Display tweets
  console.log('='.repeat(60));
  console.log('TWEETS');
  console.log('='.repeat(60));

  for (let i = 0; i < Math.min(tweets.length, 20); i++) {
    const tweet = tweets[i];
    const text = tweet.text.replace(/\n/g, ' ').slice(0, 100);

    console.log();
    console.log(`[${i + 1}] @${tweet.username || '[NO USERNAME]'} (${tweet.name || '[NO NAME]'}) [userId: ${tweet.userId}]`);
    console.log(`    ${text}${tweet.text.length > 100 ? '...' : ''}`);
    console.log(`    ❤️ ${tweet.likes} | 🔁 ${tweet.retweets} | 💬 ${tweet.replies} | 👁️ ${tweet.views}`);
  }

  if (tweets.length > 20) {
    console.log();
    console.log(`... and ${tweets.length - 20} more tweets`);
  }

  console.log();
  console.log('='.repeat(60));
  console.log('SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total tweets: ${tweets.length}`);
  console.log(`With username: ${tweets.filter(t => t.username).length}`);
  console.log(`Without username: ${tweets.filter(t => !t.username).length}`);
  console.log();
  console.log('Done!');
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
