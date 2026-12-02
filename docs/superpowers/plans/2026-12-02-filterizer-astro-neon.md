# Filterizer Astro + Neon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Sanity Studio and the prebuilt Astro site with one Astro app on Netlify. It serves the public filterizer.com page and a single-login admin, with the data in Neon Postgres.

**Architecture:**
- Astro 5 runs with `output: 'server'` and the `@astrojs/netlify` adapter.
- The public page `/` is rendered on request and cached on Netlify's CDN for up to 5 minutes. The cache is cleared whenever the admin saves.
- Admin pages are plain Astro pages that handle HTML form posts, guarded by middleware that checks a signed session cookie.
- Drizzle ORM sits on Neon's HTTP driver in production. Tests run the same migrations against PGlite, an in-memory Postgres.

**Tech Stack:** Astro 5, `@astrojs/netlify`, Tailwind 4 (`@tailwindcss/vite`), Drizzle ORM + drizzle-kit, `@neondatabase/serverless`, `@electric-sql/pglite` (tests only), Vitest, tsx, Yarn 4.

**Spec:** `docs/superpowers/specs/2026-12-02-filterizer-astro-neon-design.md`

## Global Constraints

- Node 22 or newer. Set `NODE_VERSION = "22"` in `netlify.toml`.
- Yarn 4 with `nodeLinker: node-modules` in `.yarnrc.yml`. PnP causes friction with the Astro and Netlify tools.
- TypeScript in strict mode everywhere.
- "Today" is always the `America/New_York` calendar date as `YYYY-MM-DD`. Every date column is a Postgres `date`, handled in code as `YYYY-MM-DD` strings (Drizzle `mode: 'string'`).
- Theme colors are exactly `red #BD2408`, `yellow #FFA500` and `blue #2361A1`, plus `white #fff`. The body has a 750px max width.
- The UI says **show** and **shows**. The table is named `events`.
- Secrets come from environment variables `DATABASE_URL`, `ADMIN_PASSWORD_HASH` and `SESSION_SECRET`. Never commit them. `.env` is gitignored and `.env.example` lists the names.
- No new hosted services beyond Netlify and Neon.
- Admin accessibility: every control has a `<label>`. Field errors are linked with `aria-describedby` and `aria-invalid`. An error summary uses `role="alert"`. Everything is operable from the keyboard.
- Schema changes go in only through committed drizzle-kit migrations in `drizzle/`.

## Review Focus

1. **The New York midnight boundary, including daylight-saving days.** A show closing today is listed until midnight in New York, and is gone right after. Pinned in Task 1 (`todayInNewYork`) and Task 3 (listing).
2. **The cached page after midnight.** The CDN must never keep yesterday's list for more than 5 minutes. Pinned in Task 3 (`publicPageHeaders`).
3. **Hostile or sloppy form input.** Fields that are empty or only spaces, `javascript:` URLs, addresses with no scheme (`example.com`), impossible dates (`2026-02-30`) and an end date before the start date are all rejected with a message next to the field. Pinned in Task 5.
4. **Deleting something still in use.** Deleting a venue that has shows, or a neighborhood that has venues, is refused with a message, and nothing is deleted. Pinned in Task 5.
5. **Bad or stale session cookies.** A missing, malformed, tampered or expired cookie, or one signed with an old secret, sends you to the login page and never causes an error. A non-numeric or unknown id in an admin URL gives a 404. Pinned in Task 4 (tokens) and Task 5 (`parseId`).

---

## File Structure

```
astro.config.mjs            Astro + Netlify adapter + Tailwind + astro:env schema
netlify.toml                build commands; production runs migrations first
drizzle.config.ts           drizzle-kit: schema src/db/schema.ts, out ./drizzle
vitest.config.ts
.env.example  .yarnrc.yml  .gitignore  README.md
drizzle/                    generated migrations (committed)
scripts/
  migrate.ts                apply ./drizzle to DATABASE_URL
  hash-password.ts          print ADMIN_PASSWORD_HASH for a password read from stdin
  import-from-sanity.ts     one-time import (CLI wrapper)
src/
  db/schema.ts              tables + inferred types
  db/client.ts              Db type, getDb(url)
  lib/dates.ts              New York "today", closing-date formatting
  lib/cache.ts              public-page cache headers + purge
  lib/auth.ts               password hashing, session tokens
  lib/validation.ts         form parsing + parseId + isHttpUrl
  lib/public-listing.ts     query for the public page
  lib/neighborhoods.ts      admin data access
  lib/venues.ts
  lib/shows.ts
  lib/sanity-import.ts      pure planImport() used by the script
  middleware.ts             /admin guard
  styles/global.css         ported theme
  layouts/PublicLayout.astro
  layouts/AdminLayout.astro
  components/admin/Field.astro
  components/admin/ErrorSummary.astro
  pages/index.astro
  pages/admin/index.astro, login.astro, logout.astro
  pages/admin/neighborhoods/{index,new,[id]}.astro
  pages/admin/venues/{index,new,[id]}.astro
  pages/admin/shows/{index,new,[id]}.astro
tests/
  helpers/test-db.ts        createTestDb(): PGlite + migrations
  *.test.ts                 one per lib module, plus field.test.ts
```

