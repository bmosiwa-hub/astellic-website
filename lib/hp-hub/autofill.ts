/**
 * Turns what a file says about itself (lib/hp-hub/extract.ts) into suggested
 * catalogue fields for a draft. Pure: the caller passes the reference lists.
 *
 * Nothing here invents information. Each field is either read from the file
 * (properties, title page, text) or left for the cataloguer, and the result
 * says which fields were filled and which fell back to a default.
 */
import { readability, type RawExtract } from "./extract";

interface Ref {
  id: string;
  name: string;
}

export interface AutofillRefs {
  countries: Ref[];
  types: Ref[];
  themes: Ref[];
  publishers: (Ref & { acronym?: string | null })[];
}

export interface Autofill {
  title: string;
  publicationYear?: number;
  startYear?: number;
  endYear?: number;
  countryId?: string;
  documentTypeId?: string;
  publisherId?: string;
  newPublisherName?: string;
  authors: string[];
  themeIds: string[];
  keywords: string[];
  description?: string;
  language: string;
  /** Human-readable names of the fields filled from the file. */
  filled: string[];
  /** true when the file had readable text (not a scan). */
  textFound: boolean;
}

const THIS_YEAR = new Date().getFullYear();
const TYPE_WORDS =
  /\b(polic(y|ies)|strateg(y|ic|ies)|plan|guidelines?|framework|protocol|report|assessment|evaluation|review|survey|act|bill|regulations?|standards?|manual|handbook|roadmap|road map|programme|program|procedures?|budget|brief|profile|analysis|study|charter|compact|curriculum)\b/i;

/** Theme name → patterns (title hits count triple). */
const THEME_PATTERNS: [string, RegExp][] = [
  ["HIV/AIDS", /\bhiv\b|\baids\b|antiretroviral|\bart\b programme|\bpmtct\b/gi],
  ["Tuberculosis", /tuberculosis|\btb\b/gi],
  ["Malaria", /malaria/gi],
  ["Health Financing", /health financ|financing|health budget|resource mobili[sz]ation|insurance|expenditure|\bnha\b|national health accounts/gi],
  ["Digital Health", /digital health|e-?health|m-?health|telemedicine|electronic medical record|\bemr\b|\bict\b/gi],
  ["Health Information Systems", /health information|\bhmis\b|\bdhis\s?2?\b|surveillance system|data quality|monitoring and evaluation/gi],
  ["Nutrition", /nutrition|stunting|malnutrition|micronutrient|breastfeeding|food security/gi],
  ["Immunization", /immuni[sz]ation|vaccin/gi],
  ["Maternal and Newborn Health", /maternal|newborn|neonatal|antenatal|obstetric|safe motherhood|midwi/gi],
  ["Child Health", /child health|under-?five|childhood illness|\bimci\b|paediatric|pediatric/gi],
  ["Adolescent Health", /adolescen|youth[- ]friendly|young people/gi],
  ["Mental Health", /mental health|psychiatr|substance use|suicide/gi],
  ["Noncommunicable Diseases", /non-?communicable|\bncds?\b|diabetes|hypertension|cancer|cardiovascular/gi],
  ["Pharmaceuticals and Supply Chain", /pharmac|supply chain|medicines|essential drugs|procurement|commodit/gi],
  ["Health Security and Emergency Preparedness", /emergenc|preparedness|outbreak|epidemic|pandemic|cholera|covid|ebola|\bihr\b|international health regulations|one health/gi],
  ["Climate and Health", /climate|environmental health|\bwash\b|water,? sanitation/gi],
  ["Human Resources for Health", /human resources for health|\bhrh\b|health workforce|health workers|staffing/gi],
  ["Health Governance", /governance|accountability|decentrali[sz]ation|leadership|legislation|regulatory/gi],
  ["Primary Health Care", /primary health care|\bphc\b|community health|health surveillance assistant|\bhsas?\b/gi],
  ["Sexual and Reproductive Health", /reproductive health|family planning|contracepti|\bsrhr?\b|gender-based violence|\bgbv\b/gi],
  ["Health Systems Strengthening", /health systems? strengthening|health sector strategic plan|universal health coverage|\buhc\b|essential health package|service delivery/gi],
];

