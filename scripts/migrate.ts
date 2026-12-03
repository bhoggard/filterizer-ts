import {neon} from '@neondatabase/serverless'
import {drizzle} from 'drizzle-orm/neon-http'
import {migrate} from 'drizzle-orm/neon-http/migrator'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set; cannot run migrations.')
  process.exit(1)
}

await migrate(drizzle({client: neon(url)}), {migrationsFolder: 'drizzle'})
console.log('Migrations applied.')
