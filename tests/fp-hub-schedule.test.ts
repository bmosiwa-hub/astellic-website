import { describe, expect, it } from "vitest";
import { isQuiet, nextRun } from "@/lib/fp-hub/schedule";

const at = (task: "drafts" | "search", iso: string) => nextRun(task, new Date(iso)).toISOString();

describe("scheduled tasks", () => {
  it("finds the next daily time in Central Africa time", () => {
    expect(at("drafts", "2026-12-25T05:59:00Z")).toBe("2026-12-25T06:00:00.000Z");
    expect(at("drafts", "2026-12-25T06:00:00Z")).toBe("2026-12-25T09:00:00.000Z");
    expect(at("drafts", "2026-12-25T18:30:00Z")).toBe("2026-12-26T06:00:00.000Z");
    // Already the 26th in Central Africa.
    expect(at("drafts", "2026-12-25T22:30:00Z")).toBe("2026-12-26T06:00:00.000Z");
  });
  it("finds the next Monday, including later the same Monday", () => {
    expect(at("search", "2026-12-25T10:00:00Z")).toBe("2026-12-28T06:00:00.000Z");
    expect(at("search", "2026-12-28T05:00:00Z")).toBe("2026-12-28T06:00:00.000Z");
    expect(at("search", "2026-12-28T06:00:00Z")).toBe("2027-01-04T06:00:00.000Z");
  });
  it("notices a task that has gone quiet", () => {
    const now = new Date("2026-12-25T12:00:00Z");
    expect(isQuiet("drafts", new Date("2026-12-25T06:00:00Z"), now)).toBe(false);
    expect(isQuiet("drafts", new Date("2026-12-24T06:00:00Z"), now)).toBe(true);
    expect(isQuiet("search", new Date("2026-12-21T06:00:00Z"), now)).toBe(false);
  });
});
