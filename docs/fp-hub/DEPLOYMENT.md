# FP Financing Hub: deploying to www.astellic.com/fp_financing_hub

The site is the Vercel project `astellic-website`; production deploys from
`master`. The hub is on branch `fp-financing-hub`.

## The hub has its own database

All hub data lives in a separate Postgres database (`FP_HUB_DATABASE_URL`):
documents, evidence, financing records, reports, **hub accounts**, their
sign-in records and the hub's audit trail. The website's database
(`DATABASE_URL`) is never read or changed by the hub, and the website never
depends on hub tables. So:

- **Production's existing Neon database is not touched**: no backup branch,
  no migration, no change to other projects' data.
- **Hub accounts are separate** from Astelfin and HP-Hub accounts. A hub
  session carries no website rights. It is refused by Astelfin and HP-Hub
  admin even if the hub account's own record says otherwise (checked
  18 Dec 2026).
- Deploying the code before the hub database exists is safe for the rest of
  the site. Only `/fp_financing_hub` would fail until it is set up.

Checked before writing this:

- type check clean, 185 tests pass
- a clean production build succeeds (also without `FP_HUB_DATABASE_URL` set)
- on a fresh database, the setup script creates a schema identical to
  `prisma/schema.prisma`, with the hub's 7 triggers and 23 checks
- local sign-in, pages and writes all run against the hub database only

## Steps

### 1. Create the hub database (Vercel)

Vercel → astellic-website → **Storage** → **Create database** → **Neon**
(Serverless Postgres). Region: London (`eu-west-2`) or the closest to the team.
Give it a name such as `fp-financing-hub`.

When connecting it to the project:

- Environments: **Production** and **Preview**.
- **Environment variable prefix: `FP_HUB`**. Vercel then names the variable
  `FP_HUB_DATABASE_URL`. Without a prefix it would create or overwrite
  `DATABASE_URL`, which is the website's database. Double-check this before
  you confirm.

This makes a new Neon project managed through Vercel, separate from your
existing one.

### 2. Create the hub's private file store (Vercel)

Vercel → **Storage** → **Create** → **Blob** → access **Private**, named e.g.
`fp-hub-files`, connected to `astellic-website` for Production and Preview.
Its token must be named **`FP_HUB_BLOB_TOKEN`** (or `FP_HUB_BLOB_TOKEN_READ_WRITE_TOKEN`, the name Vercel gives it when connected with prefix `FP_HUB_BLOB_TOKEN`). If Vercel offers
`BLOB_READ_WRITE_TOKEN`, use a custom name or prefix: that name is the
website's shared store.

Until `FP_HUB_BLOB_TOKEN` is set, production refuses uploads (deliberately,
so confidential files never land in the shared store). Web-link documents
and everything else still work.

AI features (Search online, Ask the evidence, AI extraction) are off until
you add `FP_HUB_AI_ENABLED` = `true` (Production and Preview) and, in the
hub, tick *May use AI* for each member under Administration → Members. Online
search sends only the typed request; questions send only public documents and
confidential ones whose client authorisation is recorded; extraction needs
that authorisation per document.

### 3. Set up the hub database (once)

From the project folder, with the new database's connection string. Copy it
from Vercel → Storage → the database → `.env.local` tab, or from Neon →
Connect. It contains a password: don't commit or share it.

In PowerShell:

```
$env:FP_HUB_DATABASE_URL = "<hub connection string>"
npm run fp-hub:setup-db
npm run fp-hub:seed -- --create-admin <your-email> --name "<Your Name>"
```

- `fp-hub:setup-db` creates the tables and the hub's database rules in one
  transaction. It refuses to touch a database that already has tables, and
  refuses the website's `DATABASE_URL`.
- `fp-hub:seed` creates the 6 workspaces (Country 1 = Malawi, pilot) and the
  reference lists. `--create-admin` creates your administrator account and
  **asks for its password in the terminal** (hidden). The password is never
  part of the command.
- Re-running the seed is safe; it never overwrites edits.

Optional: load the Malawi pilot evidence (5 public documents, 38 entries, all
pending review). The first command only checks the quotes; the second writes:

```
npx tsx --tsconfig tsconfig.json scripts/fp-hub/malawi-pilot/load.ts
npx tsx --tsconfig tsconfig.json scripts/fp-hub/malawi-pilot/load.ts --write
```

Then close that PowerShell window, or run
`Remove-Item Env:FP_HUB_DATABASE_URL`.

### 4. Preview, then go live

Push `fp-financing-hub`. Vercel builds a preview with the hub database. Sign
in at `<preview-url>/fp_financing_hub/portal/login` and run the smoke test. Then
merge into `master`; Vercel deploys to www.astellic.com.

## Smoke test

- [ ] Astelfin and HP-Hub admin sign-in still work (shared sign-in code changed)
- [ ] `/fp_financing_hub` shows the public hub without sign-in
- [ ] `/fp_financing_hub/portal` while signed out redirects to the hub login
- [ ] Your hub administrator signs in; dashboard shows 6 workspaces
- [ ] While signed in to the hub, `/astelfin_26` and `/hp-hub/admin` refuse access
- [ ] Documents: add a web-link document and open it
- [ ] Upload a small PDF: works if `FP_HUB_BLOB_TOKEN` is set, otherwise a clear refusal
- [ ] Reports: create a Malawi snapshot; export Word and PDF (marked DRAFT)
- [ ] *Vet evidence*: accept one document, then find it (with its cover) under
      `/fp_financing_hub/sources`
- [ ] *Load files*: load an insight file, publish the draft under *Insights*, then
      find it on `/fp_financing_hub`
- [ ] https://www.astellic.com/robots.txt disallows `/fp_financing_hub/portal`
- [ ] HP-Hub bulk upload still makes PDF thumbnails (PDF.js setup changed)

## Rolling back

- **Code:** Vercel → Deployments → previous production deployment → *Instant
  Rollback*. The website's database was never changed, so nothing else is needed.
- **Hub database:** independent of everything else. To start over, delete it
  in Vercel → Storage and repeat steps 1 and 3.

## Later schema changes

The hub database is set up from `prisma/schema.prisma` plus
`prisma/fp-hub-db/rules.sql`; it doesn't use `prisma migrate`. When a code
change adds hub tables or columns, update the hub database **before** the code
goes live:

```powershell
npm.cmd run fp-hub:update-live
```

It asks for the live connection string (hidden as you paste), refuses the local
test database, and applies the change in one transaction. (`fp-hub:update-db`
without a connection string set updates the **local** database only.)
It applies additions only: if anything would be dropped or renamed it stops
and changes nothing.

## Weekly search and analysis: settings

- The Anthropic API account needs credit (platform.claude.com → Billing).
  Without it, searches and analyses fail and say so.
- `CRON_SECRET` (Production): any long random value. Vercel sends it with
  scheduled jobs; without it the weekly search refuses to run.
- `FP_HUB_AI_ENABLED=true` (Production, and Preview to use the Deep search
  button there). Scheduled jobs run only on the production deployment.
- Your account needs *May use AI* (Administration → Members) for the button.
- `FP_HUB_INDEXING=true` only when the public hub should appear in search
  engines.

## Fixed while preparing

- `next.config.mjs` had `serverExternalPackages: ["pdfjs-dist"]`. That setting
  is site-wide, and it broke the production build of HP-Hub's browser-side PDF
  thumbnails. The hub now loads PDF.js unbundled at run time
  (`lib/fp-hub/extract.ts`), with its files traced into the hub's functions.
- The shared sign-in code no longer reads hub tables on the website's
  database. Hub sign-ins use only the hub database (`lib/auth.ts`).
