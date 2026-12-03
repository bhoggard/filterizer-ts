import {count} from 'drizzle-orm'
import type {Db} from '../db/client'
import {events, neighborhoods, venues} from '../db/schema'
import {isHttpUrl, isRealDate} from './validation'

export type SanityExport = {
  neighborhoods: {_id: string; name: string}[]
  venues: {_id: string; name: string; address: string; website: string; neighborhood: {_ref: string}}[]
  events: {_id: string; name: string; startDate: string; endDate: string; website?: string; venue: {_ref: string}}[]
}

export type Rejected = {type: 'neighborhood' | 'venue' | 'show'; sanityId: string; name: string; reason: string}

export type ImportPlan = {
  neighborhoods: SanityExport['neighborhoods']
  venues: SanityExport['venues']
  events: SanityExport['events']
  rejected: Rejected[]
}

function firstProblem(checks: [boolean, string][]): string | undefined {
  return checks.find(([bad]) => bad)?.[1]
}

/** Decides what can be imported under the new rules; nothing is fixed silently. */
export function planImport(data: SanityExport): ImportPlan {
  const rejected: Rejected[] = []

  const seenNames = new Set<string>()
  const keptNeighborhoods = data.neighborhoods.filter(n => {
    const key = (n.name ?? '').trim().toLowerCase()
    const reason = firstProblem([
      [!key, 'missing name'],
      [seenNames.has(key), `duplicate name "${n.name}"`],
    ])
    seenNames.add(key)
    if (reason) rejected.push({type: 'neighborhood', sanityId: n._id, name: n.name ?? '', reason})
    return !reason
  })
  const neighborhoodIds = new Set(keptNeighborhoods.map(n => n._id))

  const keptVenues = data.venues.filter(v => {
    const ref = v.neighborhood?._ref
    const reason = firstProblem([
      [!v.name?.trim(), 'missing name'],
      [!v.address?.trim(), 'missing address'],
      [!neighborhoodIds.has(ref), `neighborhood ${ref} not found`],
      [!isHttpUrl(v.website ?? ''), `website "${v.website ?? ''}" is not an http(s) URL`],
    ])
    if (reason) rejected.push({type: 'venue', sanityId: v._id, name: v.name ?? '', reason})
    return !reason
  })
  const venueIds = new Set(keptVenues.map(v => v._id))
  const rejectedVenueIds = new Set(data.venues.map(v => v._id).filter(id => !venueIds.has(id)))

  const keptEvents = data.events.filter(e => {
    const ref = e.venue?._ref
    const reason = firstProblem([
      [!e.name?.trim(), 'missing name'],
      [rejectedVenueIds.has(ref), `venue ${ref} was rejected`],
      [!venueIds.has(ref), `venue ${ref} not found`],
      [!isRealDate(e.startDate ?? ''), `start date "${e.startDate ?? ''}" is not a real date`],
      [!isRealDate(e.endDate ?? ''), `end date "${e.endDate ?? ''}" is not a real date`],
      [e.endDate < e.startDate, `end date ${e.endDate} is before start date ${e.startDate}`],
      [!!e.website && !isHttpUrl(e.website), `website "${e.website}" is not an http(s) URL`],
    ])
    if (reason) rejected.push({type: 'show', sanityId: e._id, name: e.name ?? '', reason})
    return !reason
  })

  return {neighborhoods: keptNeighborhoods, venues: keptVenues, events: keptEvents, rejected}
}

/** Inserts a plan into an empty database in one transaction, mapping Sanity ids to new UUIDs. */
export async function importPlan(
  db: Db,
  plan: ImportPlan,
): Promise<{neighborhoods: number; venues: number; shows: number}> {
  return db.transaction(async tx => {
    for (const table of [neighborhoods, venues, events]) {
      const [{n}] = await tx.select({n: count()}).from(table)
      if (n > 0) throw new Error('Database is not empty; refusing to import over existing data.')
    }

    const neighborhoodIds = new Map<string, string>()
    for (const n of plan.neighborhoods) {
      const [row] = await tx.insert(neighborhoods).values({name: n.name.trim()}).returning({id: neighborhoods.id})
      neighborhoodIds.set(n._id, row.id)
    }

    const venueIds = new Map<string, string>()
    for (const v of plan.venues) {
      const [row] = await tx
        .insert(venues)
        .values({
          name: v.name.trim(),
          neighborhoodId: neighborhoodIds.get(v.neighborhood._ref)!,
          address: v.address.trim(),
          website: v.website,
        })
        .returning({id: venues.id})
      venueIds.set(v._id, row.id)
    }

    if (plan.events.length > 0) {
      await tx.insert(events).values(
        plan.events.map(e => ({
          name: e.name.trim(),
          venueId: venueIds.get(e.venue._ref)!,
          startDate: e.startDate,
          endDate: e.endDate,
          website: e.website || null,
        })),
      )
    }

    return {neighborhoods: plan.neighborhoods.length, venues: plan.venues.length, shows: plan.events.length}
  })
}
