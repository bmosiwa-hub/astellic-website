import { describe, expect, it } from "vitest";
import { monthStart, nextMonthStart, normaliseEmail, readSession, signSession } from "@/lib/hp-hub/ai-access";

describe("normaliseEmail", () => {
  it("accepts and lower-cases real-looking addresses", () => {
    expect(normaliseEmail("  Jane.Banda@Health.gov.MW ")).toBe("jane.banda@health.gov.mw");
    expect(normaliseEmail("a+tag@example.org")).toBe("a+tag@example.org");
  });

  it("rejects malformed addresses", () => {
    for (const bad of ["", "plain", "a@b", "a@b.c", "a..b@example.org", ".a@example.org", "a@-example.org", "a b@example.org", `${"x".repeat(65)}@example.org`, 42, null]) {
      expect(normaliseEmail(bad)).toBeNull();
    }
  });
});

describe("session tokens", () => {
  it("round-trips a signed email", () => {
    expect(readSession(signSession("jane@example.org"))).toBe("jane@example.org");
  });

  it("rejects tampered or expired tokens", () => {
    const token = signSession("jane@example.org");
    const [, exp, sig] = token.split(".");
    const forged = `${Buffer.from("mallory@example.org").toString("base64url")}.${exp}.${sig}`;
    expect(readSession(forged)).toBeNull();
    expect(readSession(`${token}x`)).toBeNull();
    expect(readSession(signSession("jane@example.org", Date.now() - 25 * 60 * 60 * 1000))).toBeNull();
    expect(readSession(signSession("jane@example.org", Date.now() - 23 * 60 * 60 * 1000))).toBe("jane@example.org");
    expect(readSession(undefined)).toBeNull();
  });
});

describe("month window", () => {
  it("runs from the 1st to the 1st (UTC)", () => {
    const now = new Date("2026-11-30T23:59:00Z");
    expect(monthStart(now).toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(nextMonthStart(now).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(nextMonthStart(new Date("2026-12-15T00:00:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("unlimited testing accounts", () => {
  it("reads HP_HUB_AI_UNLIMITED_EMAILS case-insensitively", async () => {
    const { isUnlimited } = await import("@/lib/hp-hub/ai-access");
    process.env.HP_HUB_AI_UNLIMITED_EMAILS = " Tester@Example.org , other@example.org";
    expect(isUnlimited("tester@example.org")).toBe(true);
    expect(isUnlimited("someone@example.org")).toBe(false);
    delete process.env.HP_HUB_AI_UNLIMITED_EMAILS;
    expect(isUnlimited("tester@example.org")).toBe(false);
  });
});
