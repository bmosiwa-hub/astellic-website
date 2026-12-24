# FP Financing Hub — architecture and build plan

Astellic Family Planning Financing Intelligence Platform, served at
`https://www.astellic.com/fp_financing_hub`: a public intelligence hub (insights with
their sources) there, and
the private portal (sign-in only) at `/fp_financing_hub/portal`.

## 1. Decision: a module inside the Astellic website, not a separate Supabase app

The brief suggested Supabase (Postgres, Auth, Storage). The target URL is
served by this Next.js app, which already runs Astelfin and HP-Hub on:

| Need | Brief suggested | Used here (already in production) |
|---|---|---|
| Database | Supabase Postgres | Neon Postgres via Prisma 7 |
| Auth | Supabase Auth | NextAuth v5 (credentials, lockout, TOTP 2FA) |
| File storage | Supabase Storage | Vercel Blob, **private** store |
| AI | Claude API | `@anthropic-ai/sdk`, server-side only |
| Charts | Recharts | Recharts (installed) |
| Hosting | Vercel | Vercel project `astellic-website` |

Reasons: one sign-in for Astellic staff, one deployment, one backup regime,
an existing audit trail (`AuditEvent`, checksummed), and HP-Hub already shows
the pattern (module-scoped roles via `HpMember`, Blob storage, AI). A second
auth system under the same domain would add risk without benefit.

**Row-level security.** Supabase RLS is replaced by enforcement at a single
choke point: every query goes through `lib/fp-hub/auth.ts`, which loads the
member's role and country list from the database on every request and adds a
`countryId IN (...)` filter (`countryFilter()`). Integrity rules that must
never be bypassed are in the database itself (CHECK constraints and triggers
in the migration): AI originals are immutable, validation history is
append-only, approved figures are locked, conversions are all-or-nothing.
Postgres RLS policies can be added later if the hub moves to its own database.

**Isolation from the finance system.** All tables are `Fp*`. The only link to
existing tables is `FpMember.userId → User.id`. The migration adds no
columns to and drops nothing from existing tables.

## 2. Modules → code

```
app/fp_financing_hub/(public)/   public hub (no sign-in): insights at /fp_financing_hub, evidence at /sources and /sources/[ref]
app/fp_financing_hub/portal/     portal pages (all behind sign-in); paths below are under portal/(hub)/
  page.tsx                       Module 1  master dashboard
  countries/[id]/[section]       Module 2  country workspace (15 sections)
  evidence/                      Module 3  documents, extraction, review queue, register
  financing/                     Module 4  financing database
  analytics/                     Module 5  calculations + charts, drill-down to records
  mechanisms/                    Module 6  library + country feasibility
  roadmaps/                      Module 7  FP2030 roadmap assessment
  stakeholders/                  Module 8  PEA, influence–interest matrix
  recommendations/               Module 9  register
  compare/                       Module 10 cross-country
  reports/                       Module 11 generate, edit, export DOCX/PDF
  admin/                         countries, members, reference data, audit
lib/fp-hub/
  calculations.ts   ✅ formulas, comparability, denominators (pure, tested)
  permissions.ts    ✅ roles, country scoping, AI gate, review state machine (pure, tested)
  roadmap.ts        ✅ maturity profile, "not evidenced", opt-in weighting (pure, tested)
  constants.ts      ✅ sections, framework, criteria, maturity scale
  auth.ts           ⏳ requireFp(capability, countryId)
  extract.ts        ⏳ text extraction (PDF/DOCX/XLSX/CSV/PPTX) with page/sheet/row markers
  ai-extract.ts     ⏳ Claude extraction → FpEvidenceExtract (PENDING_REVIEW only)
  report/*.ts       ⏳ report assembly, citation numbering, DOCX + PDF writers
prisma/migrations/20261218000000_fp_financing_hub   ✅ additive migration
tests/fp-hub.test.ts                                 ✅ 32 tests
```

## 3. Data model (37 tables)