---

### Task 1: Project scaffold and New York dates

**Files:**
- Create: `package.json`, `.yarnrc.yml`, `.gitignore`, `.env.example`, `astro.config.mjs`, `tsconfig.json`, `vitest.config.ts`, `netlify.toml`, `src/styles/global.css`, `src/lib/dates.ts`
- Test: `tests/dates.test.ts`

**Interfaces:**
- Produces:
  - `todayInNewYork(now?: Date): string`
  - `formatClosingDate(isoDate: string): string`
  - Package scripts: `dev`, `build`, `preview`, `check` (astro check), `test` (vitest run), `db:generate`, `db:migrate`, `hash-password`, `import:sanity`.

- [ ] **Step 1: Scaffold the project**

Run `yarn init -2` and set `nodeLinker: node-modules`. Then add the packages:

```bash
yarn add astro @astrojs/netlify tailwindcss @tailwindcss/vite drizzle-orm @neondatabase/serverless @netlify/functions
yarn add -D typescript @astrojs/check vitest tsx drizzle-kit @electric-sql/pglite
```

Configure `astro.config.mjs`:
- `output: 'server'`, `adapter: netlify()`, the Tailwind vite plugin, and `security: { checkOrigin: true }`.
- An `env.schema` declaring `DATABASE_URL`, `ADMIN_PASSWORD_HASH` and `SESSION_SECRET` as `envField.string({ context: 'server', access: 'secret' })`.

Other config files:
- `tsconfig.json` extends `astro/tsconfigs/strict`.
- `.gitignore` covers `node_modules`, `dist`, `.astro`, `.netlify` and `.env`.
- `src/styles/global.css` holds the old `styles.css` theme verbatim. It's in the spec's Global Constraints.
- `netlify.toml` contains:

```toml
[build]
  command = "yarn build"
  publish = "dist"
[build.environment]
  NODE_VERSION = "22"
[context.production]
  command = "yarn db:migrate && yarn build"
```

- [ ] **Step 2: Write the failing tests**

```ts
// tests/dates.test.ts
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
```

- [ ] **Step 3: Run `yarn test` and confirm it FAILS because the module is missing**

- [ ] **Step 4: Implement `src/lib/dates.ts`**

`todayInNewYork` uses `toLocaleDateString('en-CA', {timeZone: 'America/New_York'})`. `formatClosingDate` parses the date as UTC noon and formats it with `en-US`, `{month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'}`.

- [ ] **Step 5: Run `yarn test` and `yarn check`, and confirm both PASS**

- [ ] **Step 6: Commit** with the message `chore: scaffold Astro app with New York date helpers`

---

### Task 2: Database schema, migrations and test database

**Files:**
- Create: `src/db/schema.ts`, `src/db/client.ts`, `drizzle.config.ts`, `drizzle/*` (generated), `scripts/migrate.ts`, `tests/helpers/test-db.ts`
- Test: `tests/schema.test.ts`

**Interfaces:**
- Produces:
  - Tables `neighborhoods`, `venues` and `events`, plus types `Neighborhood`, `Venue` and `Show` (each `$inferSelect`).
  - `type Db = PgDatabase<PgQueryResultHKT, typeof schema>`
  - `getDb(databaseUrl: string): Db`, which is memoized and uses `drizzle-orm/neon-http`.
  - `createTestDb(): Promise<Db>`, which creates a fresh PGlite database with `./drizzle` migrated.

- [ ] **Step 1: Write the schema in `src/db/schema.ts`**

Drizzle property names are in camelCase and column names in snake_case. Use `casing: 'snake_case'` in both `drizzle()` and `drizzle.config.ts`.
- `neighborhoods`:
  - `id` is an identity primary key, and `name` is `text` not null.
  - Add a unique index `neighborhoods_name_lower_idx` on `lower(name)`.