const INSTITUTION =
  /\b(ministry|department|government|republic|organi[sz]ation|institute|university|college|council|agency|authority|commission|bank|fund|programme|program|office|unit|board|centre|center|foundation|association|society|trust|alliance|initiative|corporation|company|ltd|limited|inc|group|consultw*|unicef|who|usaid|undp|unfpa|unaids|world bank|global fund|gavi|pepfar|cdc)\b/i;

// ── Small helpers ────────────────────────────────────────────────────────────

function titleCase(s: string): string {
  const small = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => {
      if (!w) return w;
      if (/^(hiv|aids|tb|who|unicef|usaid|ncd|ncds|hmis|dhis|phc|uhc|sop|ihr|hssp|nsp|moh|mohs|ehp|pmtct|emtct|rmnch|rmncah|sdgs?|ewars|wash|hrh|ict|covid|nhsrc|fctc|ii|iii|iv|vi|vii|viii|ix|xi|xii)$/.test(w.replace(/[^a-z]/g, ""))) return w.toUpperCase();
      if (i > 0 && small.has(w)) return w;
      return w[0].toUpperCase() + w.slice(1);
    })
    .join(" ");
}

/** Mostly upper case → title case; otherwise leave as written. */
function tidyCase(s: string): string {
  const letters = s.replace(/[^A-Za-z]/g, "");
  if (letters.length > 3 && letters === letters.toUpperCase()) return titleCase(s);
  if (letters.length > 3 && letters === letters.toLowerCase()) return titleCase(s);
  return s;
}

export function titleFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, "");
  const spaced = base
    .replace(/[_+]+/g, " ")
    .replace(/(?<=[a-z])(?=[A-Z][a-z])/g, " ")
    .replace(/(?<!\d)-(?!\d)|\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return tidyCase(spaced) || "Untitled document";
}

function usableMetaTitle(t: string | undefined, fileName: string): string | undefined {
  if (!t) return undefined;
  let v = t.replace(/^Microsoft (Word|PowerPoint|Excel) - /i, "").trim();
  v = v.replace(/\.(docx?|pdf|pptx?|xlsx?)$/i, "").trim();
  if (v.length < 6 || v.length > 300) return undefined;
  if (/^(untitled|document\d*|title|slide \d+|powerpoint presentation|presentation|microsoft word|new document|draft|final|cover|layout \d+|\d+)$/i.test(v)) return undefined;
  if (/^[\w-]+$/.test(v) && /[_\d]/.test(v)) return undefined; // e.g. "MOH_policy_v3"
  if (/\\|\/|^[a-z]:/i.test(v)) return undefined; // a file path
  if (v.toLowerCase() === fileName.replace(/\.[^.]+$/, "").toLowerCase()) return undefined;
  if (readability(v) < 0.9) return undefined;
  return tidyCase(v);
}

function titleLike(l: string): boolean {
  if (l.length < 4 || l.length > 200 || readability(l) < 0.92) return false;
  if (/^(table of contents|contents|foreword|acknowledg|acronyms|abbreviations|preface|photo|cover photo)/i.test(l)) return false;
  if (/\.{4,}|\s\d{1,3}$|^\d{1,3}$/.test(l)) return false; // a contents line or page number
  if (/[.!?]\s+\S|[,;:.]$|:\s+[a-z]/.test(l)) return false; // reads like a sentence
  if (l.split(/\s+/).length > 18) return false;
  return true;
}

const JOIN_END = /\b(the|of|for|and|on|in|to|a|an|with|towards?)$|&$/i;
const JOINER = /^(&|and|of|for|on|in|to)\b/i;
const ORG_START = /^(secretariat|ministry|government|republic|department|office|national (aids|health) commission)\b/i;
const HAS_YEAR = /\b(19|20)\d{2}/;
const allCaps = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase();

