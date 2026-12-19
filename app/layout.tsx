import type { Metadata } from "next";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import Footer from "@/components/Footer";
import CookieBanner from "@/components/CookieBanner";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: {
    default: "Astellic | Research. Advisory. Implementation.",
    template: "%s | Astellic",
  },
  description:
    "Astellic is a specialist African health-policy and systems-strengthening advisory firm working at the intersection of evidence, policy, and delivery.",
  metadataBase: new URL("https://astellic.com"),
  icons: {
    icon: [
      { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/favicon-48.png", sizes: "any" },
    ],
    apple: { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headersList = await headers();
  const pathname = headersList.get("x-pathname") ?? "";
  const isFinance = pathname.startsWith("/astelfin_26");
  const isHerVoice = pathname.startsWith("/hervoice_26");
  // HP-Hub's admin portal has its own shell; the public HP-Hub pages use the site chrome.
  const isHpAdmin = pathname.startsWith("/hp-hub/admin");
  // The FP Financing Hub portal has its own shell; its public library uses the site chrome.
  const isFpHub = pathname === "/fp_financing_hub/portal" || pathname.startsWith("/fp_financing_hub/portal/");
  const isStandalone = isFinance || isHerVoice || isHpAdmin || isFpHub;

  return (
    <html lang="en">
      <body className={isFinance ? "flex min-h-screen bg-gray-50" : isHerVoice ? "min-h-screen" : "flex flex-col min-h-screen"}>
        {/* Chooses the HP-Hub or site header from the current page, in the browser. */}
        {!isStandalone && <SiteHeader />}
        {isStandalone ? children : <main className="flex-1">{children}</main>}
        {!isStandalone && <Footer />}
        {!isStandalone && <CookieBanner />}
      </body>
    </html>
  );
}
