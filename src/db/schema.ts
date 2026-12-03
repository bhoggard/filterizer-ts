import {sql} from 'drizzle-orm'
import {check, date, index, pgTable, text, uniqueIndex, uuid} from 'drizzle-orm/pg-core'

export const neighborhoods = pgTable(
  'neighborhoods',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
  },
  table => [uniqueIndex('neighborhoods_name_lower_idx').on(sql`lower(${table.name})`)],
)

export const venues = pgTable(
  'venues',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    neighborhoodId: uuid()
      .notNull()
      .references(() => neighborhoods.id, {onDelete: 'restrict'}),
    address: text().notNull(),
    website: text().notNull(),
  },
  table => [index('venues_neighborhood_id_idx').on(table.neighborhoodId)],
)

export const events = pgTable(
  'events',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    venueId: uuid()
      .notNull()
      .references(() => venues.id, {onDelete: 'restrict'}),
    startDate: date({mode: 'string'}).notNull(),
    endDate: date({mode: 'string'}).notNull(),
    website: text(),
  },
  table => [
    index('events_venue_id_idx').on(table.venueId),
    index('events_end_date_idx').on(table.endDate),
    check('events_end_after_start', sql`${table.endDate} >= ${table.startDate}`),
  ],
)

export type Neighborhood = typeof neighborhoods.$inferSelect
export type Venue = typeof venues.$inferSelect
export type Show = typeof events.$inferSelect
