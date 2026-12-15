import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ rpc: vi.fn(), signed: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: m.rpc,
  storage: { from: () => ({ createSignedUrls: m.signed }) },
  from: (table: string) => {
    const query = {
      select: () => query, eq: () => query, order: () => query,
      maybeSingle: async () => ({ data: null, error: null }),
      range: async () => ({ error: null, data: table === "user_settings" ? [] : [{
        id: table + "_1", data: { id: table + "_1", total: 383, createdAt: "2000-01-01", images: ["sb:u/old.jpg", "sb:u/new.jpg"] },
      }] }),
    };
    return query;
  },
} }));
import { createCloudSync } from "@/lib/cloud-sync";

describe("image retention on both merchant lists", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.rpc.mockResolvedValue({ data: [{ path: "u/new.jpg" }], error: null });
    m.signed.mockResolvedValue({ data: [{ path: "u/new.jpg", signedUrl: "https://example.test/new.jpg" }], error: null });
  });
  it("hides expired images but keeps fresh uploads even on old orders and shipments", async () => {
    const loaded = await createCloudSync("u", vi.fn()).load();
    for (const table of ["orders", "shipments"] as const) {
      expect(loaded.state[table]).toEqual([{ id: table + "_1", total: 383, createdAt: "2000-01-01", images: ["https://example.test/new.jpg"] }]);
    }
    expect(m.rpc).toHaveBeenCalledWith("valid_merchant_image_paths", { _paths: ["u/old.jpg", "u/new.jpg"] });
  });
  it("updates an open app when an image expires without any order edit", async () => {
    const sync = createCloudSync("u", vi.fn());
    await sync.load();
    m.rpc.mockResolvedValue({ data: [], error: null });
    const refreshed = await sync.refresh();
    expect(refreshed?.orders[0]?.images).toEqual([]);
    expect(refreshed?.shipments[0]?.images).toEqual([]);
    expect(refreshed?.orders[0]?.['total']).toBe(383);
  });
});
