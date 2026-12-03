import {expect, test} from 'vitest'
import {
  SESSION_MAX_AGE_SECONDS,
  createSessionToken,
  hashPassword,
  isProtectedAdminPath,
  safeAdminRedirect,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/auth'

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)

test('password round-trip', async () => {
  const stored = await hashPassword('correct horse')
  expect(stored).toMatch(/^scrypt:[\w-]+:[\w-]+$/)
  expect(await verifyPassword('correct horse', stored)).toBe(true)
  expect(await verifyPassword('wrong', stored)).toBe(false)
})

test('two hashes of the same password differ (random salt)', async () => {
  expect(await hashPassword('same')).not.toBe(await hashPassword('same'))
})

test.each(['', 'plaintext', 'scrypt:only-one-part', 'bcrypt:a:b', 'scrypt::', 'scrypt:c2FsdA:c2hvcnQ', 'scrypt$c2FsdA$c2hvcnQ'])(
  'malformed stored hash %j is rejected',
  async stored => {
    expect(await verifyPassword('x', stored)).toBe(false)
  },
)

test('session tokens', () => {
  expect(SESSION_MAX_AGE_SECONDS).toBe(2592000)
  const now = 1_800_000_000_000
  const token = createSessionToken(A, now)
  expect(verifySessionToken(token, A, now + 1000)).toBe(true)
  expect(verifySessionToken(token, A, now + SESSION_MAX_AGE_SECONDS * 1000 + 1)).toBe(false)
  expect(verifySessionToken(token, B, now)).toBe(false)
  expect(verifySessionToken(token.replace(/^\d/, '9'), A, now)).toBe(false)
})

test.each([undefined, '', 'abc', '1.2.3', '.sig', '123.', 'NaN.abc'])('malformed token %j is rejected', token => {
  expect(verifySessionToken(token, A)).toBe(false)
})

test.each([
  ['/admin', true],
  ['/admin/', true],
  ['/admin/shows', true],
  ['/admin/login', false],
  ['/admin/login/', false],
  ['/administrator', false],
  ['/', false],
])('isProtectedAdminPath(%j) is %j', (path, expected) => {
  expect(isProtectedAdminPath(path)).toBe(expected)
})

test.each([
  ['/admin/venues/abc', '/admin/venues/abc'],
  [null, '/admin/shows'],
  ['https://evil.example/admin', '/admin/shows'],
  ['//evil.example/admin', '/admin/shows'],
  ['/administrator', '/admin/shows'],
  ['/admin/login', '/admin/shows'],
])('safeAdminRedirect(%j) is %j', (next, expected) => {
  expect(safeAdminRedirect(next)).toBe(expected)
})

test.each(['', 'short-secret'])('a session secret of %j is refused rather than used', secret => {
  expect(() => createSessionToken(secret)).toThrow(/SESSION_SECRET/)
  expect(() => verifySessionToken('1.abc', secret)).toThrow(/SESSION_SECRET/)
})
