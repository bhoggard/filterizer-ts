# Filterizer as one Astro app on Neon: design

Date: 2026-12-02
Status: approved by Barry, 2026-12-02

## Intent

filterizer.com is a one-page list of NYC art shows that Barry Hoggard and James Wagner recommend. Today it runs on two repos and three services:

- **filterizer-studio**: a Sanity Studio that holds the content.
- **filterizer-from-sanity**: an Astro site, built ahead of time on Netlify, that reads from Sanity.
- **A GitHub Actions job** that rebuilds the site every morning so shows appear and drop off on the right New York date.

The goal is **fewer moving parts**: one TypeScript app in this repo (`filterizer-ts`), deployed to Netlify, with the content in a free Neon Postgres database. The app serves both the public page and a small admin area behind a login. Barry is the only editor.

## Goals

- One repo, one Netlify site, one database, and no Sanity.
- The public page shows exactly what it shows today, with the same grouping, order, links and look.
- The public page is always correct for today's New York date, with no scheduled rebuild.
- A small admin area where Barry can create, edit and delete neighborhoods, venues and shows.
- All existing Sanity content is moved into Postgres once (18 neighborhoods, 91 venues and 116 shows as of 2026-12-02).

## Non-goals

- More than one admin user, user management, roles, or self-service password reset.
- Images, rich text, drafts, scheduled publishing, or revision history.
- A public API, search, RSS, or extra public pages.
- A separate database copy for each preview deploy.
- Keeping Sanity in sync after the switch.

## Anti-goals (failure even if it technically works)

- The public page gets noticeably slower, or shows yesterday's list after New York midnight.
- The admin depends on another hosted service, such as an identity provider or a separate CMS.
- The admin password is stored or committed in plain text.
- The admin is unusable from the keyboard or with a screen reader.

## Constraints

- **Hosting:** Netlify, on Barry's **Free Legacy** plan. Netlify's own database product needs a credit-based plan, so it's not available.
- **Database:** Neon's free plan. It sleeps after a few minutes idle, and the first query after that takes roughly half a second extra.
- **Language:** TypeScript throughout.
- **Toolchain:** match the existing repos. That means Astro 5, Tailwind 4 and Yarn 4 (Berry). Node is 22 or newer.
- **Dates:** a show has a start date and an end date with no time. "Today" always means today's date in `America/New_York`.

## Approaches considered

1. **Astro doing everything (chosen).** The public page is rendered on request on Netlify, and the admin is a few plain Astro pages with HTML forms. Most of the current page markup and Tailwind setup carries over, and the result is one framework and one deploy. The cost is that the admin screens are hand-built and plain.
2. **Payload CMS on Next.js.** It gives a polished admin screen for free, but it's a large framework that's heavier to run on Netlify and more to keep updated. It was rejected because it works against "fewer moving parts".
3. **Hand-written Netlify Functions.** This has the fewest dependencies, but it would mean rebuilding templating and routing that Astro already provides, so it was rejected.

**Database.** Barry chose Neon's free plan over the alternatives:
- **Netlify Database** isn't available on Free Legacy.
- **Supabase's** free projects pause after about a week without activity, which is risky for a site that's edited occasionally.

## Decisions

