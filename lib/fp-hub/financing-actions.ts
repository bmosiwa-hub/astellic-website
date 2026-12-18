"use server";

/**
 * Financing records and costed requirements: create, edit (before approval),
 * new versions (after approval) and review decisions.
 *
 *  - Every record cites a document and an exact location. When it is built
 *    from an evidence entry, that entry must already be validated, and any
 *    value that differs from the evidence (or fills a gap in it) needs a note
 *    saying where the source states it.
 *  - Four-eyes: nobody approves a record they created or edited.
 *  - Approved records are locked (also by database triggers). A correction is
 *    a new version; the old one is marked superseded only when the new one is
 *    approved, in the same transaction.
 *  - Every change goes to the append-only validation history and the audit log.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, FpAuthError, requireFp, type FpActor } from "./auth";
import { FP_BASE_PATH, SCOPE_LABELS, STAGE_LABELS } from "./constants";
import { canEditStatus, convertAmount, fourEyesProblem, nextStatus, parseMoney, parseRate, type FinDecision } from "./financing";
import { canAccessCountry } from "./permissions";
import { withRef } from "./refs";

export interface FinState {
  error?: string;
}

const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const opt = (f: FormData, k: string, max: number) => str(f, k, max) || null;
const enc = encodeURIComponent;
const VALIDATED = ["APPROVED", "AMENDED"];

async function actorFor(cap: "data.edit" | "data.review", countryId: string | null): Promise<FpActor | string> {
  try {
    return await requireFp(cap, countryId);
  } catch (e) {
    return e instanceof FpAuthError ? e.message : "You don't have permission to do that.";
  }
}

/** Common checks for document, location, evidence and period. */
async function readCommon(f: FormData, actor: FpActor) {
  const countryId = str(f, "countryId", 60);
  const documentId = str(f, "documentId", 60);
  const locator = str(f, "locator", 300);
  const extractId = opt(f, "extractId", 60);
  const financialYearId = opt(f, "financialYearId", 60);
  const reportingPeriod = opt(f, "reportingPeriod", 100);
  if (!countryId || !canAccessCountry(actor.scope, countryId)) return { error: "Choose a country you have access to." } as const;
  const doc = await prisma.fpSourceDocument.findUnique({ where: { id: documentId }, select: { id: true, countryId: true, deletedAt: true } });
  if (!doc || doc.deletedAt) return { error: "Choose the source document." } as const;
  if (doc.countryId && doc.countryId !== countryId) return { error: "The source document belongs to another country." } as const;
  if (!locator) return { error: "Give the exact location in the document (page, table, sheet, row)." } as const;
  if (!financialYearId && !reportingPeriod) return { error: "Choose the financial year, or give the period exactly as the source reports it." } as const;
  if (financialYearId) {
    const fy = await prisma.fpFinancialYear.findUnique({ where: { id: financialYearId } });
    if (!fy || fy.countryId !== countryId) return { error: "That financial year belongs to another country." } as const;
  }
  let extract: { id: string; status: string; documentId: string; value: Record<string, string | null> } | null = null;
  if (extractId) {
    const ex = await prisma.fpEvidenceExtract.findUnique({ where: { id: extractId } });
    if (!ex) return { error: "Evidence entry not found." } as const;
    if (!VALIDATED.includes(ex.status)) return { error: `${ex.ref} isn't validated yet. Only approved evidence can become a financing record.` } as const;
    if (ex.documentId !== documentId) return { error: "The evidence entry comes from a different document." } as const;
    extract = { id: ex.id, status: ex.status, documentId: ex.documentId, value: ((ex.currentValue ?? ex.originalValue) as Record<string, string | null>) ?? {} };
  }
  return { countryId, documentId, locator, extractId, financialYearId, reportingPeriod, extract } as const;
}

/** Fields where the record departs from (or fills a gap in) its evidence. */
function departures(ev: Record<string, string | null>, rec: { amount: string; currency: string; stage?: string; scope: string; period: string }): string[] {
  const out: string[] = [];
  const evAmount = ev.amount ? parseMoney(ev.amount) : null;
  if (!evAmount || !evAmount.ok || evAmount.value !== rec.amount) out.push("amount");
  if ((ev.currency ?? "") !== rec.currency) out.push("currency");
  if (rec.stage !== undefined && (ev.stage ?? "") !== rec.stage) out.push("stage");
  if ((ev.scope ?? "") !== rec.scope) out.push("scope");
  if ((ev.period ?? "").replace(/^FY\s*/i, "") !== rec.period.replace(/^FY\s*/i, "")) out.push("period");
  // A funding source the evidence doesn't name is an addition.
  if (rec.stage !== undefined && !ev.source) out.push("funding source");
  return out;
}

