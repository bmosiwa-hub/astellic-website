"use client";

import { startTransition, useActionState } from "react";
import Uploader from "./Uploader";
import { createDocument, updateDocument, type FormState } from "@/lib/fp-hub/evidence-actions";
import { DOC_TYPE_LABELS, THEMES } from "@/lib/fp-hub/constants";

const input =
  "w-full h-10 rounded border border-gray-300 bg-white px-3 text-sm text-brand-navy focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none";

export interface DocInitial {
  id: string;
  countryId: string | null;
  title: string;
  publisher: string | null;
  publicationDate: string; // yyyy-mm-dd or ""
  publicationYear: number | null;
  reportingPeriod: string | null;
  docType: string;
  themes: string[];
  sourceUrl: string | null;
  notes: string | null;
  confidential: boolean;
  aiProcessingAllowed: boolean;
  aiConsentNote: string | null;
}

function F({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className="block text-xs font-semibold text-brand-navy mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-brand-muted mt-1">{hint}</span>}
    </label>
  );
}

export default function DocumentForm({
  countries,
  uploadPrefix,
  canAuthoriseAi,
  initial,
  defaultCountryId,
}: {
  countries: { id: string; label: string }[];
  uploadPrefix: string;
  canAuthoriseAi: boolean;
  initial?: DocInitial;
  defaultCountryId?: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(initial ? updateDocument : createDocument, {});
  const v = initial;
  return (
    <form
      // Submitted by hand: React resets a form after an action, which would wipe the entries when the server reports a problem.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-5">
      {v && <input type="hidden" name="id" value={v.id} />}
      {!v && <Uploader prefix={uploadPrefix} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <F label="Title (as on the document)" wide>
          <input name="title" required maxLength={500} defaultValue={v?.title} className={input} />
        </F>
        <F label="Country">
          <select name="countryId" defaultValue={v ? (v.countryId ?? "") : (defaultCountryId ?? "")} className={input}>
            <option value="">Cross-country / global</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </F>
        <F label="Document type">
          <select name="docType" required defaultValue={v?.docType ?? ""} className={input}>
            <option value="" disabled>
              Choose…
            </option>
            {Object.entries(DOC_TYPE_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </F>
        <F label="Publisher / source organisation">
          <input name="publisher" maxLength={300} defaultValue={v?.publisher ?? ""} className={input} />
        </F>
        <F label="Financial or reporting period" hint="As written in the document, e.g. FY2023/24 or Jan–Dec 2023">
          <input name="reportingPeriod" maxLength={100} defaultValue={v?.reportingPeriod ?? ""} className={input} />
        </F>
        <F label="Publication date" hint="Only if the full date is stated">
          <input name="publicationDate" type="date" defaultValue={v?.publicationDate ?? ""} className={input} />
        </F>
        <F label="…or publication year" hint="Use when only the year is known">
          <input name="publicationYear" inputMode="numeric" maxLength={4} pattern="\d{4}" defaultValue={v && !v.publicationDate && v.publicationYear ? v.publicationYear : ""} className={input} />
        </F>
        <F label="Web link" hint={v ? "Required if the document has no file" : "Required if you don't upload a file. The page or PDF text is read from the link."} wide>
          <input name="sourceUrl" type="url" maxLength={2000} defaultValue={v?.sourceUrl ?? ""} placeholder="https://" className={input} />
        </F>
      </div>

      <fieldset>
        <legend className="text-xs font-semibold text-brand-navy mb-2">Thematic areas</legend>
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5">
          {THEMES.map((t) => (
            <label key={t} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="themes" value={t} defaultChecked={v?.themes.includes(t)} /> {t}
            </label>
          ))}
        </div>
      </fieldset>

      <F label="Notes">
        <textarea name="notes" rows={2} maxLength={4000} defaultValue={v?.notes ?? ""} className={`${input} h-auto py-2`} />
      </F>

      <div className="rounded border border-gray-200 bg-gray-50 px-4 py-3 space-y-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="hidden" name="confidential" value="off" />
          <input type="checkbox" name="confidential" value="on" defaultChecked={v ? v.confidential : true} /> Confidential (client or partner material)
        </label>
        {canAuthoriseAi ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="aiProcessingAllowed" defaultChecked={v?.aiProcessingAllowed} /> The client has authorised sending this document to the external AI
              service
            </label>
            <input
              name="aiConsentNote"
              maxLength={1000}
              defaultValue={v?.aiConsentNote ?? ""}
              placeholder="Record of authorisation: who, when, reference (required if ticked)"
              className={input}
            />
          </>
        ) : (
          <p className="text-xs text-brand-muted">
            AI processing: {v?.aiProcessingAllowed ? "authorised by an administrator" : "not authorised"}. Only administrators can record the client&rsquo;s authorisation.
          </p>
        )}
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
          {state.error}
        </p>
      )}
      <button disabled={pending} className="h-10 px-5 rounded bg-brand-navy text-white text-sm font-semibold disabled:opacity-60">
        {pending ? (v ? "Saving…" : "Saving and reading text…") : v ? "Save details" : "Add to library"}
      </button>
    </form>
  );
}
