import {and, asc, eq, gte, lte} from 'drizzle-orm'
import {byName} from './sort'
import type {Db} from '../db/client'
import {events, neighborhoods, venues} from '../db/schema'

export type ListedShow = {id: string; name: string; endDate: string; href: string}
export type ListedVenue = {id: string; name: string; address: string; shows: ListedShow[]}
export type NeighborhoodListing = {id: string; name: string; venues: ListedVenue[]}

/** Neighborhoods → venues → shows open on `today` (YYYY-MM-DD); empty groups are left out. */
export async function getOpenListing(db: Db, today: string): Promise<NeighborhoodListing[]> {
  const rows = await db
    .select({
      neighborhoodId: neighborhoods.id,
      neighborhoodName: neighborhoods.name,
      venueId: venues.id,
      venueName: venues.name,
      venueAddress: venues.address,
      venueWebsite: venues.website,
      showId: events.id,
      showName: events.name,
      endDate: events.endDate,
      showWebsite: events.website,
    })
    .from(events)
    .innerJoin(venues, eq(events.venueId, venues.id))
    .innerJoin(neighborhoods, eq(venues.neighborhoodId, neighborhoods.id))
    .where(and(lte(events.startDate, today), gte(events.endDate, today)))
    .orderBy(...byName(neighborhoods.name), asc(neighborhoods.id), ...byName(venues.name), asc(venues.id), asc(events.endDate), ...byName(events.name))

  const listing: NeighborhoodListing[] = []
  for (const row of rows) {
    let neighborhood = listing.at(-1)
    if (neighborhood?.id !== row.neighborhoodId) {
      neighborhood = {id: row.neighborhoodId, name: row.neighborhoodName, venues: []}
      listing.push(neighborhood)
    }
    let venue = neighborhood.venues.at(-1)
    if (venue?.id !== row.venueId) {
      venue = {id: row.venueId, name: row.venueName, address: row.venueAddress, shows: []}
      neighborhood.venues.push(venue)
    }
    venue.shows.push({
      id: row.showId,
      name: row.showName,
      endDate: row.endDate,
      href: row.showWebsite ?? row.venueWebsite,
    })
  }
  return listing
}
