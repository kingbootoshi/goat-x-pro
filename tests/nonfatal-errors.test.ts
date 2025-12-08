/**
 * Test script for non-fatal GraphQL error handling
 *
 * Tests searches that commonly trigger NonFatal errors from X's API
 * (e.g., missing author_community_relationship data)
 *
 * Usage:
 *   bun run tests/nonfatal-errors.test.ts
 *
 * These searches ($GATSBY, $BIDEN) are known to sometimes return tweets
 * where optional fields like community_results cannot be fetched.
 * The fix ensures we don't throw on NonFatal errors.
 */

import { XProClient, setLogLevel } from '../src';

const TEST_QUERIES = ['$GATSBY', '$BIDEN'];
const SEARCH_COUNT = 50;
const DEBUG_MODE = true; // Always debug for this test

interface TestResult {
  query: string;
  success: boolean;
  tweetCount: number;
  duration: number;
  error?: string;
}

async function main() {
  console.log('='.repeat(60));
  console.log('Non-Fatal GraphQL Error Handling Test');
  console.log('='.repeat(60));
  console.log();
  console.log('This test verifies that searches returning NonFatal GraphQL');
  console.log('errors (e.g., missing community_results) complete successfully.');
  console.log();

  // Enable debug logging to see non-fatal error messages
  setLogLevel('debug');

  const client = new XProClient({
    cookiesPath: './cookies.json',
    debug: DEBUG_MODE,
  });

  // Login
  console.log('Logging in...');
  try {
    await client.login();
  } catch (error) {
    console.error('Login failed:', (error as Error).message);
    console.error('\nMake sure cookies.json exists with valid auth_token and ct0 cookies.');
    process.exit(1);
  }
  console.log(`Logged in as @${client.user?.username}`);
  console.log();

  const results: TestResult[] = [];

  // Test each query
  for (const query of TEST_QUERIES) {
    console.log('='.repeat(60));
    console.log(`Testing: ${query}`);
    console.log('='.repeat(60));

    const startTime = Date.now();
    let result: TestResult;

    try {
      const tweets = await client.search(query, {
        count: SEARCH_COUNT,
        product: 'Latest',
      });

      const duration = Date.now() - startTime;
      result = {
        query,
        success: true,
        tweetCount: tweets.length,
        duration,
      };

      console.log();
      console.log(`SUCCESS: Found ${tweets.length} tweets in ${duration}ms`);

      // Show a few sample tweets
      const samples = tweets.slice(0, 3);
      for (const tweet of samples) {
        const text = tweet.text.replace(/\n/g, ' ').slice(0, 80);
        console.log(`  - @${tweet.username}: ${text}...`);
      }
    } catch (error) {
      const duration = Date.now() - startTime;
      result = {
        query,
        success: false,
        tweetCount: 0,
        duration,
        error: (error as Error).message,
      };

      console.log();
      console.log(`FAILED: ${(error as Error).message}`);
    }

    results.push(result);
    console.log();

    // Small delay between requests
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  // Summary
  console.log('='.repeat(60));
  console.log('TEST SUMMARY');
  console.log('='.repeat(60));
  console.log();

  const passed = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;

  for (const result of results) {
    const status = result.success ? 'PASS' : 'FAIL';
    const details = result.success
      ? `${result.tweetCount} tweets in ${result.duration}ms`
      : result.error;
    console.log(`[${status}] ${result.query}: ${details}`);
  }

  console.log();
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log();

  if (failed > 0) {
    console.log('Some tests failed. If you see "GraphQL request failed" errors,');
    console.log('the non-fatal error fix may not be working correctly.');
    process.exit(1);
  }

  console.log('All tests passed! Non-fatal GraphQL errors are being handled correctly.');
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
