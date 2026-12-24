/** Who may see a snapshot in the portal (server-only). */
import type { FpActor } from "./auth";
import { insightScopes } from "./insight-engine";
import { canAccessCountry } from "./permissions";

/** Members limited to some countries see snapshots that draw on those countries only. */
export async function visibleTo(actor: FpActor): Promise<(s: { countries: string[] }) => boolean> {
  if (actor.scope.allCountries) return () => true;
  const mine = new Set((await insightScopes()).filter((c) => c.countryId && canAccessCountry(actor.scope, c.countryId)).map((c) => c.name));
  return (s) => s.countries.every((c) => mine.has(c));
}

export async function canSeeSnapshot(actor: FpActor, s: { countries: string[] }): Promise<boolean> {
  return (await visibleTo(actor))(s);
}
