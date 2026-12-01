"use client";

import Link from "next/link";
import { upload } from "@vercel/blob/client";
import { useEffect, useRef, useState } from "react";
import { createDraftFromUpload, type BulkDraftResult } from "@/lib/hp-hub/admin/bulk-actions";
import { saveThumbnail } from "@/lib/hp-hub/admin/thumbnail-actions";
import { checkFileMeta, safeFileName } from "@/lib/hp-hub/files";
import { renderPdfThumbnail } from "@/lib/hp-hub/pdf-thumbnail";
import { formatFileSize } from "@/lib/hp-hub/text";

type Status = "queued" | "uploading" | "filling" | "done" | "error";

interface Item {
  key: string;
  file: File;
  status: Status;
  progress: number;
  result?: BulkDraftResult;
  error?: string;
}

/** Files processed at the same time; the rest wait their turn. */
const CONCURRENCY = 3;

/**
 * Upload any number of documents at once. Each file goes straight to storage,
 * then the server reads it and creates a draft with as many fields filled in
 * as the file allows. Progress and the outcome are shown per file.
 */
export default function BulkUploader({
  prefix,
  access,
  allowedTypes,
  accept,
  maxBytes,
  countries,
}: {
  prefix: string;
  access: "private" | "public";
  allowedTypes: string[];
  accept: string;
  maxBytes: number;
  countries: { id: string; name: string }[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [countryId, setCountryId] = useState(countries[0]?.id ?? "");
  const running = useRef(new Set<string>());
  const countryRef = useRef(countryId);
  countryRef.current = countryId;

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i)));

  async function process(item: Item) {
    const f = item.file;
    const check = checkFileMeta({ name: f.name, size: f.size, type: f.type }, { allowed: allowedTypes, maxBytes });
    if (!check.ok) {
      patch(item.key, { status: "error", error: check.error });
      return;
    }
    patch(item.key, { status: "uploading", progress: 0, error: undefined, result: undefined });
    let url: string;
    try {
      const res = await upload(`${prefix}${safeFileName(f.name)}`, f, {
        access,
        handleUploadUrl: "/api/hp-hub/upload",
        contentType: check.mime,
        clientPayload: JSON.stringify({ area: "documents", size: f.size, name: f.name }),
        multipart: f.size > 20 * 1024 * 1024,
        onUploadProgress: (e) => patch(item.key, { progress: Math.round(e.percentage) }),
      });
      url = res.url;
    } catch (err) {
      patch(item.key, { status: "error", error: err instanceof Error && err.message ? err.message : "The upload failed. Check your connection and try again." });
      return;
    }
    patch(item.key, { status: "filling" });
    try {
      const result = await createDraftFromUpload({ fileUrl: url, fileName: f.name, countryId: countryRef.current });
      // Cover thumbnail from the first page, drawn from the file already in the browser (best effort).
      if (result.ok && result.id && check.mime === "application/pdf") {
        try {
          await saveThumbnail(result.id, await renderPdfThumbnail(await f.arrayBuffer()));
        } catch {
          /* the document is still created; the thumbnail can be generated later */
        }
      }
      patch(item.key, result.ok ? { status: "done", result } : { status: "error", error: result.error ?? "The draft couldn't be created." });
    } catch {
      patch(item.key, { status: "error", error: "The server didn't respond. Please try this file again." });
    }
  }

  // Start queued files while fewer than CONCURRENCY are in progress.
  useEffect(() => {
    let free = CONCURRENCY - running.current.size;
    for (const item of items) {
      if (free <= 0) break;
      if (item.status !== "queued" || running.current.has(item.key)) continue;
      running.current.add(item.key);
      free--;
      process(item).finally(() => {
        running.current.delete(item.key);
        setItems((list) => [...list]); // wake the queue
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const busy = items.some((i) => i.status === "queued" || i.status === "uploading" || i.status === "filling");
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  function add(files: FileList | File[] | null) {
    if (!files) return;
    const list = Array.from(files).map((file, n) => ({
      key: `${Date.now()}-${n}-${file.name}-${file.size}`,
      file,
      status: "queued" as Status,
      progress: 0,
    }));
    if (list.length) setItems((prev) => [...prev, ...list]);
    if (inputRef.current) inputRef.current.value = "";
  }

  const done = items.filter((i) => i.status === "done").length;
  const failed = items.filter((i) => i.status === "error").length;

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(e.dataTransfer.files);
        }}
        className={`rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors ${dragging ? "border-brand-teal bg-brand-teal/5" : "border-gray-300 bg-white"}`}
      >
        <p className="text-base text-brand-navy">
          Drag documents here, or{" "}
          <button type="button" onClick={() => inputRef.current?.click()} className="font-semibold text-brand-teal underline underline-offset-2">
            choose files
          </button>
        </p>
        <p className="text-xs text-brand-muted mt-1">
          As many as you like · PDF, Word, Excel or PowerPoint · up to {Math.round(maxBytes / (1024 * 1024))} MB each
        </p>
        <input ref={inputRef} type="file" multiple accept={accept} className="sr-only" aria-label="Choose documents to upload" onChange={(e) => add(e.target.files)} />
      </div>

      {countries.length > 1 && (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-brand-navy">
          <span>If a file doesn&rsquo;t name its country, use</span>
          <select value={countryId} onChange={(e) => setCountryId(e.target.value)} className="h-9 rounded border border-gray-300 bg-white px-2 text-sm">
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {items.length > 0 && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
            <p className="text-sm text-brand-navy" role="status" aria-live="polite">
              <strong>{done}</strong> of {items.length} added as drafts
              {failed > 0 && <span className="text-red-700"> · {failed} failed</span>}
              {busy && <span className="text-brand-muted"> · working…</span>}
            </p>
            <div className="flex gap-2">
              {failed > 0 && !busy && (
                <button
                  type="button"
                  onClick={() => setItems((list) => list.map((i) => (i.status === "error" ? { ...i, status: "queued", progress: 0, error: undefined } : i)))}
                  className="h-9 px-3 rounded border border-gray-300 bg-white text-sm font-semibold text-brand-navy hover:border-brand-navy"
                >
                  Retry failed
                </button>
              )}
              {!busy && (
                <button type="button" onClick={() => setItems([])} className="h-9 px-3 rounded border border-gray-300 bg-white text-sm font-semibold text-brand-navy hover:border-brand-navy">
                  Clear list
                </button>
              )}
              {done > 0 && (
                <Link href="/hp-hub/admin/documents?status=DRAFT&mine=1" className="inline-flex items-center h-9 px-3 rounded bg-brand-navy text-white text-sm font-semibold hover:bg-brand-navy/90">
                  Review my drafts
                </Link>
              )}
            </div>
          </div>

          <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
            {items.map((i) => (
              <li key={i.key} className="px-4 py-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    {i.status === "done" && i.result?.id ? (
                      <Link href={`/hp-hub/admin/documents/${i.result.id}`} className="text-sm font-semibold text-brand-navy hover:underline break-words">
                        {i.result.title}
                      </Link>
                    ) : (
                      <p className="text-sm font-semibold text-brand-navy break-words">{i.file.name}</p>
                    )}
                    <p className="text-xs text-brand-muted break-words">
                      {i.status === "done" ? `${i.file.name} · ` : ""}
                      {formatFileSize(i.file.size)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-semibold rounded-full px-2 py-0.5 ${
                      i.status === "done"
                        ? "bg-emerald-50 text-emerald-800"
                        : i.status === "error"
                          ? "bg-red-50 text-red-700"
                          : i.status === "queued"
                            ? "bg-gray-100 text-brand-muted"
                            : "bg-brand-teal/10 text-brand-navy"
                    }`}
                  >
                    {i.status === "queued" && "Waiting"}
                    {i.status === "uploading" && `Uploading ${i.progress}%`}
                    {i.status === "filling" && "Reading the file…"}
                    {i.status === "done" && "Draft created"}
                    {i.status === "error" && "Failed"}
                  </span>
                </div>
                {i.status === "uploading" && (
                  <div className="mt-2 h-1.5 bg-gray-200 rounded overflow-hidden">
                    <div className="h-full bg-brand-teal transition-[width]" style={{ width: `${i.progress}%` }} />
                  </div>
                )}
                {i.status === "error" && <p className="mt-1 text-sm text-red-700">{i.error}</p>}
                {i.status === "done" && i.result && (
                  <div className="mt-1 text-xs text-brand-muted space-y-0.5">
                    {!!i.result.filled?.length && <p>Filled in: {i.result.filled.join(", ")}.</p>}
                    {!!i.result.missing?.length && <p className="text-amber-800">To complete: {i.result.missing.join(", ")}.</p>}
                    {i.result.duplicateOf && (
                      <p className="text-amber-800">
                        Possible duplicate of{" "}
                        <Link href={`/hp-hub/admin/documents/${i.result.duplicateOf.id}`} className="underline">
                          {i.result.duplicateOf.title}
                        </Link>
                        .
                      </p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
