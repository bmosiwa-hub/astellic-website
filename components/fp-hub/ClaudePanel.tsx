import Link from "next/link";
import SnapshotEvidence from "@/components/fp-hub/SnapshotEvidence";
import StopFollowing from "@/components/fp-hub/StopFollowing";
import { Panel, fmtDate } from "@/components/fp-hub/ui";
import { assistantWork, followedPlaces } from "@/lib/fp-hub/assistant";
import type { FpActor } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { scopeStates } from "@/lib/fp-hub/insight-engine";
import { canAccessCountry } from "@/lib/fp-hub/permissions";
import { SNAPSHOT_LEVELS } from "@/lib/fp-hub/snapshot";
import { visibleTo } from "@/lib/fp-hub/snapshot-access";

/** What the scheduled task in the Claude app will work on, and a form to ask for more places. */
export default async function ClaudePanel({ actor }: { actor: FpActor }) {
  const [work, visit, scopes, places, sees] = await Promise.all([assistantWork(), prisma.fpAssistantVisit.findUnique({ where: { id: "evidence" } }), scopeStates(), followedPlaces(), visibleTo(actor)]);
  const mine = scopes.filter((s) => s.countryId && canAccessCountry(actor.scope, s.countryId));
  const shown = places.filter(sees);
  const names = new Set([...shown.map((p) => p.area), ...mine.map((s) => s.name), "Global"]);
  const todo = work.filter((w) => names.has(w.place));
  return (
    <Panel title="Written by Claude">
      <p className="text-sm text-brand-muted">
        The scheduled task in your Claude app reads newly vetted evidence and adds drafts here and under Evidence summaries. See when it runs under <Link href={`${FP_BASE_PATH}/scheduled`} className="text-brand-teal hover:underline">Scheduled</Link>.{" "}
        {visit ? `Last check: ${fmtDate(visit.seenAt, true)}.` : "It hasn't checked in yet."}
      </p>
      <h3 className="mt-5 text-sm font-semibold text-brand-navy">Waiting for its next check</h3>
      {todo.length === 0 ? (
        <p className="mt-1 text-sm text-brand-muted">Nothing: all vetted evidence has been worked on.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm">
          {todo.map((w) => (
            <li key={w.item}>
              {w.kind === "insight" ? `Insight: ${w.place}` : `Evidence summaries: ${w.place}`}
              {w.held && <span className="block text-xs text-amber-800">{w.held}</span>}
            </li>
          ))}
        </ul>
      )}
      <h3 className="mt-5 text-sm font-semibold text-brand-navy">Kept up to date</h3>
      {shown.length === 0 ? (
        <p className="mt-1 text-sm text-brand-muted">No places yet. A country joins once it has vetted evidence.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm">
          {shown.map((p) => (
            <li key={`${p.level}:${p.area}`} className="flex flex-wrap items-center gap-x-3">
              <span>
                {p.area} <span className="text-xs text-brand-muted">({SNAPSHOT_LEVELS[p.level]})</span>
              </span>
              {p.level !== "COUNTRY" && <StopFollowing level={p.level} area={p.area} />}
            </li>
          ))}
        </ul>
      )}
      <details className="mt-5 border-t border-gray-100 pt-4">
        <summary className="cursor-pointer text-sm font-semibold text-brand-teal">Ask for another insight, or a fresh one</summary>
        <p className="mb-4 mt-2 text-sm text-brand-muted">For several countries, a region, a continent or the world. It is then kept up to date as you vet more evidence.</p>
        <SnapshotEvidence request countries={mine.map((s) => ({ name: s.name, vetted: s.vetted }))} />
      </details>
    </Panel>
  );
}
