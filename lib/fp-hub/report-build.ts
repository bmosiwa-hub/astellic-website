/**
 * Builds report sections from the database (server only).
 *
 * Only validated data goes into tables: approved or amended financing
 * records, requirements, evidence and indicator observations; finalised
 * roadmap assessments; validated, shared or adopted recommendations.
 * Anything excluded is counted in a note so the reader knows it exists.
 * Missing data stays missing: tables say "Data not available".
 */
import { fpDb as prisma } from "@/lib/fp-hub/db";
import {
  allocationExpenditureDifference,
  budgetExecutionRate,
  budgetReleaseRate,
  displayValue,
  domesticShare,
  donorConcentration,
  externalShare,
  financingGap,
  undisbursedCommitments,
  type CalcResult,
} from "./calculations";
import { MATURITY, RECOMMENDATION_AREAS, SCOPE_LABELS, STAGE_LABELS, WORKSPACE_SECTIONS } from "./constants";
import { formatMoney, periodOf, toCalcRecord, toCalcRequirement } from "./financing";
import { isValidated, linksFor } from "./link-queries";
import { countryLabel } from "./queries";
import { citeKind, type Citation, type ReportSection, type ReportTable } from "./report-model";
import { profile } from "./roadmap";
import { LEVEL_LABELS, REC_STATUS_LABELS, TIMEFRAME_LABELS } from "./recommendations";

const VALID = ["APPROVED", "AMENDED"] as const;
const REC_OK = ["VALIDATED", "SHARED_WITH_STAKEHOLDERS", "ADOPTED"] as const;
const cite = (ref: string) => `[${ref}]`;
const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const NA = "Data not available";

function narrative(map: Map<string, { narrative: string | null; status: string }>, keys: string[]) {
  const parts = keys.map((k) => map.get(k)).filter((s) => s?.narrative?.trim());
  const statuses = keys
    .map((k) => ({ k, s: map.get(k) }))
    .filter(({ s }) => s?.narrative?.trim() && s.status !== "REVIEWED")
    .map(({ k, s }) => `${WORKSPACE_SECTIONS.find((w) => w.key === k)?.title ?? k} (${s!.status.toLowerCase().replace(/_/g, " ")})`);
  return {
    body: parts.map((p) => p!.narrative!.trim()).join("\n\n"),
    hint: statuses.length ? `Pre-filled from workspace text not yet marked reviewed: ${statuses.join("; ")}.` : undefined,
  };
}

function resultCell(r: CalcResult, refs: Record<string, string>): [string, string, string] {
  const ids = [...new Set([...(r.numerator?.recordIds ?? []), ...(r.denominator?.recordIds ?? [])])];
  const value = r.status === "OK" ? displayValue(r) : `${displayValue(r)}${r.problems[0] ? `. ${r.problems[0]}` : ""}`;
  return [value, r.formula, ids.map((id) => refs[id]).filter(Boolean).map(cite).join(" ")];
}

