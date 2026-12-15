import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Bounded batches: storage timestamps decide expiry, never order dates or edits. */
export async function cleanupExpiredImages() {
  const deadline = Date.now() + 3000;
  let deleted = 0;
  do {
    const listed = await supabaseAdmin.rpc("expired_merchant_image_paths");
    if (listed.error) throw listed.error;
    const paths = listed.data.map((entry) => entry.path);
    if (!paths.length) break;
    // Remove references first. The write triggers prevent stale devices restoring them.
    // A failed Storage deletion remains eligible for the next scheduled retry.
    const pruned = await supabaseAdmin.rpc("prune_expired_merchant_images", { _paths: paths });
    if (pruned.error) throw pruned.error;
    const removed = await supabaseAdmin.storage.from("merchant-images").remove(paths);
    if (removed.error) throw removed.error;
    deleted += paths.length;
    if (paths.length < 100) break;
  } while (Date.now() < deadline);
  return { deleted };
}