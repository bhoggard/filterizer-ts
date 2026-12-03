import {PGlite} from '@electric-sql/pglite'
import {drizzle} from 'drizzle-orm/pglite'
import {migrate} from 'drizzle-orm/pglite/migrator'
import type {Db} from '../../src/db/client'
import * as schema from '../../src/db/schema'

/** A fresh in-memory Postgres with every migration in ./drizzle applied. */
export async function createTestDb(): Promise<Db> {
  const db = drizzle({client: new PGlite(), schema, casing: 'snake_case'})
  await migrate(db, {migrationsFolder: 'drizzle'})
  return db
}
