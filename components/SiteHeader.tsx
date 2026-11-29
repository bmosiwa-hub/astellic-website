"use client";

import { usePathname } from "next/navigation";
import Header from "@/components/Header";
import HubHeader from "@/components/hp-hub/HubHeader";

/**
 * Picks the header from the current page *in the browser*, so it is always
 * right after client-side navigation (the root layout itself isn't re-rendered
 * when moving between pages). Public HP-Hub pages get the slim HP-Hub header;
 * every other page gets the normal Astellic site header.
 */
export default function SiteHeader() {
  const pathname = usePathname() ?? "";
  const isHpPublic = !pathname.startsWith("/hp-hub/admin") && (pathname === "/hp-hub" || pathname.startsWith("/hp-hub/"));
  return isHpPublic ? <HubHeader pathname={pathname} /> : <Header />;
}
