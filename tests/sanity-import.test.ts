import {eq} from 'drizzle-orm'
import {expect, test} from 'vitest'
import {events, venues} from '../src/db/schema'
import {type SanityExport, importPlan, planImport} from '../src/lib/sanity-import'
import {createTestDb} from './helpers/test-db'

const goodFixture: SanityExport = {
  neighborhoods: [
    {_id: 'n1', name: 'Chelsea'},
    {_id: 'n2', name: 'Tribeca'},
  ],
  venues: [
    {_id: 'v1', name: 'Gallery', address: '1 W 1st', website: 'https://g.example', neighborhood: {_ref: 'n1'}},
    {_id: 'v2', name: 'Theodore', address: '373 Broadway, 6th floor', website: 'https://t.example', neighborhood: {_ref: 'n2'}},
    {_id: 'v3', name: 'Theodore', address: '373 Broadway, 2nd floor', website: 'https://t.example', neighborhood: {_ref: 'n2'}},
  ],
  events: [
    {_id: 'e1', name: 'One', startDate: '2026-12-01', endDate: '2026-12-10', venue: {_ref: 'v1'}},
    {_id: 'e2', name: 'Two', startDate: '2026-12-01', endDate: '2026-12-10', website: 'https://two.example', venue: {_ref: 'v2'}},
    {_id: 'e3', name: 'Three', startDate: '2026-12-01', endDate: '2026-12-01', venue: {_ref: 'v3'}},
    {_id: 'e4', name: 'Four', startDate: '2026-11-01', endDate: '2026-11-30', venue: {_ref: 'v1'}},
  ],
}

function fixtureWith(extra: Partial<{venue: SanityExport['venues'][number]; event: SanityExport['events'][number]}>): SanityExport {
  return {
    neighborhoods: [{_id: 'n1', name: 'Chelsea'}],
    venues: [
      {_id: 'v1', name: 'Gallery', address: '1 W 1st', website: 'https://g.example', neighborhood: {_ref: 'n1'}},
      ...(extra.venue ? [extra.venue] : []),
    ],
    events: extra.event ? [extra.event] : [],
  }
}

test('accepts a clean export unchanged', () => {
  const plan = planImport(goodFixture)
  expect(plan.rejected).toEqual([])
  expect(plan.events).toHaveLength(4)
})

test('rejects a show that ends before it starts, with the dates in the reason', () => {
  const plan = planImport(
    fixtureWith({event: {_id: 'e1', name: 'Less Is Morbid', startDate: '2025-11-19', endDate: '2025-07-05', venue: {_ref: 'v1'}}}),
  )
  expect(plan.events).toHaveLength(0)
  expect(plan.rejected).toEqual([
    {type: 'show', sanityId: 'e1', name: 'Less Is Morbid', reason: 'end date 2025-07-05 is before start date 2025-11-19'},
  ])
})

test('a venue with a missing neighborhood is rejected, and so are its shows', () => {
  const plan = planImport(
    fixtureWith({
      venue: {_id: 'v9', name: 'Orphan', address: 'x', website: 'https://o.example', neighborhood: {_ref: 'n9'}},
      event: {_id: 'e9', name: 'Orphan show', startDate: '2026-12-01', endDate: '2026-12-02', venue: {_ref: 'v9'}},
    }),
  )
  expect(plan.venues.map(v => v._id)).toEqual(['v1'])
  expect(plan.rejected).toEqual([
    {type: 'venue', sanityId: 'v9', name: 'Orphan', reason: 'neighborhood n9 not found'},
    {type: 'show', sanityId: 'e9', name: 'Orphan show', reason: 'venue v9 was rejected'},
  ])
})

test('a venue with a non-http website is rejected', () => {
  const plan = planImport(
    fixtureWith({venue: {_id: 'v8', name: 'Bad site', address: 'x', website: 'example.com', neighborhood: {_ref: 'n1'}}}),
  )
  expect(plan.rejected).toEqual([
    {type: 'venue', sanityId: 'v8', name: 'Bad site', reason: 'website "example.com" is not an http(s) URL'},
  ])
})

test('a show with a bad website or impossible date is rejected', () => {
  expect(
    planImport(fixtureWith({event: {_id: 'e7', name: 'Bad', startDate: '2026-02-30', endDate: '2026-03-01', venue: {_ref: 'v1'}}}))
      .rejected[0].reason,
  ).toBe('start date "2026-02-30" is not a real date')
  expect(
    planImport(
      fixtureWith({event: {_id: 'e6', name: 'Bad', startDate: '2026-03-01', endDate: '2026-03-01', website: 'nope', venue: {_ref: 'v1'}}}),
    ).rejected[0].reason,
  ).toBe('website "nope" is not an http(s) URL')
})

test('importPlan inserts everything with correct links and refuses a non-empty db', async () => {
  const db = await createTestDb()
  expect(await importPlan(db, planImport(goodFixture))).toEqual({neighborhoods: 2, venues: 3, shows: 4})
  const [two] = await db
    .select({venueAddress: venues.address, website: events.website})
    .from(events)
    .innerJoin(venues, eq(events.venueId, venues.id))
    .where(eq(events.name, 'Two'))
  expect(two).toEqual({venueAddress: '373 Broadway, 6th floor', website: 'https://two.example'})
  await expect(importPlan(db, planImport(goodFixture))).rejects.toThrow(/not empty/)
})
