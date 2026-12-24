# Files for the hub's "Load files" page

Claude's scheduled task (ASSISTANT.md) normally does this without files. By hand:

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

## Evidence summaries (up to 40)

Single findings and gaps, shown on the *Evidence summaries* page. The file's
`fpHub` value is `insights`, its original name.

Download the country's evidence file from the same page. It contains the vetted
passages, the analysis rules and the exact format, including the `country` and
`preparedAt` values to copy. Loaded summaries pass the same checks as the hub's
own analysis (`lib/fp-hub/insights.ts`): quotes word for word, numbers and charts
confirmed. They replace the country's waiting drafts and stay drafts until an
administrator publishes them. A file is refused if the country has been analysed
since its evidence file was made. Documents vetted after that still count as
not analysed.

## Insight (one financing snapshot)

An insight brings all the vetted evidence for one place together for
policymakers. Under *Download evidence for an insight*, choose the level
(country, several countries, region, continent or global) and the place. The
downloaded file holds the evidence, the rules and the exact format, with the
`level`, `area`, `countries` and `preparedAt` values to copy
(`"fpHub": "snapshot"`).

- **Evidence used.** The chosen countries' documents plus the global ones. A
  single-country insight uses only the parts of global documents that name the
  country; a global one uses every country in the hub.
- **Checks** (`lib/fp-hub/snapshot.ts`). Quotes must match word for word. A key
  figure, table value or chart value must be in its own quote, or it is removed.
  A section or point for decision without a confirmed quote is removed. Other
  numbers that no quote contains, thin evidence, and countries with no cited
  evidence are flagged. Whether figures are truly comparable needs a person.
- **Replacing.** A loaded insight replaces the waiting draft for the same level
  and place. Publishing it replaces the published one, whose link then leads to
  the new one. A file made from older evidence than the published insight is
  refused.
