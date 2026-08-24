/**
 * Full API test - verifies all new endpoints work
 */

import { XProClient } from './src';

async function main() {
  const client = new XProClient({
    cookiesPath: './cookies.json',
    debug: true,
  });

  console.log('=== GoXPro Full API Test ===\n');

  // 1. Login
  console.log('1. Logging in...');
  const user = await client.login();
  console.log(`   Logged in as: @${user.username} (${user.name})`);
  console.log(`   Followers: ${user.followersCount}, Following: ${user.followingCount}\n`);

  // 2. Get Home Timeline
  console.log('2. Fetching home timeline (5 tweets)...');
  const homeTweets = await client.getHomeTimeline({ count: 5 });
  console.log(`   Got ${homeTweets.length} tweets from home timeline:`);
  for (const tweet of homeTweets.slice(0, 3)) {
    console.log(`   - @${tweet.username}: ${tweet.text.slice(0, 60)}...`);
  }
  console.log();

  // 3. Get Home Latest Timeline
  console.log('3. Fetching home latest timeline (5 tweets)...');
  const latestTweets = await client.getHomeLatestTimeline({ count: 5 });
  console.log(`   Got ${latestTweets.length} tweets from latest timeline\n`);

  // 4. Get User Profile
  console.log('4. Looking up user @elonmusk...');
  try {
    const elon = await client.getUserByUsername('elonmusk');
    console.log(`   Found: ${elon.name} (@${elon.username})`);
    console.log(`   Followers: ${elon.followersCount.toLocaleString()}, Tweets: ${elon.tweetsCount.toLocaleString()}\n`);
  } catch (e) {
    console.log(`   Error: ${(e as Error).message}\n`);
  }

  // 5. Get User Tweets
  console.log('5. Fetching own tweets (3 tweets)...');
  const myTweets = await client.getUserTweets(user.id, { count: 3 });
  console.log(`   Got ${myTweets.length} tweets:`);
  for (const tweet of myTweets) {
    console.log(`   - ${tweet.text.slice(0, 60)}... (${tweet.likes} likes)`);
  }
  console.log();

  // 6. Get Notifications
  console.log('6. Fetching notifications (5)...');
  try {
    const notifications = await client.getNotifications({ count: 5 });
    console.log(`   Got ${notifications.length} notifications:`);
    for (const notif of notifications.slice(0, 3)) {
      console.log(`   - ${notif.type} from @${notif.fromUser.username}`);
    }
  } catch (e) {
    console.log(`   Error: ${(e as Error).message}`);
  }
  console.log();

  // 7. Search
  console.log('7. Searching for "bitcoin" (3 tweets)...');
  const searchResults = await client.search('bitcoin', { count: 3 });
  console.log(`   Found ${searchResults.length} tweets\n`);

  // 8. Get Tweet Detail (use first home tweet)
  if (homeTweets.length > 0) {
    console.log('8. Getting tweet detail with replies...');
    try {
      const detail = await client.getTweetDetail(homeTweets[0].id);
      console.log(`   Tweet: ${detail.tweet.text.slice(0, 50)}...`);
      console.log(`   Replies: ${detail.replies.length}`);
    } catch (e) {
      console.log(`   Error: ${(e as Error).message}`);
    }
    console.log();
  }

  console.log('=== All Read Operations Complete ===\n');

  // Summary of available write operations (not executing)
  console.log('Available Write Operations (not tested to avoid side effects):');
  console.log('  - client.likeTweet(tweetId)');
  console.log('  - client.unlikeTweet(tweetId)');
  console.log('  - client.retweet(tweetId)');
  console.log('  - client.unretweet(tweetId)');
  console.log('  - client.bookmarkTweet(tweetId)');
  console.log('  - client.unbookmarkTweet(tweetId)');
  console.log('  - client.createTweet({ text, replyTo?, mediaIds?, quoteTweetId? })');
  console.log('  - client.deleteTweet(tweetId)');
  console.log('  - client.reply(tweetId, text)');
  console.log('  - client.followUser(userId)');
  console.log('  - client.unfollowUser(userId)');
}

main().catch(console.error);
