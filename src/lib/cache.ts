import {purgeCache} from '@netlify/cache'

export const PUBLIC_PAGE_CACHE_TAG = 'filterizer-public'
/** Upper bound on how stale the public page can be, including just after New York midnight. */
export const PUBLIC_PAGE_CDN_MAX_AGE_SECONDS = 300

export function publicPageHeaders(): Record<string, string> {
  return {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Netlify-CDN-Cache-Control': `public, s-maxage=${PUBLIC_PAGE_CDN_MAX_AGE_SECONDS}`,
    'Netlify-Cache-Tag': PUBLIC_PAGE_CACHE_TAG,
  }
}

/** Drops the cached public page after an admin edit. A failure only delays the update by the max age. */
export async function purgePublicPage(): Promise<void> {
  try {
    await purgeCache({tags: [PUBLIC_PAGE_CACHE_TAG]})
  } catch (error) {
    console.error('Could not purge the public page cache', error)
  }
}
