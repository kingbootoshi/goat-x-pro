# goat-x-pro

A lightweight X (Twitter) scraper using the X Pro (TweetDeck) endpoints.

Built with Bun and TypeScript. Uses native `fetch` - no browser automation.

## Features

- **Search**: Search for tweets with pagination
- **List Timeline**: Get tweets from a list with pagination
- **Cookie Auth**: Uses `cookies.json` for authentication
- **TypeScript**: Full type definitions
- **Minimal**: No browser automation, just fetch

## Installation

```bash
bun install
```

## Setup

1. Log in to https://x.com in your browser
2. Open DevTools (F12) → Application tab → Cookies → x.com
3. Copy `auth_token` and `ct0` values
4. Create `cookies.json`:

```json
[
  {
    "name": "auth_token",
    "value": "YOUR_AUTH_TOKEN_HERE",
    "domain": ".x.com",
    "path": "/"
  },
  {
    "name": "ct0",
    "value": "YOUR_CT0_TOKEN_HERE",
    "domain": ".x.com",
    "path": "/"
  }
]
```

## Usage

### Basic Example

```typescript
import { XProClient } from 'goat-x-pro';

const client = new XProClient({
  cookiesPath: './cookies.json',
});

await client.login();
console.log(`Logged in as @${client.user?.username}`);

// Search for tweets
const tweets = await client.search('SpaceX', { count: 50 });
console.log(`Found ${tweets.length} tweets`);

// Get list timeline
const listTweets = await client.getListTimeline('123456789', { count: 50 });
console.log(`Found ${listTweets.length} list tweets`);
```

### Search Options

```typescript
const tweets = await client.search('your query', {
  count: 20,           // Number of tweets to fetch (will paginate automatically)
  product: 'Latest',   // 'Top', 'Latest', 'People', 'Photos', 'Videos'
});
```

### Manual Pagination

```typescript
let cursor: string | undefined;

while (true) {
  const result = await client.searchPage('query', {
    count: 20,
    cursor,
  });

  console.log(`Got ${result.tweets.length} tweets`);

  if (!result.nextCursor) break;
  cursor = result.nextCursor;
}
```

### List Timeline

```typescript
const tweets = await client.getListTimeline('LIST_ID', {
  count: 50,
  includePromotedContent: false,
});
```

## API Reference

### `XProClient`

#### Constructor

```typescript
new XProClient({
  cookiesPath?: string;  // Path to cookies.json
  cookies?: Cookie[];    // Direct cookies array
  proxy?: string;        // Proxy URL (TODO)
  debug?: boolean;       // Enable debug logging
})
```

#### Methods

| Method | Description |
|--------|-------------|
| `login()` | Authenticate and verify session |
| `search(query, options)` | Search tweets with auto-pagination |
| `searchPage(query, options)` | Get single page of search results |
| `getListTimeline(listId, options)` | Get list tweets with auto-pagination |
| `getListTimelinePage(listId, options)` | Get single page of list tweets |
| `isLoggedIn()` | Check if authenticated |
| `getRateLimit(endpoint)` | Get rate limit info for endpoint |

### `Tweet` Type

```typescript
interface Tweet {
  id: string;
  text: string;
  username: string;
  name: string;
  userId: string;
  createdAt: string;
  timestamp: number;
  likes: number;
  retweets: number;
  replies: number;
  quotes: number;
  bookmarks: number;
  views: number;
  isReply: boolean;
  isRetweet: boolean;
  isQuoted: boolean;
  urls: string[];
  hashtags: string[];
  mentions: Mention[];
  photos: Photo[];
  videos: Video[];
  quotedTweet?: Tweet;
  retweetedTweet?: Tweet;
}
```

## Run Example

```bash
bun run examples/basic.ts
```

## Development

```bash
# Install dependencies
bun install

# Run tests
bun test

# Build
bun run build
```

## Notes

- This library uses the X Pro (TweetDeck) endpoints which are less protected than the main API
- Always respect rate limits
- Keep your cookies secure and never commit them

## License

MIT
