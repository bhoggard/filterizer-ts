import {asc, count, eq} from 'drizzle-orm'
import type {Db} from '../db/client'
import {type Venue, events, neighborhoods, venues} from '../db/schema'
import {getNeighborhood} from './neighborhoods'
import {byName} from './sort'
import {type DeleteResult, MESSAGES, type SaveResult, type VenueInput, blockedDelete} from './validation'

export type VenueRow = Venue & {neighborhoodName: string; showCount: number}
export type VenueOptionGroup = {neighborhood: string; venues: {id: string; name: string; address: string}[]}

export async function listVenues(db: Db): Promise<VenueRow[]> {
  return db
    .select({
      id: venues.id,
      name: venues.name,
      neighborhoodId: venues.neighborhoodId,
      address: venues.address,
      website: venues.website,
      neighborhoodName: neighborhoods.name,
      showCount: count(events.id),
    })
    .from(venues)
    .innerJoin(neighborhoods, eq(venues.neighborhoodId, neighborhoods.id))
    .leftJoin(events, eq(events.venueId, venues.id))
    .groupBy(venues.id, neighborhoods.id)
    .orderBy(...byName(neighborhoods.name), ...byName(venues.name), asc(venues.address))
}

export async function getVenue(db: Db, id: string): Promise<Venue | undefined> {
  const [row] = await db.select().from(venues).where(eq(venues.id, id))
  return row
}

export async function saveVenue(db: Db, input: VenueInput, id?: string): Promise<SaveResult<Venue>> {
  if (!(await getNeighborhood(db, input.neighborhoodId))) {
    return {ok: false, errors: {neighborhoodId: MESSAGES.chooseNeighborhood}}
  }
  const [row] = id
    ? await db.update(venues).set(input).where(eq(venues.id, id)).returning()
    : await db.insert(venues).values(input).returning()
  if (!row) throw new Error(`Venue ${id} not found`)
  return {ok: true, value: row}
}

export async function deleteVenue(db: Db, id: string): Promise<DeleteResult> {
  const venue = await getVenue(db, id)
  if (!venue) return {ok: true}
  const [{n}] = await db.select({n: count()}).from(events).where(eq(events.venueId, id))
  if (n > 0) return blockedDelete(venue.name, n, 'show')
  await db.delete(venues).where(eq(venues.id, id))
  return {ok: true}
}

/** Venues for the show form's picker, grouped by neighborhood; addresses tell same-named venues apart. */
export async function listVenueOptions(db: Db): Promise<VenueOptionGroup[]> {
  const rows = await listVenues(db)
  const groups: VenueOptionGroup[] = []
  for (const row of rows) {
    let group = groups.at(-1)
    if (group?.neighborhood !== row.neighborhoodName) {
      group = {neighborhood: row.neighborhoodName, venues: []}
      groups.push(group)
    }
    group.venues.push({id: row.id, name: row.name, address: row.address})
  }
  return groups
}