- `venues`:
  - `id`, plus `name`, `address` and `website`, all `text` not null.
  - `neighborhoodId` is an integer, not null, referencing `neighborhoods.id` with `onDelete: 'restrict'`. Index it.
- `events`:
  - `id`, `name` (not null) and `website` (`text`, nullable).
  - `venueId` references `venues.id` with `onDelete: 'restrict'`. Index it.
  - `startDate` and `endDate` are `date(..., {mode: 'string'})`, not null. Index `endDate`.
  - Add a check constraint `events_end_after_start` for `end_date >= start_date`.

- [ ] **Step 2: Generate the migration with `yarn db:generate` and commit what appears in `drizzle/`**

- [ ] **Step 3: Write the failing tests**

```ts
// tests/schema.test.ts
test('migrations apply and tables accept a valid row chain', async () => {
  const db = await createTestDb()
  const [n] = await db.insert(neighborhoods).values({name: 'Chelsea'}).returning()
  const [v] = await db.insert(venues).values({name: 'Gallery', neighborhoodId: n.id, address: '1 W 1st', website: 'https://g.example'}).returning()
  await db.insert(events).values({name: 'Show', venueId: v.id, startDate: '2026-12-01', endDate: '2026-12-01'})
})
test('rejects end date before start date', async () => { /* insert endDate '2026-11-30' with startDate '2026-12-01' → rejects */ })
test('neighborhood names are unique ignoring case', async () => { /* 'Chelsea' then 'chelsea' → rejects */ })
test('cannot delete a venue that has shows', async () => { /* delete venues row → rejects */ })
```

- [ ] **Step 4: Run `yarn test tests/schema.test.ts` and confirm it FAILS (`createTestDb` is missing)**

- [ ] **Step 5: Implement the database code**
- `createTestDb` uses `new PGlite()`, then `drizzle({client, schema, casing: 'snake_case'})` from `drizzle-orm/pglite`, then `migrate(db, {migrationsFolder: 'drizzle'})`.
- `getDb` lives in `src/db/client.ts`.
- `scripts/migrate.ts` reads `process.env.DATABASE_URL`, exits with code 1 and a clear message if it's missing, and runs `drizzle-orm/neon-http/migrator`.
- Wire `db:migrate` to `tsx scripts/migrate.ts`.

- [ ] **Step 6: Run `yarn test` and confirm it PASSES**

- [ ] **Step 7: Commit** with the message `feat: add database schema and migrations`

---

### Task 3: Public page

**Files:**
- Create: `src/lib/public-listing.ts`, `src/lib/cache.ts`, `src/layouts/PublicLayout.astro`, `src/pages/index.astro`, `public/favicon.svg` (copied from the old site)
- Test: `tests/public-listing.test.ts`, `tests/cache.test.ts`

**Interfaces:**
- Consumes: `Db` and the tables (Task 2), `todayInNewYork` and `formatClosingDate` (Task 1).
- Produces:
  - `getOpenListing(db: Db, today: string): Promise<NeighborhoodListing[]>`. The types are:
    - `NeighborhoodListing = {id: number; name: string; venues: ListedVenue[]}`
    - `ListedVenue = {id: number; name: string; address: string; shows: ListedShow[]}`
    - `ListedShow = {id: number; name: string; endDate: string; href: string}`
  - `PUBLIC_PAGE_CACHE_TAG = 'filterizer-public'`
  - `publicPageHeaders(): Record<string, string>`
  - `purgePublicPage(): Promise<void>`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/public-listing.test.ts — seed one db, today = '2026-12-02'
// Chelsea: venue "B Gallery" (website https://b.example) with
//   "Closes today" 11-01..12-02 (no website), "Opens today" 12-02..12-10 (https://show.example),
//   "Ended" 11-01..12-01, "Upcoming" 12-03..12-31;
//   venue "A Gallery" with "Open A" 12-01..12-05.
// Tribeca: venue "Past Only" with one show that ended 11-30.
test('lists only shows open today, grouped and sorted', async () => {
  const listing = await getOpenListing(db, '2026-12-02')
  expect(listing.map(n => n.name)).toEqual(['Chelsea'])
  expect(listing[0].venues.map(v => v.name)).toEqual(['A Gallery', 'B Gallery'])
  expect(listing[0].venues[1].shows.map(s => s.name)).toEqual(['Closes today', 'Opens today'])
})
test('show links fall back to the venue website', async () => {
  const shows = (await getOpenListing(db, '2026-12-02'))[0].venues[1].shows
  expect(shows[0].href).toBe('https://b.example')
  expect(shows[1].href).toBe('https://show.example')
})