/** Country financing snapshot: the twelve sections the brief lists (the annex is added on export). */
export async function buildSnapshot(countryId: string): Promise<{ title: string; sections: ReportSection[] }> {
  const country = await prisma.fpCountry.findUniqueOrThrow({ where: { id: countryId } });
  const [ws, records, requirements, years, observations, commodities, assessment, recs, counts] = await Promise.all([
    prisma.fpWorkspaceSection.findMany({ where: { countryId } }),
    prisma.fpFinancingRecord.findMany({
      where: { countryId, status: { in: [...VALID] } },
      include: { financialYear: { select: { label: true, startDate: true } }, source: { select: { name: true, isDomestic: true, sourceType: true } } },
      orderBy: { ref: "asc" },
    }),
    prisma.fpFinancingRequirement.findMany({ where: { countryId, status: { in: [...VALID] } }, include: { financialYear: { select: { label: true } } }, orderBy: { ref: "asc" } }),
    prisma.fpFinancialYear.findMany({ where: { countryId }, orderBy: { startDate: "asc" }, select: { label: true } }),
    prisma.fpIndicatorObservation.findMany({ where: { countryId, status: { in: [...VALID] } }, include: { indicator: true, document: { select: { ref: true } } }, orderBy: [{ indicator: { code: "asc" } }, { period: "asc" }] }),
    prisma.fpCommodityFinancingRecord.findMany({ where: { countryId, status: { in: [...VALID] } }, include: { category: { select: { name: true } }, document: { select: { ref: true } }, financialYear: { select: { label: true } } } }),
    prisma.fpRoadmapAssessment.findFirst({ where: { countryId, status: "FINAL" }, orderBy: { updatedAt: "desc" }, include: { scores: { include: { criterion: true }, orderBy: { criterion: { sortOrder: "asc" } } }, roadmapDocument: { select: { ref: true, title: true } } } }),
    prisma.fpRecommendation.findMany({ where: { countryId, status: { in: [...REC_OK] } }, orderBy: [{ priority: "asc" }, { ref: "asc" }] }),
    Promise.all([
      prisma.fpFinancingRecord.count({ where: { countryId, status: { in: ["PENDING_REVIEW", "REQUIRES_VALIDATION"] } } }),
      prisma.fpFinancingRequirement.count({ where: { countryId, status: { in: ["PENDING_REVIEW", "REQUIRES_VALIDATION"] } } }),
      prisma.fpIndicatorObservation.count({ where: { countryId, status: { in: ["PENDING_REVIEW", "REQUIRES_VALIDATION"] } } }),
      prisma.fpEvidenceExtract.count({ where: { countryId, status: { in: ["PENDING_REVIEW", "REQUIRES_VALIDATION"] } } }),
      prisma.fpRoadmapAssessment.count({ where: { countryId, status: { not: "FINAL" } } }),
      prisma.fpRecommendation.count({ where: { countryId, status: { in: ["DRAFT", "UNDER_REVIEW"] } } }),
    ]),
  ]);
  const [pendingFin, pendingReq, pendingObs, pendingEv, draftAssessments, draftRecs] = counts;
  const wsMap = new Map(ws.map((s) => [s.sectionKey, { narrative: s.narrative, status: s.status as string }]));
  const name = countryLabel(country);
  const refs: Record<string, string> = {};
  for (const r of records) refs[r.id] = r.ref;
  for (const r of requirements) refs[r.id] = r.ref;

  // Calculations per period and scope, over validated records only.
  const calc = records.map(toCalcRecord);
  const reqs = requirements.map(toCalcRequirement);
  const yearOrder = years.map((y) => y.label);
  const periods = [...new Set(calc.map((r) => r.period))].sort((a, b) => {
    const ia = yearOrder.indexOf(a), ib = yearOrder.indexOf(b);
    return ia >= 0 && ib >= 0 ? ia - ib : ia >= 0 ? -1 : ib >= 0 ? 1 : a.localeCompare(b);
  });
  const combos = periods.flatMap((p) => [...new Set(calc.filter((r) => r.period === p).map((r) => r.scope))].map((s) => ({ period: p, scope: s })));
  const indicatorTable = (caption: string, fns: Array<[string, (set: typeof calc) => CalcResult]>): ReportTable | null => {
    const rows: string[][] = [];
    for (const { period, scope } of combos) {
      const set = calc.filter((r) => r.period === period && r.scope === scope);
      for (const [label, fn] of fns) {
        const [value, formula, sources] = resultCell(fn(set), refs);
        rows.push([period || "Period not stated", SCOPE_LABELS[scope] ?? scope, label, value, formula, sources]);
      }
    }
    return rows.length ? { caption, head: ["Period", "Scope", "Indicator", "Value", "Calculation", "Sources"], rows, widths: [1.1, 1.3, 1.5, 1.6, 2.6, 1.2] } : null;
  };
  const noRecords = "No validated financing records yet.";
  const pendingNote = pendingFin ? `${pendingFin} financing record(s) awaiting validation are excluded.` : null;
  const tables = (...t: Array<ReportTable | null>) => t.filter((x): x is ReportTable => !!x);
  const notes = (...n: Array<string | null | false>) => n.filter((x): x is string => !!x);

  const sections: ReportSection[] = [];
  const add = (key: string, heading: string, from: string[], extra: Partial<ReportSection> = {}) => {
    const n = narrative(wsMap, from);
    sections.push({ key, heading, body: n.body, hint: [extra.hint, n.hint].filter(Boolean).join(" ") || undefined, notes: extra.notes ?? [], tables: extra.tables ?? [] });
  };

  add("summary", "Executive summary", [], {
    hint: "Summarise the main findings for senior officials and partners in four to six paragraphs. Cite every figure.",
    notes: [`Figures in this report come only from records validated in the Astellic FP Financing Hub as of ${fmtDate(new Date())}. Records awaiting validation are excluded and counted where relevant.`],
  });

  add("context", "Country and family planning context", ["overview", "fp_context"], {
    tables: tables(
      observations.length
        ? {
            caption: "Family planning indicators (validated observations)",
            head: ["Indicator", "Level", "Period", "Value", "Population", "Source"],
            rows: observations.map((o) => [o.indicator.name, o.indicator.resultLevel.toLowerCase(), o.period, `${o.value.toString().replace(/\.?0+$/, "")} ${o.indicator.unit}`.trim(), o.population ?? "Not stated", o.document ? `${cite(o.document.ref)}${o.locator ? ` ${o.locator}` : ""}` : "Source not recorded"]),
            widths: [2.4, 0.9, 0.9, 1, 1.6, 1.4],
          }
        : null,
    ),
    notes: notes(!observations.length && "No validated indicator observations yet (contraceptive use, unmet need, demand satisfied, method mix).", pendingObs > 0 && `${pendingObs} indicator observation(s) awaiting validation are excluded.`),
  });

  add("landscape", "Financing landscape", ["landscape"], {
    tables: tables(
      records.length
        ? {
            caption: "Validated financing records",
            head: ["Ref", "Period", "Stage", "Scope", "Source", "Amount as reported"],
            rows: records.map((r) => [cite(r.ref), periodOf(r) || "Not stated", STAGE_LABELS[r.stage], SCOPE_LABELS[r.scope] ?? r.scope, r.source.name, `${r.originalCurrency} ${formatMoney(r.originalAmount.toString())}`]),
            widths: [0.8, 1, 1.4, 1.4, 1.8, 1.6],
          }
        : null,
    ),
    notes: notes(!records.length && noRecords, pendingNote, records.length > 0 && "Stages (commitment, allocation, release, expenditure) are different measures and are never added together."),
  });

  add("drm", "Domestic resource mobilisation", ["drm"], {
    tables: tables(indicatorTable("Domestic financing", [["Domestic (government) share of expenditure", (s) => domesticShare(s)]])),
    notes: notes(!records.length && noRecords, pendingNote),
  });

  add("external", "External financing", ["external"], {
    tables: tables(
      indicatorTable("External financing", [
        ["External share of expenditure", (s) => externalShare(s)],
        ["Donor concentration (HHI, expenditure)", (s) => donorConcentration(s, "EXPENDITURE")],
        ["Undisbursed commitments", (s) => undisbursedCommitments(s)],
      ]),
    ),
    notes: notes(!records.length && noRecords, pendingNote),
  });

  add("budget", "Budget allocation and execution", ["budget", "pfm"], {
    tables: tables(
      indicatorTable("Budget credibility", [
        ["Execution against approved allocation", (s) => budgetExecutionRate(s, "APPROVED_ALLOCATION")],
        ["Execution against revised allocation", (s) => budgetExecutionRate(s, "REVISED_ALLOCATION")],
        ["Release rate", (s) => budgetReleaseRate(s)],
        ["Approved allocation not spent", (s) => allocationExpenditureDifference(s, "APPROVED_ALLOCATION")],
      ]),
    ),
    notes: notes(!records.length && noRecords, pendingNote),
  });

  add("commodities", "Commodity financing", ["commodities"], {
    tables: tables(
      commodities.length
        ? {
            caption: "Validated commodity financing records",
            head: ["Period", "Category", "Measure", "Amount as reported", "Quantity", "Source"],
            rows: commodities.map((c) => [periodOf(c) || "Not stated", c.category?.name ?? "Not stated", c.measure.toLowerCase(), `${c.currency} ${formatMoney(c.amount.toString())}`, c.quantity ? `${c.quantity.toString()} ${c.unit ?? ""}`.trim() : "Not stated", `${cite(c.document.ref)} ${c.locator}`]),
          }
        : null,
    ),
    notes: notes(!commodities.length && "No validated commodity financing records yet."),
  });

  const gapRows = combos.flatMap(({ period, scope }) => {
    const r = reqs.filter((q) => q.period === period && q.scope === scope);
    if (!r.length) return [];
    const set = calc.filter((x) => x.period === period && x.scope === scope);
    return (["APPROVED_ALLOCATION", "EXPENDITURE"] as const).map((stage) => {
      // No validated records at this stage: the gap is unknown, not equal to the whole requirement.
      const [value, formula, sources] = set.some((x) => x.stage === stage)
        ? resultCell(financingGap(r, set, [stage]), refs)
        : [`${NA} (no validated ${STAGE_LABELS[stage].toLowerCase()} records)`, "Total costed requirement − confirmed financing", ""];
      const reqRefs = requirements.filter((q) => periodOf(q) === period && q.scope === scope).map((q) => cite(q.ref)).join(" ");
      return [period, SCOPE_LABELS[scope] ?? scope, `Gap against ${STAGE_LABELS[stage].toLowerCase()}`, value, formula, `${reqRefs} ${sources}`.trim()];
    });
  });
  add("sustainability", "Financing sustainability", ["gaps", "mechanisms"], {
    tables: tables(gapRows.length ? { caption: "Financing gap against costed requirements", head: ["Period", "Scope", "Measure", "Value", "Calculation", "Sources"], rows: gapRows, widths: [1.1, 1.3, 1.5, 1.6, 2.6, 1.2] } : null),
    notes: notes(!requirements.length && "No validated costed requirement yet, so no financing gap is calculated.", pendingReq > 0 && `${pendingReq} costed requirement(s) awaiting validation are excluded.`),
  });

  // Roadmap: the latest final assessment, with the evidence behind each score.
  let roadmapTables: ReportTable[] = [];
  const roadmapNotes: string[] = [];
  if (assessment) {
    const links = await linksFor("ROADMAP_SCORE", assessment.scores.map((s) => s.id));
    const p = profile(assessment.scores.map((s) => ({ code: s.criterion.code, rating: s.rating })));
    const w = assessment.weightingEnabled ? profile(assessment.scores.map((s) => ({ code: s.criterion.code, rating: s.rating })), { enabled: true, rationale: assessment.weightingRationale, weights: assessment.weights as Record<string, number> }) : null;
    roadmapNotes.push(
      `Assessment: ${assessment.title} (finalised ${fmtDate(assessment.updatedAt)})${assessment.roadmapDocument ? `, of ${assessment.roadmapDocument.title} ${cite(assessment.roadmapDocument.ref)}` : ""}.`,
      `Average maturity: ${p.mean ?? "not calculable"} on a 0–4 scale over ${p.scored} rated criteria. ${p.caveats.join(" ")}`.trim(),
    );
    if (w) roadmapNotes.push(`Weighted average: ${w.mean ?? "not calculable"}. Weighting rationale: ${assessment.weightingRationale}`);
    roadmapTables = [
      {
        caption: "Roadmap maturity by criterion",
        head: ["Criterion", "Rating", "Justification", "Evidence"],
        rows: assessment.scores.map((s) => [
          `${s.criterion.code} ${s.criterion.title}`,
          MATURITY.find((m) => m.key === s.rating)?.label ?? "Not rated",
          s.justification ?? "",
          links.filter((l) => l.entityId === s.id && isValidated(l.extract.status)).map((l) => cite(l.extract.ref)).join(" ") || "None linked",
        ]),
        widths: [1.8, 1.1, 3.6, 1.1],
      },
    ];
  } else roadmapNotes.push("No finalised roadmap assessment yet. Draft assessments are not reported.");
  if (draftAssessments) roadmapNotes.push(`${draftAssessments} roadmap assessment(s) still in draft or review are not reported.`);
  add("roadmap", "Roadmap assessment", ["fp2030"], { tables: roadmapTables, notes: roadmapNotes });

  const recLinks = await linksFor("RECOMMENDATION", recs.map((r) => r.id));
  add("recommendations", "Financing, advocacy and partnership recommendations", ["recommendations"], {
    tables: tables(
      recs.length
        ? {
            caption: "Validated recommendations",
            head: ["Ref", "Area", "Recommendation", "Responsible", "Timeframe", "Priority", "Evidence"],
            rows: recs.map((r) => [
              cite(r.ref),
              RECOMMENDATION_AREAS[r.area],
              r.action,
              r.responsibleInstitution ?? "Not stated",
              r.timeframe ? TIMEFRAME_LABELS[r.timeframe] : "Not stated",
              r.priority ? LEVEL_LABELS[r.priority] : "Not stated",
              recLinks.filter((l) => l.entityId === r.id && isValidated(l.extract.status)).map((l) => cite(l.extract.ref)).join(" "),
            ]),
            widths: [0.8, 1.3, 3, 1.4, 1.1, 0.8, 1],
          }
        : null,
    ),
    notes: notes(!recs.length && "No validated recommendations yet.", draftRecs > 0 && `${draftRecs} recommendation(s) in draft or under review are not reported.`),
  });

  // Data gaps: a starting list the analyst edits.
  const gaps: string[] = [];
  if (!country.confirmed) gaps.push("The country is not yet confirmed by the client.");
  if (!country.localCurrency) gaps.push("National currency not recorded.");
  if (!records.length) gaps.push("No validated financing records.");
  for (const stage of Object.keys(STAGE_LABELS) as Array<keyof typeof STAGE_LABELS>) if (records.length && !records.some((r) => r.stage === stage)) gaps.push(`No validated ${STAGE_LABELS[stage].toLowerCase()} records.`);
  if (!requirements.length) gaps.push("No validated costed requirement, so the financing gap can't be estimated.");
  if (!observations.length) gaps.push("No validated family planning outcome indicators.");
  if (!commodities.length) gaps.push("No validated commodity financing data.");
  if (!assessment) gaps.push("No finalised roadmap assessment.");
  if (pendingEv) gaps.push(`${pendingEv} evidence entr${pendingEv === 1 ? "y" : "ies"} awaiting review.`);
  const emptyWs = WORKSPACE_SECTIONS.filter((w) => !["evidence", "report"].includes(w.key) && !wsMap.get(w.key)?.narrative?.trim()).map((w) => w.title);
  if (emptyWs.length) gaps.push(`No workspace analysis yet for: ${emptyWs.join(", ")}.`);
  sections.push({ key: "gaps", heading: "Data gaps", body: gaps.map((g) => `- ${g}`).join("\n"), hint: "Generated from the data on the date of creation. Edit freely; refreshing data does not change this text.", notes: [], tables: [] });

  return { title: `${name}: family planning financing snapshot`, sections };
}

