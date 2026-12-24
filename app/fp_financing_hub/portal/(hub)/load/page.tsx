import LoadFile from "@/components/fp-hub/LoadFile";
import SnapshotEvidence from "@/components/fp-hub/SnapshotEvidence";
import { Notice, PageHeader, Panel, btnSecondary, fmtDate } from "@/components/fp-hub/ui";
import { assistantConfigured } from "@/lib/fp-hub/assistant-key";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { scopeStates } from "@/lib/fp-hub/insight-engine";
import { canAccessCountry } from "@/lib/fp-hub/permissions";

export const metadata = { title: "Load files" };
export const dynamic = "force-dynamic";

export default async function LoadPage() {
  const actor = await requireFpPage("evidence.vet");
  const scopes = (await scopeStates()).filter((s) => canAccessCountry(actor.scope, s.countryId));
  return (
    <div className="space-y-6">
      <PageHeader
        title="Load files"
        description="Searching and analysis can also be done in the Claude app and loaded here. Loaded sources still need vetting, and loaded summaries and insights arrive as drafts, so nothing becomes public until you decide."
      />
      {assistantConfigured() && <Notice tone="info">The scheduled task in the Claude app now does this for you. Use this page only when you want to do it by hand.</Notice>}
      <Panel title="Load a file">
        <LoadFile base={FP_BASE_PATH} />
      </Panel>
      <Panel title="Download evidence for an insight">
        <p className="mb-4 text-sm text-brand-muted">Choose the place, give the file to Claude and ask for the snapshot file, then load it above. Confidential documents are never included.</p>
        <SnapshotEvidence countries={scopes.filter((s) => s.countryId).map((s) => ({ name: s.name, vetted: s.vetted }))} />
      </Panel>
      <Panel title="Download evidence for summaries">
        <p className="mb-2 text-sm text-brand-muted">For single findings by country. Give the file to Claude and ask for the summaries file.</p>
        <ul className="divide-y divide-gray-100">
          {scopes.map((s) => (
            <li key={s.countryId ?? "global"} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-sm font-semibold text-brand-navy">{s.name}</p>
                <p className="text-xs text-brand-muted">
                  {s.vetted} vetted document{s.vetted === 1 ? "" : "s"}
                  {s.waiting > 0 ? ` · ${s.waiting} not analysed yet` : ""}
                  {s.lastFinished ? ` · last analysed ${fmtDate(s.lastFinished)}` : ""}
                </p>
              </div>
              {s.vetted > 0 && (
                <a href={`/api/fp-hub/insights/evidence?country=${s.countryId ?? "global"}`} download aria-label={`Download evidence for summaries: ${s.name}`} className={`${btnSecondary} h-8 px-3 text-xs`}>
                  Download
                </a>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