// tests/cache.test.ts
test('CDN caches the public page for at most 5 minutes, browsers not at all', () => {
  expect(publicPageHeaders()).toEqual({
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Netlify-CDN-Cache-Control': 'public, s-maxage=300',
    'Netlify-Cache-Tag': 'filterizer-public',
  })
})
```

- [ ] **Step 2: Run `yarn test` and confirm it FAILS**

- [ ] **Step 3: Implement the listing and cache code**
- `getOpenListing` is one joined query filtered on `start_date <= today AND end_date >= today`. It orders by neighborhood name, venue name, end date and show name, then groups the rows in TypeScript.
- `purgePublicPage` calls `purgeCache({tags: [PUBLIC_PAGE_CACHE_TAG]})` from `@netlify/functions`. On failure it logs with `console.error` and does not throw, because a failed purge only delays an update by at most 5 minutes.

- [ ] **Step 4: Build the page**
- Port `Layout.astro` to `PublicLayout.astro` and `index.astro` from `bhoggard/filterizer-from-sanity`. Keep the same markup, classes and copy. Use `<h3>` for neighborhood names and `<h4>` for venue names; Tailwind's reset makes this look identical.
- Shows read `{name} closes {formatClosingDate(endDate)}`.
- In `index.astro`, read `DATABASE_URL` from `astro:env/server`, call `getOpenListing(getDb(DATABASE_URL), todayInNewYork())`, and set every `publicPageHeaders()` entry on `Astro.response.headers`.

- [ ] **Step 5: Run `yarn test` and `yarn check`, and confirm they PASS**

- [ ] **Step 6: Check the page by hand**

Set `DATABASE_URL` in `.env` to a Neon **dev branch**, run `yarn db:migrate` against it, insert a row, and confirm `yarn dev` renders it at `/`.

- [ ] **Step 7: Commit** with the message `feat: render public page from Postgres with CDN caching`

---

### Task 4: Login, sessions and the admin guard

**Files:**
- Create: `src/lib/auth.ts`, `src/middleware.ts`, `src/pages/admin/login.astro`, `src/pages/admin/logout.astro`, `src/pages/admin/index.astro`, `src/layouts/AdminLayout.astro`, `scripts/hash-password.ts`
- Test: `tests/auth.test.ts`

**Interfaces:**
- Produces:
  - `SESSION_COOKIE = 'filterizer_session'` and `SESSION_MAX_AGE_SECONDS = 2592000` (30 days).
  - `hashPassword(password: string): Promise<string>`, which returns `scrypt$<salt b64url>$<key b64url>`, using a 16-byte random salt and a 64-byte key from `node:crypto` `scrypt`.
  - `verifyPassword(password: string, stored: string): Promise<boolean>`, which returns `false` for any malformed `stored` and compares with `timingSafeEqual`.
  - `createSessionToken(secret: string, nowMs?: number): string`, which returns `<expiresMs>.<HMAC-SHA256(expiresMs) b64url>`.
  - `verifySessionToken(token: string | undefined, secret: string, nowMs?: number): boolean`
  - `AdminLayout.astro` with props `{title: string}`. It renders nav links (Shows, Venues, Neighborhoods), a POST logout button and a `<main>` with an `<h1>{title}</h1>`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/auth.test.ts
test('password round-trip', async () => {
  const stored = await hashPassword('correct horse')
  expect(stored).toMatch(/^scrypt\$[\w-]+\$[\w-]+$/)
  expect(await verifyPassword('correct horse', stored)).toBe(true)
  expect(await verifyPassword('wrong', stored)).toBe(false)
})
test.each(['', 'plaintext', 'scrypt$only-one-part', 'bcrypt$a$b'])('malformed stored hash %j is rejected', async s => {
  expect(await verifyPassword('x', s)).toBe(false)
})
test('session tokens', () => {
  const now = 1_800_000_000_000
  const t = createSessionToken('secret-a', now)
  expect(verifySessionToken(t, 'secret-a', now + 1000)).toBe(true)
  expect(verifySessionToken(t, 'secret-a', now + 2592000 * 1000 + 1)).toBe(false) // expired
  expect(verifySessionToken(t, 'secret-b', now)).toBe(false)                     // rotated secret
  expect(verifySessionToken(t.replace(/^\d/, '9'), 'secret-a', now)).toBe(false) // tampered expiry
})
test.each([undefined, '', 'abc', '1.2.3', '.sig', '123.'])('malformed token %j is rejected', t => {
  expect(verifySessionToken(t, 'secret-a')).toBe(false)
})
```

