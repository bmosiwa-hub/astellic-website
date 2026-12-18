import Link from "next/link";
import { notFound } from "next/navigation";
import { Flash, Notice, PageHeader, Panel, Pill, ProgressRow, SectionStatus, fmtDate } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH, FRAMEWORK, WORKSPACE_SECTIONS } from "@/lib/fp-hub/constants";
import { countryLabel, countrySummaries } from "@/lib/fp-hub/queries";

export default async function CountryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const actor = await requireFpPage("workspace.view", id);
  const country = await prisma.fpCountry.findUnique({
    where: { id },
    include: { sections: true, financialYears: { orderBy: { startDate: "asc" } } },
  });
  if (!country) notFound();
  const summary = (await countrySummaries({ ...actor.scope, allCountries: false, countryIds: [id] }))[0];
  const frameworkTitle = (k: string | null) => FRAMEWORK.find((f) => f.key === k)?.title ?? "Cross-cutting";

  return (
    <div className="space-y-6">
      <PageHeader
        title={country.confirmed ? countryLabel(country) : `${country.slotLabel}: country not yet confirmed`}
        description={
          <>
            {country.slotLabel}
            {country.isPilot ? " · Pilot country" : ""}
            {country.localCurrency ? ` · Reporting currency ${country.localCurrency}` : " · Currency not set"}
          </>
        }
        back={{ href: FP_BASE_PATH, label: "Dashboard" }}
      />
      <Flash ok={sp.ok} err={sp.err} />
      {!country.confirmed && (
        <Notice tone="warn">This workspace is a placeholder until the client confirms the country. An administrator can name it under Country workspaces.</Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Progress" className="lg:col-span-1">
          <div className="space-y-3">{summary?.measures.map((m) => <ProgressRow key={m.key} label={m.label} pct={m.pct} detail={m.detail} />)}</div>
        </Panel>

        <Panel title="Workspace sections" className="lg:col-span-2">
          <ol className="divide-y divide-gray-100 -my-2">
            {WORKSPACE_SECTIONS.map((s, i) => {
              const row = country.sections.find((x) => x.sectionKey === s.key);
              return (
                <li key={s.key}>
                  <Link href={`${FP_BASE_PATH}/countries/${id}/${s.key}`} className="flex items-center justify-between gap-4 py-2.5 group">
                    <span className="min-w-0">
                      <span className="text-sm font-semibold text-brand-navy group-hover:underline">
                        {i + 1}. {s.title}
                      </span>
                      <span className="block text-[11px] text-brand-muted">
                        {frameworkTitle(s.framework)}
                        {row?.updatedAt && row.status !== "NOT_STARTED" ? ` · updated ${fmtDate(row.updatedAt)}` : ""}
                      </span>
                    </span>
                    <SectionStatus status={row?.status ?? "NOT_STARTED"} />
                  </Link>
                </li>
              );
            })}
          </ol>
        </Panel>
      </div>

      <Panel title="Financial years">
        {country.financialYears.length === 0 ? (
          <p className="text-sm text-brand-muted">
            No financial years defined. They are entered with their exact start and end dates, taken from the budget documents, so that figures from different
            years are never combined by mistake.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {country.financialYears.map((fy) => (
              <Pill key={fy.id} tone="blue">
                {fy.label}: {fmtDate(fy.startDate)} – {fmtDate(fy.endDate)}
              </Pill>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
