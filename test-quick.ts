/**
 * Quick API test - minimal calls to avoid rate limits
 */

import { XProClient } from './src';

async function main() {
  const client = new XProClient({
    cookiesPath: './cookies.json',
  });

  console.log('=== GoXPro Quick Test ===\n');

  // 1. Login
  console.log('1. Logging in...');
  const user = await client.login();
  console.log(`   OK - @${user.username}\n`);

  // 2. Home Timeline (already tested, skip)
  console.log('2. Home timeline... (skipping, already tested)\n');

  // 3. Get User Profile - this was failing
  console.log('3. Looking up @elonmusk...');
  try {
    const elon = await client.getUserByUsername('elonmusk');
    console.log(`   OK - ${elon.name} (@${elon.username})`);
    console.log(`   Followers: ${elon.followersCount.toLocaleString()}\n`);
  } catch (e) {
    console.log(`   FAILED: ${(e as Error).message}\n`);
  }

  // 4. Search
  console.log('4. Searching "bitcoin" (2 tweets)...');
  const results = await client.search('bitcoin', { count: 2 });
  console.log(`   OK - Found ${results.length} tweets\n`);

  // 5. Get Tweet Detail
  if (results.length > 0) {
    console.log('5. Getting tweet detail...');
    try {
      const detail = await client.getTweetDetail(results[0].id);
      console.log(`   OK - Tweet has ${detail.replies.length} replies\n`);
    } catch (e) {
      console.log(`   FAILED: ${(e as Error).message}\n`);
    }
  }

  console.log('=== Summary ===');
  console.log('Full API surface available:');
  console.log('  READ:  search, getListTimeline, getUserByUsername, getUserTweets,');
  console.log('         getTweetDetail, getHomeTimeline, getHomeLatestTimeline, getNotifications');
  console.log('  WRITE: likeTweet, unlikeTweet, retweet, unretweet, bookmarkTweet, unbookmarkTweet,');
  console.log('         createTweet, deleteTweet, reply, followUser, unfollowUser');
}

main().catch(console.error);
