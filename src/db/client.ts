import {neon} from '@neondatabase/serverless'
import type {PgDatabase, PgQueryResultHKT} from 'drizzle-orm/pg-core'
import {drizzle} from 'drizzle-orm/neon-http'
import * as schema from './schema'

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>

let cached: {url: string; db: Db} | undefined

/** Drizzle over Neon's HTTP driver, reused across requests in the same function instance. */
export function getDb(databaseUrl: string): Db {
  if (cached?.url !== databaseUrl) {
    cached = {url: databaseUrl, db: drizzle({client: neon(databaseUrl), schema, casing: 'snake_case'})}
  }
  return cached.db
}
