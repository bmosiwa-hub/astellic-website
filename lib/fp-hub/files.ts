/**
 * FP Hub file-type rules. Pure (no I/O): shared by the upload-token route,
 * the post-upload server check and the browser uploader.
 */

export const MB = 1024 * 1024;
export const FP_MAX_BYTES = 50 * MB;

export type FpFileKindName = "PDF" | "WORD" | "EXCEL" | "CSV" | "POWERPOINT";
type Sig = "pdf" | "zip" | "ole" | "text";

const TYPES: Record<string, { ext: string[]; sig: Sig; kind: FpFileKindName }> = {
  "application/pdf": { ext: ["pdf"], sig: "pdf", kind: "PDF" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: ["docx"], sig: "zip", kind: "WORD" },
  "application/msword": { ext: ["doc"], sig: "ole", kind: "WORD" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { ext: ["xlsx"], sig: "zip", kind: "EXCEL" },
  "application/vnd.ms-excel": { ext: ["xls"], sig: "ole", kind: "EXCEL" },
  "text/csv": { ext: ["csv"], sig: "text", kind: "CSV" },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": { ext: ["pptx"], sig: "zip", kind: "POWERPOINT" },
  "application/vnd.ms-powerpoint": { ext: ["ppt"], sig: "ole", kind: "POWERPOINT" },
};

export const FP_MIME_TYPES = Object.keys(TYPES);
export const FP_ACCEPT = ".pdf,.docx,.doc,.xlsx,.xls,.csv,.pptx,.ppt";

export function extensionOf(fileName: string): string {
  const i = fileName.lastIndexOf(".");
  return i >= 0 ? fileName.slice(i + 1).toLowerCase() : "";
}

/** MIME type from the extension (browsers report CSV and Office types inconsistently). */
export function mimeFor(fileName: string): string | null {
  const ext = extensionOf(fileName);
  for (const [mime, t] of Object.entries(TYPES)) if (t.ext.includes(ext)) return mime;
  return null;
}

export function fileKindOf(mime: string): FpFileKindName | null {
  return TYPES[mime]?.kind ?? null;
}

export function checkFile(file: { name: string; size: number }): { ok: true; mime: string } | { ok: false; error: string } {
  const mime = mimeFor(file.name);
  if (!mime) return { ok: false, error: "Upload a PDF, Word, Excel, CSV or PowerPoint file." };
  if (file.size <= 0) return { ok: false, error: "The file is empty." };
  if (file.size > FP_MAX_BYTES) return { ok: false, error: `The file is larger than the ${FP_MAX_BYTES / MB} MB limit.` };
  return { ok: true, mime };
}

/** Checks the leading bytes against the claimed type, so a renamed executable can't be stored as a PDF. */
export function signatureMatches(mime: string, head: Uint8Array): boolean {
  const t = TYPES[mime];
  if (!t || head.length === 0) return false;
  const starts = (sig: number[]) => head.length >= sig.length && sig.every((b, i) => head[i] === b);
  switch (t.sig) {
    case "pdf":
      return new TextDecoder("latin1").decode(head.subarray(0, 1024)).includes("%PDF-");
    case "zip":
      return starts([0x50, 0x4b, 0x03, 0x04]);
    case "ole":
      return starts([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    case "text": {
      // Plain text: no NUL bytes, and not an HTML page or script.
      const sample = head.subarray(0, 4096);
      if (sample.includes(0)) return false;
      const s = new TextDecoder("utf-8").decode(sample).trimStart().toLowerCase();
      return !(s.startsWith("<!doctype") || s.startsWith("<html") || s.startsWith("<script"));
    }
  }
}

export function safeFileName(name: string): string {
  const ext = extensionOf(name);
  const base = name
    .slice(0, name.length - (ext ? ext.length + 1 : 0))
    .normalize("NFKD")
    .replace(/[^\w\s.-]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 100)
    .replace(/^[-.]+|[-.]+$/g, "");
  return `${base || "document"}${ext ? `.${ext}` : ""}`;
}

export function formatSize(bytes: number | null | undefined): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}