/** Recommendation matrix across countries, with the columns the brief lists. */
export async function buildRecommendationMatrix(countryIds: string[]): Promise<{ title: string; sections: ReportSection[] }> {
  const recs = await prisma.fpRecommendation.findMany({ where: { countryId: { in: countryIds }, status: { in: [...REC_OK] } }, include: { country: true }, orderBy: [{ country: { sortOrder: "asc" } }, { ref: "asc" }] });
  const excluded = await prisma.fpRecommendation.count({ where: { countryId: { in: countryIds }, status: { in: ["DRAFT", "UNDER_REVIEW"] } } });
  return {
    title: "Family planning financing: recommendation matrix",
    sections: [
      {
        key: "intro",
        heading: "About this matrix",
        body: "",
        hint: "Explain the purpose of the matrix, how recommendations were developed and validated, and how to read it.",
        notes: [`Lists recommendations validated in the Astellic FP Financing Hub as of ${fmtDate(new Date())}.`, ...(excluded ? [`${excluded} recommendation(s) in draft or under review are not included.`] : [])],
        tables: [],
      },
      {
        key: "matrix",
        heading: "Recommendation matrix",
        body: "",
        notes: recs.length ? [] : ["No validated recommendations yet."],
        tables: recs.length
          ? [
              {
                caption: "Recommendations by country",
                head: ["Country", "Recommendation", "Responsible institution", "Financing implications", "Advocacy entry point", "Timeframe", "Indicator of success"],
                rows: recs.map((r) => [countryLabel(r.country), `${r.action} ${cite(r.ref)}`, r.responsibleInstitution ?? "Not stated", r.financingImplications ?? "Not stated", r.advocacyEntryPoint ?? "Not stated", r.timeframe ? TIMEFRAME_LABELS[r.timeframe] : "Not stated", r.successIndicator ?? "Not stated"]),
                widths: [1, 2.6, 1.4, 1.6, 1.5, 1, 1.4],
              },
            ]
          : [],
      },
    ],
  };
}

