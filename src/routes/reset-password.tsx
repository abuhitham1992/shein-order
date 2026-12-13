import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { BrandHeader } from "@/components/BrandHeader";
import { supabase } from "@/integrations/supabase/client";

const TITLE = "تعيين كلمة مرور جديدة — مدير طلبات شي إن";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: "تعيين كلمة مرور جديدة لحسابك" },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: "تعيين كلمة مرور جديدة لحسابك" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // The emailed link signs the visitor in with a recovery session; without one there is nothing to reset.
  useEffect(() => {
    const fromLink = window.location.hash.includes("type=recovery");
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady(true);
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session || fromLink) setReady(Boolean(data.session));
      setChecked(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error: e } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (e) {
      setError("تعذر حفظ كلمة المرور، اختاري كلمة أقوى أو اطلبي رابطاً جديداً");
      return;
    }
    await navigate({ to: "/", replace: true });
  }

  return (
    <div className="account-page">
      <div className="account-card">
        <BrandHeader />
        <h2 className="account-title">تعيين كلمة مرور جديدة</h2>
        {!checked ? (
          <p className="account-text">لحظة...</p>
        ) : !ready ? (
          <>
            <div className="account-note error">
              الرابط غير صالح أو انتهت مدته. اطلبي رابطاً جديداً من صفحة الدخول.
            </div>
            <button type="button" className="btn" onClick={() => void navigate({ to: "/auth" })}>
              العودة إلى صفحة الدخول
            </button>
          </>
        ) : (
          <form className="account-form" onSubmit={submit}>
            {error ? <div className="account-note error">{error}</div> : null}
            <div className="field">
              <label htmlFor="newPassword">كلمة المرور الجديدة</label>
              <input
                id="newPassword"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "لحظة..." : "حفظ كلمة المرور"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
