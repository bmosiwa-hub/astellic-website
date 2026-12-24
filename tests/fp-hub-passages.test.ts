import { describe, expect, it } from "vitest";
import { checkSources, norm, renderContext, selectPassages, terms, type EvidenceDoc } from "@/lib/fp-hub/passages";
import { htmlToSegments } from "@/lib/fp-hub/web-text";

const doc = (ref: string, over: Partial<EvidenceDoc> = {}): EvidenceDoc => ({
  id: `id-${ref}`,
  ref,
  title: ref,
  publisher: null,
  year: null,
  country: "Malawi",
  confidential: false,
  segments: [{ locatorType: "PAGE", locator: "p. 1", text: "The FP budget for FY2019/20 was MK 1.2 billion, of which 80% was released." }],
  ...over,
});

describe("confidential documents", () => {
  it("never sends passages from a confidential document, whatever the budget", () => {
    const secret = doc("DOC-00009", { confidential: true, segments: [{ locatorType: "PAGE", locator: "p. 1", text: "Client figure 999" }] });
    const ps = selectPassages("client figure", [doc("DOC-00001"), secret]);
    expect(ps.map((p) => p.docRef)).toEqual(["DOC-00001"]);
    expect(selectPassages("client figure", [secret], 1)).toEqual([]);
    expect(renderContext(ps, [doc("DOC-00001"), secret])).not.toContain("DOC-00009");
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

  it("extracts search terms without stop words", () => {
    expect(terms("What is the FP budget for FY2019/20?")).toEqual(["fp", "budget", "fy2019/20"]);
  });
});

describe("checking cited quotes", () => {
  const passages = [{ docRef: "DOC-00001", locator: "p. 1", text: "The FP budget for FY2019/20 was MK 1.2 billion, of which 80% was released." }];

  it("verifies a quote found in the named passage", () => {
    const [s] = checkSources([{ ref: "DOC-00001", locator: "p. 1", quote: "was MK 1.2 billion" }], passages);
    expect(s).toMatchObject({ verified: true, problem: null });
  });

  it("flags a quote that is not in the text (e.g. an altered figure)", () => {
    const [s] = checkSources([{ ref: "DOC-00001", locator: "p. 1", quote: "was MK 1.5 billion" }], passages);
    expect(s.verified).toBe(false);
    expect(s.problem).toMatch(/not found/);
  });

  it("flags a document that was not provided", () => {
    const [s] = checkSources([{ ref: "DOC-00077", locator: "p. 1", quote: "anything at all" }], passages);
    expect(s).toMatchObject({ verified: false });
  });

  it("corrects a wrong page when the quote is elsewhere in the same document", () => {
    const two = [...passages, { docRef: "DOC-00001", locator: "p. 2", text: "Releases were delayed." }];
    const [s] = checkSources([{ ref: "DOC-00001", locator: "p. 1", quote: "Releases were delayed" }], two);
    expect(s).toMatchObject({ verified: true, locator: "p. 2" });
  });
});

describe("text matching", () => {
  it("ignores spacing and typographic differences", () => {
    expect(norm("  A “B”  –  c ")).toBe('a "b" - c');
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
