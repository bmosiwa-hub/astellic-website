import type { Metadata } from "next";
import "./globals.css";
import Header from "@/components/Header";
import HubHeader from "@/components/hp-hub/HubHeader";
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
  const isStandalone = isFinance || isHerVoice || isHpAdmin;
  // Public HP-Hub pages get their own slim header (HP-Hub home + main site).
  const isHpPublic = !isHpAdmin && (pathname === "/hp-hub" || pathname.startsWith("/hp-hub/"));

  return (
    <html lang="en">
      <body className={isFinance ? "flex min-h-screen bg-gray-50" : isHerVoice ? "min-h-screen" : "flex flex-col min-h-screen"}>
        {!isStandalone && (isHpPublic ? <HubHeader pathname={pathname} /> : <Header />)}
        {isStandalone ? children : <main className="flex-1">{children}</main>}
        {!isStandalone && <Footer />}
        {!isStandalone && <CookieBanner />}
      </body>
    </html>
  );
}