```
User 1─1 FpMember ─< FpCountryAccess >─ FpCountry
FpCountry ─< FpFinancialYear, FpWorkspaceSection, FpBudgetLine
FpCountry ─< FpSourceDocument ─< FpEvidenceExtract ─< FpEvidenceLink ─> (any record)
FpFinancingRecord >─ FpCountry, FpFinancialYear, FpFinancingSource, FpFinancingAgent,
                     FpBudgetLine, FpSourceDocument (required), FpEvidenceExtract,
                     FpFinancingRecord (supersedes: version chain)
FpFinancingRequirement >─ FpCountry, FpFinancialYear, FpSourceDocument (required)
FpCommodityFinancingRecord >─ FpCommodityCategory, FpProcurementPlan, FpFinancingSource
FpIndicatorDefinition ─< FpIndicatorObservation >─ FpCountry
FpFinancingMechanism ─< FpCountryMechanism >─ FpCountry
FpRoadmapCriterion ─< FpRoadmapScore >─ FpRoadmapAssessment >─ FpCountry
FpStakeholder ─< FpStakeholderRelation; FpConsultation ─< FpConsultationParticipant
FpRecommendation >─ FpCountry ;  FpReport >─ FpCountry
FpValidationEvent  (append-only history of every review decision)
AuditEvent         (existing site-wide tamper-evident log, reused)
```

Key rules in the schema:

- `stage` is a required enum: COMMITMENT, APPROVED_ALLOCATION,
  REVISED_ALLOCATION, RELEASE, EXPENDITURE.
- `scope` is a required enum (FP total, commodities, service delivery, RH incl. FP…).
- Every financing record, requirement, commodity record and extract requires
  a source document and a non-empty locator.
- Amounts are stored as reported (`originalAmount`, `originalCurrency`);
  conversion fields are all set or all null (DB check).
- A record needs a financial year or a reported period (DB check).
- Countries start as "Country 1…6" with `name = null`; nothing is assumed.

## 4. Implementation sequence

| Stage | Content | Status |
|---|---|---|
| 0 | Inspect repo, decide architecture | ✅ |
| 1 | Schema + migration, calculation engine, permissions, review state machine, tests | ✅ |
| 2 | Auth wiring (`FpMember`, `fphub` portal, middleware guard, login, forced password change), seed (6 workspaces, criteria, mechanisms, indicators, commodities, sources), dashboard, country workspace + section editor, admin: countries, financial years, members, hub-only accounts | ✅ |
| 3 | Evidence library: upload to private Blob, metadata, text extraction with locators, in-document search, manual evidence entries (pending review), register with filters/search/CSV export | ✅ (uploads need a private store, see §5) |
| 4 | Review queue (approve / correct / reject / flag / reopen, four-eyes, append-only history) + consent-gated AI extraction with quote checking | ✅ |
| 5 | Financing database (records, costed requirements, versions, four-eyes review, CSV) + analytics with formulas and drill-down; funding sources & agents admin | ✅ |
| 6 | Roadmap assessment (0–4 + Not evidenced, optional documented weighting, finalise/reopen), recommendations register (workflow, CSV), stakeholder register + influence–interest matrix; evidence linking for all three | ✅ (stakeholder relations and consultations: models only) |
| 7 | Reports: country financing snapshot and recommendation matrix built from validated data, editable sections, citations frozen into the report, review and lock, Word + PDF export | ✅ (roadmap assessment report and cross-country synthesis: not yet) |
| 8 | Malawi pilot: load only figures traced to source documents | next |
| 9 | Cross-country comparison, scenarios, mechanism analysis, other reports | |

## 5. Environment variables

Existing (already set): `DATABASE_URL`, `AUTH_SECRET`, `BLOB_READ_WRITE_TOKEN`, `ANTHROPIC_API_KEY`.

New:

```
FP_HUB_DATABASE_URL=      # the hub's OWN Postgres database (required; never the website's)
FP_HUB_BLOB_TOKEN=        # dedicated PRIVATE Vercel Blob store (required in production)
FP_HUB_AI_ENABLED=false   # master switch; AI calls are refused while false
FP_HUB_AI_MODEL=          # Claude model id for extraction
FP_HUB_INDEXING=          # "true" lets search engines index the public hub (off until launch)
CRON_SECRET=              # Vercel sends it with scheduled jobs; the weekly search refuses requests without it
```

