import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assistantAuthorised, assistantConfigured } from "@/lib/fp-hub/assistant-key";

const key = "k".repeat(43);
const hash = createHash("sha256").update(key).digest("hex");

describe("scheduled task key", () => {
  beforeEach(() => vi.stubEnv("FP_HUB_ASSISTANT_KEY_SHA256", hash));
  afterEach(() => vi.unstubAllEnvs());

  it("accepts only the key itself", () => {
    expect(assistantConfigured()).toBe(true);
    expect(assistantAuthorised(`Bearer ${key}`)).toBe(true);
    for (const bad of [null, "", key, `Bearer ${key}x`, `Bearer ${hash}`, "Bearer ", `Basic ${key}`]) expect(assistantAuthorised(bad)).toBe(false);
  });
  it("refuses everything when no key is registered, or the setting is malformed", () => {
    for (const v of ["", "abc", key]) {
      vi.stubEnv("FP_HUB_ASSISTANT_KEY_SHA256", v);
      expect(assistantConfigured()).toBe(false);
      expect(assistantAuthorised(`Bearer ${key}`)).toBe(false);
      expect(assistantAuthorised("Bearer ")).toBe(false);
    }
  });
});