- [ ] **Step 2: Run `yarn test tests/auth.test.ts` and confirm it FAILS**

- [ ] **Step 3: Implement `src/lib/auth.ts`, then run the tests and confirm they PASS**

- [ ] **Step 4: Write the middleware and pages**
- **Middleware:** for paths under `/admin`, except `/admin/login`, an invalid session redirects (303) to `/admin/login?next=<path>`. `next` is only honored if it starts with `/admin`. Every `/admin` response gets `Cache-Control: private, no-store`.
- **Login page:** POST verifies the password against `ADMIN_PASSWORD_HASH`. On success it sets the cookie (HttpOnly, Secure, SameSite=Lax, Path `/`, Max-Age `SESSION_MAX_AGE_SECONDS`) and redirects. On failure it waits 1000 ms and re-renders with "Incorrect password." in an `ErrorSummary` (`role="alert"`). The form has one labelled password field with `autocomplete="current-password"`.
- **Logout page:** accepts POST only. It deletes the cookie and redirects to `/admin/login`.
- **Admin index:** `/admin` redirects to `/admin/shows`.
- **Hash script:** `scripts/hash-password.ts` reads one line from stdin and prints `hashPassword(line)`. Wire it to the `hash-password` package script.

- [ ] **Step 5: Check by hand with `yarn dev`**
- `/admin/shows` redirects to the login page.
- A wrong password shows the error.
- The right password reaches `/admin/shows` (a 404 for now is fine).
- Logging out returns to the login page.

- [ ] **Step 6: Commit** with the message `feat: single-password admin login`

---

### Task 5: Validation and admin data access

**Files:**
- Create: `src/lib/validation.ts`, `src/lib/neighborhoods.ts`, `src/lib/venues.ts`, `src/lib/shows.ts`
- Test: `tests/validation.test.ts`, `tests/neighborhoods.test.ts`, `tests/venues.test.ts`, `tests/shows.test.ts`

**Interfaces:**
- Consumes: `Db`, the tables and their types (Task 2).
- Produces (validation.ts):
  - Types:
    - `FieldErrors = Partial<Record<string, string>>`
    - `Parsed<T> = {ok: true; value: T} | {ok: false; errors: FieldErrors; values: Record<string, string>}`
    - `NeighborhoodInput = {name}`
    - `VenueInput = {name; neighborhoodId: number; address; website}`
    - `ShowInput = {name; venueId: number; startDate; endDate; website: string | null}`
  - `parseNeighborhood(form: FormData): Parsed<NeighborhoodInput>`, `parseVenue(form)` and `parseShow(form)`. Form field names match the input properties.
  - `parseId(param: string | undefined): number | null`, which accepts positive integers only.
  - `isHttpUrl(value: string): boolean`
- Produces (data modules). Every one takes `db: Db` first:
  - `SaveResult<T> = {ok: true; value: T} | {ok: false; errors: FieldErrors}`
  - `DeleteResult = {ok: true} | {ok: false; message: string}`
  - Neighborhoods: `listNeighborhoods(db)` returns `(Neighborhood & {venueCount: number})[]` sorted by name. Also `getNeighborhood(db, id)`, `saveNeighborhood(db, input, id?)` and `deleteNeighborhood(db, id)`.
  - Venues: `listVenues(db)` returns `(Venue & {neighborhoodName: string; showCount: number})[]`, sorted by neighborhood then name. Also `getVenue`, `saveVenue`, `deleteVenue`, and `listVenueOptions(db)`, which returns `{neighborhood: string; venues: {id: number; name: string; address: string}[]}[]`.
  - Shows:
    - `type ShowFilter = 'active' | 'open' | 'upcoming' | 'past' | 'all'`
    - `listShows(db, filter, today)` returns `(Show & {venueName: string; venueAddress: string})[]`.
    - `listShowsForVenue(db, venueId)` returns `Show[]` by start date, newest first.
    - Also `getShow`, `saveShow` and `deleteShow`.

Exact user-facing messages:

