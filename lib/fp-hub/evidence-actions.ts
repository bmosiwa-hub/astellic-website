"use server";

/**
 * Evidence library: documents and evidence-register entries.
 *
 * Integrity rules applied here:
 *  - A document's file is re-verified on the server (location, size, signature)
 *    and fingerprinted (SHA-256); the same file can't be registered twice.
 *  - Text extraction is a reading aid. It never creates evidence entries.
 *  - Every evidence entry needs a document and a locator; amounts are kept as
 *    printed with their stated scale; missing details stay empty (null).
 *  - New entries are PENDING_REVIEW. Validation happens in the review queue,
 *    by someone other than the author (four-eyes).
 */
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp, type FpActor } from "./auth";
import { DOC_TYPE_LABELS, EXTRACT_KIND_LABELS, FP_BASE_PATH, LOCATOR_LABELS, STATEMENT_LABELS, THEMES } from "./constants";
import { extractText, serialize } from "./extract";
import { readValue } from "./extract-value";
import { checkFile, fileKindOf, FP_MAX_BYTES } from "./files";
import { can, canAccessCountry } from "./permissions";
import { withRef } from "./refs";
import { verifyAndRead } from "./storage";
import { LinkReadError, readLinkText } from "./web-text";

type TextFields = { extractedText: string | null; textStatus: string; textWarnings: string[]; segmentCount: number | null };

/** Reads a web link's text (web page sections or PDF pages). Never throws: a failure is recorded on the document. */
export async function linkTextFields(url: string): Promise<TextFields> {
  try {
    const r = await readLinkText(url);
    const hasText = r.segments.some((s) => s.text.trim());
    return {
      extractedText: hasText ? serialize(r.segments) : null,
      textStatus: !hasText ? "NONE" : r.warnings.some((w) => /little or no text|have no text/.test(w)) ? "PARTIAL" : "OK",
      textWarnings: [`Text read from the link (${r.kind === "pdf" ? "PDF" : "web page"}) on ${new Date().toISOString().slice(0, 10)}.`, ...r.warnings],
      segmentCount: r.segments.length,
    };
  } catch (err) {
    const msg = err instanceof LinkReadError ? err.message : "The link could not be read.";
    if (!(err instanceof LinkReadError)) console.error("[fp-hub/evidence] link read failed", err);
    return { extractedText: null, textStatus: "FAILED", textWarnings: [`${msg} You can still record evidence from the original by hand.`], segmentCount: null };
  }
}

const enc = encodeURIComponent;
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const opt = (f: FormData, k: string, max: number) => str(f, k, max) || null;

export interface FormState {
  error?: string;
}

// ── Documents ────────────────────────────────────────────────────────────────

interface DocMeta {
  countryId: string | null;
  title: string;
  publisher: string | null;
  publicationDate: Date | null;
  publicationYear: number | null;
  reportingPeriod: string | null;
  docType: string;
  themes: string[];
  sourceUrl: string | null;
  notes: string | null;
  confidential: boolean;
}

function readMeta(f: FormData): DocMeta | string {
  const title = str(f, "title", 500);
  if (!title) return "Give the document's title.";
  const docType = str(f, "docType", 40);
  if (!(docType in DOC_TYPE_LABELS)) return "Choose a document type.";
  const date = str(f, "publicationDate", 10);
  const yearRaw = str(f, "publicationYear", 4);
  let publicationDate: Date | null = null;
  let publicationYear: number | null = null;
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Publication date must be a full date.";
    publicationDate = new Date(`${date}T00:00:00Z`);
    publicationYear = publicationDate.getUTCFullYear();
  } else if (yearRaw) {
    publicationYear = Number(yearRaw);
    if (!Number.isInteger(publicationYear) || publicationYear < 1950 || publicationYear > 2100) return "Publication year must be between 1950 and 2100.";
  }
  const url = str(f, "sourceUrl", 2000);
  if (url && !/^https?:\/\/[^\s]+$/i.test(url)) return "The web link must start with http:// or https://.";
  const themes = f.getAll("themes").map(String).filter((t) => (THEMES as readonly string[]).includes(t));
  return {
    countryId: str(f, "countryId", 60) || null,
    title,
    publisher: opt(f, "publisher", 300),
    publicationDate,
    publicationYear,
    reportingPeriod: opt(f, "reportingPeriod", 100),
    docType,
    themes,
    sourceUrl: url || null,
    notes: opt(f, "notes", 4000),
    // The form sends a hidden "off" plus "on" when ticked.
    confidential: f.getAll("confidential").includes("on"),
  };
}

