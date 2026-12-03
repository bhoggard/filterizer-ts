import {neon} from '@neondatabase/serverless'
import {drizzle} from 'drizzle-orm/neon-http'
import {migrate} from 'drizzle-orm/neon-http/migrator'

// Migrations use Neon's direct (unpooled) connection when available; the app itself uses the pooled DATABASE_URL.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
if (!url) {
  console.error('Neither DATABASE_URL_UNPOOLED nor DATABASE_URL is set; cannot run migrations.')
  process.exit(1)
}

await migrate(drizzle({client: neon(url)}), {migrationsFolder: 'drizzle'})
console.log('Migrations applied.')
