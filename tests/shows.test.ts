import {beforeEach, expect, test} from 'vitest'
import type {Db} from '../src/db/client'
import {deleteShow, getShow, listShows, listShowsForVenue, saveShow} from '../src/lib/shows'
import {seedListing} from './helpers/seed'
import {createTestDb} from './helpers/test-db'

const unknown = '0b6f5c1e-8a2d-4c7b-9e3f-1a2b3c4d5e6f'
const today = '2026-12-02'
let db: Db
let seed: Awaited<ReturnType<typeof seedListing>>
beforeEach(async () => {
  db = await createTestDb()
  seed = await seedListing(db)
})

const names = (rows: {name: string}[]) => rows.map(r => r.name)

test('open = running today, sorted by end date', async () => {
  expect(names(await listShows(db, 'open', today))).toEqual(['Closes today', 'Open A', 'Opens today'])
})

test('upcoming = starts after today', async () => {
  expect(names(await listShows(db, 'upcoming', today))).toEqual(['Upcoming'])
})

test('past = ended before today, most recent first', async () => {
  expect(names(await listShows(db, 'past', today))).toEqual(['Ended', 'Long gone'])
})

test('active = open plus upcoming; all = everything, latest end first', async () => {
  expect(names(await listShows(db, 'active', today))).toEqual(['Closes today', 'Open A', 'Opens today', 'Upcoming'])
  expect(await listShows(db, 'all', today)).toHaveLength(6)
  expect(names(await listShows(db, 'all', today))[0]).toBe('Upcoming')
})

test('rows carry the venue name and address', async () => {
  const [row] = await listShows(db, 'upcoming', today)
  expect(row).toMatchObject({venueName: 'B Gallery', venueAddress: '2 W 2nd'})
})

test("a venue's shows, newest start first", async () => {
  expect(names(await listShowsForVenue(db, seed.b.id))).toEqual(['Upcoming', 'Opens today', 'Closes today', 'Ended'])
})

test('create, read, update and delete a show', async () => {
  const input = {name: 'New', venueId: seed.a.id, startDate: '2026-12-05', endDate: '2026-12-06', website: null}
  const created = await saveShow(db, input)
  if (!created.ok) throw new Error('expected ok')
  expect(await getShow(db, created.value.id)).toEqual(created.value)
  expect(await saveShow(db, {...input, name: 'Renamed'}, created.value.id)).toMatchObject({ok: true, value: {name: 'Renamed'}})
  expect(await deleteShow(db, created.value.id)).toEqual({ok: true})
  expect(await getShow(db, created.value.id)).toBeUndefined()
})

test('an unknown venue is refused', async () => {
  expect(
    await saveShow(db, {name: 'X', venueId: unknown, startDate: '2026-12-01', endDate: '2026-12-01', website: null}),
  ).toEqual({ok: false, errors: {venueId: 'Choose a venue.'}})
})
