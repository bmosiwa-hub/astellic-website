"use client";

import { upload } from "@vercel/blob/client";
import { useId, useRef, useState } from "react";
import { checkFile, FP_ACCEPT, formatSize, safeFileName } from "@/lib/fp-hub/files";

/**
 * Sends the file straight to private storage with a token from
 * /api/fp-hub/upload, then exposes hidden inputs (fileUrl, fileName) to the
 * parent form. The server re-verifies the file before using it.
 */
export default function Uploader({ prefix }: { prefix: string }) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ url: string; name: string; size: number } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  async function start(f: File) {
    setProblem(null);
    const check = checkFile({ name: f.name, size: f.size });
    if (!check.ok) return setProblem(check.error);
    setProgress(0);
    try {
      const res = await upload(`${prefix}${safeFileName(f.name)}`, f, {
        access: "private",
        handleUploadUrl: "/api/fp-hub/upload",
        contentType: check.mime,
        clientPayload: JSON.stringify({ name: f.name, size: f.size }),
        multipart: f.size > 20 * 1024 * 1024,
        onUploadProgress: (e) => setProgress(Math.round(e.percentage)),
      });
      setFile({ url: res.url, name: f.name, size: f.size });
    } catch (err) {
      setProblem(err instanceof Error && err.message ? err.message : "The upload failed. Check your connection and try again.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <div>
      <p id={`${id}-l`} className="block text-xs font-semibold text-brand-navy mb-1">
        File
      </p>
      {file ? (
        <div className="flex items-center justify-between gap-4 rounded border border-brand-teal/40 bg-brand-teal/5 px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-brand-navy truncate">{file.name}</p>
            <p className="text-xs text-brand-muted">{formatSize(file.size)} · uploaded; its text is read when you save</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFile(null);
              if (ref.current) ref.current.value = "";
            }}
            className="text-sm font-semibold text-red-700 hover:underline shrink-0"
          >
            Remove
          </button>
          <input type="hidden" name="fileUrl" value={file.url} />
          <input type="hidden" name="fileName" value={file.name} />
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files?.[0];
            if (f && progress === null) start(f);
          }}
          className={`rounded border-2 border-dashed px-4 py-6 text-center ${drag ? "border-brand-teal bg-brand-teal/5" : problem ? "border-red-300" : "border-gray-300"}`}
        >
          {progress !== null ? (
            <div role="status" aria-live="polite">
              <p className="text-sm text-brand-navy mb-2">Uploading… {progress}%</p>
              <div className="h-1.5 bg-gray-200 rounded overflow-hidden max-w-xs mx-auto">
                <div className="h-full bg-brand-teal" style={{ width: `${progress}%` }} />
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-brand-navy">
                Drag a file here, or{" "}
                <button type="button" onClick={() => ref.current?.click()} className="font-semibold text-brand-teal underline underline-offset-2">
                  choose a file
                </button>
              </p>
              <p className="text-xs text-brand-muted mt-1">PDF, Word, Excel, CSV or PowerPoint, up to 50 MB. Stored privately.</p>
            </>
          )}
          <input
            ref={ref}
            type="file"
            accept={FP_ACCEPT}
            className="sr-only"
            aria-labelledby={`${id}-l`}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) start(f);
            }}
          />
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-red-700 mt-1.5">
          {problem}
        </p>
      )}
    </div>
  );
}
