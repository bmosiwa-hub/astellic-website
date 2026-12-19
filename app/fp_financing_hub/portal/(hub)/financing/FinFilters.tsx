import { inputCls } from "@/components/fp-hub/ui";
import { FP_BASE_PATH } from "@/lib/fp-hub/constants";

export function Select({ name, value, label, options, all = "All" }: { name: string; value?: string; label: string; options: [string, string][]; all?: string | null }) {
  return (
    <label>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      <select name={name} defaultValue={value ?? ""} className={inputCls}>
        {all !== null && <option value="">{all}</option>}
        {options.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}

export const STATUS_OPTIONS: [string, string][] = [
  ["current", "Current (not superseded)"],
  ["validated", "Validated only"],
  ["pending", "Awaiting review"],
  ["REJECTED", "Rejected"],
  ["SUPERSEDED", "Superseded"],
  ["all", "Everything"],
];

export function Tabs({ active }: { active: "records" | "requirements" }) {
  const cls = (on: boolean) => `px-3 py-2 text-sm border-b-2 ${on ? "border-brand-navy font-semibold text-brand-navy" : "border-transparent text-brand-muted hover:text-brand-navy"}`;
  return (
    <nav className="flex gap-2 border-b border-gray-200" aria-label="Financing database">
      <a href={`${FP_BASE_PATH}/financing`} className={cls(active === "records")} aria-current={active === "records" ? "page" : undefined}>
        Financing records
      </a>
      <a href={`${FP_BASE_PATH}/financing/requirements`} className={cls(active === "requirements")} aria-current={active === "requirements" ? "page" : undefined}>
        Costed requirements
      </a>
    </nav>
  );
}
