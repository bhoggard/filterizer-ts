import {beforeEach, expect, test} from 'vitest'
import type {Db} from '../src/db/client'
import {events, neighborhoods, venues} from '../src/db/schema'
import {
  deleteVenue,
  getVenue,
  highlightMatches,
  listVenueOptions,
  listVenues,
  parseVenueSearch,
  saveVenue,
} from '../src/lib/venues'
import {createTestDb} from './helpers/test-db'

const unknown = '0b6f5c1e-8a2d-4c7b-9e3f-1a2b3c4d5e6f'
let db: Db
beforeEach(async () => {
  db = await createTestDb()
})

test('create, read and update a venue', async () => {
  const [n] = await db.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  const input = {name: 'Gallery', neighborhoodId: n.id, address: '1 W 1st', website: 'https://g.example'}
  const created = await saveVenue(db, input)
  if (!created.ok) throw new Error('expected ok')
  expect(await getVenue(db, created.value.id)).toEqual(created.value)
  const updated = await saveVenue(db, {...input, address: '2 W 2nd'}, created.value.id)
  expect(updated).toMatchObject({ok: true, value: {address: '2 W 2nd'}})
})

test('an unknown neighborhood is refused', async () => {
  expect(
    await saveVenue(db, {name: 'G', neighborhoodId: unknown, address: 'a', website: 'https://g.example'}),
  ).toEqual({ok: false, errors: {neighborhoodId: 'Choose a neighborhood.'}})
})

test('list is sorted by neighborhood then name, with neighborhood names and show counts', async () => {
  const [t, c] = await db.insert(neighborhoods).values([{name: 'Tribeca'}, {name: 'Chelsea'}]).returning()
  const [tv, cb, ca] = await db
    .insert(venues)
    .values([
      {name: 'T', neighborhoodId: t.id, address: 'x', website: 'https://t.example'},
      {name: 'B', neighborhoodId: c.id, address: 'x', website: 'https://b.example'},
      {name: 'A', neighborhoodId: c.id, address: 'x', website: 'https://a.example'},
    ])
    .returning()
  await db.insert(events).values({name: 'S', venueId: cb.id, startDate: '2026-12-01', endDate: '2026-12-02'})
  const rows = await listVenues(db)
  expect(rows.map(r => [r.name, r.neighborhoodName, r.showCount])).toEqual([
    ['A', 'Chelsea', 0],
    ['B', 'Chelsea', 1],
    ['T', 'Tribeca', 0],
  ])
  expect(rows.map(r => r.id)).toEqual([ca.id, cb.id, tv.id])
})

test('deleting a venue that still has a show is refused', async () => {
  const [n] = await db.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  const [v] = await db
    .insert(venues)
    .values({name: 'Gallery', neighborhoodId: n.id, address: 'x', website: 'https://g.example'})
    .returning()
  await db.insert(events).values({name: 'S', venueId: v.id, startDate: '2026-12-01', endDate: '2026-12-02'})
  expect(await deleteVenue(db, v.id)).toEqual({ok: false, message: "Can't delete Gallery: it still has 1 show."})
  expect(await getVenue(db, v.id)).toBeDefined()
})

test('deleting a venue with no shows works', async () => {
  const [n] = await db.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  const [v] = await db
    .insert(venues)
    .values({name: 'Gallery', neighborhoodId: n.id, address: 'x', website: 'https://g.example'})
    .returning()
  expect(await deleteVenue(db, v.id)).toEqual({ok: true})
  expect(await getVenue(db, v.id)).toBeUndefined()
})

test('venue options group by neighborhood and keep same-named venues apart by address', async () => {
  const [t, c] = await db.insert(neighborhoods).values([{name: 'Tribeca'}, {name: 'Chelsea'}]).returning()
  await db.insert(venues).values([
    {name: 'Theodore', neighborhoodId: t.id, address: '373 Broadway, 6th floor', website: 'https://t.example'},
    {name: 'Theodore', neighborhoodId: t.id, address: '373 Broadway, 2nd floor', website: 'https://t.example'},
    {name: 'Gallery', neighborhoodId: c.id, address: '1 W 1st', website: 'https://g.example'},
  ])
  const options = await listVenueOptions(db)
  expect(options.map(o => o.neighborhood)).toEqual(['Chelsea', 'Tribeca'])
  expect(options[1].venues.map(v => `${v.name} — ${v.address}`).sort()).toEqual([
    'Theodore — 373 Broadway, 2nd floor',
    'Theodore — 373 Broadway, 6th floor',
  ])
})

test('venue and neighborhood lists sort regardless of capitalization', async () => {
  const [n] = await db.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  await db.insert(neighborhoods).values({name: 'bushwick'})
  await db.insert(venues).values(
    ['Bitforms', 'apexart'].map(name => ({name, neighborhoodId: n.id, address: 'x', website: 'https://x.example'})),
  )
  expect((await listVenues(db)).map(v => v.name)).toEqual(['apexart', 'Bitforms'])
  const {listNeighborhoods} = await import('../src/lib/neighborhoods')
  expect((await listNeighborhoods(db)).map(n => n.name)).toEqual(['bushwick', 'Chelsea'])
})

test('search keeps venues whose name contains the text, ignoring case, in the usual order', async () => {
  const [t, c] = await db.insert(neighborhoods).values([{name: 'Tribeca'}, {name: 'Chelsea'}]).returning()
  await db.insert(venues).values([
    {name: 'Museum of Modern Art', neighborhoodId: t.id, address: 'x', website: 'https://a.example'},
    {name: 'Rubin Museum', neighborhoodId: c.id, address: 'x', website: 'https://b.example'},
    {name: 'Flux IV', neighborhoodId: c.id, address: 'x', website: 'https://c.example'},
  ])
  expect((await listVenues(db, 'MUSEUM')).map(r => r.name)).toEqual(['Rubin Museum', 'Museum of Modern Art'])
  expect((await listVenues(db, 'modern')).map(r => r.name)).toEqual(['Museum of Modern Art'])
  expect(await listVenues(db, 'nothing like this')).toEqual([])
  expect(await listVenues(db, '')).toHaveLength(3)
})

test('search treats % and _ literally', async () => {
  const [n] = await db.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  await db.insert(venues).values([
    {name: '100% Gallery', neighborhoodId: n.id, address: 'x', website: 'https://a.example'},
    {name: 'Other_Space', neighborhoodId: n.id, address: 'x', website: 'https://b.example'},
    {name: 'Plain', neighborhoodId: n.id, address: 'x', website: 'https://c.example'},
  ])
  expect((await listVenues(db, '%')).map(r => r.name)).toEqual(['100% Gallery'])
  expect((await listVenues(db, '_')).map(r => r.name)).toEqual(['Other_Space'])
})

test('parseVenueSearch trims, caps length and handles a missing value', () => {
  expect(parseVenueSearch(null)).toBe('')
  expect(parseVenueSearch('  moma  ')).toBe('moma')
  expect(parseVenueSearch('x'.repeat(150))).toHaveLength(100)
})

test('highlightMatches marks every case-insensitive occurrence', () => {
  expect(highlightMatches('Museum of Modern Art', 'mo')).toEqual([
    {text: 'Museum of ', match: false},
    {text: 'Mo', match: true},
    {text: 'dern Art', match: false},
  ])
  expect(highlightMatches('abcabc', 'ABC')).toEqual([
    {text: 'abc', match: true},
    {text: 'abc', match: true},
  ])
  expect(highlightMatches('Flux IV', '')).toEqual([{text: 'Flux IV', match: false}])
})
