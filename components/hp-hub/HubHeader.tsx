import Image from "next/image";
import Link from "next/link";

/**
 * Slim header for the public HP-Hub pages (replaces the Astellic site header
 * there): the Astellic logo with an "HP-Hub" label, a link to the HP-Hub
 * homepage and a link back to the main Astellic website. Same navy, height
 * and stickiness as the site header, so sticky elements line up beneath it.
 */
export default function HubHeader({ pathname }: { pathname: string }) {
  const onHome = pathname.replace(/\/$/, "") === "/hp-hub";
  return (
    <header className="bg-brand-navy text-white sticky top-0 z-50 shadow-[0_2px_16px_rgba(0,0,0,0.25)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[72px] flex items-center justify-between gap-4">
        <Link href="/hp-hub" className="flex items-center gap-3 min-w-0" aria-label="HP-Hub home">
          <Image src="/logo.png" alt="Astellic" width={160} height={52} className="object-contain h-10 sm:h-12 w-auto shrink-0" priority />
          <span className="hidden sm:block h-8 w-px bg-white/20" aria-hidden />
          <span className="hidden sm:block font-bold tracking-tight text-brand-gold whitespace-nowrap">HP-Hub</span>
        </Link>
        <nav aria-label="HP-Hub" className="flex items-center gap-4 sm:gap-6 text-sm font-semibold">
          <Link
            href="/hp-hub"
            aria-current={onHome ? "page" : undefined}
            className={`py-2 transition-colors ${onHome ? "text-brand-gold" : "text-gray-200 hover:text-white"}`}
          >
            Home
          </Link>
          <Link
            href="/"
            className="inline-flex items-center h-9 px-3 sm:px-4 rounded border border-white/30 text-white hover:bg-white/10 transition-colors whitespace-nowrap"
          >
            <span className="sm:hidden">Astellic.com</span>
            <span className="hidden sm:inline">Main Astellic Website</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
