import { Flash, PageHeader, Panel, Table, btnPrimary, btnSecondary, inputCls } from "@/components/fp-hub/ui";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { SOURCE_TYPES } from "@/lib/fp-hub/financing";
import { deleteReference, saveAgent, saveSource } from "@/lib/fp-hub/reference-actions";

export const metadata = { title: "Funding sources & agents" };

function TypeSelect({ value }: { value?: string }) {
  return (
    <select name="sourceType" defaultValue={value ?? ""} required className={inputCls}>
      <option value="" disabled>
        Type…
      </option>
      {Object.entries(SOURCE_TYPES).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
}

export default async function ReferencePage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireFpPage("reference.manage");
  const sp = await searchParams;
  const [sources, agents] = await Promise.all([
    prisma.fpFinancingSource.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { records: true } } } }),
    prisma.fpFinancingAgent.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { records: true } } } }),
  ]);

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title="Funding sources & agents"
        description="Add a named funder or channel when a source document needs it. The source type decides how analytics treat the money: only government sources count as domestic public financing, and only external types count as donor financing."
      />
      <Flash ok={sp.ok} err={sp.err} />

      <Panel title="Funding sources">
        <Table head={["Name", "Type", "Records", ""]}>
          {sources.map((s) => (
            <tr key={s.id}>
              <td className="px-4 py-2" colSpan={2}>
                <form action={saveSource} className="grid gap-2 sm:grid-cols-[1fr_16rem_auto] items-center">
                  <input type="hidden" name="id" value={s.id} />
                  <input name="name" defaultValue={s.name} required maxLength={200} className={inputCls} aria-label="Name" />
                  <TypeSelect value={s.sourceType} />
                  <button className={btnSecondary}>Save</button>
                </form>
              </td>
              <td className="px-4 py-2 tabular-nums">{s._count.records}</td>
              <td className="px-4 py-2">
                {s._count.records === 0 && (
                  <form action={deleteReference}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="type" value="source" />
                    <button className="text-xs text-red-700 hover:underline">Delete</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </Table>
        <form action={saveSource} className="mt-4 grid gap-2 sm:grid-cols-[1fr_16rem_auto] items-end">
          <label>
            <span className="block text-xs font-semibold text-brand-navy mb-1">New source</span>
            <input name="name" required maxLength={200} placeholder="e.g. a named bilateral donor, as the source names it" className={inputCls} />
          </label>
          <TypeSelect />
          <button className={btnPrimary}>Add source</button>
        </form>
      </Panel>

      <Panel title="Financing agents and channels">
        <Table head={["Name", "Type", "Records", ""]} empty={agents.length === 0 ? <p className="px-4 py-4 text-sm text-brand-muted">No agents yet.</p> : undefined}>
          {agents.map((a) => (
            <tr key={a.id}>
              <td className="px-4 py-2" colSpan={2}>
                <form action={saveAgent} className="grid gap-2 sm:grid-cols-[1fr_16rem_auto] items-center">
                  <input type="hidden" name="id" value={a.id} />
                  <input name="name" defaultValue={a.name} required maxLength={200} className={inputCls} aria-label="Name" />
                  <input name="agentType" defaultValue={a.agentType} required maxLength={60} className={inputCls} aria-label="Type" />
                  <button className={btnSecondary}>Save</button>
                </form>
              </td>
              <td className="px-4 py-2 tabular-nums">{a._count.records}</td>
              <td className="px-4 py-2">
                {a._count.records === 0 && (
                  <form action={deleteReference}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="type" value="agent" />
                    <button className="text-xs text-red-700 hover:underline">Delete</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </Table>
        <form action={saveAgent} className="mt-4 grid gap-2 sm:grid-cols-[1fr_16rem_auto] items-end">
          <label>
            <span className="block text-xs font-semibold text-brand-navy mb-1">New agent</span>
            <input name="name" required maxLength={200} placeholder="e.g. Ministry of Health, central medical stores" className={inputCls} />
          </label>
          <label>
            <span className="block text-xs font-semibold text-brand-navy mb-1">Type</span>
            <input name="agentType" required maxLength={60} placeholder="e.g. MINISTRY_OF_HEALTH" className={inputCls} />
          </label>
          <button className={btnPrimary}>Add agent</button>
        </form>
      </Panel>
    </div>
  );
}