/** Looks up cited references. Refs outside the report's countries (and not global) resolve to null. */
export async function resolveCitations(refs: string[], countryIds: string[]): Promise<Map<string, Citation | null>> {
  const by = (k: string) => refs.filter((r) => citeKind(r) === k);
  const inScope = (c: string | null) => c === null || countryIds.includes(c);
  const docLabel = (d: { ref: string; title: string; publisher: string | null; publicationYear: number | null; publicationDate: Date | null }) =>
    `${d.ref} · ${d.title}${d.publisher ? `, ${d.publisher}` : ""}${d.publicationYear ? `, ${d.publicationYear}` : d.publicationDate ? `, ${d.publicationDate.getUTCFullYear()}` : ""}`;
  const docSel = { select: { ref: true, title: true, publisher: true, publicationYear: true, publicationDate: true, confidential: true } } as const;
  const [ev, fin, req, rec, doc] = await Promise.all([
    prisma.fpEvidenceExtract.findMany({ where: { ref: { in: by("EV") } }, include: { document: docSel } }),
    prisma.fpFinancingRecord.findMany({ where: { ref: { in: by("FIN") } }, include: { document: docSel, source: { select: { name: true } }, supersededBy: { select: { ref: true } }, financialYear: { select: { label: true } } } }),
    prisma.fpFinancingRequirement.findMany({ where: { ref: { in: by("REQ") } }, include: { document: docSel } }),
    prisma.fpRecommendation.findMany({ where: { ref: { in: by("REC") } } }),
    prisma.fpSourceDocument.findMany({ where: { ref: { in: by("DOC") } } }),
  ]);
  const label = (s: string) => s.toLowerCase().replace(/_/g, " ");
  const out = new Map<string, Citation | null>(refs.map((r) => [r, null]));
  const put = (c: Omit<Citation, "n">, country: string | null) => inScope(country) && out.set(c.ref, { ...c, n: 0 });
  for (const e of ev) put({ ref: e.ref, kind: "EV", label: e.summary, document: docLabel(e.document), locator: e.locator, status: label(e.status), validated: isValidated(e.status), confidential: e.document.confidential }, e.countryId);
  for (const f of fin)
    put(
      {
        ref: f.ref,
        kind: "FIN",
        label: `${STAGE_LABELS[f.stage]}, ${SCOPE_LABELS[f.scope] ?? f.scope}, ${periodOf(f) || "period not stated"}: ${f.originalCurrency} ${formatMoney(f.originalAmount.toString())} (${f.source.name})`,
        document: f.document ? docLabel(f.document) : "",
        locator: f.locator,
        status: f.status === "SUPERSEDED" && f.supersededBy ? `superseded by ${f.supersededBy.ref}` : label(f.status),
        validated: isValidated(f.status),
        confidential: f.document?.confidential ?? false,
      },
      f.countryId,
    );
  for (const q of req) put({ ref: q.ref, kind: "REQ", label: `Costed requirement: ${q.currency} ${formatMoney(q.amount.toString())}`, document: q.document ? docLabel(q.document) : "", locator: q.locator ?? "", status: label(q.status), validated: isValidated(q.status), confidential: q.document?.confidential ?? false }, q.countryId);
  for (const r of rec) put({ ref: r.ref, kind: "REC", label: r.action, document: "", locator: "", status: REC_STATUS_LABELS[r.status].toLowerCase(), validated: (REC_OK as readonly string[]).includes(r.status), confidential: false }, r.countryId);
  for (const d of doc) put({ ref: d.ref, kind: "DOC", label: docLabel(d), document: "", locator: "", status: "source document", validated: true, confidential: d.confidential }, d.countryId);
  return out;
}
