import { inputCls, textareaCls } from "@/components/fp-hub/ui";
import { BASIS_LABELS, CATEGORY_LABELS, POSITION_LABELS } from "@/lib/fp-hub/stakeholders";

type V = Partial<Record<string, string | number | boolean | null>>;
const s = (v: unknown) => (v == null ? "" : String(v));

function Opt({ name, label, v, options, empty }: { name: string; label: string; v: V; options: Record<string, string>; empty?: string }) {
  return (
    <label>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      <select name={name} defaultValue={s(v[name])} className={inputCls}>
        {empty !== undefined && <option value="">{empty}</option>}
        {Object.entries(options).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
function Txt({ name, label, v }: { name: string; label: string; v: V }) {
  return (
    <label className="block sm:col-span-2">
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      <textarea name={name} defaultValue={s(v[name])} rows={2} maxLength={2000} className={textareaCls} />
    </label>
  );
}

const SCALE = { "1": "1 · Very low", "2": "2 · Low", "3": "3 · Moderate", "4": "4 · High", "5": "5 · Very high" };

/** Stakeholder fields (server-rendered, used inside ActionForm). */
export default function StakeholderFields({ v, countryId }: { v: V; countryId?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {v.id && <input type="hidden" name="id" value={s(v.id)} />}
      {countryId && <input type="hidden" name="countryId" value={countryId} />}
      <label>
        <span className="block text-xs font-semibold text-brand-navy mb-1">Name or role</span>
        <input name="name" defaultValue={s(v.name)} required maxLength={200} className={inputCls} />
      </label>
      <label>
        <span className="block text-xs font-semibold text-brand-navy mb-1">Institution</span>
        <input name="institution" defaultValue={s(v.institution)} maxLength={200} className={inputCls} />
      </label>
      <Opt name="category" label="Category" v={v} options={CATEGORY_LABELS} />
      <label className="flex items-center gap-2 text-sm self-end pb-2">
        <input type="checkbox" name="confidential" defaultChecked={!!v.confidential} />
        Confidential (hidden from read-only members and left out of exports)
      </label>
      <Txt name="mandate" label="Mandate" v={v} />
      <Txt name="decisionAuthority" label="Decision-making authority over FP financing" v={v} />
      <Opt name="influence" label="Influence over FP financing" v={v} options={SCALE} empty="Not yet assessed" />
      <Opt name="interest" label="Interest in FP financing" v={v} options={SCALE} empty="Not yet assessed" />
      <Opt name="position" label="Position on FP financing" v={v} options={POSITION_LABELS} empty="Not established" />
      <Opt name="positionBasis" label="Basis for the position" v={v} options={BASIS_LABELS} />
      <Txt name="incentives" label="Incentives" v={v} />
      <Txt name="barriers" label="Barriers" v={v} />
      <Txt name="opportunities" label="Opportunities" v={v} />
      <Txt name="advocacyRelevance" label="Relevance for advocacy" v={v} />
      <Txt name="engagementStrategy" label="Engagement strategy" v={v} />
      <p className="sm:col-span-2 text-[11px] text-brand-muted">
        A position is “documented” only with linked, validated evidence. Otherwise record it as an analytical hypothesis; it is labelled as such everywhere.
      </p>
    </div>
  );
}
