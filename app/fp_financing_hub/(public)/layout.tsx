import type { Metadata } from "next";
import { fpHubIndexable } from "@/lib/fp-hub/public";

export function generateMetadata(): Metadata {
  return {
    title: {
      default: "Family Planning Financing Evidence Library | Astellic",
      template: "%s | FP Financing Evidence | Astellic",
    },
    description:
      "Source documents on family planning financing, with links to the originals and the evidence Astellic's analysts have recorded and validated from them.",
    openGraph: { siteName: "Astellic", type: "website" },
    // Before launch: keep the library out of search engines (FP_HUB_INDEXING).
    ...(fpHubIndexable() ? {} : { robots: { index: false, follow: false } }),
  };
}

export default function FpPublicLayout({ children }: { children: React.ReactNode }) {
  return <div className="bg-white">{children}</div>;
}
