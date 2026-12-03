import {type AnyColumn, type SQL, asc, sql} from 'drizzle-orm'

/** Alphabetical order that ignores capitalization ("apexart" before "Bitforms"), whatever the database collation. */
export function byName(column: AnyColumn): [SQL, SQL] {
  return [asc(sql`lower(${column})`), asc(column)]
}
