/**
 * Basic usage example for goat-x-pro
 */

import { XProClient, setLogLevel } from '../src';

// Enable debug logging (optional)
// setLogLevel('debug');

async function main() {
  // Create client with cookies
  const client = new XProClient({
    cookiesPath: './cookies.json',
    debug: false,
  });

  // Login and verify session
  await client.login();
  console.log(`\n✅ Logged in as @${client.user?.username}\n`);

  // =============================================================================
  // Search Example
  // =============================================================================
  console.log('🔍 Searching for "SpaceX"...');

  const searchResults = await client.search('$GATSBY', {
    count: 50,
    product: 'Latest',
  });

  console.log(`Found ${searchResults.length} tweets:\n`);
  for (const tweet of searchResults.slice(0, 3)) {
    console.log(`  @${tweet.username}: ${tweet.text.slice(0, 80)}...`);
    console.log(`  ❤️ ${tweet.likes} | 🔁 ${tweet.retweets} | 💬 ${tweet.replies}`);
    console.log();
  }

  // =============================================================================
  // Manual Pagination Example
  // =============================================================================
  console.log('\n📄 Manual pagination example...');

  let cursor: string | undefined;
  let page = 1;

  while (page <= 3) {
    const result = await client.searchPage('AI', {
      count: 5,
      product: 'Latest',
      cursor,
    });

    console.log(`  Page ${page}: ${result.tweets.length} tweets`);

    if (!result.nextCursor) {
      console.log('  No more pages');
      break;
    }

    cursor = result.nextCursor;
    page++;
  }

  // =============================================================================
  // List Timeline Example
  // =============================================================================
  // Replace with a real list ID from your account
  const listId = process.env.TEST_LIST_ID;

  if (listId) {
    console.log(`\n📋 Getting list timeline (${listId})...`);

    const listTweets = await client.getListTimeline(listId, {
      count: 5,
    });

    console.log(`Found ${listTweets.length} tweets from list:\n`);
    for (const tweet of listTweets) {
      console.log(`  @${tweet.username}: ${tweet.text.slice(0, 80)}...`);
      console.log();
    }
  } else {
    console.log('\n⚠️  Set TEST_LIST_ID env var to test list timeline');
  }

  console.log('\n✨ Done!');
}

main().catch((err) => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
