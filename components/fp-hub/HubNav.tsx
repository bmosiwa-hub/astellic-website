"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";

const BASE = FP_BASE_PATH;

export interface HubNavProps {
  countries: { id: string; label: string; isPilot: boolean }[];
  admin: { href: string; label: string }[];
  upcoming: string[];
  /** May load prepared files (administrators). */
  canLoad: boolean;
  user: { name: string; role: string };
}

export default function HubNav({ countries, admin, upcoming, canLoad, user }: HubNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => (href === BASE ? pathname === BASE : pathname === href || pathname.startsWith(href + "/"));
  const currentCountry = countries.find((c) => pathname.startsWith(`${BASE}/countries/${c.id}`))?.id ?? "";

  const link = (href: string, label: string, extra?: string) => (
    <Link
      key={href}
      href={href}
      onClick={() => setOpen(false)}
      aria-current={isActive(href) ? "page" : undefined}
      className={`flex items-center justify-between gap-2 rounded px-3 py-2 text-sm transition-colors ${
        isActive(href) ? "bg-white/10 text-white font-semibold" : "text-gray-300 hover:text-white hover:bg-white/5"
      }`}
    >
      <span className="truncate">{label}</span>
      {extra && <span className="text-[10px] uppercase tracking-wider text-brand-gold">{extra}</span>}
    </Link>
  );

  const body = (
    <>
      <label htmlFor="fp-country" className="block px-3 text-[11px] uppercase tracking-[0.16em] text-gray-400 mb-1.5">
        Country workspace
      </label>
      <select
        id="fp-country"
        value={currentCountry}
        onChange={(e) => {
          setOpen(false);
          if (e.target.value) router.push(`${BASE}/countries/${e.target.value}`);
        }}
        className="w-full h-9 rounded bg-white/10 text-white text-sm px-2 border border-white/15 mb-5 [&>option]:text-brand-navy"
      >
        <option value="">Select a country…</option>
        {countries.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
            {c.isPilot ? " (pilot)" : ""}
          </option>
        ))}
      </select>

      <nav aria-label="Hub" className="space-y-0.5">
        {link(BASE, "Dashboard")}
        {link(`${BASE}/discovery`, "Vet evidence")}
        {link(`${BASE}/documents/new`, "Upload evidence")}
        {link(`${BASE}/summaries`, "Evidence summaries")}
        {link(`${BASE}/insights`, "Insights")}
        {canLoad && link(`${BASE}/load`, "Load files")}
        {link(`${BASE}/ask`, "Ask the evidence")}
        {link(`${BASE}/search`, "Search online")}
        {link(`${BASE}/documents`, "All evidence")}
      </nav>

      <p className="px-3 mt-6 mb-1.5 text-[11px] uppercase tracking-[0.16em] text-gray-400">Assessment tools</p>
      <nav aria-label="Assessment tools" className="space-y-0.5">
        {link(`${BASE}/evidence`, "Evidence register")}
        {link(`${BASE}/review`, "Review queue")}
        {link(`${BASE}/financing`, "Financing database")}
        {link(`${BASE}/analytics`, "Financing analytics")}
        {link(`${BASE}/roadmap`, "Roadmap assessment")}
        {link(`${BASE}/stakeholders`, "Stakeholders")}
        {link(`${BASE}/recommendations`, "Recommendations")}
        {link(`${BASE}/reports`, "Reports")}
      </nav>

      <p className="px-3 mt-6 mb-1.5 text-[11px] uppercase tracking-[0.16em] text-gray-400">Countries</p>
      <nav aria-label="Countries" className="space-y-0.5">
        {countries.length === 0 && <p className="px-3 text-xs text-gray-400">No workspaces assigned to you.</p>}
        {countries.map((c) => link(`${BASE}/countries/${c.id}`, c.label, c.isPilot ? "pilot" : undefined))}
      </nav>

      {upcoming.length > 0 && (
        <>
          <p className="px-3 mt-6 mb-1.5 text-[11px] uppercase tracking-[0.16em] text-gray-400">Modules in build</p>
          <ul className="space-y-0.5" aria-label="Modules not yet available">
            {upcoming.map((u) => (
              <li key={u} className="px-3 py-1.5 text-sm text-gray-500 cursor-default" title="Not yet available">
                {u}
              </li>
            ))}
          </ul>
        </>
      )}

      {admin.length > 0 && (
        <>
          <p className="px-3 mt-6 mb-1.5 text-[11px] uppercase tracking-[0.16em] text-gray-400">Administration</p>
          <nav aria-label="Administration" className="space-y-0.5">
            {admin.map((a) => link(a.href, a.label))}
          </nav>
        </>
      )}

      <div className="border-t border-white/10 pt-4 mt-6">
        <p className="text-sm text-white font-semibold truncate">{user.name}</p>
        <p className="text-xs text-gray-400">{user.role}</p>
        <button type="button" onClick={() => signOut({ callbackUrl: `${BASE}/login` })} className="mt-3 text-xs text-gray-300 hover:text-white">
          Sign out
        </button>
      </div>
    </>
  );

  const brand = (
    <Link href={BASE} className="block">
      <span className="block text-white font-bold leading-tight">FP Financing Hub</span>
      <span className="block text-[11px] uppercase tracking-[0.18em] text-brand-gold mt-0.5">Astellic</span>
    </Link>
  );

  return (
    <>
      <div className="lg:hidden flex items-center justify-between bg-brand-navy text-white px-4 h-14 sticky top-0 z-40">
        {brand}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="fp-nav-mobile"
          className="text-sm font-semibold px-3 py-1.5 rounded border border-white/20"
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
      {open && (
        <div id="fp-nav-mobile" className="lg:hidden bg-brand-navy px-4 pb-6 pt-3 sticky top-14 z-40 max-h-[calc(100vh-3.5rem)] overflow-y-auto">
          {body}
        </div>
      )}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-brand-navy px-4 py-6 sticky top-0 h-screen overflow-y-auto">
        <div className="px-3 mb-6">{brand}</div>
        {body}
      </aside>
    </>
  );
}
