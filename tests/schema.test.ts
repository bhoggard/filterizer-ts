import {eq} from 'drizzle-orm'
import {beforeEach, expect, test} from 'vitest'
import type {Db} from '../src/db/client'
import {events, neighborhoods, venues} from '../src/db/schema'
import {createTestDb} from './helpers/test-db'

let db: Db
beforeEach(async () => {
  db = await createTestDb()
})

async function seedVenue() {
  const [n] = await db.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  const [v] = await db
    .insert(venues)
    .values({name: 'Gallery', neighborhoodId: n.id, address: '1 W 1st', website: 'https://g.example'})
    .returning()
  return {n, v}
}

test('migrations apply and tables accept a valid row chain', async () => {
  const {v} = await seedVenue()
  const [show] = await db
    .insert(events)
    .values({name: 'Show', venueId: v.id, startDate: '2026-12-01', endDate: '2026-12-01'})
    .returning()
  expect(show.id).toMatch(/^[0-9a-f-]{36}$/)
  expect(show.website).toBeNull()
})

test('rejects end date before start date', async () => {
  const {v} = await seedVenue()
  await expect(
    db.insert(events).values({name: 'Bad', venueId: v.id, startDate: '2026-12-01', endDate: '2026-11-30'}),
  ).rejects.toThrow()
})

test('neighborhood names are unique ignoring case', async () => {
  await db.insert(neighborhoods).values({name: 'Chelsea'})
  await expect(db.insert(neighborhoods).values({name: 'chelsea'})).rejects.toThrow()
})

test('cannot delete a venue that has shows', async () => {
  const {v} = await seedVenue()
  await db.insert(events).values({name: 'Show', venueId: v.id, startDate: '2026-12-01', endDate: '2026-12-02'})
  await expect(db.delete(venues).where(eq(venues.id, v.id))).rejects.toThrow()
})