async function involvedMembers(entityType: string, id: string, createdById: string): Promise<Set<string>> {
  const ev = await prisma.fpValidationEvent.findMany({ where: { entityType, entityId: id, action: { in: ["CREATE", "EDIT"] } }, select: { actorId: true } });
  return new Set([createdById, ...ev.map((e) => e.actorId)]);
}

// ── Financing records ────────────────────────────────────────────────────────

export async function saveFinancing(_prev: FinState, f: FormData): Promise<FinState> {
  const id = opt(f, "id", 60);
  const supersedesId = opt(f, "supersedesId", 60);
  const existing = id ? await prisma.fpFinancingRecord.findUnique({ where: { id } }) : null;
  if (id && !existing) return { error: "Record not found." };
  const actor = await actorFor("data.edit", existing?.countryId ?? (str(f, "countryId", 60) || null));
  if (typeof actor === "string") return { error: actor };
  if (existing && !canEditStatus(existing.status)) return { error: `${existing.ref} is ${existing.status === "SUPERSEDED" ? "superseded" : "approved"} and locked. Create a new version instead.` };

  const c = await readCommon(f, actor);
  if ("error" in c) return { error: c.error };

  const stage = str(f, "stage", 40);
  const scope = str(f, "scope", 40);
  const sourceId = str(f, "sourceId", 60);
  const agentId = opt(f, "agentId", 60);
  const currency = str(f, "currency", 10).toUpperCase();
  if (!(stage in STAGE_LABELS)) return { error: "Choose the financing stage (commitment, allocation, release or expenditure)." };
  if (!(scope in SCOPE_LABELS)) return { error: "Choose the scope the figure covers." };
  if (!sourceId || !(await prisma.fpFinancingSource.findUnique({ where: { id: sourceId } }))) return { error: "Choose the funding source. Administrators can add sources under Reference data." };
  if (agentId && !(await prisma.fpFinancingAgent.findUnique({ where: { id: agentId } }))) return { error: "Choose a valid financing agent." };
  const amount = parseMoney(str(f, "amount", 60));
  if (!amount.ok) return { error: amount.error };
  if (!/^[A-Z]{3}$/.test(currency)) return { error: "Give the currency as a 3-letter ISO code (e.g. MWK, USD), as stated in the source." };

  // Optional explicit conversion: all or nothing.
  const convCur = str(f, "convertedCurrency", 10).toUpperCase();
  const rateRaw = str(f, "exchangeRate", 30);
  const rateDate = str(f, "exchangeRateDate", 10);
  const rateSource = opt(f, "exchangeRateSource", 200);
  let conversion: { convertedAmount: string; convertedCurrency: string; exchangeRate: string; exchangeRateDate: Date; exchangeRateSource: string } | null = null;
  if (convCur || rateRaw || rateDate || rateSource) {
    const rate = parseRate(rateRaw);
    if (!/^[A-Z]{3}$/.test(convCur) || !rate || !/^\d{4}-\d{2}-\d{2}$/.test(rateDate) || !rateSource)
      return { error: "A conversion needs all four: target currency, exchange rate (units of target per 1 unit reported), rate date and where the rate comes from. Leave all empty for no conversion." };
    if (convCur === currency) return { error: "The conversion currency is the same as the reported currency." };
    conversion = { convertedAmount: convertAmount(amount.value, rate), convertedCurrency: convCur, exchangeRate: rate, exchangeRateDate: new Date(`${rateDate}T00:00:00Z`), exchangeRateSource: rateSource };
  }

  const fy = c.financialYearId ? await prisma.fpFinancialYear.findUnique({ where: { id: c.financialYearId } }) : null;
  const period = fy?.label ?? c.reportingPeriod ?? "";
  const basis = opt(f, "basis", 2000)?.replace(/\s*\n\s*/g, " ") ?? null;
  if (c.extract) {
    const diff = departures(c.extract.value, { amount: amount.value, currency, stage, scope, period });
    if (diff.length && !basis) return { error: `This record differs from or adds to its evidence entry (${diff.join(", ")}). Explain where the source states it.` };
  }
  const onBudgetRaw = str(f, "onBudget", 5);

  const data = {
    countryId: c.countryId,
    financialYearId: c.financialYearId,
    reportingPeriod: c.financialYearId ? null : c.reportingPeriod,
    stage: stage as never,
    scope: scope as never,
    sourceId,
    agentId,
    recipient: opt(f, "recipient", 200),
    instrument: opt(f, "instrument", 200),
    onBudget: onBudgetRaw === "yes" ? true : onBudgetRaw === "no" ? false : null,
    expenditureCategory: opt(f, "expenditureCategory", 200),
    originalAmount: amount.value,
    originalCurrency: currency,
    convertedAmount: conversion?.convertedAmount ?? null,
    convertedCurrency: conversion?.convertedCurrency ?? null,
    exchangeRate: conversion?.exchangeRate ?? null,
    exchangeRateDate: conversion?.exchangeRateDate ?? null,
    exchangeRateSource: conversion?.exchangeRateSource ?? null,
    documentId: c.documentId,
    locator: c.locator,
    extractId: c.extractId,
    notes: [basis ? `Basis: ${basis}` : null, opt(f, "notes", 2000)].filter(Boolean).join("\n") || null,
  };
  const snapshot = { ...data, originalAmount: amount.value };

  if (existing) {
    const n = await prisma.$transaction(async (tx) => {
      const upd = await tx.fpFinancingRecord.updateMany({ where: { id: existing.id, updatedAt: existing.updatedAt }, data: { ...data, status: "PENDING_REVIEW", reviewedById: null, reviewedAt: null } });
      if (upd.count !== 1) return 0;
      await tx.fpValidationEvent.create({
        data: { entityType: "FpFinancingRecord", entityId: existing.id, action: "EDIT", fromStatus: existing.status, toStatus: "PENDING_REVIEW", before: JSON.parse(JSON.stringify(existing)), after: snapshot, actorId: actor.memberId },
      });
      return 1;
    });
    if (!n) return { error: `${existing.ref} was changed by someone else. Reload and try again.` };
    await fpAudit(actor, { action: "UPDATE", entityType: "FpFinancingRecord", entityId: existing.id, previousValue: existing, newValue: snapshot, detail: `${existing.ref} edited` });
    revalidatePath(FP_BASE_PATH, "layout");
    redirect(`${FP_BASE_PATH}/financing/${existing.id}?ok=${enc(`${existing.ref} saved. It awaits review.`)}`);
  }

  let version = 1;
  if (supersedesId) {
    const prev = await prisma.fpFinancingRecord.findUnique({ where: { id: supersedesId }, include: { supersededBy: { select: { ref: true } } } });
    if (!prev || !VALIDATED.includes(prev.status)) return { error: "Only an approved record can get a new version." };
    if (prev.supersededBy) return { error: `${prev.ref} already has a newer version (${prev.supersededBy.ref}).` };
    if (prev.countryId !== c.countryId) return { error: "A new version must stay in the same country." };
    if (!basis) return { error: "Explain what the new version corrects, and where the source states it." };
    version = prev.version + 1;
  }

  const rec = await withRef(
    "FIN",
    async () => (await prisma.fpFinancingRecord.findFirst({ where: { ref: { startsWith: "FIN-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
    (ref) =>
      prisma.$transaction(async (tx) => {
        const row = await tx.fpFinancingRecord.create({ data: { ...data, ref, version, supersedesId, createdById: actor.memberId } });
        await tx.fpValidationEvent.create({
          data: { entityType: "FpFinancingRecord", entityId: row.id, action: "CREATE", toStatus: "PENDING_REVIEW", after: snapshot, reason: supersedesId ? `New version: ${basis}` : basis, actorId: actor.memberId },
        });
        return row;
      }),
  );
  await fpAudit(actor, { action: "CREATE", entityType: "FpFinancingRecord", entityId: rec.id, newValue: { ref: rec.ref, ...snapshot }, detail: supersedesId ? `New version ${version}` : undefined });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(`${FP_BASE_PATH}/financing/${rec.id}?ok=${enc(`${rec.ref} recorded. It awaits review by another team member.`)}`);
}

// ── Costed requirements ──────────────────────────────────────────────────────

export async function saveRequirement(_prev: FinState, f: FormData): Promise<FinState> {
  const id = opt(f, "id", 60);
  const supersedesId = opt(f, "supersedesId", 60);
  const existing = id ? await prisma.fpFinancingRequirement.findUnique({ where: { id } }) : null;
  if (id && !existing) return { error: "Requirement not found." };
  const actor = await actorFor("data.edit", existing?.countryId ?? (str(f, "countryId", 60) || null));
  if (typeof actor === "string") return { error: actor };
  if (existing && !canEditStatus(existing.status)) return { error: `${existing.ref} is approved and locked. Create a new version instead.` };

  const c = await readCommon(f, actor);
  if ("error" in c) return { error: c.error };
  const scope = str(f, "scope", 40);
  const description = str(f, "description", 500);
  const currency = str(f, "currency", 10).toUpperCase();
  if (!(scope in SCOPE_LABELS)) return { error: "Choose the scope the requirement covers." };
  if (!description) return { error: "Describe the requirement (e.g. “CIP total, FP commodities”)." };
  const amount = parseMoney(str(f, "amount", 60));
  if (!amount.ok) return { error: amount.error };
  if (amount.value.startsWith("-")) return { error: "A requirement can't be negative." };
  if (!/^[A-Z]{3}$/.test(currency)) return { error: "Give the currency as a 3-letter ISO code, as stated in the source." };
  const fy = c.financialYearId ? await prisma.fpFinancialYear.findUnique({ where: { id: c.financialYearId } }) : null;
  const basis = opt(f, "basis", 2000)?.replace(/\s*\n\s*/g, " ") ?? null;
  if (c.extract) {
    const diff = departures(c.extract.value, { amount: amount.value, currency, scope, period: fy?.label ?? c.reportingPeriod ?? "" });
    if (diff.length && !basis) return { error: `This requirement differs from or adds to its evidence entry (${diff.join(", ")}). Explain where the source states it.` };
  }
  const data = {
    countryId: c.countryId,
    financialYearId: c.financialYearId,
    reportingPeriod: c.financialYearId ? null : c.reportingPeriod,
    scope: scope as never,
    description,
    amount: amount.value,
    currency,
    costingBasis: opt(f, "costingBasis", 300),
    documentId: c.documentId,
    locator: c.locator,
    extractId: c.extractId,
    notes: [basis ? `Basis: ${basis}` : null, opt(f, "notes", 2000)].filter(Boolean).join("\n") || null,
  };

  if (existing) {
    const n = await prisma.$transaction(async (tx) => {
      const upd = await tx.fpFinancingRequirement.updateMany({ where: { id: existing.id, updatedAt: existing.updatedAt }, data: { ...data, status: "PENDING_REVIEW", reviewedById: null, reviewedAt: null } });
      if (upd.count !== 1) return 0;
      await tx.fpValidationEvent.create({
        data: { entityType: "FpFinancingRequirement", entityId: existing.id, action: "EDIT", fromStatus: existing.status, toStatus: "PENDING_REVIEW", before: JSON.parse(JSON.stringify(existing)), after: data, actorId: actor.memberId },
      });
      return 1;
    });
    if (!n) return { error: `${existing.ref} was changed by someone else. Reload and try again.` };
    await fpAudit(actor, { action: "UPDATE", entityType: "FpFinancingRequirement", entityId: existing.id, previousValue: existing, newValue: data });
    revalidatePath(FP_BASE_PATH, "layout");
    redirect(`${FP_BASE_PATH}/financing/${existing.id}?ok=${enc(`${existing.ref} saved. It awaits review.`)}`);
  }

  let version = 1;
  if (supersedesId) {
    const prev = await prisma.fpFinancingRequirement.findUnique({ where: { id: supersedesId }, include: { supersededBy: { select: { ref: true } } } });
    if (!prev || !VALIDATED.includes(prev.status)) return { error: "Only an approved requirement can get a new version." };
    if (prev.supersededBy) return { error: `${prev.ref} already has a newer version (${prev.supersededBy.ref}).` };
    if (!basis) return { error: "Explain what the new version corrects, and where the source states it." };
    version = prev.version + 1;
  }
  const req = await withRef(
    "REQ",
    async () => (await prisma.fpFinancingRequirement.findFirst({ where: { ref: { startsWith: "REQ-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
    (ref) =>
      prisma.$transaction(async (tx) => {
        const row = await tx.fpFinancingRequirement.create({ data: { ...data, ref, version, supersedesId, createdById: actor.memberId } });
        await tx.fpValidationEvent.create({
          data: { entityType: "FpFinancingRequirement", entityId: row.id, action: "CREATE", toStatus: "PENDING_REVIEW", after: data, reason: supersedesId ? `New version: ${basis}` : basis, actorId: actor.memberId },
        });
        return row;
      }),
  );
  await fpAudit(actor, { action: "CREATE", entityType: "FpFinancingRequirement", entityId: req.id, newValue: { ref: req.ref, ...data } });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(`${FP_BASE_PATH}/financing/${req.id}?ok=${enc(`${req.ref} recorded. It awaits review by another team member.`)}`);
}

// ── Review decisions (both kinds) ────────────────────────────────────────────

const PAST: Record<FinDecision, string> = { APPROVE: "approved", REJECT: "rejected", FLAG: "flagged for validation", REOPEN: "reopened for review" };

export async function reviewFinancing(_prev: FinState, f: FormData): Promise<FinState> {
  const kind = str(f, "kind", 20) === "requirement" ? "requirement" : "record";
  const entityType = kind === "record" ? "FpFinancingRecord" : "FpFinancingRequirement";
  const id = str(f, "id", 60);
  const decision = str(f, "decision", 10) as FinDecision;
  const reason = opt(f, "reason", 2000);
  const seenAt = str(f, "seenAt", 40);
  if (!["APPROVE", "REJECT", "FLAG", "REOPEN"].includes(decision)) return { error: "Choose a decision." };

  const rec =
    kind === "record"
      ? await prisma.fpFinancingRecord.findUnique({ where: { id }, select: { id: true, ref: true, status: true, countryId: true, createdById: true, updatedAt: true, supersedesId: true } })
      : await prisma.fpFinancingRequirement.findUnique({ where: { id }, select: { id: true, ref: true, status: true, countryId: true, createdById: true, updatedAt: true, supersedesId: true } });
  if (!rec) return { error: "Not found." };
  const actor = await actorFor("data.review", rec.countryId);
  if (typeof actor === "string") return { error: actor };
  if (seenAt && rec.updatedAt.toISOString() !== seenAt) return { error: `${rec.ref} was changed since you opened it. Reload and check it again.` };

  const next = nextStatus(rec.status, decision, reason);
  if (!next.ok) return { error: next.error };
  if (decision === "APPROVE") {
    const problem = fourEyesProblem(actor.memberId, await involvedMembers(entityType, rec.id, rec.createdById));
    if (problem) return { error: problem };
  }
  const decided = next.status !== "PENDING_REVIEW";
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const data = { status: next.status, reviewedById: decided ? actor.memberId : null, reviewedAt: decided ? now : null };
    const upd =
      kind === "record"
        ? await tx.fpFinancingRecord.updateMany({ where: { id: rec.id, status: rec.status, updatedAt: rec.updatedAt }, data })
        : await tx.fpFinancingRequirement.updateMany({ where: { id: rec.id, status: rec.status, updatedAt: rec.updatedAt }, data });
    if (upd.count !== 1) return `${rec.ref} was changed by someone else just now. Reload and check it again.`;
    await tx.fpValidationEvent.create({ data: { entityType, entityId: rec.id, action: decision, fromStatus: rec.status, toStatus: next.status, reason, actorId: actor.memberId } });
    // Approving a new version retires the version it replaces.
    if (decision === "APPROVE" && rec.supersedesId) {
      const old =
        kind === "record"
          ? await tx.fpFinancingRecord.updateMany({ where: { id: rec.supersedesId, status: { in: ["APPROVED", "AMENDED"] } }, data: { status: "SUPERSEDED" } })
          : await tx.fpFinancingRequirement.updateMany({ where: { id: rec.supersedesId, status: { in: ["APPROVED", "AMENDED"] } }, data: { status: "SUPERSEDED" } });
      if (old.count === 1)
        await tx.fpValidationEvent.create({ data: { entityType, entityId: rec.supersedesId, action: "SUPERSEDE", toStatus: "SUPERSEDED", reason: `Replaced by ${rec.ref}`, actorId: actor.memberId } });
    }
    return null;
  });
  if (result) return { error: result };

  await fpAudit(actor, {
    action: decision === "APPROVE" ? "APPROVE" : decision === "REJECT" ? "REJECT" : "UPDATE",
    entityType,
    entityId: rec.id,
    previousValue: { status: rec.status },
    newValue: { status: next.status },
    detail: `${rec.ref} ${PAST[decision]}${reason ? `: ${reason}` : ""}`,
  });
  revalidatePath(FP_BASE_PATH, "layout");
  const base = `${FP_BASE_PATH}/financing/${rec.id}`;
  redirect(`${base}?ok=${enc(`${rec.ref} ${PAST[decision]}.`)}`);
}
