/**
 * Loads files prepared outside the hub (server-only). Sources join the review
 * list as PENDING, and summaries and insights become drafts, so an administrator still decides
 * on every one. `save: false` only reports what would happen.
 */
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { normUrl } from "./ai-research";
import { fpAudit, type FpActor } from "./auth";
import { LOADED_TOPIC } from "./constants";
import { ingest, type DiscoveryTask } from "./discovery";
import { matchScope, parseImport, type EvidenceImport } from "./import-format";
import { insightScopes, loadInsights, type InsightsPreview, type Scope } from "./insight-engine";
import { canAccessCountry } from "./permissions";
import { loadSnapshot, resolvePlace, type SnapshotPreview } from "./snapshot-engine";
import { linkStatus } from "./web-text";

export interface EvidencePreview {
  add: { title: string; url: string; country: string; note: string | null }[];
  left: { title: string; url: string; reason: string }[];
}

export type LoadResult = { saved: boolean } & ({ kind: "evidence"; result: EvidencePreview } | { kind: "insights"; result: InsightsPreview } | { kind: "snapshot"; result: SnapshotPreview });

export async function loadFile(actor: FpActor, text: string, save: boolean): Promise<LoadResult> {
  const file = parseImport(text);
  const scopes = (await insightScopes()).filter((s) => canAccessCountry(actor.scope, s.countryId));
  if (file.fpHub === "evidence") return { kind: "evidence", saved: save, result: await loadEvidence(actor, file, scopes, save) };
  if (file.fpHub === "snapshot") {
    const place = await resolvePlace(file.level, file.area, file.countries, (id) => canAccessCountry(actor.scope, id));
    const result = await loadSnapshot(place, file, save ? actor.memberId : null);
    if (save) await fpAudit(actor, { action: "CREATE", entityType: "FpSnapshot", detail: `Loaded an insight prepared outside the hub for ${place.area}: ${result.title}` });
    return { kind: "snapshot", saved: save, result };
  }
  const scope = matchScope(file.country, scopes);
  const result = await loadInsights(scope, file, save ? actor.memberId : null);
  if (save && result.keep.length)
    await fpAudit(actor, { action: "CREATE", entityType: "FpInsightRun", entityId: scope.countryId ?? "global", detail: `Loaded summaries prepared outside the hub for ${scope.name}: ${result.keep.length} drafts, ${result.left.length} left out` });
  return { kind: "insights", saved: save && result.keep.length > 0, result };
}

async function loadEvidence(actor: FpActor, file: EvidenceImport, scopes: Scope[], save: boolean): Promise<EvidencePreview> {
  const [cands, docs] = await Promise.all([
    prisma.fpCandidate.findMany({ select: { url: true, status: true } }),
    prisma.fpSourceDocument.findMany({ where: { sourceUrl: { not: null } }, select: { sourceUrl: true } }),
  ]);
  const known = new Map<string, string>();
  for (const d of docs) known.set(normUrl(d.sourceUrl!), "Already in the hub.");
  for (const c of cands) known.set(normUrl(c.url), c.status === "REJECTED" ? "Rejected before." : c.status === "PENDING" ? "Already waiting to be vetted." : "Already accepted.");

  const out: EvidencePreview = { add: [], left: [] };
  const fresh: { s: EvidenceImport["sources"][number]; scope: Scope }[] = [];
  for (const s of file.sources) {
    const scope = matchScope(s.country, scopes);
    const why = known.get(normUrl(s.url));
    if (why) out.left.push({ title: s.title, url: s.url, reason: why });
    else {
      known.set(normUrl(s.url), "Listed twice in this file.");
      fresh.push({ s, scope });
    }
  }
  // The hub's own search only keeps links seen in search results. A file can't prove that, so each link is opened instead.
  const status: Awaited<ReturnType<typeof linkStatus>>[] = new Array(fresh.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      for (let i = next++; i < fresh.length; i = next++) status[i] = await linkStatus(fresh[i].s.url);
    }),
  );
  const good = fresh.filter(({ s }, i) => {
    if (status[i] !== "missing") return true;
    out.left.push({ title: s.title, url: s.url, reason: "The link doesn't lead anywhere." });
    return false;
  });
  const unclear = new Set(fresh.filter((_, i) => status[i] === "unclear").map((f) => f.s.url));
  const UNCLEAR = "The hub couldn't open this link itself: open it to check before accepting.";
  out.add = good.map(({ s, scope }) => ({ title: s.title, url: s.url, country: scope.name, note: unclear.has(s.url) ? UNCLEAR : null }));
  if (!save || !good.length) return out;

  const used = [...new Set(good.map((g) => g.scope))];
  const tasks: DiscoveryTask[] = used.map((c) => ({ key: `file:${c.countryId ?? "global"}`, label: LOADED_TOPIC, countryId: c.countryId, country: c.countryId ? c.name : null, topic: "", status: "PENDING" }));
  const run = await prisma.fpDiscoveryRun.create({ data: { trigger: "MANUAL", status: "RUNNING", tasks: tasks as never, startedById: actor.memberId } });
  try {
    let added = 0;
    for (const [i, scope] of used.entries()) {
      const mine = good.filter((g) => g.scope === scope).map((g) => g.s);
      const r = await ingest(run.id, tasks[i], {
        report: {
          overview: "",
          sources: mine.map((s) => ({ url: s.url, title: s.title, publisher: s.publisher ?? "", year: String(s.year ?? ""), doc_type: s.docType, relevance: `${unclear.has(s.url) ? `${UNCLEAR} ` : ""}${s.summary ?? ""}`.trim(), key_points: s.keyPoints ?? [] })),
        },
        seenUrls: mine.map((s) => s.url),
      });
      tasks[i] = { ...tasks[i], status: "DONE", ...r };
      added += r.added;
    }
    await prisma.fpDiscoveryRun.update({ where: { id: run.id }, data: { status: "COMPLETED", finishedAt: new Date(), tasks: tasks as never, found: file.sources.length, added } });
    await fpAudit(actor, { action: "CREATE", entityType: "FpDiscoveryRun", entityId: run.id, detail: `Loaded a list of ${file.sources.length} sources prepared outside the hub: ${added} added for vetting, ${out.left.length} left out` });
  } catch (err) {
    await prisma.fpDiscoveryRun.update({ where: { id: run.id }, data: { status: "FAILED", finishedAt: new Date(), error: "The loaded list couldn't be saved in full. Load it again to add the rest." } });
    throw err;
  }
  return out;
}
