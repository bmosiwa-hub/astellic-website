# Files for the hub's "Load files" page

Searching and analysis can be done in the Claude app instead of through the
paid API. The result is a `.json` file (UTF-8, up to 2 MB) that an administrator
loads at `/fp_financing_hub/portal/load`. The page shows what would be added
before anything is saved. Unknown fields are ignored.

## Evidence list (up to 60 sources)

```json
{
  "fpHub": "evidence",
  "sources": [
    {
      "url": "https://…",
      "title": "…",
      "country": "Malawi",
      "publisher": "…",
      "year": "2026",
      "docType": "BUDGET_DOCUMENT",
      "summary": "One or two sentences on why it matters.",
      "keyPoints": ["Figures exactly as written, with currency and year."]
    }
  ]
}
```

- `country` is a country named in the hub, or `Global`. Required.
- `docType` is a key of `DOC_TYPE_LABELS` (`lib/fp-hub/constants.ts`).
- `publisher`, `year`, `summary` and `keyPoints` (up to 4) may be left out.
  Leave out what isn't known; never guess.
- Only list links that were actually opened or returned by a search. The search
  topics and rules are in `lib/fp-hub/discovery.ts`.
- The hub opens every link: dead ones are left out, ones it can't open are
  marked. Links already in the hub, waiting or rejected are left out.
- Sources arrive under *Vet evidence*, unvetted.

## Insights (up to 40)

Download the country's evidence file from the same page. It contains the vetted
passages, the analysis rules and the exact format, including the `country` and
`preparedAt` values to copy. Loaded insights pass the same checks as the hub's
own analysis (`lib/fp-hub/insights.ts`): quotes word for word, numbers and charts
confirmed. They replace the country's waiting drafts and stay drafts until an
administrator publishes them. A file is refused if the country has been analysed
since its evidence file was made. Documents vetted after that still count as
not analysed.
