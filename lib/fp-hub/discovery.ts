/**
 * What to look for online, and adding what was found to the vetting list.
 *
 * The search itself is done by the scheduled task in the Claude app
 * (assistant.ts): five topics for each country with a confirmed name, plus three
 * global ones. Sources arrive as PENDING candidates. Nothing reaches the library
 * or the public site until a person accepts it.
 */
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { checkReport, normUrl, type SourceReport } from "./found-sources";

export interface DiscoveryTask {
  key: string;
  label: string;
  countryId: string | null;
  country: string | null;
  topic: string;
  status: "PENDING" | "DONE" | "FAILED";
  found?: number;
  added?: number;
  error?: string;
}

const COUNTRY_TOPICS: { key: string; label: string; focus: string }[] = [
  {
    key: "budget",
    label: "Government budget and spending",
    focus:
      "government budget allocations, releases and expenditure for family planning, reproductive health and contraceptive commodities: approved budgets and programme-based budget documents, budget briefs, budget scorecards, expenditure and audit reports, budget execution analyses",
  },
  {
    key: "plans",
    label: "FP2030 commitments and costed plans",
    focus:
      "FP2030 commitments and progress reports, family planning costed implementation plans (CIPs) and their reviews, reproductive health strategies and their financing sections",
  },
  {
    key: "commodities",
    label: "Contraceptive commodity financing",
    focus:
      "financing and procurement of contraceptives: UNFPA Supplies co-financing and transition, commodity funding gaps, quantification and procurement plans, stock-outs linked to funding",
  },
  {
    key: "health-financing",
    label: "Health financing and donor funding",
    focus:
      "health financing strategies, national health accounts (especially reproductive health or family planning sub-accounts), resource mapping, donor and partner funding for family planning and reproductive health, health sector budget analyses",
  },
  {
    key: "analysis",
    label: "Studies and civil society analysis",
    focus:
      "research, evaluations, policy briefs and civil society analyses of family planning financing: domestic resource mobilisation, sustainability and transition from donor funding, advocacy results, accountability",
  },
];

const GLOBAL_TOPICS: { key: string; label: string; focus: string }[] = [
  {
    key: "global-tracking",
    label: "Global financing tracking",
    focus:
      "global and multi-country tracking of family planning financing: FP2030 progress and financing reports, Track20 family planning spending assessments, donor government funding for family planning (e.g. KFF, Countdown 2030 Europe), UNFPA reports",
  },
  {
    key: "global-commodities",
    label: "Global commodity financing",
    focus:
      "contraceptive commodity financing across countries: UNFPA Supplies Partnership reports, domestic co-financing commitments, commodity gap analyses, Reproductive Health Supplies Coalition analyses",
  },
  {
    key: "global-mechanisms",
    label: "Financing mechanisms and research",
    focus:
      "new research and evidence on financing mechanisms for family planning in low- and middle-income countries, especially sub-Saharan Africa: health insurance coverage of contraception, results-based financing, the Global Financing Facility, blended finance, budget advocacy",
  },
];

export function buildTasks(countries: { id: string; name: string }[]): DiscoveryTask[] {
  const tasks: DiscoveryTask[] = [];
  for (const c of countries)
    for (const t of COUNTRY_TOPICS)
      tasks.push({ key: `${c.id}:${t.key}`, label: `${c.name}: ${t.label}`, countryId: c.id, country: c.name, topic: t.focus, status: "PENDING" });
  for (const t of GLOBAL_TOPICS) tasks.push({ key: `global:${t.key}`, label: `Global: ${t.label}`, countryId: null, country: null, topic: t.focus, status: "PENDING" });
  return tasks;
}

/** Links already in the library or the review list (any status), for one country (or global). */
export async function knownUrls(countryId: string | null): Promise<string[]> {
  const [docs, cands] = await Promise.all([
    prisma.fpSourceDocument.findMany({ where: { sourceUrl: { not: null }, deletedAt: null, countryId }, select: { sourceUrl: true } }),
    prisma.fpCandidate.findMany({ where: { countryId }, select: { url: true }, orderBy: { createdAt: "desc" }, take: 400 }),
  ]);
  return [...new Set([...docs.map((d) => d.sourceUrl!), ...cands.map((c) => c.url)])];
}

/** Adds checked, new sources to the review list. Returns how many were reported and added. */
export async function ingest(runId: string, task: DiscoveryTask, scan: { report: SourceReport; links: string[] }): Promise<{ found: number; added: number }> {
  const sources = checkReport(scan.report, scan.links);
  const all = await prisma.fpCandidate.findMany({ select: { url: true } });
  const docs = await prisma.fpSourceDocument.findMany({ where: { sourceUrl: { not: null } }, select: { sourceUrl: true } });
  const have = new Set([...all.map((c) => normUrl(c.url)), ...docs.map((d) => normUrl(d.sourceUrl!))]);
  let added = 0;
  for (const s of sources) {
    if (have.has(normUrl(s.url))) continue;
    have.add(normUrl(s.url));
    try {
      await prisma.fpCandidate.create({
        data: {
          runId,
          url: s.url,
          title: s.title,
          publisher: s.publisher || null,
          year: s.year ? Number(s.year) : null,
          docType: s.docType as never,
          countryId: task.countryId,
          topic: task.label,
          summary: s.relevance || null,
          keyPoints: s.keyPoints,
        },
      });
      added++;
    } catch (err) {
      // A parallel run may have added the same link first.
      if ((err as { code?: string }).code !== "P2002") throw err;
    }
  }
  return { found: sources.length, added };
}

export async function namedCountries() {
  const cs = await prisma.fpCountry.findMany({ where: { archived: false, name: { not: null } }, select: { id: true, name: true }, orderBy: { sortOrder: "asc" } });
  return cs.map((c) => ({ id: c.id, name: c.name! }));
}
