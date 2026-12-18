import Link from "next/link";
import { Flash, PageHeader, Pill, Table, btnPrimary, btnSecondary, inputCls } from "@/components/fp-hub/ui";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { DOC_TYPE_LABELS, FP_BASE_PATH, THEMES } from "@/lib/fp-hub/constants";
import { docFilters, listDocuments, pubDate } from "@/lib/fp-hub/evidence-queries";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const metadata = { title: "Evidence library" };

const TEXT_TONE = { OK: "green", PARTIAL: "amber", NONE: "gray", FAILED: "red" } as const;
const TEXT_LABEL = { OK: "Text read", PARTIAL: "Partly read", NONE: "No text", FAILED: "Read failed" } as const;

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireFpPage("workspace.view");
  const sp = await searchParams;
  const f = docFilters(sp);
  const [docs, countries] = await Promise.all([listDocuments(actor.scope, f), visibleCountries(actor.scope)]);
  const filtered = Object.values(f).some(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evidence library"
        description="Source documents for every country. Files are stored privately; each is fingerprinted so the same file can't be added twice. Search covers titles, publishers and the documents' text."
        actions={
          can(actor.role, "evidence.upload") ? (
            <Link href={`${FP_BASE_PATH}/documents/new`} className={btnPrimary}>
              Add document
            </Link>
          ) : undefined
        }
      />
      <Flash ok={typeof sp.ok === "string" ? sp.ok : undefined} err={typeof sp.err === "string" ? sp.err : undefined} />

      <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end bg-white border border-gray-200 rounded-lg p-4">
        <label className="lg:col-span-2">
          <span className="block text-xs font-semibold text-brand-navy mb-1">Search</span>
          <input name="q" defaultValue={f.q} placeholder="Title, publisher, DOC ref or text" className={inputCls} />
        </label>
        <label>
          <span className="block text-xs font-semibold text-brand-navy mb-1">Country</span>
          <select name="country" defaultValue={f.country} className={inputCls}>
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
          <span className="block text-xs font-semibold text-brand-navy mb-1">Type</span>
          <select name="type" defaultValue={f.type} className={inputCls}>
            <option value="">All</option>
            {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-xs font-semibold text-brand-navy mb-1">Theme</span>
          <select name="theme" defaultValue={f.theme} className={inputCls}>
            <option value="">All</option>
            {THEMES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <label className="flex-1">
            <span className="block text-xs font-semibold text-brand-navy mb-1">Year</span>
            <input name="year" defaultValue={f.year} inputMode="numeric" maxLength={4} className={inputCls} />
          </label>
          <button className={`${btnSecondary} self-end`}>Filter</button>
        </div>
      </form>

      <Table
        head={["Ref", "Document", "Country", "Type", "Published", "Period", "Text", "Evidence"]}
        empty={
          docs.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-brand-muted">{filtered ? "No documents match these filters." : "No documents yet."}</p>
          ) : undefined
        }
      >
        {docs.map((d) => (
          <tr key={d.id} className="align-top">
            <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{d.ref}</td>
            <td className="px-4 py-3 min-w-64">
              <Link href={`${FP_BASE_PATH}/documents/${d.id}`} className="font-semibold text-brand-navy hover:underline">
                {d.title}
              </Link>
              <p className="text-xs text-brand-muted">
                {d.publisher ?? "Publisher not recorded"} · {d.fileKind === "WEB_LINK" ? "Web link" : d.fileKind}
                {d.aiProcessingAllowed ? " · AI authorised" : ""}
              </p>
            </td>
            <td className="px-4 py-3 text-xs whitespace-nowrap">{d.country ? countryLabel(d.country) : "Global"}</td>
            <td className="px-4 py-3 text-xs">{DOC_TYPE_LABELS[d.docType]}</td>
            <td className="px-4 py-3 text-xs whitespace-nowrap">{pubDate(d) || "—"}</td>
            <td className="px-4 py-3 text-xs">{d.reportingPeriod ?? "—"}</td>
            <td className="px-4 py-3">
              {d.fileKind === "WEB_LINK" ? (
                <span className="text-xs text-brand-muted">—</span>
              ) : (
                <Pill tone={TEXT_TONE[(d.textStatus ?? "NONE") as keyof typeof TEXT_TONE]}>{TEXT_LABEL[(d.textStatus ?? "NONE") as keyof typeof TEXT_LABEL]}</Pill>
              )}
            </td>
            <td className="px-4 py-3 text-xs tabular-nums">{d._count.extracts}</td>
          </tr>
        ))}
      </Table>
      {docs.length === 300 && <p className="text-xs text-brand-muted">Showing the 300 most recent. Narrow the filters to see others.</p>}
    </div>
  );
}
