"use client";

/** Prints the page or saves it as a PDF, with every quote opened first so the evidence prints too. */
export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => {
        document.querySelectorAll<HTMLDetailsElement>("details[data-evidence]").forEach((d) => (d.open = true));
        window.print();
      }}
      className="h-9 rounded border border-brand-navy px-4 text-sm font-semibold text-brand-navy hover:bg-brand-light print:hidden"
    >
      Print or save as PDF
    </button>
  );
}
