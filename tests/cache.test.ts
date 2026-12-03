import {expect, test} from 'vitest'
import {publicPageHeaders} from '../src/lib/cache'

test('CDN caches the public page for at most 5 minutes, browsers not at all', () => {
  expect(publicPageHeaders()).toEqual({
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Netlify-CDN-Cache-Control': 'public, s-maxage=300',
    'Netlify-Cache-Tag': 'filterizer-public',
  })
})