function readAiConsent(f: FormData, actor: FpActor): { aiProcessingAllowed: boolean; aiConsentNote: string | null } | string | null {
  if (!can(actor.role, "ai.authorise")) return null; // field ignored for others
  const allowed = f.get("aiProcessingAllowed") === "on";
  const note = opt(f, "aiConsentNote", 1000);
  if (allowed && !note) return "Record how the client authorised AI processing (who, when, reference).";
  return { aiProcessingAllowed: allowed, aiConsentNote: note };
}

export async function createDocument(_prev: FormState, f: FormData): Promise<FormState> {
  let actor: FpActor;
  const meta = readMeta(f);
  if (typeof meta === "string") return { error: meta };
  try {
    actor = await requireFp("evidence.upload", meta.countryId);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (meta.countryId && !(await prisma.fpCountry.findUnique({ where: { id: meta.countryId } }))) return { error: "Choose a valid country." };
  const consent = readAiConsent(f, actor);
  if (typeof consent === "string") return { error: consent };

  const fileUrl = str(f, "fileUrl", 2000);
  const fileName = str(f, "fileName", 300);
  if (!fileUrl && !meta.sourceUrl) return { error: "Upload a file or give a web link." };

  let fileData: Prisma.FpSourceDocumentCreateInput | Record<string, never> = {};
  let text: { extractedText: string | null; textStatus: string; textWarnings: string[]; segmentCount: number | null } = {
    extractedText: null,
    textStatus: "NONE",
    textWarnings: [],
    segmentCount: null,
  };
  let fileKind: string = "WEB_LINK";

  if (!fileUrl && meta.sourceUrl) text = await linkTextFields(meta.sourceUrl);

  if (fileUrl) {
    const check = checkFile({ name: fileName, size: 1 });
    if (!check.ok) return { error: check.error };
    const v = await verifyAndRead(fileUrl, check.mime, FP_MAX_BYTES);
    if (!v.ok) return { error: v.error };
    const dup = await prisma.fpSourceDocument.findFirst({ where: { sha256: v.file.sha256, deletedAt: null }, select: { ref: true, title: true } });
    if (dup) return { error: `This exact file is already in the library as ${dup.ref} (“${dup.title}”).` };
    fileKind = fileKindOf(check.mime) ?? "OTHER";
    fileData = { storagePath: v.file.path, fileName, mimeType: check.mime, sizeBytes: v.file.size, sha256: v.file.sha256 } as never;
    try {
      const ex = await extractText(v.file.buffer, check.mime);
      const hasText = ex.segments.some((s) => s.text.trim());
      text = {
        extractedText: hasText ? serialize(ex.segments) : null,
        textStatus: !hasText ? "NONE" : ex.warnings.some((w) => /little or no text|no text \(|have no text/.test(w)) ? "PARTIAL" : "OK",
        textWarnings: ex.warnings,
        segmentCount: ex.segments.length,
      };
    } catch (err) {
      console.error("[fp-hub/evidence] text extraction failed", err);
      text = { extractedText: null, textStatus: "FAILED", textWarnings: ["The file was stored, but its text could not be read. Use the original, or try re-reading the text later."], segmentCount: null };
    }
  }

  const doc = await withRef(
    "DOC",
    async () => (await prisma.fpSourceDocument.findFirst({ where: { ref: { startsWith: "DOC-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
    (ref) =>
      prisma.fpSourceDocument.create({
        data: {
          ref,
          ...meta,
          docType: meta.docType as never,
          fileKind: fileKind as never,
          ...(fileData as object),
          ...text,
          ...(consent ?? {}),
          uploadedById: actor.memberId,
        },
      }),
  );
  await fpAudit(actor, {
    action: "CREATE",
    entityType: "FpSourceDocument",
    entityId: doc.id,
    newValue: { ref: doc.ref, title: doc.title, countryId: doc.countryId, sha256: doc.sha256, fileName: doc.fileName, aiProcessingAllowed: doc.aiProcessingAllowed },
  });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(`${FP_BASE_PATH}/documents/${doc.id}?ok=${enc(`${doc.ref} added to the library.`)}`);
}

export async function updateDocument(_prev: FormState, f: FormData): Promise<FormState> {
  const id = str(f, "id", 60);
  const before = await prisma.fpSourceDocument.findUnique({ where: { id } });
  if (!before || before.deletedAt) return { error: "Document not found." };
  const meta = readMeta(f);
  if (typeof meta === "string") return { error: meta };
  let actor: FpActor;
  try {
    actor = await requireFp("evidence.upload", before.countryId);
    if (!canAccessCountry(actor.scope, meta.countryId)) throw new Error("You don't have access to that country workspace.");
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (!before.storagePath && !meta.sourceUrl) return { error: "A document without a file needs its web link." };
  const consent = readAiConsent(f, actor);
  if (typeof consent === "string") return { error: consent };
  if (meta.countryId !== before.countryId) {
    const n = await prisma.fpEvidenceExtract.count({ where: { documentId: id } });
    if (n > 0) return { error: `This document has ${n} evidence entr${n === 1 ? "y" : "ies"}; its country can't be changed.` };
  }
  const after = await prisma.fpSourceDocument.update({
    where: { id },
    data: { ...meta, docType: meta.docType as never, ...(consent ?? {}) },
  });
  await fpAudit(actor, {
    action: "UPDATE",
    entityType: "FpSourceDocument",
    entityId: id,
    previousValue: { ...before, extractedText: undefined },
    newValue: { ...after, extractedText: undefined },
    detail: consent && consent.aiProcessingAllowed !== before.aiProcessingAllowed ? `AI processing ${consent.aiProcessingAllowed ? "authorised" : "withdrawn"}` : undefined,
  });
  revalidatePath(`${FP_BASE_PATH}/documents/${id}`);
  redirect(`${FP_BASE_PATH}/documents/${id}?ok=${enc("Details saved.")}`);
}

export async function rereadText(f: FormData): Promise<void> {
  const id = str(f, "id", 60);
  const doc = await prisma.fpSourceDocument.findUnique({ where: { id } });
  if (!doc || doc.deletedAt) redirect(`${FP_BASE_PATH}/documents`);
  if (!doc.storagePath || !doc.mimeType) {
    // A web link: read the text again from the link.
    if (!doc.sourceUrl) redirect(`${FP_BASE_PATH}/documents/${id}`);
    const linkActor = await requireFp("evidence.upload", doc.countryId);
    const fields = await linkTextFields(doc.sourceUrl);
    // Keep the earlier text if the link can't be read now.
    const data = fields.textStatus === "FAILED" && doc.extractedText ? { textWarnings: fields.textWarnings } : fields;
    await prisma.fpSourceDocument.update({ where: { id }, data });
    await fpAudit(linkActor, { action: "UPDATE", entityType: "FpSourceDocument", entityId: id, detail: `Text read from link (${fields.textStatus})` });
    revalidatePath(`${FP_BASE_PATH}/documents/${id}`);
    const ok = fields.textStatus === "FAILED" ? `err=${enc(fields.textWarnings[0])}` : `ok=${enc("Text read from the link.")}`;
    redirect(`${FP_BASE_PATH}/documents/${id}?${ok}`);
  }
  const actor = await requireFp("evidence.upload", doc.countryId);
  const { readStored } = await import("./storage");
  const buf = await readStored(doc.storagePath, FP_MAX_BYTES);
  if (!buf) redirect(`${FP_BASE_PATH}/documents/${id}?err=${enc("The file could not be read from storage.")}`);
  let data: { extractedText: string | null; textStatus: string; textWarnings: string[]; segmentCount: number | null };
  try {
    const ex = await extractText(buf, doc.mimeType);
    const hasText = ex.segments.some((s) => s.text.trim());
    data = {
      extractedText: hasText ? serialize(ex.segments) : null,
      textStatus: !hasText ? "NONE" : ex.warnings.some((w) => /little or no text|have no text/.test(w)) ? "PARTIAL" : "OK",
      textWarnings: ex.warnings,
      segmentCount: ex.segments.length,
    };
  } catch (err) {
    console.error("[fp-hub/evidence] re-read failed", err);
    data = { extractedText: doc.extractedText, textStatus: "FAILED", textWarnings: ["The text could not be read from this file."], segmentCount: doc.segmentCount };
  }
  await prisma.fpSourceDocument.update({ where: { id }, data });
  await fpAudit(actor, { action: "UPDATE", entityType: "FpSourceDocument", entityId: id, detail: `Text re-read (${data.textStatus})` });
  redirect(`${FP_BASE_PATH}/documents/${id}?ok=${enc("Text re-read from the stored file.")}`);
}

/** Removes a document from the library. Refused once anything cites it, so evidence stays traceable. */
export async function removeDocument(f: FormData): Promise<void> {
  const id = str(f, "id", 60);
  const doc = await prisma.fpSourceDocument.findUnique({
    where: { id },
    include: { _count: { select: { extracts: true, financing: true, requirements: true, observations: true, commodityRecords: true } } },
  });
  if (!doc) redirect(`${FP_BASE_PATH}/documents`);
  const actor = await requireFp("country.manage", doc.countryId);
  const used = Object.values(doc._count).reduce((a, b) => a + b, 0);
  if (used > 0) redirect(`${FP_BASE_PATH}/documents/${id}?err=${enc("This document is cited by evidence or data records and can't be removed.")}`);
  await prisma.fpSourceDocument.update({ where: { id }, data: { deletedAt: new Date() } });
  await fpAudit(actor, { action: "DELETE", entityType: "FpSourceDocument", entityId: id, detail: `${doc.ref} removed from library (file kept in storage)` });
  redirect(`${FP_BASE_PATH}/documents?ok=${enc(`${doc.ref} removed from the library.`)}`);
}

// ── Evidence entries (manual) ────────────────────────────────────────────────

export async function createExtract(_prev: FormState, f: FormData): Promise<FormState> {
  const documentId = str(f, "documentId", 60);
  const doc = await prisma.fpSourceDocument.findUnique({ where: { id: documentId } });
  if (!doc || doc.deletedAt) return { error: "Document not found." };
  let actor: FpActor;
  try {
    actor = await requireFp("data.edit", doc.countryId);
  } catch (e) {
    return { error: (e as Error).message };
  }

  const locatorType = str(f, "locatorType", 20);
  const locator = str(f, "locator", 300);
  const kind = str(f, "kind", 40);
  const statementType = str(f, "statementType", 40) || "REPORTED_FACT";
  const summary = str(f, "summary", 4000);
  if (!(locatorType in LOCATOR_LABELS)) return { error: "Choose where in the document this is (page, table, sheet…)." };
  if (!locator) return { error: "Give the exact location, e.g. “p. 34, Table 4.2” or “Sheet 'Recurrent', row 118”." };
  if (!(kind in EXTRACT_KIND_LABELS)) return { error: "Choose what kind of information this is." };
  if (!(statementType in STATEMENT_LABELS)) return { error: "Choose the statement type." };
  if (!summary) return { error: "Summarise the information." };

  const read = readValue(f, kind, summary);
  if ("error" in read) return { error: read.error };
  const value = read.value;

  const confidence = str(f, "confidence", 10);
  const ex = await withRef(
    "EV",
    async () => (await prisma.fpEvidenceExtract.findFirst({ where: { ref: { startsWith: "EV-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
    (ref) =>
      prisma.fpEvidenceExtract.create({
        data: {
          ref,
          countryId: doc.countryId,
          documentId,
          locatorType: locatorType as never,
          locator,
          quote: opt(f, "quote", 8000),
          kind: kind as never,
          statementType: statementType as never,
          thematicCategory: (THEMES as readonly string[]).includes(str(f, "thematicCategory", 100)) ? str(f, "thematicCategory", 100) : null,
          summary,
          originalValue: value,
          origin: "MANUAL",
          confidence: ["HIGH", "MEDIUM", "LOW"].includes(confidence) ? (confidence as never) : null,
          notes: opt(f, "notes", 4000),
          createdById: actor.memberId,
        },
      }),
  );
  await prisma.fpValidationEvent.create({
    data: { entityType: "FpEvidenceExtract", entityId: ex.id, action: "CREATE", toStatus: "PENDING_REVIEW", after: value, actorId: actor.memberId },
  });
  await fpAudit(actor, { action: "CREATE", entityType: "FpEvidenceExtract", entityId: ex.id, newValue: { ref: ex.ref, documentId, locator, kind, value } });
  revalidatePath(FP_BASE_PATH, "layout");
  redirect(`${FP_BASE_PATH}/documents/${documentId}?ok=${enc(`${ex.ref} recorded. It awaits review by another team member.`)}#evidence`);
}