| Case | Message |
|---|---|
| missing field | `This field is required.` |
| bad URL | `Enter a full web address starting with http:// or https://.` |
| bad date | `Enter a real date as YYYY-MM-DD.` |
| end before start | `End date must be on or after the start date.` |
| duplicate neighborhood | `A neighborhood with this name already exists.` |
| unknown neighborhood / venue id | `Choose a neighborhood.` / `Choose a venue.` |
| blocked delete | `Can't delete {name}: it still has {n} venue(s).` / `… {n} show(s).` (use singular when n is 1) |

- [ ] **Step 1: Write the failing validation tests**

```ts
// tests/validation.test.ts
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f }

test('trims and accepts a valid show; empty website becomes null', () => {
  expect(parseShow(form({name: ' X ', venueId: '3', startDate: '2026-12-01', endDate: '2026-12-01', website: ' '})))
    .toEqual({ok: true, value: {name: 'X', venueId: 3, startDate: '2026-12-01', endDate: '2026-12-01', website: null}})
})
test('whitespace-only required fields are missing', () => {
  const r = parseVenue(form({name: '  ', neighborhoodId: '1', address: '', website: 'https://a.example'}))
  expect(r).toMatchObject({ok: false, errors: {name: 'This field is required.', address: 'This field is required.'}})
})
test.each(['example.com', 'javascript:alert(1)', 'ftp://x.example', '/relative'])('rejects website %j', w => {
  expect(isHttpUrl(w)).toBe(false)
})
test('rejects impossible dates and end before start', () => {
  expect(parseShow(form({name: 'X', venueId: '1', startDate: '2026-02-30', endDate: '2026-03-01'})))
    .toMatchObject({ok: false, errors: {startDate: 'Enter a real date as YYYY-MM-DD.'}})
  expect(parseShow(form({name: 'X', venueId: '1', startDate: '2026-12-02', endDate: '2026-12-01'})))
    .toMatchObject({ok: false, errors: {endDate: 'End date must be on or after the start date.'}})
})
test.each([['12', 12], ['0', null], ['-1', null], ['1.5', null], ['abc', null], ['', null], [undefined, null], ['12abc', null]])
  ('parseId(%j)', (input, expected) => expect(parseId(input)).toBe(expected))
```

- [ ] **Step 2: Run the tests and confirm they FAIL. Implement `validation.ts`, then confirm they PASS**

- [ ] **Step 3: Write the failing data tests**

Each test gets its own `createTestDb()`.
- `saveNeighborhood` with `'chelsea'` when `'Chelsea'` exists returns `{ok: false, errors: {name: 'A neighborhood with this name already exists.'}}`. Renaming a neighborhood to its own name with different case succeeds.
- `deleteNeighborhood` on a neighborhood with 2 venues returns `{ok: false, message: "Can't delete Chelsea: it still has 2 venues."}` and the row still exists. With 0 venues it returns `{ok: true}`.
- `deleteVenue` with 1 show returns `{ok: false, message: "Can't delete Gallery: it still has 1 show."}`.
- `saveVenue` with an unknown `neighborhoodId` returns `{ok: false, errors: {neighborhoodId: 'Choose a neighborhood.'}}`. `saveShow` with an unknown `venueId` returns `errors.venueId: 'Choose a venue.'`.
- `listShows`, using the Task 3 seed shape with today `'2026-12-02'`:
  - `'open'` gives "Open A", "Closes today", "Opens today".
  - `'upcoming'` gives "Upcoming".
  - `'past'` gives "Ended" first.
  - `'active'` is `open` plus `upcoming`.
  - Ordering: `past` and `all` sort by end date, newest first. The other filters sort by end date, oldest first.
- `listShowsForVenue` returns newest start date first.
- `listVenueOptions` groups by neighborhood name. Two venues both named "Theodore" in Tribeca both appear, each with its address.

- [ ] **Step 4: Run the tests and confirm they FAIL. Implement the three data modules, then confirm they PASS**

Delete functions count the dependent rows first and return the message. The foreign key `restrict` is the backstop.

- [ ] **Step 5: Commit** with the message `feat: admin validation and data access`

---

### Task 6: Admin pages

**Files:**
- Create: `src/components/admin/Field.astro`, `src/components/admin/ErrorSummary.astro`, the nine pages under `src/pages/admin/{neighborhoods,venues,shows}/`
- Test: `tests/field.test.ts`

