import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { stableStringify } from "@/lib/cloud-sync";

// A row counts as changed, and gets rewritten, only when this text differs from what was last
// loaded. The database returns keys in its own order, so order must never count as a change;
// otherwise one phone would rewrite every order and undo edits made on another phone.
describe("stableStringify", () => {
  it("gives the same text whatever order the keys arrive in", () => {
    const local = { id: "ord_1", customerName: "أم خالد", bundle: { paid: 100, remaining: 50 }, images: ["sb:u/a.jpg"] };
    const fromDatabase = { images: ["sb:u/a.jpg"], bundle: { remaining: 50, paid: 100 }, customerName: "أم خالد", id: "ord_1" };

    expect(stableStringify(local)).toBe(stableStringify(fromDatabase));
  });

  it("sees a real edit as a change", () => {
    expect(stableStringify({ id: "ord_1", bundle: { paid: 100 } })).not.toBe(
      stableStringify({ id: "ord_1", bundle: { paid: 150 } }),
    );
  });

  it("keeps the order of images, which the merchant chose", () => {
    expect(stableStringify({ images: ["a", "b"] })).not.toBe(stableStringify({ images: ["b", "a"] }));
  });
});
