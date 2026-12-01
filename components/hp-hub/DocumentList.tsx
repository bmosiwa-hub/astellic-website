import Link from "next/link";
import type { ListDocument } from "@/lib/hp-hub/queries";
import { fileTypeLabel } from "@/lib/hp-hub/text";
import { isPubliclyDownloadable } from "@/lib/hp-hub/visibility";

export type DocumentRowData = ListDocument & {
  highlightTitle?: string | null;
  highlightSnippet?: string | null;
};

/**
 * Documents as a grid of covers: the first page (when the file is public) or
 * a designed cover, then title, publisher and year. Descriptions appear only
 * on each document's own page. Highlight HTML comes from
 * lib/hp-hub/search.ts renderHighlight(), which escapes everything except the
 * <mark> tags it inserts.
 */
export function DocumentList({ docs, showCountry = true, compact = false }: { docs: DocumentRowData[]; showCountry?: boolean; compact?: boolean }) {
  return (
    <ol
      className={`grid gap-x-5 gap-y-8 pt-5 ${
        compact ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
      }`}
    >
      {docs.map((d) => (
        <li key={d.id} className="min-w-0">
          <DocumentCard doc={d} showCountry={showCountry} />
        </li>
      ))}
    </ol>
  );
}

/** What the reader can do with the document, in plain words. */
function accessLabel(doc: DocumentRowData): { text: string; tone: string } {
  if (isPubliclyDownloadable(doc)) return { text: `${fileTypeLabel(doc.fileType, doc.fileName)} download`, tone: "text-brand-teal" };
  if (doc.accessType === "RESTRICTED") return { text: "Request access", tone: "text-amber-800" };
  return { text: "External source ↗", tone: "text-brand-navy" };
}

// Cover colours by document type, so designed covers are easy to tell apart.
const COVER_TONES = ["bg-brand-navy", "bg-[#1f5f6b]", "bg-[#3d5a3a]", "bg-[#5b3f6b]", "bg-[#7a4a2a]", "bg-[#2f4a7a]"];
function toneFor(key: string) {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COVER_TONES[h % COVER_TONES.length];
}

/** The document's first page, or a designed cover when there is no public image. */
export function DocumentCover({ doc }: { doc: DocumentRowData }) {
  const thumb = doc.thumbnailPath && isPubliclyDownloadable(doc);
  if (thumb) {
    const v = doc.thumbnailPath!.slice(-12).replace(/[^A-Za-z0-9]/g, "");
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/hp-hub/documents/${doc.slug}/thumbnail?v=${v}`}
        alt=""
        loading="lazy"
        className="w-full aspect-[3/4] object-cover object-top bg-white"
      />
    );
  }
  return (
    <div className={`w-full aspect-[3/4] ${toneFor(doc.documentType.name)} text-white flex flex-col justify-between p-3 sm:p-4`} aria-hidden>
      <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.16em] text-brand-gold">{doc.documentType.name}</p>
      <p className="text-sm sm:text-[15px] font-semibold leading-snug line-clamp-5 font-serif">{doc.title}</p>
      <p className="text-[11px] sm:text-xs text-white/75 line-clamp-2">
        {doc.publisher.acronym || doc.publisher.name}
        {doc.publicationYear ? ` · ${doc.publicationYear}` : ""}
      </p>
    </div>
  );
}

export function DocumentCard({ doc, showCountry = true }: { doc: DocumentRowData; showCountry?: boolean }) {
  const meta = [doc.publisher.acronym || doc.publisher.name, showCountry ? doc.country.name : null, doc.publicationYear ? String(doc.publicationYear) : null].filter(Boolean);
  const access = accessLabel(doc);
  const href = `/hp-hub/documents/${doc.slug}`;

  return (
    <article className="group h-full flex flex-col">
      <Link
        href={href}
        tabIndex={-1}
        aria-hidden
        className="block overflow-hidden rounded border border-gray-200 shadow-sm transition group-hover:shadow-md group-hover:-translate-y-0.5"
      >
        <DocumentCover doc={doc} />
      </Link>
      <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-teal">{doc.documentType.name}</p>
      <h3 className="mt-1 text-[15px] font-semibold leading-snug text-brand-navy line-clamp-3">
        <Link href={href} className="hover:text-brand-teal transition-colors [&_mark]:bg-brand-gold/25 [&_mark]:text-inherit [&_mark]:rounded-sm">
          {doc.highlightTitle ? <span dangerouslySetInnerHTML={{ __html: doc.highlightTitle }} /> : doc.title}
        </Link>
      </h3>
      <p className="mt-1 text-xs text-brand-muted">{meta.join(" · ")}</p>
      {doc.isSynthetic && <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-red-700">Synthetic test record</p>}
      <p className={`mt-auto pt-2 text-xs font-medium ${access.tone}`}>{access.text}</p>
    </article>
  );
}
