import { inputCls, textareaCls } from "@/components/fp-hub/ui";
import { RECOMMENDATION_AREAS } from "@/lib/fp-hub/constants";
import { LEVEL_LABELS, TIMEFRAME_LABELS } from "@/lib/fp-hub/recommendations";

type Rec = Partial<Record<string, string | null>>;

function T({ name, label, v, rows = 2, required, hint }: { name: string; label: string; v: Rec; rows?: number; required?: boolean; hint?: string }) {
  return (
    <label className="block sm:col-span-2">
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      <textarea name={name} defaultValue={v[name] ?? ""} rows={rows} required={required} maxLength={4000} className={textareaCls} />
      {hint && <span className="block text-[11px] text-brand-muted mt-0.5">{hint}</span>}
    </label>
  );
}
function S({ name, label, v, options }: { name: string; label: string; v: Rec; options: Record<string, string> }) {
  return (
    <label>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      <select name={name} defaultValue={v[name] ?? ""} className={inputCls}>
        <option value="">Not assessed</option>
        {Object.entries(options).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Recommendation fields (server-rendered, used inside ActionForm). */
export default function RecommendationFields({ v, countries, members }: { v: Rec; countries?: { id: string; label: string }[]; members: { id: string; name: string }[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      {countries && (
        <label>
          <span className="block text-xs font-semibold text-brand-navy mb-1">Country</span>
          <select name="countryId" defaultValue={v.countryId ?? ""} required className={inputCls}>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <span className="block text-xs font-semibold text-brand-navy mb-1">Area</span>
        <select name="area" defaultValue={v.area ?? ""} required className={inputCls}>
          <option value="" disabled>
            Choose…
          </option>
          {Object.entries(RECOMMENDATION_AREAS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <T name="problem" label="Problem identified" v={v} required rows={3} hint="What the evidence shows. Link the evidence entries after saving." />
      <T name="action" label="Recommended action" v={v} required rows={3} />
      <T name="rationale" label="Rationale" v={v} />
      <label>
        <span className="block text-xs font-semibold text-brand-navy mb-1">Responsible institution</span>
        <input name="responsibleInstitution" defaultValue={v.responsibleInstitution ?? ""} maxLength={300} className={inputCls} />
      </label>
      <label>
        <span className="block text-xs font-semibold text-brand-navy mb-1">Supporting institutions</span>
        <input name="supportingInstitutions" defaultValue={v.supportingInstitutions ?? ""} maxLength={500} className={inputCls} />
      </label>
      <T name="financingImplications" label="Financing implications" v={v} hint="Cite financing records (FIN-…) rather than restating figures." />
      <T name="advocacyEntryPoint" label="Advocacy entry point" v={v} />
      <div className="grid gap-4 sm:col-span-2 sm:grid-cols-4">
        <S name="politicalFeasibility" label="Political feasibility" v={v} options={LEVEL_LABELS} />
        <S name="technicalFeasibility" label="Technical feasibility" v={v} options={LEVEL_LABELS} />
        <S name="financialRealism" label="Financial realism" v={v} options={LEVEL_LABELS} />
        <S name="priority" label="Priority" v={v} options={LEVEL_LABELS} />
      </div>
      <T name="equityImplications" label="Equity implications" v={v} />
      <S name="timeframe" label="Timeframe" v={v} options={TIMEFRAME_LABELS} />
      <label>
        <span className="block text-xs font-semibold text-brand-navy mb-1">Owner in the team</span>
        <select name="ownerId" defaultValue={v.ownerId ?? ""} className={inputCls}>
          <option value="">Not assigned</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <T name="risks" label="Risks" v={v} />
      <T name="successIndicator" label="Indicator of success" v={v} rows={1} />
    </div>
  );
}
