import {type SQL, and, asc, desc, eq, gt, gte, lt, lte} from 'drizzle-orm'
import type {Db} from '../db/client'
import {type Show, events, venues} from '../db/schema'
import {getVenue} from './venues'
import {type DeleteResult, MESSAGES, type SaveResult, type ShowInput} from './validation'

export type ShowFilter = 'active' | 'open' | 'upcoming' | 'past' | 'all'
export const SHOW_FILTERS: readonly ShowFilter[] = ['active', 'open', 'upcoming', 'past', 'all']
export type ShowRow = Show & {venueName: string; venueAddress: string}

function filterWhere(filter: ShowFilter, today: string): SQL | undefined {
  switch (filter) {
    case 'active':
      return gte(events.endDate, today)
    case 'open':
      return and(lte(events.startDate, today), gte(events.endDate, today))
    case 'upcoming':
      return gt(events.startDate, today)
    case 'past':
      return lt(events.endDate, today)
    case 'all':
      return undefined
  }
}

export async function listShows(db: Db, filter: ShowFilter, today: string): Promise<ShowRow[]> {
  const newestFirst = filter === 'past' || filter === 'all'
  return db
    .select({
      id: events.id,
      name: events.name,
      venueId: events.venueId,
      startDate: events.startDate,
      endDate: events.endDate,
      website: events.website,
      venueName: venues.name,
      venueAddress: venues.address,
    })
    .from(events)
    .innerJoin(venues, eq(events.venueId, venues.id))
    .where(filterWhere(filter, today))
    .orderBy(newestFirst ? desc(events.endDate) : asc(events.endDate), asc(events.name))
}

export async function listShowsForVenue(db: Db, venueId: string): Promise<Show[]> {
  return db
    .select()
    .from(events)
    .where(eq(events.venueId, venueId))
    .orderBy(desc(events.startDate), asc(events.name))
}

export async function getShow(db: Db, id: string): Promise<Show | undefined> {
  const [row] = await db.select().from(events).where(eq(events.id, id))
  return row
}

export async function saveShow(db: Db, input: ShowInput, id?: string): Promise<SaveResult<Show>> {
  if (!(await getVenue(db, input.venueId))) return {ok: false, errors: {venueId: MESSAGES.chooseVenue}}
  const [row] = id
    ? await db.update(events).set(input).where(eq(events.id, id)).returning()
    : await db.insert(events).values(input).returning()
  if (!row) throw new Error(`Show ${id} not found`)
  return {ok: true, value: row}
}

export async function deleteShow(db: Db, id: string): Promise<DeleteResult> {
  await db.delete(events).where(eq(events.id, id))
  return {ok: true}
}
