"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { AiAccess } from "./useAiAccess";

const input =
  "h-11 rounded border border-gray-300 bg-white px-3 text-[15px] focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none";
const primary = "h-11 px-5 rounded bg-brand-navy text-white font-semibold hover:bg-brand-navy/90 disabled:opacity-50";

function resetLabel(iso: string) {
  if (!iso) return "the start of next month";
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
}

/** The main Astellic contact page, with the topic pre-filled in the message. */
export function contactHref(topic?: string) {
  return `/about/contact${topic ? `?subject=${encodeURIComponent(topic.slice(0, 200))}` : ""}`;
}

/** Fine print shown under the question space, then a prominent way to contact Astellic. */
export function AiFinePrint({ limit = 5, contactTopic }: { limit?: number; contactTopic?: string }) {
  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-brand-muted">
        To ask questions, verify your email address (once a day). Each verified email can ask up to {limit} questions a month.
        Summaries, comparisons, questions and follow-up questions each count as one, and your allowance resets on the 1st of each
        month. We use your email only to verify you and count your questions; we don&rsquo;t store what you ask. Answers are
        AI-generated from HP-Hub&rsquo;s records and may contain errors.
      </p>
      <div className="rounded-lg bg-brand-navy text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
        <p className="min-w-0 text-base font-semibold">For more questions or deeper analysis, contact Astellic.</p>
        <Link
          href={contactHref(contactTopic)}
          className="shrink-0 inline-flex items-center justify-center h-11 px-6 rounded bg-brand-gold hover:bg-[#b8973f] text-white font-semibold"
        >
          Contact Astellic
        </Link>
      </div>
    </div>
  );
}

/**
 * Shows `children` (the question controls) only to a verified visitor with
 * questions left; otherwise the email verification steps, or, once this
 * month's questions are used up, a button to contact Astellic.
 */
export default function AiAccessGate({ access, contactTopic, children }: { access: AiAccess; contactTopic: string; children: ReactNode }) {
  const { quota, step, email, busy, error, devCode, sendCode, verify, signOut, restart } = access;
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");

  if (!quota) return <p className="text-sm text-brand-muted">Loading…</p>;

  if (!quota.verified) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-4 sm:p-5 space-y-3">
        {step === "email" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendCode(address);
            }}
            className="space-y-2"
          >
            <label htmlFor="ai-email" className="block font-semibold text-brand-navy">
              Verify your email address to ask HP-Hub your policy questions
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="ai-email"
                type="email"
                required
                autoComplete="email"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="you@organisation.org"
                className={`${input} flex-1`}
              />
              <button type="submit" disabled={busy} className={primary}>
                {busy ? "Sending…" : "Send code"}
              </button>
            </div>
            <p className="text-xs text-brand-muted">We&rsquo;ll email you a 6-digit code. You only need to do this once a day.</p>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              verify(code);
            }}
            className="space-y-2"
          >
            <label htmlFor="ai-code" className="block font-semibold text-brand-navy">
              Confirm your email: enter the 6-digit code we sent to {email}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="ai-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,7}"
                maxLength={7}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className={`${input} sm:w-40 tracking-[0.3em]`}
              />
              <button type="submit" disabled={busy} className={primary}>
                {busy ? "Checking…" : "Confirm code"}
              </button>
            </div>
            <p className="text-xs text-brand-muted">
              Didn&rsquo;t get it? Check your spam folder, or{" "}
              <button type="button" onClick={restart} className="text-brand-teal underline underline-offset-2">
                use a different email or send a new code
              </button>
              .
            </p>
            {devCode && <p className="text-xs text-amber-800">Development only (no email service here): your code is {devCode}.</p>}
          </form>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    );
  }

  const status = (
    <p className="text-xs text-brand-muted">
      {quota.email} · {quota.unlimited ? "unlimited questions (testing account)" : `${quota.remaining} of ${quota.limit} questions left this month`} ·{" "}
      <button type="button" onClick={signOut} className="text-brand-teal underline underline-offset-2">
        use a different email
      </button>
    </p>
  );

  if (quota.remaining <= 0) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 sm:p-5 space-y-3">
        <p className="font-semibold text-brand-navy">You&rsquo;ve used your {quota.limit} questions for this month.</p>
        <p className="text-sm text-gray-700">
          Your allowance resets on {resetLabel(quota.resetsOn)}. For more questions or deeper analysis, Astellic&rsquo;s team can help.
        </p>
        <Link
          href={contactHref(contactTopic)}
          className="inline-flex items-center justify-center h-11 px-5 rounded bg-brand-gold hover:bg-[#b8973f] text-white font-semibold"
        >
          Contact Astellic
        </Link>
        {status}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {children}
      {status}
    </div>
  );
}
