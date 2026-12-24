import Link from "next/link";
import ClaudePanel from "@/components/fp-hub/ClaudePanel";
import { PageHeader, Pill, fmtDate } from "@/components/fp-hub/ui";
import { assistantConfigured } from "@/lib/fp-hub/assistant-key";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, FP_PUBLIC_PATH } from "@/lib/fp-hub/constants";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { can } from "@/lib/fp-hub/permissions";
import { SNAPSHOT_LEVELS } from "@/lib/fp-hub/snapshot";
import { visibleTo } from "@/lib/fp-hub/snapshot-access";

export const metadata = { title: "Insights" };
export const dynamic = "force-dynamic";

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const actor = await requireFpPage("workspace.view");
  const show = (await searchParams).show;
  const status = show === "published" ? "PUBLISHED" : show === "rejected" ? "REJECTED" : "DRAFT";
  const sees = await visibleTo(actor);
  const all = (
    await prisma.fpSnapshot.findMany({
      where: { status: { not: "SUPERSEDED" } },
      select: { id: true, ref: true, level: true, area: true, countries: true, title: true, status: true, warnings: true, docRefs: true, evidenceAt: true, edited: true },
      orderBy: { updatedAt: "desc" },
    })
  ).filter(sees);
  const order = Object.keys(SNAPSHOT_LEVELS);
  const rows = all.filter((s) => s.status === status).sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || a.area.localeCompare(b.area));
  const count = (s: string) => all.filter((x) => x.status === s).length;
  const tab = (key: string, label: string, on: boolean) => (
    <Link key={key} href={`${FP_BASE_PATH}/insights${key ? `?show=${key}` : ""}`} aria-current={on ? "true" : undefined} className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-brand-navy bg-brand-navy text-white" : "border-gray-300 text-brand-navy hover:border-brand-navy"}`}>
      {label}
    </Link>
  );

  const admin = can(actor.role, "evidence.vet");
  const connected = assistantConfigured();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Insights"
        description={
          <>
            Each insight is a financing snapshot: all the vetted evidence for a country, several countries, a region, a continent or the world, brought together for policymakers. The ones you publish appear on the{" "}
            <Link href={FP_PUBLIC_PATH} className="text-brand-teal hover:underline">
              public hub
            </Link>
            .
          </>
        }
      />
      <div className="flex flex-wrap gap-2">
        {tab("", `Drafts (${count("DRAFT")})`, status === "DRAFT")}
        {tab("published", `Published (${count("PUBLISHED")})`, status === "PUBLISHED")}
        {tab("rejected", `Rejected (${count("REJECTED")})`, status === "REJECTED")}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-brand-muted">
          {status !== "DRAFT" ? (
            "None."
          ) : admin && connected ? (
            "No drafts waiting."
          ) : admin ? (
            <>
              No drafts waiting. To prepare one, download its evidence under{" "}
              <Link href={`${FP_BASE_PATH}/load`} className="text-brand-teal hover:underline">
                Load files
              </Link>
              .
            </>
          ) : (
            "No drafts waiting."
          )}
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((s) => (
            <li key={s.id}>
              <Link href={`${FP_BASE_PATH}/insights/${s.id}`} className="block rounded-lg border border-gray-200 bg-white p-5 hover:border-brand-navy">
                <div className="flex flex-wrap items-center gap-2 text-xs text-brand-muted">
                  <span className="font-mono">{s.ref}</span> · {SNAPSHOT_LEVELS[s.level]} · {s.area}
                  {s.warnings.length > 0 && s.status !== "REJECTED" && (
                    <Pill tone="amber">
                      {s.warnings.length} warning{s.warnings.length === 1 ? "" : "s"}
                    </Pill>
                  )}
                </div>
                <p className="mt-1 text-base font-semibold leading-snug text-brand-navy">{s.title}</p>
                <p className="mt-1 text-xs text-brand-muted">
                  {s.docRefs.length} source{s.docRefs.length === 1 ? "" : "s"} · evidence as of {fmtDate(s.evidenceAt)}
                  {s.edited && " · edited"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {admin && connected && <ClaudePanel actor={actor} />}
    </div>
  );
}
