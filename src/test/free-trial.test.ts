import { describe, expect, it } from "vitest";

import { accessFor, formatRemaining, trialLabel } from "@/lib/account";

const HOUR = 60 * 60 * 1000;
const start = Date.parse("2026-12-17T10:00:00Z");
const end = start + 48 * HOUR;

describe("48-hour free trial", () => {
  it("lets a new account in for 48 hours without approval", () => {
    expect(accessFor("pending", end, start)).toBe("trial");
    expect(accessFor("pending", end, end - 1)).toBe("trial");
  });

  it("blocks the account once 48 hours pass without approval", () => {
    expect(accessFor("pending", end, end)).toBe("expired");
    expect(accessFor("pending", null, start)).toBe("expired");
  });

  it("refuses a rejected account at once, even inside the trial", () => {
    expect(accessFor("suspended", end, start + HOUR)).toBe("rejected");
  });

  it("keeps an approved account open for good, during or after the 48 hours", () => {
    expect(accessFor("approved", end, start + HOUR)).toBe("approved");
    expect(accessFor("approved", end, end + 100 * HOUR)).toBe("approved");
  });

  it("shows the merchant the time left", () => {
    expect(formatRemaining(48 * HOUR - 60000)).toBe("47 ساعة و 59 دقيقة");
    expect(formatRemaining(5 * 60000)).toBe("5 دقيقة");
  });

  it("shows the admin the trial state of a waiting account", () => {
    const started = new Date(start).toISOString();
    expect(trialLabel(started, start + 10 * HOUR)).toBe("فترة تجريبية 48 ساعة - متبقي 38 ساعة");
    expect(trialLabel(started, end + 1)).toBe("منتهية التجربة - بانتظار القرار");
  });
});
