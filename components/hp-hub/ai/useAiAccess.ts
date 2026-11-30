"use client";

import { useCallback, useEffect, useState } from "react";

export interface AiQuota {
  verified: boolean;
  email?: string;
  used: number;
  limit: number;
  remaining: number;
  resetsOn: string;
  unlimited?: boolean;
}

async function post(body: Record<string, string>) {
  const res = await fetch("/api/hp-hub/ai/access", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

/** The visitor's verified email and monthly AI allowance, with the verification steps. */
export function useAiAccess(initial: AiQuota | null = null) {
  // The page passes the allowance it read on the server, so there is no loading step.
  const [quota, setQuota] = useState<AiQuota | null>(initial);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);

  useEffect(() => {
    if (initial) return;
    fetch("/api/hp-hub/ai/access")
      .then((r) => r.json())
      .then((q: AiQuota) => setQuota(q))
      .catch(() => setQuota({ verified: false, used: 0, limit: 5, remaining: 0, resetsOn: "" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendCode = useCallback(async (address: string) => {
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await post({ action: "send", email: address });
      if (!ok) setError(data.error ?? "The code couldn't be sent. Please try again.");
      else {
        setEmail(address.trim());
        setStep("code");
        setDevCode(data.devCode ?? null);
      }
    } catch {
      setError("The code couldn't be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  const verify = useCallback(
    async (code: string) => {
      setBusy(true);
      setError(null);
      try {
        const { ok, data } = await post({ action: "verify", email, code });
        if (!ok) setError(data.error ?? "That code couldn't be checked. Please try again.");
        else {
          setQuota(data as AiQuota);
          setStep("email");
          setDevCode(null);
        }
      } catch {
        setError("That code couldn't be checked. Check your connection and try again.");
      } finally {
        setBusy(false);
      }
    },
    [email],
  );

  const signOut = useCallback(async () => {
    const { data } = await post({ action: "signout" });
    setQuota(data as AiQuota);
    setStep("email");
  }, []);

  const restart = useCallback(() => {
    setStep("email");
    setError(null);
    setDevCode(null);
  }, []);

  return { quota, setQuota, step, email, busy, error, devCode, sendCode, verify, signOut, restart };
}

export type AiAccess = ReturnType<typeof useAiAccess>;