/** Whether line `next` carries on the title that `title` starts. */
function continuesTitle(title: string, next: string): boolean {
  if (ORG_START.test(next) || HAS_YEAR.test(next) || title.length + next.length > 200) return false;
  if (!(titleLike(next) || /^(&|and)$/i.test(next))) return false;
  if (/^[a-z(]/.test(next) || JOINER.test(next) || JOIN_END.test(title)) return true;
  if (allCaps(title) && allCaps(next) && !HAS_YEAR.test(title)) return true; // "NATIONAL TUBERCULOSIS" / "LEPROSY CONTROL"
  return !allCaps(title) && /\b[A-Z]{2,}$/.test(title) && /^[A-Z][a-z]/.test(next) && title.length < 80; // "… of the WHO" / "Framework Convention …"
}

/** Joins the lines of a title that wraps (e.g. "… Plan for HIV" / "and AIDS"), both ways. */
function joinWrapped(lines: string[], i: number): string {
  let title = lines[i];
  for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
    if (ORG_START.test(lines[k]) || HAS_YEAR.test(lines[k]) || !continuesTitle(lines[k], title)) break;
    title = `${lines[k]} ${title}`;
  }
  for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
    if (!continuesTitle(title, lines[j])) break;
    title = `${title} ${lines[j]}`;
  }
  return title;
}

/** The title-page line that names the document (e.g. "NATIONAL HEALTH POLICY"). */
function titleFromText(text: string): string | undefined {
  const lines = text
    .split("\n")
    .slice(0, 40)
    .map((l) => l.replace(/^\d{1,3}\s*\|\s*/, "").replace(/\s*\|\s*\d{1,3}$/, "").replace(/^[|•·\-–\s]+/, "").trim())
    .filter(Boolean);
  // A title block at the very top wins over a later line that merely names a type.
  const firstIdx = lines.findIndex((l) => titleLike(l) && l.length >= 12 && !ORG_START.test(l));
  const typeIdx = lines.findIndex((l) => l.length >= 8 && titleLike(l) && TYPE_WORDS.test(l));
  if (firstIdx >= 0 && firstIdx <= 1 && (typeIdx < 0 || typeIdx > 3)) {
    const t = joinWrapped(lines, firstIdx);
    if (t.length >= 12) return tidyCase(t.replace(/\s+/g, " "));
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.length < 8 || !titleLike(l) || !TYPE_WORDS.test(l)) continue;
    return tidyCase(joinWrapped(lines, i).replace(/\s+/g, " "));
  }
  // No line names a document type: use the first block of title-like lines.
  const start = lines.findIndex((l) => titleLike(l) && l.length >= 8 && !ORG_START.test(l));
  if (start >= 0 && start < 6) {
    const title = joinWrapped(lines, start);
    if (title.length >= 12) return tidyCase(title);
  }
  return undefined;
}

function yearsIn(s: string): { single?: number; start?: number; end?: number; future?: number } {
  s = s.replace(/\b((?:19|20)\d{2})[\s_]*((?:19|20)\d{2})\b/g, "$1-$2"); // "20232027", "2023_2027"
  const period = s.match(/\b((?:19|20)\d{2})\s*(?:[-–—/]|\bto\b)\s*((?:19|20)?\d{2})\b/);
  if (period) {
    const start = Number(period[1]);
    let end = Number(period[2]);
    if (end < 100) end = Math.floor(start / 100) * 100 + end;
    if (end > start && end - start <= 30 && start >= 1960 && end <= THIS_YEAR + 30) return { start, end };
  }
  const single = s.match(/\b(19[6-9]\d|20\d{2})\b/);
  if (single) {
    const y = Number(single[1]);
    return y <= THIS_YEAR + 1 ? { single: y } : { future: y };
  }
  return {};
}

function yearOfDate(s: string | undefined): number | undefined {
  const m = s?.match(/(?:D:)?((?:19|20)\d{2})/);
  const y = m ? Number(m[1]) : NaN;
  return y >= 1960 && y <= THIS_YEAR + 1 ? y : undefined;
}

