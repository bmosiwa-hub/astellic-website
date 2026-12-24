import type { Metadata } from "next";
import { fpHubIndexable } from "@/lib/fp-hub/public";

export function generateMetadata(): Metadata {
  return {
    title: {
      default: "Family Planning Financing Intelligence Hub | Astellic",
      template: "%s | FP Financing Hub | Astellic",
    },
    description:
      "Insights on how family planning is financed, drawn from vetted evidence on budgets, spending, donor funding and contraceptive supplies, with every source shown.",
    openGraph: { siteName: "Astellic", type: "website" },
    // Before launch: keep the hub out of search engines (FP_HUB_INDEXING).
    ...(fpHubIndexable() ? {} : { robots: { index: false, follow: false } }),
  };
}

export default function FpPublicLayout({ children }: { children: React.ReactNode }) {
  return <div className="bg-white">{children}</div>;
}