**Storage must be a private Blob store.** The hub always stores with
`access: "private"`. In production, uploads are refused while
`FP_HUB_BLOB_TOKEN` is unset. Elsewhere it falls back to `BLOB_READ_WRITE_TOKEN`; the store behind the local `.env.local` token is a
**public** store, so uploads there are refused by Vercel (checked 18 Dec 2026)
and nothing is stored. Create a private store in Vercel → Storage → Blob, connect
it to the project, and set its read-write token as `FP_HUB_BLOB_TOKEN` (locally
in `.env.local` and in each Vercel environment). Browser uploads from
`localhost` may also be refused by the store's CORS rules; test uploads on a
Vercel preview deployment.

### Reports (stage 7)

- **Built from validated data only.** Tables use approved or amended
  records, requirements, evidence and indicator observations; the latest
  final roadmap assessment; validated, shared or adopted recommendations.
  Anything excluded is counted in a data note. Missing data says
  “Data not available”; a financing gap is never shown against a stage
  that has no validated records.
- **Editable text, generated data.** Each section's text is pre-filled from
  the country workspace and edited in the hub. Tables and data notes are not
  edited by hand; “Refresh data” rebuilds them and keeps the text.
- **Citations.** Sources are cited inline as [EV-00012], [FIN-00003],
  [REQ-00001], [REC-00002] or [DOC-00004] and become numbered references to
  the annex.
  - Every cited reference is re-checked on save, refresh, submission and
    finalisation, and frozen into the report, so a final report keeps the
    status its sources had when approved.
- **Flags.** These block submission and approval: a section with no text, a
  reference that doesn't exist or is outside the report's countries, or a
  citation of unvalidated data. A sentence with a figure but no citation
  only warns.
- **Workflow.** Draft → in review → final. Approval needs a reviewer who
  didn't create or edit the report. A final report is locked by a trigger
  (migration `20261218040000`); reopening starts a new version.
- **Exports** (`/api/fp-hub/report-export`): Word (`docx`) and PDF
  (`pdf-lib`, no native binaries). Both need report.export and access to
  every country covered, and are audited.
  - Anything not final is marked DRAFT on every page and lists its flags.
  - The PDF uses standard fonts, which cover Western European text only;
    other characters are replaced. The Word file keeps them.
  - The logo (`public/logo.png`) ships with the export function via
    `outputFileTracingIncludes`.

### Roadmap, recommendations and stakeholders (stage 6)

- **Evidence links.** Scores, recommendations and stakeholders cite evidence
  entries by ref (EV-00000). Only validated entries (approved or amended) from
  the same country, or global ones, can be linked. Links are audited.
- **Roadmap assessment.** Each of the 10 criteria is rated 0–4 or
  “Not evidenced”, always with a justification. “Not evidenced” is never
  counted as 0 and is left out of averages. Ratings with no linked evidence
  are flagged. Weighting is optional; it needs a written rationale and is
  shown beside the unweighted mean, never instead of it.
  - Workflow: draft → in review (every criterion rated and justified) → final.
  - Finalising needs a reviewer who neither created the assessment nor rated
    any criterion.
  - A final assessment is locked by database triggers (migration
    `20261218030000`): scores, weights and links can't change until a reviewer
    reopens it with a reason.
- **Recommendations** (REC-00000): draft → under review → validated →
  shared → adopted, or dropped.
  - Validating needs a reviewer who didn't write or edit the recommendation,
    and at least one linked validated evidence entry.
  - Returning, adopting, dropping and reopening need a reason.
  - Only drafts and items under review can be edited, and editing sends an
    item back to draft.
