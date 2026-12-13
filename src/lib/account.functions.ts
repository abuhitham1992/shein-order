import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { deletionRefusal } from "./account";

/** The admin removes a merchant's account completely, so the same email can register again. */
export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (role.error) throw role.error;

    const { isAdminAccount, deleteMerchantAccount } = await import("./account-delete.server");
    const callerIsAdmin = role.data === true;
    const refusal = deletionRefusal({
      callerIsAdmin,
      callerId: context.userId,
      targetId: data.id,
      targetIsAdmin: callerIsAdmin ? await isAdminAccount(data.id) : false,
    });
    if (refusal) throw new Error(refusal);

    await deleteMerchantAccount(data.id);
    return { ok: true };
  });
