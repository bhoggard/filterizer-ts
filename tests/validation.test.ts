import {expect, test} from 'vitest'
import {isHttpUrl, parseNeighborhood, parseShow, parseUuid, parseVenue} from '../src/lib/validation'

const form = (o: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(o)) f.set(k, v)
  return f
}
const id = '0b6f5c1e-8a2d-4c7b-9e3f-1a2b3c4d5e6f'

test('trims and accepts a valid show; empty website becomes null', () => {
  expect(parseShow(form({name: ' X ', venueId: id, startDate: '2026-12-01', endDate: '2026-12-01', website: ' '}))).toEqual({
    ok: true,
    value: {name: 'X', venueId: id, startDate: '2026-12-01', endDate: '2026-12-01', website: null},
  })
})

test('accepts a valid venue and neighborhood', () => {
  expect(parseVenue(form({name: 'G', neighborhoodId: id, address: '1 W 1st', website: 'https://g.example/'}))).toEqual({
    ok: true,
    value: {name: 'G', neighborhoodId: id, address: '1 W 1st', website: 'https://g.example/'},
  })
  expect(parseNeighborhood(form({name: ' Chelsea '}))).toEqual({ok: true, value: {name: 'Chelsea'}})
})

test('whitespace-only required fields are missing, and submitted values come back', () => {
  const r = parseVenue(form({name: '  ', neighborhoodId: id, address: '', website: 'https://a.example'}))
  expect(r).toMatchObject({
    ok: false,
    errors: {name: 'This field is required.', address: 'This field is required.'},
    values: {website: 'https://a.example'},
  })
})

test('a missing or malformed reference asks you to choose', () => {
  expect(parseVenue(form({name: 'G', neighborhoodId: 'nope', address: 'a', website: 'https://a.example'}))).toMatchObject({
    ok: false,
    errors: {neighborhoodId: 'Choose a neighborhood.'},
  })
  expect(parseShow(form({name: 'X', startDate: '2026-12-01', endDate: '2026-12-01'}))).toMatchObject({
    ok: false,
    errors: {venueId: 'Choose a venue.'},
  })
})

test.each(['example.com', 'javascript:alert(1)', 'ftp://x.example', '/relative', 'http://', ''])('rejects website %j', w => {
  expect(isHttpUrl(w)).toBe(false)
})

test.each(['http://a.example', 'https://a.example/path?q=1'])('accepts website %j', w => {
  expect(isHttpUrl(w)).toBe(true)
})

test('a bad show website is reported on the field', () => {
  expect(parseShow(form({name: 'X', venueId: id, startDate: '2026-12-01', endDate: '2026-12-01', website: 'example.com'}))).toMatchObject({
    ok: false,
    errors: {website: 'Enter a full web address starting with http:// or https://.'},
  })
})

test('rejects impossible dates and end before start', () => {
  expect(parseShow(form({name: 'X', venueId: id, startDate: '2026-02-30', endDate: '2026-03-01'}))).toMatchObject({
    ok: false,
    errors: {startDate: 'Enter a real date as YYYY-MM-DD.'},
  })
  expect(parseShow(form({name: 'X', venueId: id, startDate: '2026-12-02', endDate: '2026-12-01'}))).toMatchObject({
    ok: false,
    errors: {endDate: 'End date must be on or after the start date.'},
  })
  expect(parseShow(form({name: 'X', venueId: id, startDate: '12/01/2026', endDate: ''}))).toMatchObject({
    ok: false,
    errors: {startDate: 'Enter a real date as YYYY-MM-DD.', endDate: 'This field is required.'},
  })
})

test.each([
  [id, id],
  [id.toUpperCase(), id],
  ['12', null],
  ['', null],
  [undefined, null],
  [id + 'x', null],
  [' ' + id, null],
])('parseUuid(%j)', (input, expected) => expect(parseUuid(input)).toBe(expected))