- **Stakeholders.** Influence and interest are rated 1–5, or left empty and
  shown as “not yet assessed”. Unrated stakeholders are listed, never plotted
  at a default.
  - A position is either “documented” (needs linked validated evidence; the
    last such link can't be removed while the basis is documented) or an
    “analytical hypothesis”. Hypotheses are drawn hollow on the matrix.
  - Confidential stakeholders are hidden from read-only members.

### Financing database and analytics (stage 5)

- A financing record is one amount at one stage (commitment, approved or revised
  allocation, release, expenditure), scope and period, in the currency the source
  reports, citing a document and exact location. Amounts are kept to 2 decimals;
  anything needing rounding is refused.
- Built from an approved evidence entry, the form pre-fills only what the entry
  states. Any added or changed field (including a funding source the entry
  doesn't name) needs a basis note.
- Conversions are optional and explicit: target currency, rate, rate date and
  rate source, all or nothing. The converted amount is derived exactly.
- Four-eyes: whoever created or edited a record can't approve it. Approved
  records are locked (database trigger); a correction is a new version, and the
  old one is marked superseded when the new one is approved, in one transaction.
  Costed requirements follow the same rules (migration `20261218020000`).
- Analytics (`lib/fp-hub/analytics.ts` → `calculations.ts`) use validated records
  only, for one country, scope, period and currency. Each indicator shows its
  formula, both terms and links to the records behind them; missing or
  incomparable data show a status, never a number. The financing gap uses only
  the stage the user picks as “confirmed financing”, and says which.
- Domestic share counts government sources only; external share counts
  external source types only. Households and private money are neither.
- Browser test (18 Dec 2026, synthetic data, since removed): four-eyes, the
  database lock, versioning and supersession, and indicator values all checked
  against hand calculations.

### AI extraction (stage 4)

Runs only when **all** hold, checked on every request: `FP_HUB_AI_ENABLED=true`
and `ANTHROPIC_API_KEY` on the server; the member's role may extract and an
administrator ticked *May run AI extraction* for them; an administrator recorded
the client's authorisation on the document (with a note of how it was given).

- Only the document's extracted text is sent, one batch (≤ 20,000 characters,
  whole pages/sheets/slides) per request; never the file or other hub data.
- Model: `FP_HUB_AI_MODEL` or `claude-opus-5-5`, effort high, structured output.
  Refusal fallback is on (`fallbacks: "default"`): if the model declines, the
  API retries on another Claude model in the same request.
- `lib/fp-hub/ai-check.ts` discards suggestions whose quote is not found word
  for word in the cited part, and clears amounts not in the quote, scales or
  currencies not stated in that part, and row references that don't exist.
- Results are saved as *Pending review* (origin AI, model recorded), with
  duplicates skipped. Each run is audited with counts and token usage.
- Live test (18 Dec 2026, synthetic text): 5 suggestions, all with correct
  locations; an unstated currency stayed empty; a re-run added nothing.

### Search online, Ask the evidence, reading links

Three spaces in the menu: **Add document or link** (upload a file or paste a
link), **Search online** and **Ask the evidence**.

- **Reading links.** A pasted link (web page or online PDF) has its text read
  when the document is added, and again with *Read text from link*
  (`lib/fp-hub/web-text.ts`). Only public addresses are fetched (no private or
  local networks; redirects re-checked), at most 25 MB in 25 s. Web pages are
  stored as *Section 1, 2…*, PDFs as pages. No AI is involved.
- **Search online** (`/search`, `app/api/fp-hub/web-search`): sends only the
  typed request and the country name to the AI service, which uses Anthropic's
  web search tool (`web_search_20260318`, direct calls, at most 8 searches)
  and reports sources through a strict `report_sources` tool. A reported
  source is kept only if its URL was among the actual search results, so links
  can't be invented. Nothing is added to the library until someone clicks
  *Add to library*; that creates a public web-link document (title, publisher
  and year from the results, flagged for checking) and reads its text.
- **Ask the evidence** (`/ask`, `app/api/fp-hub/ask`, `lib/fp-hub/ask.ts`):
  sends passages from documents that may go to the AI service (public, or
  confidential with recorded client authorisation; others are named as
  withheld) plus evidence entries with their review status. Up to 150,000
  characters: everything if it fits, otherwise the best-matching passages. The
  answer is structured output where every paragraph lists sources with exact
  quotes; each quote is checked against the passage or entry (a wrong page is
  corrected, a missing quote is shown as *Not verified*). Answers aren't saved
  and never become data.
- Both need `FP_HUB_AI_ENABLED=true`, `ANTHROPIC_API_KEY`, and the member's
  AI permission (Administration → Members, *May use AI*). Online search also needs a
  role that can add evidence. Every search and question is audited (text,
  documents sent, token use).
- Live test (19 Dec 2026, local): a Malawi search ran 8 web searches and
  returned 15 sources (UNICEF budget briefs, ActionAid, Track20); adding the
  UNICEF 2024/25 brief read all 12 pages. A question on budget trends and
  releases used 6 documents and 38 entries; all quotes verified.

### Vetting, analysis and insights

The hub's main flow: **search or upload → an administrator vets → the hub
analyses → an administrator publishes → the public hub**.

- **Vetting** (`evidence.vet`, administrators only). *Vet evidence* lists
  documents found online (accept or reject) and documents uploaded or added by
  hand (approve). Either sets `vettedAt`/`vettedById` and lists the document
  as a public source. Confidential documents can't be vetted for insights. A
  document's page has *Approve for / Withdraw from analysis*.
- **Analysis** (`lib/fp-hub/insight-engine.ts`). Only vetted, non-confidential
  documents with readable text are sent to the AI service. Each named country is
  analysed from its own documents plus the parts of global ones that name it;
  "Global" uses global documents. *Insights → Analyse now* runs live (1 to 4
  minutes); the daily job sends newly vetted evidence as a background batch and
  collects finished ones.
- **Checks** (`lib/fp-hub/insights.ts`). A finding needs at least one quote found
  word for word at its stated location, or it is discarded. Numbers that are in
  none of the insight's quotes raise a warning. A chart is removed unless every
  value is in its own verified quote. Whether figures are truly comparable
  (scope, stage, currency) is instructed to the AI but only a person can confirm.
- **Publishing.** Insights are drafts (`INS-00001`) until an administrator edits,
  publishes or rejects them. *Publish all* skips those with warnings. A new
  analysis replaces that country's old drafts, is told what is already published
  or was rejected, and can propose an update that supersedes a published insight.
- **Public rule.** An insight is public only while it is published and every
  document it cites is still vetted. Withdrawing a document hides its insights
  at once.
- **Cost.** One analysis sends up to about 300,000 characters (roughly 75,000
  tokens), so well under US$1 at Opus 5.5 prices; the daily job costs nothing
  when nothing new has been vetted. When the Anthropic account has no credit,
  searches and analyses fail with a message saying so.

### Summaries and insights

- The analysis described above produces **evidence summaries** (`FpInsight`,
  `INS-`): single findings and gaps, at `/fp_financing_hub/summaries`.
- **Insights** (`FpSnapshot`, `SNP-`) are policy snapshots that synthesise all the
  evidence for a country, several countries, a region, a continent or the world.
  The hub's home page lists them; each has its own printable page at
  `/fp_financing_hub/insights/SNP-…`.
- Insights are written in the Claude app from a downloaded evidence file and
  loaded on *Load files* (`IMPORT.md`). There is no paid-API version.
- Code: `snapshot.ts` (checks, pure), `snapshot-engine.ts` (evidence file,
  loading), `snapshot-actions.ts` (publish, edit, reject), `SnapshotView.tsx`
  (the page). Values and quotes can't be edited, only removed. An insight is
  public only while every document it cites is still vetted. Members limited to
  some countries see an insight only if it draws on those countries alone.

### Claude's scheduled task

See ASSISTANT.md.

### Automatic discovery and public sources

- **Weekly search.** Vercel runs `/api/fp-hub/discovery/weekly` every Monday at
  06:00 UTC (08:00 Central Africa time). It sends one targeted deep search per
  topic to the AI service as a background batch (Message Batches, half price, no
  time limit): five topics for each country with a confirmed name (budgets and
  spending; FP2030 commitments and costed plans; commodity financing; health
  financing and donor funding; studies and civil society analysis) and three
  global ones. Each search may run up to 12 web searches, prefers the last 24
  months, and is given the links already known so it looks for new ones. A run
  is skipped if one started in the last 6 days. `lib/fp-hub/discovery.ts`.
- **Collecting.** `/api/fp-hub/discovery/collect` (daily 08:00 UTC) and opening
  *Vet evidence* both add finished batches to the vetting list. A batch still
  unfinished after two days is marked failed.
- **Deep search button.** *Vet evidence → Run deep search now* runs the same
  searches immediately, one per request from the browser (progress shown; can be
  stopped and continued). Needs *May use AI* and `FP_HUB_AI_ENABLED`.
- **Checks.** Only links that appeared in the actual web search results are kept
  (the same check as *Search online*). Links already in the library or ever
  suggested (pending, accepted or rejected) are skipped, so a rejected document
  is never suggested again. Titles, years and key points come from search
  results and are labelled as such.
- **Accepting** creates a vetted web-link document (`publicListed`, not
  confidential), reads its text, and keeps its cover. Pages that block automated
  reading are accepted without text and can't be analysed until a copy is
  uploaded; the Insights page counts them. *Reject* hides a document.
- **Covers.** First page of a PDF (PDF.js on `@napi-rs/canvas`) or the page's
  `og:image`, made on first view, stored in the hub's private Blob store and
  served through hub routes. Otherwise a designed cover.
- **Sources.** `/fp_financing_hub/sources` lists vetted documents that are not
  confidential or removed, with links to the originals. Each document page shows
  the insights that cite it, and only validated evidence (Approved or Amended), with its location and
  quote; pending, rejected and superseded entries never appear. Kept out of
  search engines until `FP_HUB_INDEXING=true`. Old portal addresses redirect to
  `/fp_financing_hub/portal/...`.
- **Cost.** A weekly run is 8 searches with one country (13 with two), roughly
  US$2–5 at batch prices; each deep search from the button costs about twice as
  much per search.

### Evidence library rules

- Files are re-checked on the server after upload (location under
  `fp-hub/{env}/documents/`, size, file signature) and fingerprinted (SHA-256);
  the same file can't be registered twice.
- Text is read with locators: PDF page positions, Excel/CSV sheet + spreadsheet
  row, Word heading sections and tables, PowerPoint slides. Old .doc/.ppt and
  scanned PDFs are stored but have no text (no OCR).
- Web links are recorded, not fetched by the server.
- Evidence entries need a document and an exact location. Amounts are kept as
  printed with their stated scale (exact decimal shift, no rounding); anything
  the source doesn't state stays empty. New entries are *Pending review*.
- Only Administrators can record a client's authorisation for AI processing,
  and must record how it was given.
- Files open only through `/api/fp-hub/file` (country access checked, audited).
  The register CSV export needs the export permission, is audited, and
  neutralises spreadsheet formulas.

**Separate database.** All hub code uses `fpDb` (`lib/fp-hub/db.ts`), bound to
`FP_HUB_DATABASE_URL`: hub data, hub-only accounts, their sign-in records and
the hub's audit trail. The website's `DATABASE_URL` is never used by the hub.
Sign-in (`lib/auth.ts`) uses the hub database for the `fphub` portal only, and
a hub session carries no website rights (no Astelfin access, no HP-Hub role,
site role `FP_HUB`).

## 6. Database setup, seeding and first administrator

```
npm run fp-hub:setup-db                     # new EMPTY hub database: tables + rules (prisma/fp-hub-db/rules.sql)
npm run fp-hub:seed                         # idempotent; never overwrites edits
npm run fp-hub:seed -- --create-admin you@x.com --name "Your Name"   # asks for the password (hidden)
npm run fp-hub:seed -- --grant you@x.com    # make an existing hub account an Administrator
```

Country 1 is Malawi (pilot, MWK). Countries 2–6 are unnamed until confirmed.
Fiscal-year dates are not seeded: enter each year from the budget documents.

## 7. Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md). In short: back up production, set
`FP_HUB_BLOB_TOKEN`, migrate the production database **before** any deployment
(the shared sign-in reads `FpMember`, and preview deployments use the production
database), seed with `--grant`, then push and merge to `master`.
`/fp_financing_hub/portal` is excluded from `robots` and every portal page
requires sign-in. The public hub is open but marked `noindex` until
`FP_HUB_INDEXING=true`.