**Interfaces:**
- Consumes: everything from Task 5, `AdminLayout` (Task 4), `purgePublicPage` (Task 3), `todayInNewYork` (Task 1).
- Produces:
  - `Field.astro` with props `{name: string; label: string; value?: string; error?: string; type?: 'text' | 'url' | 'date'; required?: boolean}`. It renders a `<label for>`, an `<input id={name}>`, and when there's an error, `aria-invalid="true"` plus `aria-describedby="{name}-error"` pointing at `<p id="{name}-error">`.
  - `ErrorSummary.astro` with props `{errors: FieldErrors | string}`. It renders nothing when empty, otherwise `<div role="alert">` listing the errors.

- [ ] **Step 1: Write the failing component test using Astro's container API**

```ts
// tests/field.test.ts
import {experimental_AstroContainer as AstroContainer} from 'astro/container'
test('Field ties its error to the input', async () => {
  const c = await AstroContainer.create()
  const html = await c.renderToString(Field, {props: {name: 'website', label: 'Website', error: 'Bad'}})
  expect(html).toContain('<label for="website"')
  expect(html).toMatch(/aria-invalid="true"/)
  expect(html).toMatch(/aria-describedby="website-error"/)
  expect(html).toMatch(/id="website-error"[^>]*>Bad</)
})
```

`vitest.config.ts` must use `getViteConfig` from `astro/config` so `.astro` imports compile.

- [ ] **Step 2: Run the test and confirm it FAILS. Implement both components, then confirm it PASSES**

- [ ] **Step 3: Build the pages, using one pattern for all three types**

Every page gets a `Db` from `getDb(DATABASE_URL)`.
- **`index.astro` (list page):**
  - A table of records with a link to edit each one, plus a "New …" link.
  - Neighborhoods show their venue count.
  - Venues show neighborhood, address and show count.
  - Shows show name, venue (with address), start date and end date. The shows page has a `?when=` filter with the five `ShowFilter` values as links, defaulting to `active`; an unknown value falls back to `active`.
- **`new.astro`:**
  - GET renders an empty form.
  - POST runs `parse*`, then `save*`. On success it calls `purgePublicPage()` and redirects with a 303 to the list page. On errors it re-renders with status 422, the `ErrorSummary` and the submitted values.
  - The show form's `venueId` field is a `<select>` with an `<optgroup>` per neighborhood. Each option reads "Name — address".
  - `/admin/shows/new?venue=ID` pre-selects that venue.
- **`[id].astro`:**
  - `parseId` runs first. A `null` id, or a record that doesn't exist, returns a 404.
  - The page has an edit form, which saves the same way as `new.astro`.
  - A separate delete form posts `_action=delete`. On success it purges and redirects. When the delete is blocked, it re-renders with the message in the `ErrorSummary`.
  - The venue edit page also lists `listShowsForVenue`, with each show linking to its edit page, plus an "Add a show here" link to `/admin/shows/new?venue={id}`.

- [ ] **Step 4: Run `yarn check` and `yarn test` and confirm both PASS**

- [ ] **Step 5: Check by hand with `yarn dev` against the Neon dev branch, using only the keyboard**
- Create a neighborhood, venue and show.
- Submit the show with the end date before the start date and confirm the error appears next to the field.
- Edit the show.
- Try to delete the venue and confirm it's refused.
- Delete the show, then the venue.
- Confirm `/` reflects each change.

- [ ] **Step 6: Commit** with the message `feat: admin pages for neighborhoods, venues and shows`

---

### Task 7: One-time Sanity import

**Files:**
- Create: `src/lib/sanity-import.ts`, `scripts/import-from-sanity.ts`
- Test: `tests/sanity-import.test.ts`

**Interfaces:**
- Consumes: `isHttpUrl` (Task 5), the tables (Task 2).
- Produces:
  - `type SanityExport = {neighborhoods: {_id: string; name: string}[]; venues: {_id: string; name: string; address: string; website: string; neighborhood: {_ref: string}}[]; events: {_id: string; name: string; startDate: string; endDate: string; website?: string; venue: {_ref: string}}[]}`
  - `type Rejected = {type: 'neighborhood' | 'venue' | 'show'; sanityId: string; name: string; reason: string}`
  - `planImport(data: SanityExport): {neighborhoods: SanityExport['neighborhoods']; venues: SanityExport['venues']; events: SanityExport['events']; rejected: Rejected[]}`
  - `importPlan(db: Db, plan): Promise<{neighborhoods: number; venues: number; shows: number}>`. It inserts in order inside `db.transaction`, mapping Sanity ids to new ids, and throws if any table already has rows.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/sanity-import.test.ts
