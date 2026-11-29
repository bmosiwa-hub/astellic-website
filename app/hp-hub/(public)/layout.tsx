import type { Metadata } from "next";
import HubShell from "@/components/hp-hub/HubShell";
import { HP_HUB_NAME } from "@/lib/hp-hub/constants";
import { getFilterPanelProps } from "@/lib/hp-hub/queries";
import { hpHubIndexable } from "@/lib/hp-hub/visibility";

export function generateMetadata(): Metadata {
  return {
    title: {
      default: `${HP_HUB_NAME} (HP-Hub) | Astellic`,
      template: "%s | HP-Hub | Astellic",
    },
    description:
      "Discover health policies, strategies, guidelines, research and reports from Malawi and across Africa. A curated resource for researchers, policymakers, practitioners and development partners.",
    openGraph: { siteName: `${HP_HUB_NAME}, Astellic`, type: "website" },
    // Pre-launch: keep HP-Hub out of search engines (see hpHubIndexable).
    ...(hpHubIndexable() ? {} : { robots: { index: false, follow: false } }),
  };
}

/**
 * Every public HP-Hub page except the homepage gets the "Find documents"
 * panel (see HubShell, which decides per page in the browser).
 */
export default async function HpHubPublicLayout({ children }: { children: React.ReactNode }) {
  const data = await getFilterPanelProps();
  return <HubShell data={data}>{children}</HubShell>;
}
