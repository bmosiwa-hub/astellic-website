/**
 * Builds the draft record for a bulk-uploaded file from the auto-filled
 * metadata (pure; used by bulk-actions.ts and the tests). Required fields the
 * file didn't give fall back to a default that the notes flag for checking.
 */
import type { Autofill, AutofillRefs } from "../autofill";
import { documentInputSchema } from "../validation";

export const PLACEHOLDER_PUBLISHER = "Publisher to be confirmed";

export function buildDraftInput(opts: {
  auto: Autofill;
  refs: Pick<AutofillRefs, "countries" | "types">;
  fallbackCountryId?: string;
  fileAuthor?: string;
  duplicateOf?: { id: string; title: string };
  today?: string;
}) {
  const { auto, refs } = opts;
  const missing: string[] = [];

  const countryId = auto.countryId ?? refs.countries.find((c) => c.id === opts.fallbackCountryId)?.id ?? refs.countries[0]?.id ?? "";
  if (!auto.countryId) missing.push("country");
  const otherType = refs.types.find((t) => t.name === "Other")?.id ?? refs.types[0]?.id ?? "";
  const documentTypeId = auto.documentTypeId ?? otherType;
  if (!auto.documentTypeId || auto.documentTypeId === otherType) missing.push("document type");
  if (!auto.publisherId && !auto.newPublisherName) missing.push("publisher");
  if (!auto.publicationYear) missing.push("publication year");
  if (!auto.themeIds.length) missing.push("themes");
  if (!auto.description) missing.push("description");

  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const notes = [
    `Uploaded in bulk on ${today}. Fields filled automatically from the file: ${auto.filled.join(", ") || "none"}.`,
    missing.length ? `Not found in the file, so please complete or check: ${missing.join(", ")}.` : null,
    !auto.textFound ? "No readable text was found (it may be a scanned document), so most fields come from the file name." : null,
    opts.fileAuthor && !auto.authors.length ? `File properties list the author as "${opts.fileAuthor.slice(0, 200)}".` : null,
    auto.authors.length ? "Authors come from the file's properties; confirm they are the document's authors." : null,
    opts.duplicateOf ? `Possible duplicate of "${opts.duplicateOf.title}" (${opts.duplicateOf.id}).` : null,
    "Rights were not assessed: access is Restricted and permission Unknown until checked.",
  ]
    .filter(Boolean)
    .join("\n");

  const parsed = documentInputSchema.safeParse({
    title: auto.title,
    countryId,
    documentTypeId,
    publisherId: auto.publisherId ?? "",
    newPublisherName: auto.publisherId ? "" : (auto.newPublisherName ?? PLACEHOLDER_PUBLISHER),
    publicationYear: auto.publicationYear ? String(auto.publicationYear) : "",
    publicationDate: "",
    startYear: auto.startYear ? String(auto.startYear) : "",
    endYear: auto.endYear ? String(auto.endYear) : "",
    authors: auto.authors.join("; "),
    description: auto.description ?? "",
    abstract: "",
    language: auto.language,
    version: "",
    edition: "",
    themeIds: auto.themeIds,
    primaryThemeId: auto.themeIds[0] ?? "",
    keywords: auto.keywords.join(", "),
    sourceUrl: "",
    citationText: "",
    notes,
    accessType: "RESTRICTED",
    permissionStatus: "UNKNOWN",
    rightsHolder: "",
    rightsStatement: "",
    verificationStatus: "UNVERIFIED",
    verificationNotes: "",
    isFeatured: false,
    hasFile: true,
  });
  return { parsed, missing };
}
