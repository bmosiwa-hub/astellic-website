import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import HubNav from "@/components/fp-hub/HubNav";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";
import { can } from "@/lib/fp-hub/permissions";
import { countryLabel, visibleCountries } from "@/lib/fp-hub/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "FP Financing Hub", template: "%s | FP Financing Hub" },
  robots: { index: false, follow: false },
};

const ROLE_LABEL = { ADMIN: "Administrator", ANALYST: "Researcher / Analyst", REVIEWER: "Reviewer", READ_ONLY: "Read-only" } as const;

/** Modules not yet built. Listed so users know they are coming; they are not links. */
const UPCOMING = ["Cross-country"];

export default async function FpHubLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireFpPage();

  // Accounts created with a temporary password must change it first.
  const user = await prisma.user.findUnique({ where: { id: actor.userId }, select: { mustChangePassword: true } });
  const pathname = (await headers()).get("x-pathname") ?? "";
  if (user?.mustChangePassword && pathname !== `${FP_BASE_PATH}/account`) redirect(`${FP_BASE_PATH}/account?force=1`);

  const countries = await visibleCountries(actor.scope);
  const admin = [
    { href: `${FP_BASE_PATH}/account`, label: "Your account" },
    ...(can(actor.role, "country.manage") ? [{ href: `${FP_BASE_PATH}/admin/countries`, label: "Country workspaces" }] : []),
    ...(can(actor.role, "reference.manage") ? [{ href: `${FP_BASE_PATH}/admin/reference`, label: "Funding sources & agents" }] : []),
    ...(can(actor.role, "members.manage") ? [{ href: `${FP_BASE_PATH}/admin/members`, label: "Members & access" }] : []),
  ];

  return (
    <div className="min-h-screen bg-gray-50 lg:flex">
      <HubNav
        countries={countries.map((c) => ({ id: c.id, label: countryLabel(c), isPilot: c.isPilot }))}
        admin={admin}
        upcoming={UPCOMING}
        canLoad={can(actor.role, "evidence.vet")}
        user={{ name: actor.name, role: ROLE_LABEL[actor.role] }}
      />
      <main className="flex-1 min-w-0 px-4 sm:px-8 py-8 max-w-[1400px]">{children}</main>
    </div>
  );
}
