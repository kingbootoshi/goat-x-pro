/**
 * User/Profile parser for X Pro API
 */

import type { Profile, RawUserResult } from '../types';

/**
 * Parse raw user result into Profile
 */
export function parseUser(raw: RawUserResult | undefined): Profile | null {
  if (!raw) {
    return null;
  }

  const restId = raw.rest_id;
  if (!restId) {
    return null;
  }

  const screenName = raw.core?.screen_name ?? '';
  const name = raw.core?.name ?? '';

  if (!screenName && !name) {
    return null;
  }

  const avatarShape: 'Circle' | 'Square' = raw.profile_image_shape === 'Square' ? 'Square' : 'Circle';

  return {
    id: restId,
    username: screenName,
    name: name,
    description: raw.legacy?.description,
    location: raw.legacy?.location,
    url: raw.legacy?.url,
    avatarUrl: raw.avatar?.image_url ?? 'https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png',
    avatarShape,
    bannerUrl: raw.legacy?.profile_banner_url,
    createdAt: raw.core?.created_at,
    isProtected: raw.privacy?.protected ?? false,
    isVerified: raw.verification?.verified ?? false,
    isBlueVerified: raw.is_blue_verified ?? false,

    followersCount: raw.legacy?.followers_count ?? 0,
    followingCount: raw.legacy?.friends_count ?? 0,
    tweetsCount: raw.legacy?.statuses_count ?? 0,
    likesCount: raw.legacy?.favourites_count ?? 0,
    listedCount: raw.legacy?.listed_count ?? 0,
    mediaCount: raw.legacy?.media_count ?? 0,

    following: raw.relationship_perspectives?.following,
    followedBy: raw.relationship_perspectives?.followed_by,
    blocking: raw.relationship_perspectives?.blocking,
    muting: raw.relationship_perspectives?.muting,
    canDm: raw.dm_permissions?.can_dm,

    pinnedTweetIds: raw.legacy?.pinned_tweet_ids_str ?? [],
  };
}
