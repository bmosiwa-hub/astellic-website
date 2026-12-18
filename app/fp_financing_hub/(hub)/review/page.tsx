import type { Prisma } from "@prisma/client";
import EvidenceCard from "@/components/fp-hub/EvidenceCard";
import ReviewPanel from "@/components/fp-hub/ReviewPanel";
import { Flash, Notice, PageHeader, btnSecondary, inputCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { EXTRACT_KIND_LABELS, FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const metadata = { title: "Review queue" };

const PAGE = 25;

export default async function ReviewQueuePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const country = sp.country ?? "";
  const origin = sp.origin ?? "";
  const kind = sp.kind ?? "";
  const which = sp.which === "flagged" ? "REQUIRES_VALIDATION" : sp.which === "all" ? "" : "PENDING_REVIEW";
  const doc = sp.doc ?? "";

  const where: Prisma.FpEvidenceExtractWhereInput = {
    status: which ? (which as never) : { in: ["PENDING_REVIEW", "REQUIRES_VALIDATION"] },
    AND: [
      actor.scope.allCountries ? {} : { OR: [{ countryId: null }, { countryId: { in: actor.scope.countryIds } }] },
      country === "global" ? { countryId: null } : country ? { countryId: country } : {},
      origin === "AI_EXTRACTED" || origin === "MANUAL" ? { origin } : {},
      kind ? { kind: kind as never } : {},
      doc ? { documentId: doc } : {},
    ],
  };
  const [rows, total, counts, countries] = await Promise.all([
    prisma.fpEvidenceExtract.findMany({
      where,
      orderBy: [{ documentId: "asc" }, { ref: "asc" }],
      take: PAGE,
      include: { document: { select: { id: true, ref: true, title: true } }, country: { select: { name: true, slotLabel: true } } },
    }),
    prisma.fpEvidenceExtract.count({ where }),
    prisma.fpEvidenceExtract.groupBy({
      by: ["status"],
      where: { status: { in: ["PENDING_REVIEW", "REQUIRES_VALIDATION"] }, ...(actor.scope.allCountries ? {} : { OR: [{ countryId: null }, { countryId: { in: actor.scope.countryIds } }] }) },
      _count: true,
    }),
    visibleCountries(actor.scope),
  ]);
  const n = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const reviewer = can(actor.role, "data.review");
  const self = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "ok" && k !== "err") as [string, string][]).toString();
  const back = `${FP_BASE_PATH}/review${self ? `?${self}` : ""}`;

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title="Review queue"
        description="Check each entry against the source at the location given, then approve it, correct it, reject it or flag it. Nothing is used in analysis or reports until it is approved. You can't validate entries you typed in yourself."
      />
      <Flash ok={sp.ok} err={sp.err} />
      {!reviewer && <Notice tone="info">Your role can see the queue but not make decisions. Reviewers and administrators validate entries.</Notice>}

      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end bg-white border border-gray-200 rounded-lg p-4">
        <label>
          <span className="block text-xs font-semibold text-brand-navy mb-1">Show</span>
          <select name="which" defaultValue={sp.which ?? ""} className={inputCls}>
            <option value="">Awaiting review ({n("PENDING_REVIEW")})</option>
            <option value="flagged">Needs validation ({n("REQUIRES_VALIDATION")})</option>
            <option value="all">Both</option>
          </select>
        </label>
        <label>
          <span className="block text-xs font-semibold text-brand-navy mb-1">Country</span>
          <select name="country" defaultValue={country} className={inputCls}>
            <option value="">All</option>
            <option value="global">Cross-country / global</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {countryLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-xs font-semibold text-brand-navy mb-1">Origin</span>
          <select name="origin" defaultValue={origin} className={inputCls}>
            <option value="">All</option>
            <option value="AI_EXTRACTED">AI-suggested</option>
            <option value="MANUAL">Entered manually</option>
          </select>
        </label>
        <label>
          <span className="block text-xs font-semibold text-brand-navy mb-1">Kind</span>
          <select name="kind" defaultValue={kind} className={inputCls}>
            <option value="">All</option>
            {Object.entries(EXTRACT_KIND_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <div>
          {doc && <input type="hidden" name="doc" value={doc} />}
          <button className={btnSecondary}>Filter</button>
        </div>
      </form>

      {rows.length === 0 ? (
        <p className="text-sm text-brand-muted bg-white border border-gray-200 rounded-lg px-4 py-8 text-center">Nothing to review with these filters.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-brand-muted">
            Showing {rows.length} of {total}, grouped by document.
          </p>
          {rows.map((e) => (
            <EvidenceCard key={e.id} e={e}>
              {reviewer && (
                <ReviewPanel
                  id={e.id}
                  kind={e.kind}
                  status={e.status}
                  seenAt={e.updatedAt.toISOString()}
                  value={((e.currentValue ?? e.originalValue) as Record<string, string | null>) ?? {}}
                  ownEntry={e.origin !== "AI_EXTRACTED" && e.createdById === actor.memberId}
                  back={back}
                />
              )}
            </EvidenceCard>
          ))}
        </div>
      )}
    </div>
  );
}
