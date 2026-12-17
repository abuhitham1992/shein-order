import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

export type AccountStatus = "pending" | "approved" | "suspended";

/** What the account may do right now: approved for good, inside the free trial, trial over, or rejected by the admin. */
export type AccountAccess = "approved" | "trial" | "expired" | "rejected";

export const TRIAL_HOURS = 48;
const HOUR_MS = 60 * 60 * 1000;

export interface Account {
  userId: string;
  email: string;
  status: AccountStatus;
  access: AccountAccess;
  /** Time left in the free trial when the account was read, by the database clock. */
  trialMsLeft: number | null;
  isAdmin: boolean;
  approvalRequestedAt: string | null;
}

export interface MerchantAccount {
  id: string;
  email: string;
  status: AccountStatus;
  approvalRequestedAt: string | null;
  createdAt: string;
  trialStartedAt: string | null;
  notes?: string;
}

/** Approval always wins, rejection always blocks; otherwise the account is in until its trial end passes. */
export function accessFor(status: AccountStatus, trialEndsAt: number | null, now: number): AccountAccess {
  if (status === "approved") return "approved";
  if (status === "suspended") return "rejected";
  return trialEndsAt !== null && now < trialEndsAt ? "trial" : "expired";
}

/** "47 ساعة و 59 دقيقة" for the merchant's countdown. */
export function formatRemaining(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours} ساعة و ${minutes} دقيقة`;
  if (minutes > 0) return `${minutes} دقيقة`;
  return `${seconds} ثانية`;
}

/** The trial state the admin sees beside an account that still waits for her decision. */
export function trialLabel(trialStartedAt: string | null, now: number): string {
  if (!trialStartedAt) return "لم تبدأ التجربة بعد - لم تسجّل الدخول";
  const left = Date.parse(trialStartedAt) + TRIAL_HOURS * HOUR_MS - now;
  if (left <= 0) return "منتهية التجربة - بانتظار القرار";
  const amount = left >= HOUR_MS ? `${Math.ceil(left / HOUR_MS)} ساعة` : `${Math.ceil(left / 60000)} دقيقة`;
  return `فترة تجريبية ${TRIAL_HOURS} ساعة - متبقي ${amount}`;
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

/** The signed-in account's status and trial, by the database clock. The first call of a new account starts its trial. */
export async function readAccess(): Promise<Pick<Account, "status" | "access" | "trialMsLeft" | "approvalRequestedAt">> {
  const { data, error } = await supabase.rpc("account_access");
  if (error) throw error;
  const row = data[0];
  const status = toStatus(row?.status);
  const now = row ? Date.parse(row.server_now) : Date.now();
  const endsAt = row?.trial_ends_at ? Date.parse(row.trial_ends_at) : null;
  return {
    status,
    access: accessFor(status, endsAt, now),
    trialMsLeft: endsAt === null ? null : endsAt - now,
    approvalRequestedAt: row?.approval_requested_at ?? null,
  };
}

/** The signed-in account, or null when nobody is signed in. */
export async function fetchAccount(): Promise<Account | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const user = data.user;
  const [profile, role, access] = await Promise.all([
    supabase.from("profiles").select("email").eq("id", user.id).maybeSingle(),
    supabase.rpc("has_role", { _user_id: user.id, _role: "admin" }),
    readAccess(),
  ]);
  if (profile.error) throw profile.error;
  if (role.error) throw role.error;
  const isAdmin = role.data === true;
  return {
    userId: user.id,
    email: profile.data?.email ?? user.email ?? "",
    status: isAdmin ? "approved" : access.status,
    access: isAdmin ? "approved" : access.access,
    trialMsLeft: isAdmin ? null : access.trialMsLeft,
    isAdmin,
    approvalRequestedAt: access.approvalRequestedAt,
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
        .select("id, email, status, approval_requested_at, created_at, trial_started_at, account_notes(notes)")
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
          trialStartedAt: row.trial_started_at,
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
