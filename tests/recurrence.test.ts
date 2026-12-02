import { describe, expect, it } from "vitest";
import { describeRecurrence, isValidRecurrence, nextOccurrence, stepOnce } from "../src/lib/recurrence";

const d = (y: number, m: number, day: number, h = 9) => new Date(y, m - 1, day, h, 0);

describe("recurrence", () => {
  it("steps daily / weekly / every N days", () => {
    expect(stepOnce("daily", d(2026, 12, 2))).toEqual(d(2026, 12, 3));
    expect(stepOnce("weekly", d(2026, 12, 2))).toEqual(d(2026, 12, 9));
    expect(stepOnce("every:3", d(2026, 12, 2))).toEqual(d(2026, 12, 5));
  });

  it("skips weekends for weekdays", () => {
    expect(stepOnce("weekdays", d(2026, 12, 4))).toEqual(d(2026, 12, 7)); // Fri -> Mon
  });

  it("clamps monthly to the end of short months", () => {
    expect(stepOnce("monthly", d(2026, 1, 31))).toEqual(d(2026, 2, 28));
  });

  it("jumps past now for an overdue task", () => {
    const due = d(2026, 11, 28).getTime();
    const now = d(2026, 12, 2, 12).getTime();
    expect(nextOccurrence("daily", due, now)).toBe(d(2026, 12, 3).getTime());
  });

  it("validates and describes rules", () => {
    expect(isValidRecurrence("daily")).toBe(true);
    expect(isValidRecurrence("every:0")).toBe(false);
    expect(isValidRecurrence("nope")).toBe(false);
    expect(describeRecurrence("every:4")).toBe("Every 4 days");
  });

  it("throws on an unknown rule", () => {
    expect(() => stepOnce("nope", new Date())).toThrow();
  });
});
