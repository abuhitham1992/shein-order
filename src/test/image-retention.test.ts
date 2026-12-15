import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), remove: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, storage: { from: () => ({ remove: mocks.remove }) } },
}));
import { cleanupExpiredImages } from "@/lib/image-retention.server";

describe("45-day image cleanup", () => {
  beforeEach(() => vi.resetAllMocks());
  it("removes only expired attachments, preserving orders and shipments", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ path: "merchant/expired.jpg" }], error: null })
      .mockResolvedValueOnce({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    expect(await cleanupExpiredImages()).toEqual({ deleted: 1 });
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "expired_merchant_image_paths");
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, "prune_expired_merchant_images", { _paths: ["merchant/expired.jpg"] });
    expect(mocks.remove).toHaveBeenCalledWith(["merchant/expired.jpg"]);
  });
  it("does not delete anything when no images have reached 45 days", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect(await cleanupExpiredImages()).toEqual({ deleted: 0 });
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("fails visibly on a storage error so expired files remain retryable", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ path: "merchant/expired.jpg" }], error: null })
      .mockResolvedValueOnce({ error: null });
    mocks.remove.mockResolvedValue({ error: new Error("offline") });
    await expect(cleanupExpiredImages()).rejects.toThrow("offline");
  });
});