import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

/** Shown to merchants as the person who approves accounts. The database decides who the admin is. */
export const MASTER_EMAIL = "abu.hitham.1992@gmail.com";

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
}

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

/** Every registered account. Only the admin gets more than her own row back. */
export const accountsQuery = queryOptions({
  queryKey: ["accounts"],
  queryFn: async (): Promise<MerchantAccount[]> => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, email, status, approval_requested_at, created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data.map((row) => ({
      id: row.id,
      email: row.email,
      status: toStatus(row.status),
      approvalRequestedAt: row.approval_requested_at,
      createdAt: row.created_at,
    }));
  },
});

export const STATUS_LABEL: Record<AccountStatus, string> = {
  pending: "بانتظار الاعتماد",
  approved: "معتمد",
  suspended: "موقوف",
};
