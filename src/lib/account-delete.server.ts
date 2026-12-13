import { supabaseAdmin } from "@/integrations/supabase/client.server";

const BUCKET = "merchant-images";
const BATCH = 1000;

async function removeImages(userId: string) {
  // Removing a batch shifts the listing, so always ask for the first page until it is empty.
  for (;;) {
    const { data, error } = await supabaseAdmin.storage.from(BUCKET).list(userId, { limit: BATCH });
    if (error) throw error;
    if (data.length === 0) return;
    const paths = data.map((file) => `${userId}/${file.name}`);
    const removed = await supabaseAdmin.storage.from(BUCKET).remove(paths);
    if (removed.error) throw removed.error;
    if (removed.data.length === 0) throw new Error("images could not be removed");
  }
}

export async function isAdminAccount(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "admin")
    .limit(1);
  if (error) throw error;
  return data.length > 0;
}

/** Removes a merchant's sign-in, profile, orders, shipments, settings and images. The caller must be verified first. */
export async function deleteMerchantAccount(userId: string) {
  // Lock the account first so a phone still signed in cannot save while its data is removed.
  const locked = await supabaseAdmin
    .from("profiles")
    .update({ status: "suspended" })
    .eq("id", userId);
  if (locked.error) throw locked.error;

  await removeImages(userId);
  for (const table of ["orders", "shipments", "user_settings"] as const) {
    const { error } = await supabaseAdmin.from(table).delete().eq("user_id", userId);
    if (error) throw error;
  }

  // Deleting the sign-in also removes the profile and role rows that reference it.
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error && error.status !== 404) throw error;
  const leftover = await supabaseAdmin.from("profiles").delete().eq("id", userId);
  if (leftover.error) throw leftover.error;
}
