import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  Link,
  createFileRoute,
  redirect,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";

import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";

import { BrandHeader } from "@/components/BrandHeader";
import { AccountNotes } from "@/components/AccountNotes";
import { supabase } from "@/integrations/supabase/client";
import { deleteAccount } from "@/lib/account.functions";
import { STATUS_LABEL, accountsQuery, matchesAccountSearch, trialLabel, type AccountStatus, type MerchantAccount } from "@/lib/account";

const TITLE = "إدارة حسابات التاجرات وطلبات الاعتماد";
// Accounts drawn at a time; the list itself has no upper limit.
const PAGE_SIZE = 50;

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: z.object({ q: z.string().optional() }),
  beforeLoad: ({ context }) => {
    if (!context.account.isAdmin) throw redirect({ to: "/" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(accountsQuery),
  head: () => ({
    meta: [
      { title: `${TITLE} — مدير طلبات شي إن` },
      { name: "description", content: "اعتماد أو إيقاف حسابات التاجرات" },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: "اعتماد أو إيقاف حسابات التاجرات" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
  errorComponent: AdminError,
  notFoundComponent: () => <div className="account-loading">الصفحة غير موجودة</div>,
});

function AdminError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <div className="account-loading">
      <p>تعذر تحميل قائمة الحسابات.</p>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        إعادة المحاولة
      </button>
    </div>
  );
}

const BADGE: Record<AccountStatus, string> = {
  pending: "badge b-partial",
  approved: "badge b-paid",
  suspended: "badge b-unpaid",
};

function formatDate(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
}

// Waiting accounts first, those that pressed "request approval" most recently on top.
function sortAccounts(list: MerchantAccount[]) {
  const rank: Record<AccountStatus, number> = { pending: 0, suspended: 1, approved: 2 };
  return [...list].sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      (b.approvalRequestedAt ?? "").localeCompare(a.approvalRequestedAt ?? "") ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

function AdminPage() {
  const { account } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery({ ...accountsQuery, refetchInterval: 20000 });

  const setStatus = useMutation({
    mutationFn: async (input: { id: string; status: AccountStatus }) => {
      const { error } = await supabase.rpc("set_account_status", {
        _user_id: input.id,
        _status: input.status,
      });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: accountsQuery.queryKey }),
  });

  const removeAccountFn = useServerFn(deleteAccount);
  const removeAccount = useMutation({
    mutationFn: (id: string) => removeAccountFn({ data: { id } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: accountsQuery.queryKey }),
  });
  const busy = setStatus.isPending || removeAccount.isPending;

  const confirmDelete = (m: MerchantAccount) => {
    const ok = window.confirm(
      `هل تريد حذف الحساب ${m.email} نهائياً؟\n\nسيُحذف الإيميل وكل طلباته وشحناته وصوره، ولا يمكن التراجع. بعدها تستطيع صاحبته التسجيل من جديد بنفس الإيميل.`,
    );
    if (ok) removeAccount.mutate(m.id);
  };

  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const search = q ?? "";
  const [shown, setShown] = useState(PAGE_SIZE);
  const [notesAccountId, setNotesAccountId] = useState<string | null>(null);

  const merchants = sortAccounts(data.filter((a) => a.id !== account.userId));
  const waiting = merchants.filter((a) => a.status === "pending").length;
  const matching = merchants.filter((a) => matchesAccountSearch(a, search));
  const visible = matching.slice(0, shown);

  return (
    <div className="account-page wide">
      <div className="account-card">
        <BrandHeader />
        <h2 className="account-title">{TITLE}</h2>
        <p className="account-text">
          كل إيميل سجّل في التطبيق يظهر هنا مع حالته. الاعتماد مرتبط بالإيميل وليس بالجهاز: بعد
          اعتماد الحساب مرة واحدة تدخل صاحبته من أي جوال.
        </p>
        <div className="account-row-actions">
          <Link to="/" className="btn btn-sm">
            العودة إلى الطلبات
          </Link>
          <span className="badge b-partial">بانتظار الاعتماد: {waiting}</span>
          <span className="badge b-neutral">كل الحسابات: {merchants.length}</span>
        </div>

        {setStatus.isError ? (
          <div className="account-note error" style={{ marginTop: 12 }}>
            تعذر تغيير حالة الحساب، حاول مرة أخرى.
          </div>
        ) : null}

        {removeAccount.isError ? (
          <div className="account-note error" style={{ marginTop: 12 }}>
            تعذر حذف الحساب، حاول مرة أخرى.
          </div>
        ) : null}
        {removeAccount.isSuccess ? (
          <div className="account-note ok" style={{ marginTop: 12 }}>
            تم حذف الحساب. يمكن لصاحبته التسجيل من جديد بنفس الإيميل.
          </div>
        ) : null}

        {merchants.length > 0 ? (
          <div className="field" style={{ marginTop: 14 }}>
            <label htmlFor="accountSearch">بحث بالإيميل أو الملاحظات</label>
            <input
              id="accountSearch"
              type="search"
              dir="auto"
              value={search}
              onChange={(e) => {
                void navigate({ search: e.target.value ? { q: e.target.value } : {}, replace: true });
                setShown(PAGE_SIZE);
              }}
              placeholder="اكتبي الإيميل أو كلمة من الملاحظات"
            />
          </div>
        ) : null}

        {merchants.length === 0 ? (
          <div className="side-empty" style={{ marginTop: 14 }}>
            لا توجد حسابات تاجرات مسجلة بعد.
          </div>
        ) : matching.length === 0 ? (
          <div className="side-empty" style={{ marginTop: 14 }}>
            لا يوجد حساب يطابق الإيميل أو الملاحظات المدخلة.
          </div>
        ) : (
          <div className="accounts-list">
            {visible.map((m) => (
              <div className="account-item" key={m.id} data-testid="account-item">
                <div className="account-item-email" dir="ltr">
                  {m.email}
                </div>
                <div className="account-row-actions">
                  <span className={BADGE[m.status]}>{STATUS_LABEL[m.status]}</span>
                  {m.status === "pending" ? (
                    <span className="badge b-neutral" data-testid="trial-state">
                      {trialLabel(m.trialStartedAt, Date.now())}
                    </span>
                  ) : null}
                  {m.status !== "approved" && m.approvalRequestedAt ? (
                    <span className="badge b-sky">🔔 طلبت الاعتماد</span>
                  ) : null}
                </div>
                <div className="account-item-meta">
                  تاريخ التسجيل: {formatDate(m.createdAt)}
                  {m.approvalRequestedAt ? ` — آخر طلب اعتماد: ${formatDate(m.approvalRequestedAt)}` : ""}
                </div>
                <div className="account-row-actions">
                  {m.status !== "approved" ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-emerald"
                      disabled={busy}
                      onClick={() => setStatus.mutate({ id: m.id, status: "approved" })}
                    >
                      اعتماد الحساب
                    </button>
                  ) : null}
                  {m.status !== "suspended" ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-rose"
                      disabled={busy}
                      onClick={() => setStatus.mutate({ id: m.id, status: "suspended" })}
                    >
                      رفض / إيقاف
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-sm btn-rose"
                    disabled={busy}
                    onClick={() => confirmDelete(m)}
                  >
                    {removeAccount.isPending && removeAccount.variables === m.id
                      ? "جارٍ الحذف…"
                      : "🗑️ حذف الإيميل"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-expanded={notesAccountId === m.id}
                    aria-controls={`account-notes-${m.id}`}
                    onClick={() => setNotesAccountId((current) => current === m.id ? null : m.id)}
                  >
                    📝 ملاحظات
                  </button>
                </div>
                {notesAccountId === m.id ? (
                  <div id={`account-notes-${m.id}`}>
                    <AccountNotes key={m.id} accountId={m.id} />
                  </div>
                ) : null}
              </div>
            ))}
            {matching.length > visible.length ? (
              <button type="button" className="btn" onClick={() => setShown((n) => n + PAGE_SIZE)}>
                عرض المزيد ({matching.length - visible.length})
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
