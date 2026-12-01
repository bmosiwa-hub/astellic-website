"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { saveThumbnail } from "@/lib/hp-hub/admin/thumbnail-actions";
import { renderPdfThumbnail } from "@/lib/hp-hub/pdf-thumbnail";

async function generate(id: string) {
  const res = await fetch(`/api/hp-hub/admin/file?kind=document&id=${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error("The file couldn't be read.");
  const result = await saveThumbnail(id, await renderPdfThumbnail(await res.arrayBuffer()));
  if (!result.ok) throw new Error(result.error ?? "The thumbnail couldn't be saved.");
}

/** "Generate thumbnails" for PDFs that don't have a cover image yet (runs in this browser). */
export default function ThumbnailGenerator({ docs }: { docs: { id: string; title: string }[] }) {
  const router = useRouter();
  const [state, setState] = useState<{ done: number; failed: number; running: boolean } | null>(null);
  if (!docs.length) return null;

  async function run() {
    let done = 0;
    let failed = 0;
    setState({ done, failed, running: true });
    for (const d of docs) {
      try {
        await generate(d.id);
        done++;
      } catch {
        failed++;
      }
      setState({ done, failed, running: true });
    }
    setState({ done, failed, running: false });
    router.refresh();
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded border border-gray-200 bg-white px-4 py-3 text-sm">
      <span className="text-brand-navy">
        {docs.length} PDF {docs.length === 1 ? "document has" : "documents have"} no cover thumbnail.
      </span>
      <button
        type="button"
        onClick={run}
        disabled={!!state?.running}
        className="h-9 px-3 rounded bg-brand-navy text-white font-semibold hover:bg-brand-navy/90 disabled:opacity-50"
      >
        {state?.running ? `Generating… ${state.done + state.failed} of ${docs.length}` : "Generate thumbnails"}
      </button>
      {state && !state.running && (
        <span className="text-brand-muted">
          {state.done} created{state.failed ? `, ${state.failed} couldn't be read` : ""}.
        </span>
      )}
    </div>
  );
}

/** Creates the thumbnail quietly when an admin opens a PDF document that has none. */
export function AutoThumbnail({ id }: { id: string }) {
  const router = useRouter();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    generate(id)
      .then(() => router.refresh())
      .catch(() => {});
  }, [id, router]);
  return null;
}
