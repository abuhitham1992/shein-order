import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { BrandHeader } from "@/components/BrandHeader";
import { useSignOut } from "@/hooks/use-sign-out";
import { supabase } from "@/integrations/supabase/client";
import { MASTER_EMAIL, type Account } from "@/lib/account";

/** What a signed-in merchant sees until the master approves her email. No app data loads here. */
export function PendingScreen({ account }: { account: Account }) {
  const router = useRouter();
  const signOut = useSignOut();
  const [requestedAt, setRequestedAt] = useState(account.approvalRequestedAt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Open the app by itself as soon as the master approves, on this and every other device.
  useEffect(() => {
    const timer = window.setInterval(async () => {
      const { data } = await supabase
        .from("profiles")
        .select("status")
        .eq("id", account.userId)
        .maybeSingle();
      if (data && data.status !== account.status) void router.invalidate();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [account.userId, account.status, router]);

  async function requestApproval() {
    setBusy(true);
    setError("");
    const { error: rpcError } = await supabase.rpc("request_account_approval");
    setBusy(false);
    if (rpcError) {
      setError("تعذر إرسال الطلب، حاولي مرة أخرى");
      return;
    }
    setRequestedAt(new Date().toISOString());
  }

  const suspended = account.status === "suspended";

  return (
    <div className="account-page">
      <div className="account-card">
        <BrandHeader />
        <h2 className="account-title">
          {suspended ? "تم إيقاف حسابك" : "حسابك بانتظار اعتماد المسؤول"}
        </h2>
        <div className="account-note wait">
          {suspended
            ? `تم إيقاف هذا الحساب من قبل المسؤول (${MASTER_EMAIL}).`
            : `حسابك بانتظار اعتماد المسؤول (${MASTER_EMAIL}).`}
        </div>
        <p className="account-text">
          الحساب: <strong dir="ltr">{account.email}</strong>
          <br />
          لا يمكن الدخول إلى التطبيق أو رؤية أي بيانات قبل الاعتماد. بعد اعتماد إيميلك مرة واحدة
          يُفتح حسابك على أي جوال تسجلين الدخول منه.
        </p>
        {error ? <div className="account-note error">{error}</div> : null}
        {requestedAt ? (
          <div className="account-note ok">تم إرسال طلب الاعتماد إلى المسؤول، وسيظهر له في لوحته.</div>
        ) : null}
        <div className="account-row-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={requestApproval}>
            {requestedAt ? "إعادة إرسال طلب الاعتماد" : "طلب اعتماد الحساب"}
          </button>
          <button type="button" className="btn" onClick={() => void router.invalidate()}>
            تحديث الحالة
          </button>
          <button type="button" className="btn btn-rose" onClick={() => void signOut()}>
            تسجيل الخروج
          </button>
        </div>
      </div>
    </div>
  );
}
