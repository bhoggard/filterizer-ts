export type FieldErrors = Partial<Record<string, string>>
export type Parsed<T> = {ok: true; value: T} | {ok: false; errors: FieldErrors; values: Record<string, string>}

export type NeighborhoodInput = {name: string}
export type VenueInput = {name: string; neighborhoodId: string; address: string; website: string}
export type ShowInput = {name: string; venueId: string; startDate: string; endDate: string; website: string | null}

export const MESSAGES = {
  required: 'This field is required.',
  url: 'Enter a full web address starting with http:// or https://.',
  date: 'Enter a real date as YYYY-MM-DD.',
  endBeforeStart: 'End date must be on or after the start date.',
  duplicateNeighborhood: 'A neighborhood with this name already exists.',
  chooseNeighborhood: 'Choose a neighborhood.',
  chooseVenue: 'Choose a venue.',
} as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** A canonical UUID, lowercased; anything else is null. */
export function parseUuid(param: string | undefined): string | null {
  return param !== undefined && UUID.test(param) ? param.toLowerCase() : null
}

/** True only for an absolute http(s) URL with a host. */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== ''
  } catch {
    return false
  }
}

/** True for a YYYY-MM-DD string naming a date that exists. */
export function isRealDate(value: string): boolean {
  const match = ISO_DATE.exec(value)
  if (!match) return false
  const [, y, m, d] = match.map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

function readValues(form: FormData, fields: string[]): Record<string, string> {
  return Object.fromEntries(fields.map(field => [field, String(form.get(field) ?? '').trim()]))
}

function result<T>(errors: FieldErrors, values: Record<string, string>, value: () => T): Parsed<T> {
  return Object.keys(errors).length > 0 ? {ok: false, errors, values} : {ok: true, value: value()}
}

function requireText(values: Record<string, string>, errors: FieldErrors, field: string): void {
  if (!values[field]) errors[field] = MESSAGES.required
}

function requireDate(values: Record<string, string>, errors: FieldErrors, field: string): void {
  if (!values[field]) errors[field] = MESSAGES.required
  else if (!isRealDate(values[field])) errors[field] = MESSAGES.date
}

export function parseNeighborhood(form: FormData): Parsed<NeighborhoodInput> {
  const values = readValues(form, ['name'])
  const errors: FieldErrors = {}
  requireText(values, errors, 'name')
  return result(errors, values, () => ({name: values.name}))
}

export function parseVenue(form: FormData): Parsed<VenueInput> {
  const values = readValues(form, ['name', 'neighborhoodId', 'address', 'website'])
  const errors: FieldErrors = {}
  requireText(values, errors, 'name')
  const neighborhoodId = parseUuid(values.neighborhoodId)
  if (!neighborhoodId) errors.neighborhoodId = MESSAGES.chooseNeighborhood
  requireText(values, errors, 'address')
  if (!values.website) errors.website = MESSAGES.required
  else if (!isHttpUrl(values.website)) errors.website = MESSAGES.url
  return result(errors, values, () => ({
    name: values.name,
    neighborhoodId: neighborhoodId!,
    address: values.address,
    website: values.website,
  }))
}

export function parseShow(form: FormData): Parsed<ShowInput> {
  const values = readValues(form, ['name', 'venueId', 'startDate', 'endDate', 'website'])
  const errors: FieldErrors = {}
  requireText(values, errors, 'name')
  const venueId = parseUuid(values.venueId)
  if (!venueId) errors.venueId = MESSAGES.chooseVenue
  requireDate(values, errors, 'startDate')
  requireDate(values, errors, 'endDate')
  if (!errors.startDate && !errors.endDate && values.endDate < values.startDate) {
    errors.endDate = MESSAGES.endBeforeStart
  }
  if (values.website && !isHttpUrl(values.website)) errors.website = MESSAGES.url
  return result(errors, values, () => ({
    name: values.name,
    venueId: venueId!,
    startDate: values.startDate,
    endDate: values.endDate,
    website: values.website || null,
  }))
}

export type SaveResult<T> = {ok: true; value: T} | {ok: false; errors: FieldErrors}
export type DeleteResult = {ok: true} | {ok: false; message: string}

export function blockedDelete(name: string, count: number, noun: string): DeleteResult {
  return {ok: false, message: `Can't delete ${name}: it still has ${count} ${noun}${count === 1 ? '' : 's'}.`}
}