test('rejects a show that ends before it starts, with the dates in the reason', () => {
  const plan = planImport(fixtureWith({event: {_id: 'e1', name: 'Less Is Morbid', startDate: '2025-11-19', endDate: '2025-07-05', venue: {_ref: 'v1'}}}))
  expect(plan.events).toHaveLength(0)
  expect(plan.rejected).toEqual([{type: 'show', sanityId: 'e1', name: 'Less Is Morbid', reason: 'end date 2025-07-05 is before start date 2025-11-19'}])
})
test('a venue with a missing neighborhood is rejected, and so are its shows', () => { /* reasons: 'neighborhood n9 not found', 'venue v1 was rejected' */ })
test('a venue with a non-http website is rejected', () => { /* reason: 'website "example.com" is not an http(s) URL' */ })
test('importPlan inserts everything with correct links and refuses a non-empty db', async () => {
  const db = await createTestDb()
  expect(await importPlan(db, planImport(goodFixture))).toEqual({neighborhoods: 2, venues: 3, shows: 4})
  // the show's venue resolves to the right venue name; second call rejects with /not empty/
})
```

`importPlan` must work with the PGlite `Db`, which supports `transaction`.

- [ ] **Step 2: Run the tests and confirm they FAIL. Implement `sanity-import.ts`, then confirm they PASS**

- [ ] **Step 3: Write the script**

`scripts/import-from-sanity.ts`:
- Fetch the query below with plain `fetch` (no Sanity client package) from `https://ng5yto4p.api.sanity.io/v2023-05-03/data/query/production`.

```groq
{"neighborhoods": *[_type=="neighborhood" && !(_id in path("drafts.**"))]{_id,name},
 "venues": *[_type=="venue" && !(_id in path("drafts.**"))]{_id,name,address,website,neighborhood},
 "events": *[_type=="event" && !(_id in path("drafts.**"))]{_id,name,startDate,endDate,website,venue}}
```

- Run `planImport`, then `importPlan`, using a `drizzle-orm/neon-serverless` `Pool` on `DATABASE_URL`, because neon-http has no interactive transactions.
- Print the counts and every rejected record.
- Wire it to the `import:sanity` package script.

- [ ] **Step 4: Run it against the Neon dev branch by hand**

Run `yarn import:sanity`. Expect 18 neighborhoods, 91 venues and 115 shows, with the MoMA "Less Is Morbid" show rejected, unless Barry has fixed it in Sanity. Then compare `/` with the live filterizer.com.

- [ ] **Step 5: Commit** with the message `feat: one-time import from Sanity`

---

### Task 8: Deployment docs and full verification

**Files:**
- Create: `README.md`
- Modify: `.env.example` (final variable list)

- [ ] **Step 1: Write `README.md`**

It covers:
- **Local setup:** Yarn, a `.env` copied from `.env.example`, and a Neon dev branch.
- **Commands:** every package script and what it does.
- **First production setup:**
  1. Create the Neon project.
  2. Set `DATABASE_URL`, `ADMIN_PASSWORD_HASH` (from `yarn hash-password`) and `SESSION_SECRET` (`openssl rand -base64 48`) in Netlify site settings.
  3. Deploy, which runs migrations.
  4. Run `DATABASE_URL=<prod> yarn import:sanity` once.
- **The preview warning:** preview deploys share the production database, so edits made in a preview are real.
- **The switchover checklist** from the spec's "Switching over" section, including checking how the old site's daily rebuild really works.

- [ ] **Step 2: Run `yarn check && yarn test && yarn build` and confirm all three exit 0 with no type errors**

- [ ] **Step 3: Commit** with the message `docs: setup, deploy and switchover guide`

---

## Self-review notes

Every requirement in the spec maps to a task:
- **Public page parity and New York today:** Tasks 1 and 3.
- **Caching:** Task 3.
- **Data model and blocked deletes:** Tasks 2 and 5.
- **Single login:** Task 4.
- **Lists, filters, grouped venue picker with addresses, venue page listing its shows:** Tasks 5 and 6.
- **Accessibility:** Task 6 and Global Constraints.
- **Migrations only on production deploys:** Tasks 1 and 2.
- **Import with the known bad record:** Task 7.
- **Switchover:** Task 8. The actual cutover is Barry's manual step.