Items marked *(Claude's call)* were proposed in the design conversation, not chosen by Barry. Change any of them freely.

### App shape

- Astro with `output: 'server'` and the `@astrojs/netlify` adapter. Pages render on request in Netlify Functions.
- Routes:
  - `/` is the public page.
  - `/admin/login` and `/admin/logout` handle signing in and out.
  - Everything else under `/admin/*` needs a valid session. *(Claude's call)*
- The page markup and `styles.css` are ported from `filterizer-from-sanity`. That includes the theme colors `red #BD2408`, `yellow #FFA500` and `blue #2361A1`, plus the 750px max width.

### Data model *(Claude's call, mirrors the Sanity schema)*

- `neighborhoods`: `id`, `name` (required, unique).
- `venues`: `id`, `name` (required), `neighborhood_id` (required, references neighborhoods), `address` (required), `website` (required, must be http or https).
- `events`: `id`, `name` (required), `venue_id` (required, references venues), `start_date` (required, type `date`), `end_date` (required, type `date`, on or after `start_date`), `website` (optional, http or https).
- The table keeps the name `events` to match the old schema. The UI calls them **shows**.
- Deleting is blocked while something still refers to the record. You can't delete a neighborhood that still has venues, or a venue that still has shows. The admin explains why instead of failing silently.
- Drizzle ORM handles the schema and queries, using Neon's serverless driver. Migrations are generated with `drizzle-kit generate` and committed to the repo.

### Public page

Same behavior as today's `index.astro` and `getVenuesGroupedByNeighborhood`:

- Neighborhoods are sorted by name, and venues within each by name.
- A venue shows the shows where `start_date <= today <= end_date`, sorted by end date with the earliest first.
- Neighborhoods and venues with no open shows are hidden.
- A show links to its own website if it has one, otherwise to its venue's website. Each show reads "closes Mon D, YYYY".
- **Caching *(Claude's call)*:** the response is cached on Netlify's CDN for a short time, so most visitors never wake the database. Saving anything in the admin clears that cache. The cache must never serve the previous day's list for long after New York midnight. The builder picks the exact time-to-live and mechanism, and must test the midnight case.

### Admin *(Claude's call unless noted)*

- **Single login (Barry's decision):** there are no user records.
  - The password hash lives in an environment variable, `ADMIN_PASSWORD_HASH`, hashed with Node's built-in `scrypt` so no extra package is needed.
  - A `SESSION_SECRET` environment variable signs the session cookie, which is HttpOnly, Secure, SameSite=Lax and lasts 30 days.
  - Astro middleware guards `/admin/*`, and Astro's built-in origin check protects form posts.
  - Failed logins get a short delay.
  - A small script prints a hash for a chosen password.
- **Lists:** neighborhoods, venues (with their neighborhood) and shows (with venue and dates). The shows list can be filtered to open now, upcoming or past, and defaults to open now and upcoming.
- **Forms:**
  - Create and edit forms exist for each type, with server-side validation that matches the data model and error messages next to the fields they belong to.
  - The venue picker on the show form groups venues by neighborhood and shows each venue's address. Two venues are both named "Theodore", both in Tribeca at 373 Broadway on different floors, so the name and neighborhood alone don't tell them apart. The admin venue list shows the address for the same reason.
- **The venue edit page lists all of that venue's shows,** newest first, each linking to its edit page. It also has an "Add a show here" link that pre-fills the venue. This replaces the Studio's custom `VenueEvents` panel.
- **Accessibility:** every form control has a real label, errors are announced and tied to their fields, every action works from the keyboard, and pages have sensible headings.

### Migrations and deploys *(Claude's call)*

- `DATABASE_URL` (the Neon connection string) is stored as a Netlify environment variable and in a local `.env` that is never committed.
- Migrations run only during production deploys, through a production-only build command in `netlify.toml`.
- Preview deploys use the same production database and do not run migrations. With one editor this is acceptable, but writes made in a preview are real.

### Moving the data over *(Claude's call)*

- A one-time script reads every neighborhood, venue and show from the public Sanity API (project `ng5yto4p`, dataset `production`, no token needed) and inserts them into an empty database.
- It maps Sanity references to the new foreign keys and reports the counts afterwards.
- Any record that breaks the new rules is reported, not silently fixed. Examples are a show that ends before it starts, or a venue website that isn't http or https.
- To check the result, compare the new `/` with the live filterizer.com on the same day.
- **Known bad record:** one show, "Artist's Choice: Arthur Jafa—Less Is Morbid" at MoMA, has a start date of 2025-11-19 and an end date of 2025-07-05. Both dates are past, so it doesn't affect the public page. The script reports it and skips it, leaving 115 shows, unless Barry fixes it in Sanity before the import. *(Claude's call)*

### Switching over *(Claude's call)*

1. Deploy to a new Netlify site and check it on its `*.netlify.app` address.
2. Move the `filterizer.com` domain to the new site.
3. Turn off the daily rebuild workflow (`.github/workflows/daily-rebuild.yml` in `filterizer-from-sanity` on GitHub), and archive both old repos. Note that this workflow calls a *Vercel* deploy hook even though the site is on Netlify, so it may already be doing nothing. Check how the live site actually gets its daily rebuild before relying on it.
4. Leave the Sanity project untouched until Barry is happy, then delete it if he wants.

## Left to the builder

- Project layout, file names, and how the code is split into modules.
- ID types (serial or UUID) and index choices.
- The exact cache time-to-live and how the cache is cleared, within the rules above.
- The test setup. At minimum, tests must cover the "open today in New York" filter, including the midnight boundary, the session cookie signing and checking, and form validation.
- Admin page layout and styling, kept plain and consistent with the public page's colors.
