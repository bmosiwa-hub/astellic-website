# FP Financing Hub: deploying to www.astellic.com/fp_financing_hub

Prepared 18 Dec 2026. The site is the Vercel project `astellic-website`;
production deploys from `master`. The hub is on branch `fp-financing-hub`.

Checked before writing this:

- type check clean, 185 tests pass
- a production build (`npm ci && npm run build`) succeeds
- PDF reading works inside the production build

## Read first: order matters

**The database must be migrated before the code reaches production.**
Sign-in for the whole site (`lib/auth.ts`) now loads the user's FP Hub
membership. If the new code runs against a database without the `FpMember`
table, **every sign-in fails, Astelfin and HP-Hub included.**

**Preview deployments use the production database.** In Vercel,
`DATABASE_URL` is one variable shared by Production and Preview. So pushing
the branch (which builds a preview) also needs the migrations first.

The migrations are additive. They create `Fp*` tables, types and triggers,
plus one foreign key from `FpMember` to `User`. Nothing existing is altered or
dropped, so the current site runs unchanged on a migrated database. That makes
"migrate first, deploy second" safe.

## What only you can do or decide

| | Item | Where |
|---|---|---|
| 1 | Approve going live | Your decision |
| 2 | Create a **private** Blob store for the hub | Vercel → Storage → Create → Blob → access *Private*, connect to `astellic-website` |
| 3 | Choose the first hub administrator: an **existing** Astellic account email | Your decision |
| 4 | Load the Malawi pilot entries into production now, or start empty | Your decision |

For item 2: until `FP_HUB_BLOB_TOKEN` is set, production **refuses
uploads**. That is deliberate (`lib/fp-hub/storage.ts`): confidential files
must never fall back to the website's shared store. Everything else works
without it, including web-link documents, evidence, financing, reports and
exports. HP-Hub's private store (`HP_HUB_BLOB_TOKEN`) would also work
technically, because hub files sit under `fp-hub/prod/`. A dedicated store
keeps client files separate, which is better.

## Steps

### 1. Back up production

Neon console → project → Branches → create a branch from `main` (production),
named e.g. `pre-fp-hub-2026-12-18`.

### 2. Set the environment variables in Vercel

Vercel → astellic-website → Settings → Environment Variables:

| Name | Value | Environments |
|---|---|---|
| `FP_HUB_BLOB_TOKEN` | read-write token of the new private store | Production, Preview |
| `FP_HUB_AI_ENABLED` | leave **unset** (AI extraction off) until client authorisation for AI processing is in place | |

These are already set and need nothing new: `DATABASE_URL`, `AUTH_SECRET`,
`NEXTAUTH_URL`, `ANTHROPIC_API_KEY` (used only if AI is switched on).

### 3. Migrate the production database

You need the production connection string from Neon. Run these with it set as
`DATABASE_URL` in your terminal (never commit it):

```
npx prisma migrate status
```

- If the only pending migrations are the five below, run:
  `npx prisma migrate deploy`
- Otherwise (HP-Hub's notes warn that production history doesn't fully match
  the migrations folder), apply each one directly and record it, in this order:

```
npx prisma db execute --file prisma/migrations/20261218000000_fp_financing_hub/migration.sql
npx prisma migrate resolve --applied 20261218000000_fp_financing_hub
npx prisma db execute --file prisma/migrations/20261218010000_fp_document_text/migration.sql
npx prisma migrate resolve --applied 20261218010000_fp_document_text
npx prisma db execute --file prisma/migrations/20261218020000_fp_financing_review/migration.sql
npx prisma migrate resolve --applied 20261218020000_fp_financing_review
npx prisma db execute --file prisma/migrations/20261218030000_fp_assessment_locks/migration.sql
npx prisma migrate resolve --applied 20261218030000_fp_assessment_locks
npx prisma db execute --file prisma/migrations/20261218040000_fp_report_locks/migration.sql
npx prisma migrate resolve --applied 20261218040000_fp_report_locks
```

### 4. Seed workspaces and the first administrator

Same terminal, same production `DATABASE_URL`:

```
npm run fp-hub:seed -- --grant <existing-account-email>
```

This creates 6 country workspaces (Country 1 = Malawi, pilot), the roadmap
criteria, mechanisms, indicators, commodities and sources, and makes that
account an FP Hub Administrator. It creates no financial figures. Safe to re-run.

### 5. (Optional) Load the Malawi pilot evidence

The development database holds 5 public documents and 38 evidence entries
(all *pending review*). To load the same into production, run this with the
production `DATABASE_URL`:

```
npx tsx --tsconfig tsconfig.json scripts/fp-hub/malawi-pilot/load.ts
npx tsx --tsconfig tsconfig.json scripts/fp-hub/malawi-pilot/load.ts --write
```

The first command only checks that every quote is still on its cited page. The
second writes the data. Re-running skips documents already loaded.

### 6. Commit, push, check the preview

Commit the branch and push it. Vercel builds a preview deployment, which uses
the production database (already migrated). Sign in at
`<preview-url>/fp_financing_hub/login` and run the smoke test below.

### 7. Go live

Merge `fp-financing-hub` into `master`. Vercel deploys it to
www.astellic.com. Then run the smoke test on
https://www.astellic.com/fp_financing_hub.

## Smoke test

- [ ] Astelfin and HP-Hub admin sign-in still work (shared sign-in code changed)
- [ ] `/fp_financing_hub` while signed out redirects to the hub login
- [ ] Administrator can sign in; dashboard shows 6 workspaces, Malawi as pilot
- [ ] A signed-in account **without** hub membership is refused
- [ ] Documents: add a web-link document; open it
- [ ] Upload a small PDF: works if `FP_HUB_BLOB_TOKEN` is set, otherwise a clear refusal
- [ ] Review queue lists pending entries; approve one
- [ ] Reports: create a Malawi snapshot; export Word and PDF (marked DRAFT)
- [ ] https://www.astellic.com/robots.txt disallows `/fp_financing_hub`
- [ ] HP-Hub bulk upload still makes PDF thumbnails (PDF.js setup changed, see below)

## Rolling back

- **Code:** Vercel → Deployments → previous production deployment → *Instant
  Rollback*. The migrated database is compatible with the old code.
- **Database:** only needed if something went wrong in step 3 or 4. Restore
  from the step-1 Neon branch, or drop the `Fp*` objects. Do not restore after
  people have started entering data without exporting it first.

## Fixed while preparing

`next.config.mjs` had `serverExternalPackages: ["pdfjs-dist"]` for the hub.
That setting is site-wide and broke the production build of HP-Hub's
browser-side PDF thumbnails. The hub now loads PDF.js unbundled at run time
(`lib/fp-hub/extract.ts`) and ships the files through
`outputFileTracingIncludes`. The production build succeeds, and PDF reading
works in it.
