"use server";

/** Country workspace: section narrative and status. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { fpAudit, requireFp } from "./auth";
import { FP_BASE_PATH, WORKSPACE_SECTIONS } from "./constants";
import { can } from "./permissions";

const enc = encodeURIComponent;
const STATUSES = ["NOT_STARTED", "IN_PROGRESS", "DRAFT_COMPLETE", "REVIEWED"] as const;
type Status = (typeof STATUSES)[number];

export async function saveSection(formData: FormData): Promise<void> {
  const countryId = String(formData.get("countryId") ?? "");
  const sectionKey = String(formData.get("sectionKey") ?? "");
  const actor = await requireFp("data.edit", countryId);
  const path = `${FP_BASE_PATH}/countries/${countryId}/${sectionKey}`;
  if (!WORKSPACE_SECTIONS.some((s) => s.key === sectionKey)) redirect(`${FP_BASE_PATH}/countries/${countryId}`);

  let status = String(formData.get("status") ?? "") as Status;
  const narrative = String(formData.get("narrative") ?? "").slice(0, 100_000).trim() || null;
  if (!STATUSES.includes(status)) redirect(`${path}?err=${enc("Choose a status.")}`);
  // A section with text in it has been started.
  if (status === "NOT_STARTED" && narrative) status = "IN_PROGRESS";

  const before = await prisma.fpWorkspaceSection.findUnique({ where: { countryId_sectionKey: { countryId, sectionKey } } });
  // Only reviewers and administrators can mark a section reviewed, or change a reviewed one.
  const touchesReview = status === "REVIEWED" || before?.status === "REVIEWED";
  if (touchesReview && status !== before?.status && !can(actor.role, "data.review"))
    redirect(`${path}?err=${enc("Only a reviewer can mark a section as reviewed or reopen a reviewed section.")}`);
  if (before?.status === "REVIEWED" && status === "REVIEWED" && narrative !== before.narrative && !can(actor.role, "data.review"))
    redirect(`${path}?err=${enc("This section has been reviewed. Ask a reviewer to reopen it before editing.")}`);

  const after = await prisma.fpWorkspaceSection.upsert({
    where: { countryId_sectionKey: { countryId, sectionKey } },
    update: { status, narrative, updatedById: actor.memberId },
    create: { countryId, sectionKey, status, narrative, updatedById: actor.memberId },
  });
  if (before?.status === "NOT_STARTED" || !before) {
    await prisma.fpCountry.updateMany({ where: { id: countryId, status: "NOT_STARTED" }, data: { status: "IN_PROGRESS" } });
  }
  await fpAudit(actor, {
    action: "UPDATE",
    entityType: "FpWorkspaceSection",
    entityId: after.id,
    previousValue: before ? { status: before.status, narrative: before.narrative } : null,
    newValue: { status, narrative },
    changedFields: [...(before?.status !== status ? ["status"] : []), ...(before?.narrative !== narrative ? ["narrative"] : [])],
  });
  revalidatePath(`${FP_BASE_PATH}`, "layout");
  redirect(`${path}?ok=${enc("Section saved.")}`);
}
