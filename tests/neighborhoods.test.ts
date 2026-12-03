import {eq} from 'drizzle-orm'
import {beforeEach, expect, test} from 'vitest'
import type {Db} from '../src/db/client'
import {neighborhoods, venues} from '../src/db/schema'
import {deleteNeighborhood, getNeighborhood, listNeighborhoods, saveNeighborhood} from '../src/lib/neighborhoods'
import {createTestDb} from './helpers/test-db'

let db: Db
beforeEach(async () => {
  db = await createTestDb()
})

test('create, read, rename', async () => {
  const created = await saveNeighborhood(db, {name: 'Chelsea'})
  if (!created.ok) throw new Error('expected ok')
  expect(await getNeighborhood(db, created.value.id)).toEqual(created.value)
  const renamed = await saveNeighborhood(db, {name: 'West Chelsea'}, created.value.id)
  expect(renamed).toEqual({ok: true, value: {id: created.value.id, name: 'West Chelsea'}})
})

test('getNeighborhood returns undefined for an unknown id', async () => {
  expect(await getNeighborhood(db, '0b6f5c1e-8a2d-4c7b-9e3f-1a2b3c4d5e6f')).toBeUndefined()
})

test('duplicate names are refused ignoring case, but renaming to your own name in a new case works', async () => {
  const first = await saveNeighborhood(db, {name: 'Chelsea'})
  if (!first.ok) throw new Error('expected ok')
  expect(await saveNeighborhood(db, {name: 'chelsea'})).toEqual({
    ok: false,
    errors: {name: 'A neighborhood with this name already exists.'},
  })
  expect(await saveNeighborhood(db, {name: 'CHELSEA'}, first.value.id)).toMatchObject({ok: true})
})

test('list is sorted by name with venue counts', async () => {
  const [z, a] = await db.insert(neighborhoods).values([{name: 'Zed'}, {name: 'Alpha'}]).returning()
  await db.insert(venues).values({name: 'V', neighborhoodId: a.id, address: 'x', website: 'https://v.example'})
  expect(await listNeighborhoods(db)).toEqual([
    {id: a.id, name: 'Alpha', venueCount: 1},
    {id: z.id, name: 'Zed', venueCount: 0},
  ])
})

test('deleting a neighborhood that still has venues is refused and nothing is deleted', async () => {
  const [n] = await db.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  await db.insert(venues).values([
    {name: 'V1', neighborhoodId: n.id, address: 'x', website: 'https://v.example'},
    {name: 'V2', neighborhoodId: n.id, address: 'y', website: 'https://v.example'},
  ])
  expect(await deleteNeighborhood(db, n.id)).toEqual({ok: false, message: "Can't delete Chelsea: it still has 2 venues."})
  expect(await db.select().from(neighborhoods).where(eq(neighborhoods.id, n.id))).toHaveLength(1)
})

test('deleting an empty neighborhood works', async () => {
  const [n] = await db.insert(neighborhoods).values({name: 'Empty'}).returning()
  expect(await deleteNeighborhood(db, n.id)).toEqual({ok: true})
  expect(await getNeighborhood(db, n.id)).toBeUndefined()
})
