import CreateAccountForm from "@/components/fp-hub/CreateAccountForm";
import { Flash, Notice, PageHeader, Panel, Pill, btnPrimary, btnSecondary, fmtDate, inputCls } from "@/components/fp-hub/ui";
import { fpAiConfigured, fpAiModel } from "@/lib/fp-hub/ai-extract";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { requireFpPage } from "@/lib/fp-hub/auth";
import { grantMember, updateMember } from "@/lib/fp-hub/admin-actions";
import { countryLabel } from "@/lib/fp-hub/queries";
import { FP_ROLE_LABELS } from "@/lib/fp-hub/role-labels";

export const metadata = { title: "Members & access" };

function RoleSelect({ value }: { value?: string }) {
  return (
    <select name="role" defaultValue={value ?? "READ_ONLY"} className={inputCls} aria-label="Role">
      {Object.entries(FP_ROLE_LABELS).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
}

export default async function MembersPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const actor = await requireFpPage("members.manage");
  const sp = await searchParams;
  const [members, countries] = await Promise.all([
    prisma.fpMember.findMany({
      orderBy: [{ active: "desc" }, { role: "asc" }],
      include: { user: { select: { name: true, email: true, lastLoginAt: true } }, countryAccess: { select: { countryId: true } } },
    }),
    prisma.fpCountry.findMany({ where: { archived: false }, orderBy: { sortOrder: "asc" } }),
  ]);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Members & access"
        description="FP Hub access is separate from Astelfin and HP-Hub. Members only see the countries assigned to them. AI use is off for everyone until you enable it, and only for documents the client has authorised."
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Notice tone="info">
        AI extraction on this server: {fpAiConfigured() ? <>switched on (model {fpAiModel()})</> : <>switched off (FP_HUB_AI_ENABLED is not true, or no ANTHROPIC_API_KEY)</>}. It also needs
        &ldquo;May run AI extraction&rdquo; ticked for the person below, and the client&rsquo;s authorisation recorded on each document.
      </Notice>

      <div className="space-y-4">
        {members.map((m) => {
          const assigned = new Set(m.countryAccess.map((a) => a.countryId));
          return (
            <Panel
              key={m.id}
              title={m.user.name}
              actions={
                <div className="flex items-center gap-2">
                  {m.id === actor.memberId && <Pill tone="blue">You</Pill>}
                  {!m.active && <Pill>Inactive</Pill>}
                  <span className="text-xs text-brand-muted">Last sign-in {fmtDate(m.user.lastLoginAt, true)}</span>
                </div>
              }
            >
              <div id={`m-${m.id}`} className="scroll-mt-6" />
              <p className="text-xs text-brand-muted -mt-2 mb-4">{m.user.email}</p>
              <form action={updateMember} className="space-y-4">
                <input type="hidden" name="id" value={m.id} />
                <div className="flex flex-wrap items-center gap-5">
                  <div className="w-56">
                    <RoleSelect value={m.role} />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="active" defaultChecked={m.active} /> Active
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="aiUseAllowed" defaultChecked={m.aiUseAllowed} /> May use AI (search online, ask the evidence, extraction)
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="allCountries" defaultChecked={m.allCountries} /> All countries
                  </label>
                </div>
                <fieldset>
                  <legend className="text-xs font-semibold text-brand-navy mb-2">Country workspaces (ignored when &ldquo;All countries&rdquo; is ticked)</legend>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {countries.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="countryIds" value={c.id} defaultChecked={assigned.has(c.id)} /> {countryLabel(c)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button className={btnSecondary}>Save member</button>
              </form>
            </Panel>
          );
        })}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="Grant access to an existing account">
          <form action={grantMember} className="space-y-3">
            <input name="email" type="email" required placeholder="Email of an existing Astellic account" className={inputCls} aria-label="Email" />
            <RoleSelect />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="allCountries" /> All countries
            </label>
            <button className={btnPrimary}>Grant access</button>
          </form>
        </Panel>
        <Panel title="Create a hub-only account">
          <CreateAccountForm />
        </Panel>
      </div>
    </div>
  );
}
