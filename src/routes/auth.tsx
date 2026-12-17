import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { BrandHeader } from "@/components/BrandHeader";
import { supabase } from "@/integrations/supabase/client";

const TITLE = "تسجيل الدخول — مدير طلبات شي إن";
const DESCRIPTION = "سجّلي الدخول بإيميلك لإدارة طلباتك وشحناتك وصورك الخاصة.";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

function explain(message: string): string {
  if (/invalid login credentials/i.test(message)) return "الإيميل أو كلمة المرور غير صحيحة";
  if (/email not confirmed/i.test(message))
    return "إيميلك لم يُؤكَّد بعد. افتحي رسالة التأكيد التي وصلت إلى بريدك (وابحثي أيضاً في الرسائل غير المرغوبة) واضغطي الرابط، ثم سجّلي الدخول.";
  if (/already registered/i.test(message)) return "هذا الإيميل مسجّل من قبل، سجّلي الدخول";
  if (/password/i.test(message)) return "كلمة المرور ضعيفة أو قصيرة، اختاري كلمة أقوى (6 أحرف على الأقل)";
  if (/rate limit|too many/i.test(message)) return "محاولات كثيرة، انتظري قليلاً ثم حاولي مرة أخرى";
  return "تعذر إتمام العملية، حاولي مرة أخرى";
}

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // The address that still has to confirm its email; set after a sign-up or a refused sign-in.
  const [unconfirmed, setUnconfirmed] = useState("");

  // Already signed in (for example after confirming the email): go straight to the app.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/", replace: true });
    });
  }, [navigate]);

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
    setUnconfirmed("");
  }

  async function resendConfirmation() {
    setBusy(true);
    setError("");
    setNotice("");
    const { error: e } = await supabase.auth.resend({
      type: "signup",
      email: unconfirmed,
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (e) {
      setError(
        /rate limit|too many|security purposes/i.test(e.message)
          ? "أُرسلت رسالة قبل قليل، انتظري دقيقة ثم حاولي مرة أخرى"
          : "تعذر إرسال الرسالة، حاولي مرة أخرى",
      );
      return;
    }
    setNotice("أرسلنا رسالة تأكيد جديدة إلى بريدك. اضغطي الرابط الذي فيها ثم سجّلي الدخول.");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setUnconfirmed("");
    const address = email.trim().toLowerCase();
    try {
      if (mode === "signin") {
        const { error: e } = await supabase.auth.signInWithPassword({ email: address, password });
        if (e) throw e;
        await navigate({ to: "/", replace: true });
      } else if (mode === "signup") {
        const { data, error: e } = await supabase.auth.signUp({
          email: address,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (e) throw e;
        if (data.session) {
          await navigate({ to: "/", replace: true });
        } else if (data.user && data.user.identities?.length === 0) {
          setError("هذا الإيميل مسجّل من قبل، سجّلي الدخول");
        } else {
          setUnconfirmed(address);
          setNotice(
            "تم إنشاء الحساب. بقيت خطوة واحدة: افتحي الرسالة التي وصلت إلى بريدك (وابحثي أيضاً في الرسائل غير المرغوبة) واضغطي رابط التأكيد، ثم سجّلي الدخول.",
          );
        }
      } else {
        const { error: e } = await supabase.auth.resetPasswordForEmail(address, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (e) throw e;
        setNotice("أرسلنا إلى بريدك رابطاً لتعيين كلمة مرور جديدة.");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      if (/email not confirmed/i.test(message)) setUnconfirmed(address);
      setError(explain(message));
    } finally {
      setBusy(false);
    }
  }

  const heading =
    mode === "signin" ? "تسجيل الدخول" : mode === "signup" ? "إنشاء حساب جديد" : "نسيت كلمة المرور";

  return (
    <div className="account-page">
      <div className="account-card">
        <BrandHeader />
        <h2 className="account-title">{heading}</h2>
        <p className="account-text">
          {mode === "signup"
            ? "بعد إنشاء الحساب تجرّبين البرنامج مجاناً لمدة 48 ساعة من أول دخول، ويحتاج إيميلك إلى اعتماد المسؤول مرة واحدة للاستمرار بعدها."
            : mode === "forgot"
              ? "اكتبي إيميلك وسنرسل لك رابطاً لتعيين كلمة مرور جديدة."
              : "ادخلي بإيميلك لتظهر لك طلباتك وصورك الخاصة على أي جهاز."}
        </p>
        {error ? <div className="account-note error">{error}</div> : null}
        {notice ? <div className="account-note ok">{notice}</div> : null}
        {unconfirmed ? (
          <button type="button" className="btn" disabled={busy} onClick={() => void resendConfirmation()}>
            إعادة إرسال رسالة التأكيد
          </button>
        ) : null}
        <form className="account-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="authEmail">البريد الإلكتروني</label>
            <input
              id="authEmail"
              type="email"
              dir="ltr"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </div>
          {mode !== "forgot" ? (
            <div className="field">
              <label htmlFor="authPassword">كلمة المرور</label>
              <input
                id="authPassword"
                type="password"
                dir="ltr"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          ) : null}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy
              ? "لحظة..."
              : mode === "signin"
                ? "دخول"
                : mode === "signup"
                  ? "إنشاء الحساب"
                  : "إرسال رابط التعيين"}
          </button>
        </form>
        <div className="account-links">
          {mode === "signin" ? (
            <>
              <button type="button" className="account-link" onClick={() => switchMode("signup")}>
                ليس لديك حساب؟ أنشئي حساباً
              </button>
              <button type="button" className="account-link" onClick={() => switchMode("forgot")}>
                نسيت كلمة المرور
              </button>
            </>
          ) : (
            <button type="button" className="account-link" onClick={() => switchMode("signin")}>
              لديك حساب؟ سجّلي الدخول
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
