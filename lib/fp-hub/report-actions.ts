"use server";

/**
 * Report actions: create, edit a section's text, refresh the generated data,
 * and move through draft → in review → final. Citations are re-checked
 * against the database on every save, refresh, submission and finalisation,
 * and frozen into the report. A final report is locked by a database trigger.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, FpAuthError, requireFp, type FpActor } from "./auth";
import { FP_BASE_PATH } from "./constants";
import { canAccessCountry } from "./permissions";
import { visibleCountries } from "./queries";
import { buildRecommendationMatrix, buildSnapshot, resolveCitations } from "./report-build";
import { citedRefs, mergeRefreshed, reportFlags, reportMove, type Citation, type ReportMove, type ReportSection, type ReportStatus } from "./report-model";

export interface RepState {
  error?: string;
}
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const go = (id: string, q: string) => redirect(`${FP_BASE_PATH}/reports/${id}?${q}`);
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

async function actorFor(cap: Parameters<typeof requireFp>[0], countryIds: string[]): Promise<FpActor | string> {
  try {
    const a = await requireFp(cap);
    if (countryIds.some((c) => !canAccessCountry(a.scope, c))) return "You don't have access to every country in this report.";
    return a;
  } catch (e) {
    return e instanceof FpAuthError ? e.message : "You don't have permission to do that.";
  }
}

const countriesOf = (r: { countryId: string | null; countryIds: string[] }) => (r.countryId ? [r.countryId] : r.countryIds);

/** Re-checks every cited reference and returns the frozen citation list. */
async function freeze(sections: ReportSection[], countryIds: string[]): Promise<{ citations: Citation[]; map: Map<string, Citation | null> }> {
  const refs = citedRefs(sections);
  const map = await resolveCitations(refs, countryIds);
  const citations = refs.map((ref, i): Citation => {
    const c = map.get(ref);
    return c ? { ...c, n: i + 1 } : { n: i + 1, ref, kind: ref.slice(0, ref.indexOf("-")) as Citation["kind"], label: "Reference not found", document: "", locator: "", status: "not found", validated: false, confidential: false };
  });
  return { citations, map };
}

export async function createReport(_prev: RepState, f: FormData): Promise<RepState> {
  const type = str(f, "type", 40);
  let countryIds: string[];
  if (type === "COUNTRY_SNAPSHOT") countryIds = [str(f, "countryId", 60)];
  else if (type === "RECOMMENDATION_MATRIX") countryIds = f.getAll("countryIds").map(String).filter(Boolean);
  else return { error: "Choose a report type." };
  if (!countryIds.length || !countryIds[0]) return { error: "Choose at least one country." };
  const actor = await actorFor("report.generate", countryIds);
  if (typeof actor === "string") return { error: actor };
  const known = (await visibleCountries(actor.scope)).map((c) => c.id);
  if (countryIds.some((c) => !known.includes(c))) return { error: "Unknown country." };

  const built = type === "COUNTRY_SNAPSHOT" ? await buildSnapshot(countryIds[0]) : await buildRecommendationMatrix(countryIds);
  const { citations } = await freeze(built.sections, countryIds);
  const r = await prisma.$transaction(async (tx) => {
    const r = await tx.fpReport.create({
      data: { type: type as never, countryId: type === "COUNTRY_SNAPSHOT" ? countryIds[0] : null, countryIds: type === "COUNTRY_SNAPSHOT" ? [] : countryIds, title: built.title, sections: json(built.sections), citations: json(citations), createdById: actor.memberId },
    });
    await tx.fpValidationEvent.create({ data: { entityType: "FpReport", entityId: r.id, action: "CREATE", actorId: actor.memberId, after: { type, title: built.title } } });
    return r;
  });
  await fpAudit(actor, { action: "CREATE", entityType: "FpReport", entityId: r.id, detail: `${type}: ${built.title}` });
  revalidatePath(`${FP_BASE_PATH}/reports`);
  go(r.id, `ok=${encodeURIComponent("Report created from validated data. Write the analysis in each section.")}`);
  return {};
}

export async function saveSection(_prev: RepState, f: FormData): Promise<RepState> {
  const r = await prisma.fpReport.findUnique({ where: { id: str(f, "id", 60) } });
  if (!r) return { error: "Report not found." };
  const actor = await actorFor("report.generate", countriesOf(r));
  if (typeof actor === "string") return { error: actor };
  if (r.status !== "DRAFT") return { error: "Only draft reports can be edited. A reviewer can return or reopen it." };
  if (str(f, "seenAt", 40) !== r.updatedAt.toISOString()) return { error: "Someone else saved this report since you opened it. Copy your text, reload and try again." };
  const key = str(f, "key", 40);
  const sections = r.sections as unknown as ReportSection[];
  const i = sections.findIndex((s) => s.key === key);
  if (i < 0) return { error: "Section not found." };
  const body = String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 40000);
  const before = sections[i].body;
  if (body === before) go(r.id, `ok=${encodeURIComponent("No changes.")}#${key}`);
  const next = sections.map((s, j) => (j === i ? { ...s, body } : s));
  const { citations } = await freeze(next, countriesOf(r));
  const n = await prisma.$transaction(async (tx) => {
    const u = await tx.fpReport.updateMany({ where: { id: r.id, updatedAt: r.updatedAt, status: "DRAFT" }, data: { sections: json(next), citations: json(citations) } });
    if (u.count !== 1) return 0;
    await tx.fpValidationEvent.create({ data: { entityType: "FpReport", entityId: r.id, action: "EDIT", actorId: actor.memberId, before: { section: key, body: before }, after: { section: key, body } } });
    return 1;
  });
  if (!n) return { error: "The report changed while you were editing. Copy your text, reload and try again." };
  await fpAudit(actor, { action: "UPDATE", entityType: "FpReport", entityId: r.id, changedFields: [`sections.${key}`] });
  revalidatePath(`${FP_BASE_PATH}/reports/${r.id}`);
  go(r.id, `ok=${encodeURIComponent(`“${sections[i].heading}” saved.`)}#${key}`);
  return {};
}

