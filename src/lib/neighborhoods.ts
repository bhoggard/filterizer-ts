import {and, count, eq, ne, sql} from 'drizzle-orm'
import type {Db} from '../db/client'
import {type Neighborhood, neighborhoods, venues} from '../db/schema'
import {byName} from './sort'
import {type DeleteResult, MESSAGES, type NeighborhoodInput, type SaveResult, blockedDelete} from './validation'

export async function listNeighborhoods(db: Db): Promise<(Neighborhood & {venueCount: number})[]> {
  return db
    .select({id: neighborhoods.id, name: neighborhoods.name, venueCount: count(venues.id)})
    .from(neighborhoods)
    .leftJoin(venues, eq(venues.neighborhoodId, neighborhoods.id))
    .groupBy(neighborhoods.id)
    .orderBy(...byName(neighborhoods.name))
}

export async function getNeighborhood(db: Db, id: string): Promise<Neighborhood | undefined> {
  const [row] = await db.select().from(neighborhoods).where(eq(neighborhoods.id, id))
  return row
}

export async function saveNeighborhood(db: Db, input: NeighborhoodInput, id?: string): Promise<SaveResult<Neighborhood>> {
  const sameName = sql`lower(${neighborhoods.name}) = lower(${input.name})`
  const [clash] = await db
    .select({id: neighborhoods.id})
    .from(neighborhoods)
    .where(id ? and(sameName, ne(neighborhoods.id, id)) : sameName)
  if (clash) return {ok: false, errors: {name: MESSAGES.duplicateNeighborhood}}

  const [row] = id
    ? await db.update(neighborhoods).set(input).where(eq(neighborhoods.id, id)).returning()
    : await db.insert(neighborhoods).values(input).returning()
  if (!row) throw new Error(`Neighborhood ${id} not found`)
  return {ok: true, value: row}
}

export async function deleteNeighborhood(db: Db, id: string): Promise<DeleteResult> {
  const neighborhood = await getNeighborhood(db, id)
  if (!neighborhood) return {ok: true}
  const [{n}] = await db.select({n: count()}).from(venues).where(eq(venues.neighborhoodId, id))
  if (n > 0) return blockedDelete(neighborhood.name, n, 'venue')
  await db.delete(neighborhoods).where(eq(neighborhoods.id, id))
  return {ok: true}
}
