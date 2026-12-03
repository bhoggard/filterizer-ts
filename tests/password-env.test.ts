import {mkdtempSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadEnv} from 'vite'
import {expect, test} from 'vitest'
import {hashPassword, verifyPassword} from '../src/lib/auth'

test('a fresh password hash survives being pasted unquoted into .env.local', async () => {
  const stored = await hashPassword('correct horse')
  const dir = mkdtempSync(join(tmpdir(), 'filterizer-env-'))
  writeFileSync(join(dir, '.env.local'), `ADMIN_PASSWORD_HASH=${stored}\n`)
  const loaded = loadEnv('development', dir, '').ADMIN_PASSWORD_HASH
  expect(loaded).toBe(stored)
  expect(await verifyPassword('correct horse', loaded)).toBe(true)
})
