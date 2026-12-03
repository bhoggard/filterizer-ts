import {createHmac, randomBytes, scrypt, timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>

export const SESSION_COOKIE = 'filterizer_session'
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30

const KEY_LENGTH = 64
const SALT_LENGTH = 16

/**
 * Hashes a password as `scrypt:<salt>:<key>` (base64url).
 * No `$` on purpose: Vite expands `$name` in .env files, which would corrupt the hash.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH)
  const key = await scryptAsync(password, salt, KEY_LENGTH)
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`
}

/** Checks a password against a stored hash; any malformed hash simply fails. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltText, keyText, ...rest] = stored.split(':')
  if (scheme !== 'scrypt' || !saltText || !keyText || rest.length > 0) return false
  const salt = Buffer.from(saltText, 'base64url')
  const expected = Buffer.from(keyText, 'base64url')
  if (salt.length !== SALT_LENGTH || expected.length !== KEY_LENGTH) return false
  const actual = await scryptAsync(password, salt, KEY_LENGTH)
  return timingSafeEqual(actual, expected)
}

export const MIN_SESSION_SECRET_LENGTH = 32

/** Fails closed: an empty or short secret would make session cookies forgeable. */
function assertStrongSecret(secret: string): void {
  if (secret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new Error(`SESSION_SECRET must be at least ${MIN_SESSION_SECRET_LENGTH} characters`)
  }
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

/** A session token: `<expiresMs>.<HMAC of expiresMs>`. */
export function createSessionToken(secret: string, nowMs: number = Date.now()): string {
  assertStrongSecret(secret)
  const expires = String(nowMs + SESSION_MAX_AGE_SECONDS * 1000)
  return `${expires}.${sign(expires, secret)}`
}

export function verifySessionToken(token: string | undefined, secret: string, nowMs: number = Date.now()): boolean {
  assertStrongSecret(secret)
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [expires, signature] = parts
  if (!/^\d+$/.test(expires) || !signature) return false
  const expected = Buffer.from(sign(expires, secret))
  const given = Buffer.from(signature)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false
  return Number(expires) > nowMs
}

const LOGIN_PATH = '/admin/login'
const DEFAULT_ADMIN_PATH = '/admin/shows'

function isUnderAdmin(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/')
}

function isLoginPath(pathname: string): boolean {
  return pathname === LOGIN_PATH || pathname === `${LOGIN_PATH}/`
}

/** Every /admin page needs a session except the login page itself. */
export function isProtectedAdminPath(pathname: string): boolean {
  return isUnderAdmin(pathname) && !isLoginPath(pathname)
}

/** Where to go after logging in: only same-site /admin paths, never back to the login page. */
export function safeAdminRedirect(next: string | null): string {
  if (!next || !isUnderAdmin(next) || isLoginPath(next)) return DEFAULT_ADMIN_PATH
  return next
}
