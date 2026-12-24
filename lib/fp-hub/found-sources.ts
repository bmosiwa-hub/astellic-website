/** Comparing links and tidying lists of found sources. Pure functions, unit-tested. */
import { DOC_TYPE_LABELS } from "./constants";

export interface FoundSource {
  url: string;
  title: string;
  publisher: string;
  year: string;
  docType: string;
  relevance: string;
  keyPoints: string[];
}

/** URL in a comparable form: https, no fragment, no trailing slash, lower case. */
export function normUrl(u: string): string {
  return u.trim().replace(/^http:/i, "https:").replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
}

export interface SourceReport {
  sources: Record<string, unknown>[];
}

/** Keeps only sources whose link is in `links`, once each; tidies fields and drops malformed values. */
export function checkReport(report: SourceReport, links: string[]): FoundSource[] {
  const sources: FoundSource[] = [];
  const known = new Set(links.map(normUrl));
  for (const s of report.sources ?? []) {
    const url = String(s.url ?? "").trim();
    if (!/^https?:\/\//i.test(url) || !known.has(normUrl(url)) || sources.some((x) => normUrl(x.url) === normUrl(url))) continue;
    sources.push({
      url,
      title: String(s.title ?? "").slice(0, 500) || url,
      publisher: String(s.publisher ?? "").slice(0, 300),
      year: /^(19|20)\d{2}$/.test(String(s.year ?? "").trim()) ? String(s.year).trim() : "",
      docType: String(s.doc_type ?? "") in DOC_TYPE_LABELS ? String(s.doc_type) : "OTHER",
      relevance: String(s.relevance ?? "").slice(0, 1000),
      keyPoints: (Array.isArray(s.key_points) ? s.key_points : []).map(String).slice(0, 4).map((k: string) => k.slice(0, 500)),
    });
  }
  return sources;
}
