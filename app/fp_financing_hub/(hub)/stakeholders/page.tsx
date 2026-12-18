import Link from "next/link";
import ActionForm from "@/components/fp-hub/ActionForm";
import StakeholderFields from "@/components/fp-hub/StakeholderFields";
import StakeholderMatrix from "@/components/fp-hub/StakeholderMatrix";
import { Flash, PageHeader, Panel, Pill, Table, btnSecondary, inputCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";
import { saveStakeholder } from "@/lib/fp-hub/stakeholder-actions";
import { BASIS_LABELS, canSeeConfidential, CATEGORY_LABELS, POSITION_LABELS, quadrant, QUADRANT_LABELS } from "@/lib/fp-hub/stakeholders";

export const metadata = { title: "Stakeholders" };

export default async function StakeholdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const countries = await visibleCountries(actor.scope);
  const country = countries.find((c) => c.id === sp.country) ?? countries.find((c) => c.isPilot) ?? countries[0];
  if (!country) return <PageHeader title="Stakeholders" description="No country workspaces available." />;
  const seeConf = canSeeConfidential(actor.role);
  const rows = await prisma.fpStakeholder.findMany({
    where: { countryId: country.id, ...(seeConf ? {} : { confidential: false }) },
    orderBy: [{ influence: { sort: "desc", nulls: "last" } }, { name: "asc" }],
  });
  const numbered = rows.map((r, i) => ({ ...r, n: i + 1 }));
  const plotted = numbered.filter((r) => r.influence != null && r.interest != null);
  const unplotted = numbered.filter((r) => r.influence == null || r.interest == null);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Stakeholders: ${countryLabel(country)}`}
        description="Who shapes FP financing decisions, their influence and interest (1–5), and their position. Positions are either documented with linked evidence or labelled as analytical hypotheses."
      />
      <Flash ok={sp.ok} err={sp.err} />
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label>
          <span className="block text-xs font-semibold text-brand-navy mb-1">Country</span>
          <select name="country" defaultValue={country.id} className={inputCls}>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {countryLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <button className={btnSecondary}>Show</button>
      </form>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <Panel title="Influence–interest matrix">
          {plotted.length ? <StakeholderMatrix items={plotted.map((r) => ({ n: r.n, name: r.name, influence: r.influence!, interest: r.interest!, position: r.position, documented: r.positionBasis === "DOCUMENTED" }))} /> : <p className="text-sm text-brand-muted">No stakeholder has both ratings yet.</p>}
          {unplotted.length > 0 && <p className="text-xs text-brand-muted mt-3">Not on the matrix (influence or interest not yet assessed): {unplotted.map((r) => `${r.n}. ${r.name}`).join("; ")}.</p>}
        </Panel>
        <Table head={["#", "Stakeholder", "Category", "Influence", "Interest", "Quadrant", "Position"]} empty={rows.length === 0 ? <p className="px-4 py-6 text-sm text-brand-muted">No stakeholders recorded yet.</p> : undefined}>
          {numbered.map((r) => {
            const q = quadrant(r.influence, r.interest);
            return (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-2 tabular-nums">{r.n}</td>
                <td className="px-4 py-2">
                  <Link href={`${FP_BASE_PATH}/stakeholders/${r.id}`} className="font-semibold text-brand-navy hover:underline">
                    {r.name}
                  </Link>
                  {r.institution && <span className="block text-xs text-brand-muted">{r.institution}</span>}
                  {r.confidential && <Pill tone="red">Confidential</Pill>}
                </td>
                <td className="px-4 py-2 text-xs">{CATEGORY_LABELS[r.category]}</td>
                <td className="px-4 py-2 tabular-nums">{r.influence ?? "—"}</td>
                <td className="px-4 py-2 tabular-nums">{r.interest ?? "—"}</td>
                <td className="px-4 py-2 text-xs">{q ? QUADRANT_LABELS[q] : "—"}</td>
                <td className="px-4 py-2 text-xs">
                  {POSITION_LABELS[r.position ?? "UNKNOWN"]}
                  <span className={`block ${r.positionBasis === "DOCUMENTED" ? "text-green-800" : "text-amber-800"}`}>{BASIS_LABELS[r.positionBasis]}</span>
                </td>
              </tr>
            );
          })}
        </Table>
      </div>

      {can(actor.role, "data.edit") && (
        <Panel title="Add a stakeholder">
          <ActionForm action={saveStakeholder} submit="Add stakeholder">
            <StakeholderFields v={{ positionBasis: "UNKNOWN" }} countryId={country.id} />
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
