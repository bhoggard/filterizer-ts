const NEW_YORK = 'America/New_York'

/** Today's calendar date in New York, as YYYY-MM-DD. */
export function todayInNewYork(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', {timeZone: NEW_YORK})
}

/** Formats a YYYY-MM-DD date like "Dec 2, 2026". */
export function formatClosingDate(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
