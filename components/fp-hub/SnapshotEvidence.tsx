"use client";

import { useState } from "react";
import { SNAPSHOT_LEVELS } from "@/lib/fp-hub/snapshot";
import { btnPrimary, inputCls } from "./ui";

/** Choose the place an insight is about and download the vetted evidence for it. */
export default function SnapshotEvidence({ countries }: { countries: { name: string; vetted: number }[] }) {
  const [level, setLevel] = useState("COUNTRY");
  const [area, setArea] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const one = level === "COUNTRY";
  const named = level === "REGION" || level === "CONTINENT";

  async function download() {
    setBusy(true);
    setError(null);
    const q = new URLSearchParams({ level, ...(named ? { area } : {}) });
    if (level !== "GLOBAL") for (const c of chosen) q.append("countries", c);
    try {
      const r = await fetch(`/api/fp-hub/insights/evidence?${q}`);
      if (!r.ok) setError(r.status < 500 ? await r.text() : "The file couldn't be prepared. Try again.");
      else {
        const url = URL.createObjectURL(await r.blob());
        const a = document.createElement("a");
        a.href = url;
        a.download = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "fp-insight-evidence.txt";
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void download();
      }}
    >
      <label className="block max-w-xs">
        <span className="text-sm font-semibold text-brand-navy">Level</span>
        <select
          value={level}
          onChange={(e) => {
            setLevel(e.target.value);
            setChosen((c) => (e.target.value === "COUNTRY" ? c.slice(0, 1) : c));
            setError(null);
          }}
          className={inputCls}
        >
          {Object.entries(SNAPSHOT_LEVELS)
            .reverse()
            .map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
        </select>
      </label>
      {named && (
        <label className="block max-w-xs">
          <span className="text-sm font-semibold text-brand-navy">{level === "REGION" ? "Region" : "Continent"}</span>
          <input required value={area} onChange={(e) => setArea(e.target.value)} placeholder={level === "REGION" ? "e.g. Southern Africa" : "e.g. Africa"} maxLength={120} className={inputCls} />
        </label>
      )}
      {level === "GLOBAL" ? (
        <p className="text-sm text-brand-muted">Uses the global documents and those of every country in the hub.</p>
      ) : (
        <fieldset>
          <legend className="text-sm font-semibold text-brand-navy">{one ? "Country" : "Countries to include"}</legend>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
            {countries.map((c) => (
              <label key={c.name} className="flex items-center gap-2 text-sm">
                <input
                  type={one ? "radio" : "checkbox"}
                  name="snapshot-country"
                  checked={chosen.includes(c.name)}
                  onChange={(e) => setChosen(one ? [c.name] : e.target.checked ? [...chosen, c.name] : chosen.filter((x) => x !== c.name))}
                />
                {c.name}
                <span className="text-xs text-brand-muted">
                  ({c.vetted} vetted)
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-brand-muted">{one ? "Global documents add the parts that name the country." : "Global documents are always included."}</p>
        </fieldset>
      )}
      <button type="submit" disabled={busy} className={btnPrimary}>
        {busy ? "Preparing…" : "Download evidence"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
