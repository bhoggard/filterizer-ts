import {beforeAll, expect, test} from 'vitest'
import type {Db} from '../src/db/client'
import {events, neighborhoods, venues} from '../src/db/schema'
import {getOpenListing} from '../src/lib/public-listing'
import {seedListing} from './helpers/seed'
import {createTestDb} from './helpers/test-db'

let db: Db
beforeAll(async () => {
  db = await createTestDb()
  await seedListing(db)
})

test('lists only shows open today, grouped and sorted', async () => {
  const listing = await getOpenListing(db, '2026-12-02')
  expect(listing.map(n => n.name)).toEqual(['Chelsea'])
  expect(listing[0].venues.map(v => v.name)).toEqual(['A Gallery', 'B Gallery'])
  expect(listing[0].venues[1].shows.map(s => s.name)).toEqual(['Closes today', 'Opens today'])
})

test('show links fall back to the venue website', async () => {
  const shows = (await getOpenListing(db, '2026-12-02'))[0].venues[1].shows
  expect(shows[0].href).toBe('https://b.example')
  expect(shows[1].href).toBe('https://show.example')
})

test('the day after, a show that closed yesterday is gone', async () => {
  const listing = await getOpenListing(db, '2026-12-03')
  const names = listing.flatMap(n => n.venues.flatMap(v => v.shows.map(s => s.name)))
  expect(names).toEqual(['Open A', 'Opens today', 'Upcoming'])
})

test('two venues with the same name stay separate', async () => {
  const twins = await createTestDb()
  const [tribeca] = await twins.insert(neighborhoods).values({name: 'Tribeca'}).returning()
  const [six, two] = await twins
    .insert(venues)
    .values([
      {name: 'Theodore', neighborhoodId: tribeca.id, address: '373 Broadway, 6th floor', website: 'https://t.example'},
      {name: 'Theodore', neighborhoodId: tribeca.id, address: '373 Broadway, 2nd floor', website: 'https://t.example'},
    ])
    .returning()
  await twins.insert(events).values([
    {name: 'Six early', venueId: six.id, startDate: '2026-12-01', endDate: '2026-12-05'},
    {name: 'Two middle', venueId: two.id, startDate: '2026-12-01', endDate: '2026-12-06'},
    {name: 'Six late', venueId: six.id, startDate: '2026-12-01', endDate: '2026-12-07'},
  ])
  const [{venues: listed}] = await getOpenListing(twins, '2026-12-02')
  expect(listed).toHaveLength(2)
  const byAddress = Object.fromEntries(listed.map(v => [v.address, v.shows.map(s => s.name)]))
  expect(byAddress['373 Broadway, 6th floor']).toEqual(['Six early', 'Six late'])
  expect(byAddress['373 Broadway, 2nd floor']).toEqual(['Two middle'])
})

test('names sort alphabetically regardless of capitalization', async () => {
  const mixed = await createTestDb()
  const [n] = await mixed.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  const vs = await mixed
    .insert(venues)
    .values(['Bitforms', 'apexart', 'Canada'].map(name => ({name, neighborhoodId: n.id, address: 'x', website: 'https://x.example'})))
    .returning()
  await mixed
    .insert(events)
    .values(vs.map(v => ({name: `${v.name} show`, venueId: v.id, startDate: '2026-12-01', endDate: '2026-12-05'})))
  const [{venues: listed}] = await getOpenListing(mixed, '2026-12-02')
  expect(listed.map(v => v.name)).toEqual(['apexart', 'Bitforms', 'Canada'])
})
