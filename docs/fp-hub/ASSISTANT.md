# Claude's scheduled task

After evidence is vetted, a scheduled task in the owner's Claude app writes the
evidence summaries and insights as drafts, and searches for new evidence on
Mondays. It uses the owner's Claude plan, not the paid API. It runs only while
that computer is on with the Claude app open; missed work waits.

## What it can and can't do

- **Reads:** vetted, non-confidential evidence, and links the hub already has.
- **Adds:** drafts, and unvetted sources under *Vet evidence*. Everything passes
  the same checks as the *Load files* page (IMPORT.md).
- **Lists a country**, only when the owner asks for a search on one that isn't in
  the hub (`add-country`). It stays unconfirmed, with currency and fiscal year
  blank. The Monday search then covers it too.
- **Can't:** vet, publish, reject, read confidential documents, or open the
  portal. A draft an administrator has edited is never replaced: that place
  waits until the draft is published or rejected.
- Every read and write is in the audit trail as "Claude (scheduled task)".

## Connecting a computer (once)

`npm.cmd run fp-hub:connect-claude` makes a random key, keeps it in
`~/.fp-hub/key` on that computer, and stores only its SHA-256 in Vercel as
`FP_HUB_ASSISTANT_KEY_SHA256` (Production). It takes effect at the next
deployment. One computer at a time: connecting another replaces the first.

To disconnect, delete that variable in Vercel and redeploy. If the computer is
lost, do that first, then connect the new one.

## What counts as work

- **Evidence summaries:** a country (or Global) with documents vetted since its
  last analysis.
- **Insights:** every country with vetted evidence of its own, and any place
  requested on the *Insights* page, when evidence for it was vetted since its
  last insight. For a single country, a global document counts only if it names
  the country.
- If new evidence changes nothing, the task closes the item without a new draft.

## Pieces

| Piece | Where |
|---|---|
| Key check | `lib/fp-hub/assistant-key.ts` |
| Work list, evidence, receiving files | `lib/fp-hub/assistant.ts` |
| Web address | `/api/fp-hub/assistant` |
| Command the task runs | `scripts/fp-hub/assistant.mjs` |
| Requests and status in the portal | `components/fp-hub/ClaudePanel.tsx` |
| Tables | `FpInsightPlace`, `FpAssistantVisit` |

## The Scheduled page

*Scheduled* in the portal menu (administrators) shows both tasks: when they run,
their last run and what is waiting. The times shown come from
`lib/fp-hub/schedule.ts`; if a task's times change in the Claude app, change them
there too. The hub can't start a task itself.
