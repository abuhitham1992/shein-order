import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { formatRemaining, readAccess } from "@/lib/account";

/** Countdown of the free trial. The database decides when it ends; this only shows it and closes the app when it does. */
export function TrialBanner({ msLeft }: { msLeft: number }) {
  const router = useRouter();
  const [anchor, setAnchor] = useState(() => ({ msLeft, at: performance.now() }));
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    setAnchor({ msLeft, at: performance.now() });
    setNow(performance.now());
  }, [msLeft]);

  useEffect(() => {
    let cancelled = false;
    // Ask the database again now and then, so a changed device clock or a decision by the admin shows up.
    async function check() {
      try {
        const access = await readAccess();
        if (cancelled) return;
        if (access.access !== "trial" || access.trialMsLeft === null) {
          void router.invalidate();
          return;
        }
        setAnchor({ msLeft: access.trialMsLeft, at: performance.now() });
        setNow(performance.now());
      } catch (error) {
        console.error(error);
      }
    }
    const tick = window.setInterval(() => setNow(performance.now()), 1000);
    const poll = window.setInterval(() => void check(), 60000);
    const onVisible = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(tick);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router]);

  const left = anchor.msLeft - (now - anchor.at);
  const over = left <= 0;
  useEffect(() => {
    if (over) void router.invalidate();
  }, [over, router]);

  return (
    <div className="trial-banner" role="status" data-testid="trial-banner">
      <strong>⏳ فترة تجريبية مجانية 48 ساعة — متبقي {formatRemaining(left)}</strong>
      <span>حسابك بانتظار اعتماد المسؤول للاستمرار بعد انتهاء المدة.</span>
    </div>
  );
}
