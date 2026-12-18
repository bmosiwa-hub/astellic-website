/**
 * Country progress measures. Pure, so the definitions are tested and shown
 * to users exactly as calculated. Every measure is a plain count of done/total;
 * there is no weighted composite score.
 */

export interface ProgressInput {
  sectionStatuses: string[]; // FpSectionStatus per workspace section
  documents: number;
  extracts: { pending: number; validated: number; rejected: number; flagged: number };
  roadmap: { assessed: number; total: number } | null; // latest assessment; null = none started
  consultations: { held: number; total: number };
  recommendations: { total: number; validated: number };
  latestReportStatus: string | null;
}

export interface Measure {
  key: string;
  label: string;
  done: number;
  total: number;
  /** 0–100, or null when there is nothing to measure yet. */
  pct: number | null;
  detail: string;
}

const pct = (d: number, t: number) => (t > 0 ? Math.round((d / t) * 100) : null);

export function countryProgress(p: ProgressInput): Measure[] {
  const s = p.sectionStatuses;
  const drafted = s.filter((x) => x === "DRAFT_COMPLETE" || x === "REVIEWED").length;
  const reviewed = s.filter((x) => x === "REVIEWED").length;
  const started = s.filter((x) => x !== "NOT_STARTED").length;
  const ex = p.extracts;
  const decided = ex.validated + ex.rejected;
  const exTotal = decided + ex.pending + ex.flagged;
  return [
    {
      key: "diagnostic",
      label: "Country diagnostic",
      done: drafted,
      total: s.length,
      pct: pct(drafted, s.length),
      detail: `${drafted} of ${s.length} sections drafted, ${reviewed} reviewed, ${started} started`,
    },
    {
      key: "evidence",
      label: "Evidence collected",
      done: p.documents,
      total: p.documents,
      pct: null,
      detail: p.documents === 1 ? "1 source document" : `${p.documents} source documents`,
    },
    {
      key: "validation",
      label: "Data validation",
      done: decided,
      total: exTotal,
      pct: pct(decided, exTotal),
      detail:
        exTotal === 0
          ? "No extracts yet"
          : `${ex.validated} validated, ${ex.rejected} rejected, ${ex.pending} awaiting review${ex.flagged ? `, ${ex.flagged} flagged` : ""}`,
    },
    {
      key: "roadmap",
      label: "Roadmap assessment",
      done: p.roadmap?.assessed ?? 0,
      total: p.roadmap?.total ?? 10,
      pct: p.roadmap ? pct(p.roadmap.assessed, p.roadmap.total) : null,
      detail: p.roadmap ? `${p.roadmap.assessed} of ${p.roadmap.total} criteria rated` : "Not started",
    },
    {
      key: "consultations",
      label: "Stakeholder consultations",
      done: p.consultations.held,
      total: p.consultations.total,
      pct: pct(p.consultations.held, p.consultations.total),
      detail: p.consultations.total === 0 ? "None planned" : `${p.consultations.held} of ${p.consultations.total} held`,
    },
    {
      key: "recommendations",
      label: "Recommendations",
      done: p.recommendations.validated,
      total: p.recommendations.total,
      pct: pct(p.recommendations.validated, p.recommendations.total),
      detail: p.recommendations.total === 0 ? "None drafted" : `${p.recommendations.total} drafted, ${p.recommendations.validated} validated`,
    },
    {
      key: "report",
      label: "Country report",
      done: p.latestReportStatus === "FINAL" ? 1 : 0,
      total: 1,
      pct: null,
      detail: p.latestReportStatus ? `Latest: ${p.latestReportStatus.replace("_", " ").toLowerCase()}` : "Not generated",
    },
  ];
}
