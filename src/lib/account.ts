import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

export type AccountStatus = "pending" | "approved" | "suspended";

export interface Account {
  userId: string;
  email: string;
  status: AccountStatus;
  isAdmin: boolean;
  approvalRequestedAt: string | null;
}

export interface MerchantAccount {
  id: string;
  email: string;
  status: AccountStatus;
  approvalRequestedAt: string | null;
  createdAt: string;
  notes?: string;
}

/** One search field matches either the email or the account's saved private notes. */
export function matchesAccountSearch(account: Pick<MerchantAccount, "email" | "notes">, search: string) {
  const term = search.trim().toLowerCase();
  return !term || account.email.toLowerCase().includes(term) || (account.notes ?? "").toLowerCase().includes(term);
}

const ACCOUNTS_PAGE = 1000;

function toStatus(value: string | null | undefined): AccountStatus {
  return value === "approved" || value === "suspended" ? value : "pending";
}

/** The signed-in account, or null when nobody is signed in. */
export async function fetchAccount(): Promise<Account | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const user = data.user;
  const [profile, role] = await Promise.all([
    supabase
      .from("profiles")
      .select("email, status, approval_requested_at")
      .eq("id", user.id)
      .maybeSingle(),
    supabase.rpc("has_role", { _user_id: user.id, _role: "admin" }),
  ]);
  if (profile.error) throw profile.error;
  if (role.error) throw role.error;
  const isAdmin = role.data === true;
  return {
    userId: user.id,
    email: profile.data?.email ?? user.email ?? "",
    status: isAdmin ? "approved" : toStatus(profile.data?.status),
    isAdmin,
    approvalRequestedAt: profile.data?.approval_requested_at ?? null,
  };
}

/** Every registered account, however many there are. Only the admin gets more than her own row back. */
export const accountsQuery = queryOptions({
  queryKey: ["accounts"],
  queryFn: async (): Promise<MerchantAccount[]> => {
    const accounts: MerchantAccount[] = [];
    // The database hands back at most 1000 rows per request, so read page after page until done.
    for (let from = 0; ; from += ACCOUNTS_PAGE) {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, status, approval_requested_at, created_at, account_notes(notes)")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + ACCOUNTS_PAGE - 1);
      if (error) throw error;
      for (const row of data) {
        accounts.push({
          id: row.id,
          email: row.email,
          status: toStatus(row.status),
          approvalRequestedAt: row.approval_requested_at,
          createdAt: row.created_at,
          notes: row.account_notes?.notes ?? "",
        });
      }
      if (data.length < ACCOUNTS_PAGE) break;
    }
    return accounts;
  },
});

/** How many accounts are waiting for approval, without downloading the whole list. */
export const pendingCountQuery = queryOptions({
  queryKey: ["accounts", "pending-count"],
  queryFn: async (): Promise<number> => {
    const { count, error } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    if (error) throw error;
    return count ?? 0;
  },
});

export const STATUS_LABEL: Record<AccountStatus, string> = {
  pending: "بانتظار الاعتماد",
  approved: "معتمد",
  suspended: "موقوف",
};

/** Why an account may not be deleted, or null when the deletion is allowed. Only the admin deletes, and never an admin account. */
export function deletionRefusal(input: {
  callerIsAdmin: boolean;
  callerId: string;
  targetId: string;
  targetIsAdmin: boolean;
}): string | null {
  if (!input.callerIsAdmin) return "only the admin can delete accounts";
  if (input.callerId === input.targetId || input.targetIsAdmin) {
    return "the admin account cannot be deleted";
  }
  return null;
}