function countMatches(s: string, re: RegExp): number {
  re.lastIndex = 0;
  return s.match(re)?.length ?? 0;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function firstParagraphAfter(text: string, heading: RegExp): string | undefined {
  const m = text.match(heading);
  if (!m || m.index === undefined) return undefined;
  const after = text.slice(m.index + m[0].length, m.index + m[0].length + 4000);
  const paras = after
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .split("\n")
        .filter((l) => !/^\s*\d{1,3}\s*\|.{0,80}$|^.{0,80}\|\s*\d{1,3}\s*$|^\s*\d{1,3}\s*$/.test(l))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
  const start = paras.findIndex((p) => p.length >= 60 && /^[A-Z"“‘]/.test(p) && readability(p) > 0.95 && !/\.{4,}/.test(p));
  if (start < 0) return undefined;
  let out = paras[start];
  for (let i = start + 1; i < paras.length && (out.length < 200 || !/[.!?]$/.test(out)) && out.length < 700; i++) {
    if (readability(paras[i]) < 0.95 || /\.{4,}/.test(paras[i])) break;
    out = /[.!?:]$/.test(out) && /^[A-Z0-9]/.test(paras[i]) && paras[i].length < 60 ? out : `${out} ${paras[i]}`;
  }
  return out.length >= 120 ? out : undefined;
}

function trimSentence(s: string, max = 700): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const stop = cut.lastIndexOf(". ");
  return stop > max * 0.5 ? cut.slice(0, stop + 1) : `${cut.trim()}…`;
}

function detectLanguage(text: string): string {
  const sample = ` ${text.slice(0, 6000).toLowerCase()} `;
  const score = (words: string[]) => words.reduce((n, w) => n + (sample.split(` ${w} `).length - 1), 0);
  const en = score(["the", "and", "of", "to", "in", "is", "for", "health"]);
  const fr = score(["le", "la", "les", "et", "des", "est", "pour", "santé"]);
  const pt = score(["o", "os", "e", "do", "da", "para", "saúde", "não"]);
  const ny = score(["ndi", "kuti", "wa", "za", "pa", "ku", "thanzi", "kapena"]);
  const best = Math.max(en, fr, pt, ny);
  if (best < 10 || best === en) return "English";
  if (best === fr) return "French";
  if (best === pt) return "Portuguese";
  return "Chichewa";
}

const TYPE_RULES: [RegExp, string][] = [
  [/standard operating procedures?|\bsops?\b/, "Standard Operating Procedure"],
  [/(clinical|treatment|management) guidelines?/, "Clinical Guidelines"],
  [/strategic plan/, "Strategic Plan"],
  [/\bstrateg(y|ies)\b/, "Strategy"],
  [/\bpolic(y|ies)\b/, "Policy"],
  [/\bguidelines?\b|\bguide\b/, "Guidelines"],
  [/\bframework\b/, "Framework"],
  [/\bprotocols?\b/, "Protocol"],
  [/\bact\b|\bbill\b/, "Act"],
  [/\bregulations?\b/, "Regulation"],
  [/annual report/, "Annual Report"],
  [/(programme|program|progress) report/, "Programme Report"],
  [/\bevaluation\b/, "Evaluation"],
  [/\bassessment\b|situation(al)? analysis/, "Assessment"],
  [/\bsurvey\b/, "Survey"],
  [/working paper/, "Working Paper"],
  [/(health accounts|expenditure review|public expenditure|financing report)/, "Financing Report"],
  [/\bbudget\b/, "Budget"],
  [/\bresearch\b|\bstudy\b/, "Research Report"],
  [/\breview\b/, "Review"],
  [/fact ?sheet|\bbrief\b/, "Fact Sheet"],
  [/\breport\b/, "Technical Report"],
];

/** The document type named first in the title ("Needs assessment for … Framework Convention" → Assessment). */
function firstTypeIn(title: string, types: Ref[]): string | undefined {
  const t = title.toLowerCase();
  let best: { at: number; name: string } | null = null;
  for (const [re, name] of TYPE_RULES) {
    const m = t.match(re);
    if (m?.index !== undefined && (!best || m.index < best.at)) best = { at: m.index, name };
  }
  const byName = (n: string) => types.find((x) => x.name === n)?.id;
  return (best && byName(best.name)) ?? byName("Other");
}

// ── Main ─────────────────────────────────────────────────────────────────────

export function deriveMetadata(raw: RawExtract, fileName: string, refs: AutofillRefs): Autofill {
  const filled: string[] = [];
  const textFound = raw.text.length >= 200 && readability(raw.text.slice(0, 5000)) >= 0.85;
  const text = textFound ? raw.text : "";
  const head = text.slice(0, 5000);

  // Title
  const metaTitle = usableMetaTitle(raw.title, fileName);
  const pageTitle = titleFromText(head);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const preferPage =
    !!pageTitle &&
    (!metaTitle ||
      (TYPE_WORDS.test(pageTitle) && !norm(metaTitle).includes(norm(pageTitle))) ||
      (norm(pageTitle).includes(norm(metaTitle)) && pageTitle.length > metaTitle.length));
  const title = ((preferPage ? pageTitle : metaTitle) ?? titleFromFileName(fileName)).replace(/\b((?:19|20)\d{2})((?:19|20)\d{2})\b/g, "$1–$2");
  filled.push(metaTitle || pageTitle ? "title" : "title (from the file name)");

  // Years: the title (or file name) first, then the title page, then the file's creation date.
  const fromTitle = yearsIn(`${title} ${fileName.replace(/[_]/g, " ")}`);
  const fromHead = yearsIn(head.slice(0, 1500));
  const titleHasYear = !!(fromTitle.single || fromTitle.future);
  const startYear = fromTitle.start ?? (titleHasYear ? undefined : fromHead.start);
  const endYear = fromTitle.end ?? (titleHasYear ? undefined : fromHead.end);
  const published = head.match(/(?:published|©|copyright|printed)\D{0,20}((?:19|20)\d{2})/i);
  let publicationYear = fromTitle.single ?? (published ? Number(published[1]) : undefined) ?? fromHead.single ?? yearOfDate(raw.created) ?? startYear;
  if (publicationYear && publicationYear > THIS_YEAR + 1) publicationYear = undefined;
  if (publicationYear) filled.push("publication year");
  if (startYear && endYear) filled.push("period covered");

  // Country: the one named most in the title and opening pages.
  const haystack = `${title}\n${title}\n${title}\n${head}\n${raw.subject ?? ""}`;
  let countryId: string | undefined;
  let best = 0;
  for (const c of refs.countries) {
    const n = countMatches(haystack, new RegExp(`\\b${escapeRe(c.name)}(?:n|an)?\\b`, "gi"));
    if (n > best) {
      best = n;
      countryId = c.id;
    }
  }
  if (countryId) filled.push("country");

  // Document type from the title.
  const documentTypeId = firstTypeIn(title, refs.types);
  if (documentTypeId && refs.types.find((t) => t.id === documentTypeId)?.name !== "Other") filled.push("document type");

  // Publisher: a known publisher named early on, a "Ministry of …", or an institutional author.
  let publisherId: string | undefined;
  let newPublisherName: string | undefined;
  const knownIn = (s: string) => {
    let found: string | undefined;
    let at = Infinity;
    for (const p of refs.publishers) {
      for (const n of [p.name, p.acronym]) {
        if (!n || n.length < 3) continue;
        const i = s.search(new RegExp(`\\b${escapeRe(n)}\\b`, n === p.acronym ? "" : "i"));
        if (i >= 0 && (i < at || (i === at && found && n.length > 3))) {
          at = i;
          found = p.id;
        }
      }
    }
    return found;
  };
  const known = (name: string) => {
    const n = name.toLowerCase();
    return refs.publishers.find((p) => p.name.toLowerCase() === n || p.acronym?.toLowerCase() === n)?.id;
  };
  // 1. A publishing body named on the title page ("Ministry of Health", "Secretariat of the WHO FCTC").
  const titlePage = text.slice(0, 700);
  const orgLines = titlePage
    .split("\n")
    .map((l) => tidyCase(l.replace(/^[|•\s]+/, "").trim()))
    .filter(
      (l) =>
        l.length >= 8 &&
        l.length <= 90 &&
        readability(l) > 0.92 &&
        !/[.!?,;]\s|[,;]$/.test(l) &&
        (/^(The )?(Ministry of|Government of|Secretariat of|National [A-Z][\w ]{2,40}(Commission|Council|Authority|Board|Institute|Programme|Program))\b/.test(l) ||
          /^([A-Z][\w&'’-]*\s){0,6}(Secretariat|Commission|Council|Institute|Organi[sz]ation|Foundation|Authority)(\s+(of|for)(\s+the)?\s+[A-Z].*)?$/.test(l)),
    )
    .sort((a, b) => Number(/^(The )?Government of/.test(a)) - Number(/^(The )?Government of/.test(b)));
  const orgLine = orgLines[0];
  if (!orgLine) publisherId = knownIn(titlePage.slice(0, 400));
  if (!publisherId && orgLine) {
    const name = orgLine.replace(/^the /i, "").replace(/^Government of the Republic of /i, "Government of ");
    publisherId = known(name);
    if (!publisherId) newPublisherName = tidyCase(name);
  }
  // 2. Further in: a known publisher, a "Ministry of …", or an institutional author.
  if (!publisherId && !newPublisherName) {
    const early = `${head.slice(0, 2500)}\n${raw.author ?? ""}`;
    publisherId = knownIn(early);
    if (!publisherId) {
      const ministry = early.match(/\b(Ministry of (?:[A-Z][a-z]+|and|&|,|\s)+?)(?=\s*(?:\n|$|[.;:(]|\s{2}|\s(?:Republic|Government|Lilongwe|P\.?O)))/);
      const authorInst = raw.author && INSTITUTION.test(raw.author) && raw.author.length <= 150 ? raw.author : undefined;
      const name = ministry?.[1].replace(/[\s,&]+$/, "").trim() ?? authorInst;
      if (name && name.length >= 8) {
        publisherId = known(name);
        if (!publisherId) newPublisherName = tidyCase(name);
      }
    }
  }
  if (publisherId || newPublisherName) filled.push("publisher");

  // Authors: only a person-like author in the file properties.
  const authors: string[] = [];
  if (raw.author && !INSTITUTION.test(raw.author)) {
    for (const a of raw.author.split(/;|\band\b|&/)) {
      const v = a.trim();
      if (/^[A-Z][a-zA-Z'’.-]+(?:\s+[A-Z][a-zA-Z'’.-]+){1,3}$/.test(v) && !/^(Microsoft|Windows|Adobe|HP|Dell|Lenovo|Admin|Administrator|User|Owner|Office)\b/i.test(v)) {
        authors.push(v);
      }
    }
  }
  if (authors.length) filled.push("authors");

  // Themes: title hits weigh triple; need a clear signal in the text.
  const body = text.slice(0, 15000);
  const all = THEME_PATTERNS.map(([name, re]) => ({ name, score: countMatches(title, re) * 10 + countMatches(body, re) })).sort((a, b) => b.score - a.score);
  const top = all[0]?.score ?? 0;
  const scored = all.filter((t) => t.score >= 8 && t.score >= top * 0.3).slice(0, 4);
  const themeIds = scored.map((t) => refs.themes.find((x) => x.name === t.name)?.id).filter((x): x is string => !!x);
  if (themeIds.length) filled.push("themes");

  // Keywords from the file properties.
  const keywords = (raw.keywords ?? "")
    .split(/[;,\n]/)
    .map((k) => k.trim())
    .filter((k) => k.length >= 2 && k.length <= 60)
    .slice(0, 20);
  if (keywords.length) filled.push("keywords");

  // Description: the file's subject, else the opening of the summary or foreword.
  let description: string | undefined;
  const subjectOk =
    !!raw.subject &&
    readability(raw.subject) > 0.9 &&
    (raw.subject.length >= 80 || /health|polic|strateg|plan|report|guideline|framework|assessment|programme|program/i.test(raw.subject));
  if (subjectOk) description = raw.subject;
  else if (text) {
    const para =
      firstParagraphAfter(text, /\n\s*(executive summary|abstract|summary)\s*\n/i) ??
      firstParagraphAfter(text, /\n\s*(introduction|background|foreword|preface)\s*\n/i);
    if (para) description = para;
  }
  if (description) {
    description = trimSentence(description);
    filled.push("description");
  }

  const language = text ? detectLanguage(text) : "English";
  if (text && language !== "English") filled.push("language");

  return {
    title: title.slice(0, 500),
    publicationYear,
    startYear: startYear && endYear ? startYear : undefined,
    endYear: startYear && endYear ? endYear : undefined,
    countryId,
    documentTypeId,
    publisherId,
    newPublisherName,
    authors,
    themeIds,
    keywords,
    description,
    language,
    filled,
    textFound,
  };
}
