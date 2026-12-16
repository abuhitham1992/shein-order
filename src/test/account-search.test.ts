import { describe, expect, it } from "vitest";
import { matchesAccountSearch } from "@/lib/account";

describe("account email or notes search", () => {
  const account = { email: "Merchant@example.com", notes: "تم التواصل بخصوص الحساب" };
  it("matches the email even when the notes do not match", () => {
    expect(matchesAccountSearch(account, " MERCHANT@ ")).toBe(true);
  });
  it("matches a word in saved notes even when the email does not match", () => {
    expect(matchesAccountSearch(account, "التواصل")).toBe(true);
  });
  it("excludes accounts with no match in either field", () => {
    expect(matchesAccountSearch(account, "شحنة")).toBe(false);
  });
  it("handles accounts without notes and an empty search", () => {
    expect(matchesAccountSearch({ email: "other@example.com" }, "التواصل")).toBe(false);
    expect(matchesAccountSearch(account, "  ")).toBe(true);
  });
});