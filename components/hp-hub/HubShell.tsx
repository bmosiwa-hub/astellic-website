"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import HubFilterPanel, { type FilterPanelData } from "./HubFilterPanel";

/**
 * Wraps every public HP-Hub page with the "Find documents" panel: a sticky
 * left sidebar from tablet width up, and a "Find documents" bar under the
 * header on phones. The HP-Hub homepage has its own filter section, so it
 * gets neither. Decided in the browser from the current page, because the
 * shared layout isn't re-rendered when moving between pages.
 */
export default function HubShell({ data, children }: { data: FilterPanelData | null; children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const isHome = pathname.replace(/\/$/, "") === "/hp-hub";
  const showPanel = !!data && !isHome;

  return (
    <div className="bg-white md:flex md:items-stretch">
      {showPanel && (
        <aside aria-label="Find documents" className="hidden md:block w-64 lg:w-72 xl:w-80 shrink-0 bg-brand-light border-r border-gray-200">
          <div className="sticky top-[72px] max-h-[calc(100vh-72px)] overflow-y-auto px-5 lg:px-6 py-7">
            <h2 className="text-lg font-bold text-brand-navy mb-5">Find documents</h2>
            <Suspense>
              <HubFilterPanel data={data} idPrefix="side" />
            </Suspense>
          </div>
        </aside>
      )}

      <div className="flex-1 min-w-0">
        {showPanel && (
          <details className="md:hidden group/bar border-b border-gray-200 bg-brand-light">
            <summary className="flex items-center justify-between gap-3 cursor-pointer list-none px-4 h-12 text-brand-navy">
              <span className="flex items-center gap-2 font-semibold">
                <svg aria-hidden className="w-5 h-5 text-brand-gold" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 5h18M6 12h12M10 19h4" />
                </svg>
                Find documents
              </span>
              <span className="text-xs text-brand-muted group-open/bar:hidden">Search &amp; filter</span>
              <span aria-hidden className="hidden group-open/bar:inline text-brand-muted">
                ✕
              </span>
            </summary>
            <div className="px-4 pb-6 pt-2">
              <Suspense>
                <HubFilterPanel data={data} idPrefix="mobile" />
              </Suspense>
            </div>
          </details>
        )}
        {children}
      </div>
    </div>
  );
}
