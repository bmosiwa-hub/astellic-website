import { describe, expect, it } from "vitest";
import { checkSources, mayUseDoc, selectEntries, selectPassages, terms, type AskDoc, type AskEntry } from "@/lib/fp-hub/ask";
import { aiAssistAllowed } from "@/lib/fp-hub/permissions";
import { htmlToSegments } from "@/lib/fp-hub/web-text";

const doc = (ref: string, over: Partial<AskDoc> = {}): AskDoc => ({
  id: `id-${ref}`,
  ref,
  title: ref,
  publisher: null,
  year: null,
  country: "Malawi",
  confidential: false,
  aiProcessingAllowed: false,
  segments: [{ locatorType: "PAGE", locator: "p. 1", text: "The FP budget for FY2019/20 was MK 1.2 billion, of which 80% was released." }],
  ...over,
});

describe("which documents may go to the AI service", () => {
  it("allows public documents and authorised confidential ones only", () => {
    expect(mayUseDoc({ confidential: false, aiProcessingAllowed: false })).toBe(true);
    expect(mayUseDoc({ confidential: true, aiProcessingAllowed: true })).toBe(true);
    expect(mayUseDoc({ confidential: true, aiProcessingAllowed: false })).toBe(false);
  });

  it("never sends passages from an unauthorised confidential document", () => {
    const secret = doc("DOC-00009", { confidential: true, segments: [{ locatorType: "PAGE", locator: "p. 1", text: "Client figure 999" }] });
    const ps = selectPassages("client figure", [doc("DOC-00001"), secret]);
    expect(ps.map((p) => p.docRef)).toEqual(["DOC-00001"]);
  });
});

describe("passage selection", () => {
  it("sends everything when it fits", () => {
    expect(selectPassages("anything", [doc("DOC-00001"), doc("DOC-00002")])).toHaveLength(2);
  });

  it("prefers passages matching the question when over budget", () => {
    const filler = "x ".repeat(2000);
    const d = doc("DOC-00001", {
      segments: [
        { locatorType: "PAGE", locator: "p. 1", text: `Roads and bridges ${filler}` },
        { locatorType: "PAGE", locator: "p. 2", text: `Contraceptive commodity budget ${filler}` },
      ],
    });
    const ps = selectPassages("contraceptive commodity budget", [d], 4500);
    expect(ps.map((p) => p.locator)).toEqual(["p. 2"]);
  });

  it("drops rejected and superseded entries", () => {
    const e = (ref: string, status: string): AskEntry => ({ id: ref, ref, docRef: "DOC-00001", locator: "p. 1", summary: "s", quote: null, status, country: null });
    expect(selectEntries("q", [e("EV-1", "APPROVED"), e("EV-2", "REJECTED"), e("EV-3", "SUPERSEDED"), e("EV-4", "PENDING_REVIEW")]).map((x) => x.ref)).toEqual(["EV-1", "EV-4"]);
  });

  it("extracts search terms without stop words", () => {
    expect(terms("What is the FP budget for FY2019/20?")).toEqual(["fp", "budget", "fy2019/20"]);
  });
});

describe("checking cited quotes", () => {
  const passages = [{ docRef: "DOC-00001", locator: "p. 1", text: "The FP budget for FY2019/20 was MK 1.2 billion, of which 80% was released." }];
  const entries: AskEntry[] = [{ id: "e1", ref: "EV-00001", docRef: "DOC-00001", locator: "p. 1", summary: "FP budget FY2019/20", quote: "MK 1.2 billion", status: "PENDING_REVIEW", country: null }];
  const ids = new Map([["DOC-00001", "d1"]]);

  it("verifies a quote found in the named passage", () => {
    const [s] = checkSources([{ ref: "DOC-00001", locator: "p. 1", quote: "was MK 1.2 billion" }], passages, entries, ids);
    expect(s).toMatchObject({ verified: true, problem: null, targetId: "d1", kind: "document" });
  });

  it("flags a quote that is not in the text (e.g. an altered figure)", () => {
    const [s] = checkSources([{ ref: "DOC-00001", locator: "p. 1", quote: "was MK 1.5 billion" }], passages, entries, ids);
    expect(s.verified).toBe(false);
    expect(s.problem).toMatch(/not found/);
  });

  it("flags a document that was not provided", () => {
    const [s] = checkSources([{ ref: "DOC-00077", locator: "p. 1", quote: "anything at all" }], passages, entries, ids);
    expect(s).toMatchObject({ verified: false, kind: "unknown" });
  });

  it("corrects a wrong page when the quote is elsewhere in the same document", () => {
    const two = [...passages, { docRef: "DOC-00001", locator: "p. 2", text: "Releases were delayed." }];
    const [s] = checkSources([{ ref: "DOC-00001", locator: "p. 1", quote: "Releases were delayed" }], two, entries, ids);
    expect(s).toMatchObject({ verified: true, locator: "p. 2" });
  });

  it("checks evidence entries and carries their review status", () => {
    const [s] = checkSources([{ ref: "ev-00001", locator: "p. 1", quote: "MK 1.2 billion" }], passages, entries, ids);
    expect(s).toMatchObject({ ref: "EV-00001", verified: true, status: "PENDING_REVIEW", kind: "entry", targetId: "e1" });
  });
});

describe("AI permission for search and questions", () => {
  it("needs the server switch, a suitable role and the member's AI permission", () => {
    expect(aiAssistAllowed({ role: "ADMIN", aiUseAllowed: true }, false, "ask").ok).toBe(false);
    expect(aiAssistAllowed({ role: "ADMIN", aiUseAllowed: false }, true, "ask").ok).toBe(false);
    expect(aiAssistAllowed({ role: "READ_ONLY", aiUseAllowed: true }, true, "search").ok).toBe(false);
    expect(aiAssistAllowed({ role: "READ_ONLY", aiUseAllowed: true }, true, "ask").ok).toBe(true);
    expect(aiAssistAllowed({ role: "ANALYST", aiUseAllowed: true }, true, "search").ok).toBe(true);
  });
});

describe("reading web pages", () => {
  it("keeps the main text and drops scripts, menus and footers", () => {
    const html = `<html><head><title>FP Budget &amp; Brief</title><script>var x=1</script></head><body><nav>Home | About</nav>
      <main><h1>Budget</h1><p>Allocation was MK&nbsp;2.5 billion.</p><table><tr><td>2019</td><td>2.5</td></tr></table></main><footer>© 2024</footer></body></html>`;
    const { title, segments } = htmlToSegments(html);
    expect(title).toBe("FP Budget & Brief");
    const text = segments.map((s) => s.text).join("\n");
    expect(text).toContain("Allocation was MK 2.5 billion.");
    expect(text).toContain("2019 | 2.5");
    expect(text).not.toMatch(/var x|Home \| About|© 2024/);
    expect(segments[0]).toMatchObject({ locatorType: "SECTION", locator: "Section 1" });
  });

  it("splits long pages into labelled sections", () => {
    const html = `<main>${Array.from({ length: 300 }, (_, i) => `<p>Paragraph ${i} ${"word ".repeat(10)}</p>`).join("")}</main>`;
    const { segments } = htmlToSegments(html);
    expect(segments.length).toBeGreaterThan(1);
    expect(segments.map((s) => s.locator)).toEqual(segments.map((_, i) => `Section ${i + 1}`));
  });
});
