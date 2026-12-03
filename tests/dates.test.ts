import {describe, expect, test} from 'vitest'
import {formatClosingDate, todayInNewYork} from '../src/lib/dates'

describe('todayInNewYork', () => {
  test('winter (EST, UTC-5) midnight boundary', () => {
    expect(todayInNewYork(new Date('2026-01-15T04:59:59Z'))).toBe('2026-01-14')
    expect(todayInNewYork(new Date('2026-01-15T05:00:00Z'))).toBe('2026-01-15')
  })

  test('summer (EDT, UTC-4) midnight boundary', () => {
    expect(todayInNewYork(new Date('2026-07-01T03:59:59Z'))).toBe('2026-06-30')
    expect(todayInNewYork(new Date('2026-07-01T04:00:00Z'))).toBe('2026-07-01')
  })

  test('DST change days', () => {
    expect(todayInNewYork(new Date('2026-03-08T04:59:59Z'))).toBe('2026-03-07')
    expect(todayInNewYork(new Date('2026-11-01T03:59:59Z'))).toBe('2026-10-31')
  })
})

test('formatClosingDate matches the old site', () => {
  expect(formatClosingDate('2026-12-02')).toBe('Dec 2, 2026')
  expect(formatClosingDate('2027-01-01')).toBe('Jan 1, 2027')
})
