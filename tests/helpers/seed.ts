import type {Db} from '../../src/db/client'
import {events, neighborhoods, venues} from '../../src/db/schema'

/**
 * Shared fixture, meant to be read with today = '2026-12-02'.
 * Chelsea: "B Gallery" (Closes today, Opens today, Ended, Upcoming) and "A Gallery" (Open A).
 * Tribeca: "Past Only", whose only show ended 2026-11-30.
 */
export async function seedListing(db: Db) {
  const [chelsea, tribeca] = await db
    .insert(neighborhoods)
    .values([{name: 'Chelsea'}, {name: 'Tribeca'}])
    .returning()
  const [b, a, past] = await db
    .insert(venues)
    .values([
      {name: 'B Gallery', neighborhoodId: chelsea.id, address: '2 W 2nd', website: 'https://b.example'},
      {name: 'A Gallery', neighborhoodId: chelsea.id, address: '1 W 1st', website: 'https://a.example'},
      {name: 'Past Only', neighborhoodId: tribeca.id, address: '3 W 3rd', website: 'https://p.example'},
    ])
    .returning()
  await db.insert(events).values([
    {name: 'Closes today', venueId: b.id, startDate: '2026-11-01', endDate: '2026-12-02'},
    {name: 'Opens today', venueId: b.id, startDate: '2026-12-02', endDate: '2026-12-10', website: 'https://show.example'},
    {name: 'Ended', venueId: b.id, startDate: '2026-11-01', endDate: '2026-12-01'},
    {name: 'Upcoming', venueId: b.id, startDate: '2026-12-03', endDate: '2026-12-31'},
    {name: 'Open A', venueId: a.id, startDate: '2026-12-01', endDate: '2026-12-05'},
    {name: 'Long gone', venueId: past.id, startDate: '2026-10-01', endDate: '2026-11-30'},
  ])
  return {chelsea, tribeca, a, b, past}
}