export async function refreshReport(_prev: RepState, f: FormData): Promise<RepState> {
  const r = await prisma.fpReport.findUnique({ where: { id: str(f, "id", 60) } });
  if (!r) return { error: "Report not found." };
  const actor = await actorFor("report.generate", countriesOf(r));
  if (typeof actor === "string") return { error: actor };
  if (r.status !== "DRAFT") return { error: "Only draft reports can be refreshed." };
  const built = r.type === "COUNTRY_SNAPSHOT" && r.countryId ? await buildSnapshot(r.countryId) : await buildRecommendationMatrix(r.countryIds);
  const next = mergeRefreshed(r.sections as unknown as ReportSection[], built.sections);
  const { citations } = await freeze(next, countriesOf(r));
  const n = await prisma.$transaction(async (tx) => {
    const u = await tx.fpReport.updateMany({ where: { id: r.id, updatedAt: r.updatedAt, status: "DRAFT" }, data: { sections: json(next), citations: json(citations) } });
    if (u.count !== 1) return 0;
    await tx.fpValidationEvent.create({ data: { entityType: "FpReport", entityId: r.id, action: "REFRESH", actorId: actor.memberId } });
    return 1;
  });
  if (!n) return { error: "The report changed meanwhile. Reload and try again." };
  await fpAudit(actor, { action: "UPDATE", entityType: "FpReport", entityId: r.id, detail: "Refreshed data tables and citations" });
  revalidatePath(`${FP_BASE_PATH}/reports/${r.id}`);
  go(r.id, `ok=${encodeURIComponent("Data tables and citation checks refreshed. Your text is unchanged.")}`);
  return {};
}

export async function moveReport(_prev: RepState, f: FormData): Promise<RepState> {
  const r = await prisma.fpReport.findUnique({ where: { id: str(f, "id", 60) } });
  if (!r) return { error: "Report not found." };
  const move = str(f, "move", 20) as ReportMove;
  if (!["SUBMIT", "RETURN", "FINALISE", "REOPEN"].includes(move)) return { error: "Unknown action." };
  const actor = await actorFor(move === "SUBMIT" ? "report.generate" : "data.review", countriesOf(r));
  if (typeof actor === "string") return { error: actor };
  const reason = str(f, "reason", 2000) || null;
  const sections = r.sections as unknown as ReportSection[];

  // Submission and finalisation re-check sources now; final freezes what they show.
  let citations = r.citations as unknown as Citation[];
  let blocking = 0;
  if (move === "SUBMIT" || move === "FINALISE") {
    const fr = await freeze(sections, countriesOf(r));
    citations = fr.citations;
    blocking = reportFlags(sections, fr.map).filter((x) => x.level === "block").length;
  }
  const events = await prisma.fpValidationEvent.findMany({ where: { entityType: "FpReport", entityId: r.id, action: { in: ["CREATE", "EDIT", "REFRESH"] } }, select: { actorId: true } });
  const involved = r.createdById === actor.memberId || events.some((e) => e.actorId === actor.memberId);
  const res = reportMove(r.status as ReportStatus, move, { reason, blockingFlags: blocking, involved });
  if (!res.ok) return { error: res.error };

  const n = await prisma.$transaction(async (tx) => {
    const u = await tx.fpReport.updateMany({
      where: { id: r.id, status: r.status, updatedAt: r.updatedAt },
      data: { status: res.status, ...(move === "REOPEN" ? { version: r.version + 1 } : {}), ...(move === "SUBMIT" || move === "FINALISE" ? { citations: json(citations) } : {}) },
    });
    if (u.count !== 1) return 0;
    await tx.fpValidationEvent.create({ data: { entityType: "FpReport", entityId: r.id, action: move, actorId: actor.memberId, reason, after: { status: res.status, version: move === "REOPEN" ? r.version + 1 : r.version } } });
    return 1;
  });
  if (!n) return { error: "The report changed meanwhile. Reload and try again." };
  await fpAudit(actor, { action: move === "FINALISE" ? "APPROVE" : move === "SUBMIT" ? "SUBMIT" : "UPDATE", entityType: "FpReport", entityId: r.id, detail: `${move}${reason ? `: ${reason}` : ""}` });
  revalidatePath(`${FP_BASE_PATH}/reports`);
  const msg = { SUBMIT: "Sent for review.", RETURN: "Returned to draft.", FINALISE: `Version ${r.version} is final and locked.`, REOPEN: `Reopened as version ${r.version + 1}.` }[move];
  go(r.id, `ok=${encodeURIComponent(msg)}`);
  return {};
}
