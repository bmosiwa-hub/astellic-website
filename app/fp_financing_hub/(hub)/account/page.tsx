import { Flash, Notice, PageHeader, Panel, btnPrimary, inputCls } from "@/components/fp-hub/ui";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { changePassword } from "@/lib/fp-hub/admin-actions";
import { FP_ROLE_LABELS } from "@/lib/fp-hub/role-labels";

export const metadata = { title: "Your account" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; force?: string }> }) {
  const actor = await requireFpPage();
  const sp = await searchParams;
  const countries = actor.scope.allCountries ? "All countries" : `${actor.scope.countryIds.length} country workspace(s)`;
  return (
    <div className="max-w-xl">
      <PageHeader title="Your account" description={`${actor.name} · ${actor.email} · ${FP_ROLE_LABELS[actor.role]} · ${countries}`} />
      <Flash ok={sp.ok} err={sp.err} />
      {sp.force && !sp.err && (
        <div className="mb-6">
          <Notice tone="warn">Please replace your temporary password before continuing.</Notice>
        </div>
      )}
      <Panel title="Change password">
        <form action={changePassword} className="space-y-4">
          <div>
            <label htmlFor="current" className="block text-sm font-semibold text-brand-navy mb-1">
              Current (or temporary) password
            </label>
            <input id="current" name="current" type="password" required autoComplete="current-password" className={inputCls} />
          </div>
          <div>
            <label htmlFor="next" className="block text-sm font-semibold text-brand-navy mb-1">
              New password
            </label>
            <input id="next" name="next" type="password" required minLength={12} autoComplete="new-password" className={inputCls} />
            <p className="text-xs text-brand-muted mt-1">At least 12 characters. This changes your password for every Astellic system you use.</p>
          </div>
          <div>
            <label htmlFor="confirm" className="block text-sm font-semibold text-brand-navy mb-1">
              Confirm new password
            </label>
            <input id="confirm" name="confirm" type="password" required minLength={12} autoComplete="new-password" className={inputCls} />
          </div>
          <button type="submit" className={btnPrimary}>
            Change password
          </button>
        </form>
      </Panel>
    </div>
  );
}
