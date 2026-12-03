import {Pool} from '@neondatabase/serverless'
import {drizzle} from 'drizzle-orm/neon-serverless'
import * as schema from '../src/db/schema'
import {type SanityExport, importPlan, planImport} from '../src/lib/sanity-import'

const SANITY_URL = 'https://ng5yto4p.api.sanity.io/v2023-05-03/data/query/production'
const QUERY = `{
  "neighborhoods": *[_type=="neighborhood" && !(_id in path("drafts.**"))]{_id,name},
  "venues": *[_type=="venue" && !(_id in path("drafts.**"))]{_id,name,address,website,neighborhood},
  "events": *[_type=="event" && !(_id in path("drafts.**"))]{_id,name,startDate,endDate,website,venue}
}`

const dryRun = process.argv.includes('--dry-run')

const response = await fetch(`${SANITY_URL}?query=${encodeURIComponent(QUERY)}`)
if (!response.ok) {
  console.error(`Sanity request failed: ${response.status} ${response.statusText}`)
  process.exit(1)
}
const {result} = (await response.json()) as {result: SanityExport}
const plan = planImport(result)

console.log(
  `From Sanity: ${result.neighborhoods.length} neighborhoods, ${result.venues.length} venues, ${result.events.length} shows.`,
)
for (const r of plan.rejected) console.log(`Skipping ${r.type} "${r.name}" (${r.sanityId}): ${r.reason}`)
console.log(`To import: ${plan.neighborhoods.length} neighborhoods, ${plan.venues.length} venues, ${plan.events.length} shows.`)

if (dryRun) {
  console.log('Dry run: nothing written.')
  process.exit(0)
}

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set.')
  process.exit(1)
}
const pool = new Pool({connectionString: url})
try {
  const counts = await importPlan(drizzle({client: pool, schema, casing: 'snake_case'}), plan)
  console.log(`Imported ${counts.neighborhoods} neighborhoods, ${counts.venues} venues, ${counts.shows} shows.`)
} finally {
  await pool.end()
}
