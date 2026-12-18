import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { memo, useEffect, useState } from "react";

import { TrialBanner } from "@/components/TrialBanner";
import { useSignOut } from "@/hooks/use-sign-out";
import { pendingCountQuery } from "@/lib/account";
import { createCloudSync, type CloudSync, type SheinState } from "@/lib/cloud-sync";

import markup from "../../lib/shein-markup.html?raw";

const TITLE = "مدير طلبات شي إن — Designed by ENG. Mohammed Alhakeemi 00967-783490183";
const DESCRIPTION = "إدارة طلبات شي إن، الصور، الشحنات والحسابات بسهولة";
// Where the app kept its data before accounts existed; moved into the account once, then removed.
const LEGACY_KEY = "shein_orders_lyan_v11";

export const Route = createFileRoute("/_authenticated/")({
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
  component: Index,
});

declare global {
  interface Window {
    initSheinApp?: (initial: SheinState) => void;
    sheinApplyRemote?: (remote: SheinState) => void;
    showToast?: (message: string) => void;
    sheinCloud?: Pick<CloudSync, "save" | "inlineImages" | "idle"> | undefined;
  }
}

let scriptLoading: Promise<void> | undefined;
function loadScript(): Promise<void> {
  if (window.initSheinApp) return Promise.resolve();
  if (scriptLoading) return scriptLoading;
  scriptLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/shein-app.js";
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoading = undefined;
      script.remove();
      reject(new Error("تعذر تحميل البرنامج"));
    };
    document.body.appendChild(script);
  });
  return scriptLoading;
}

function readLegacyState(): SheinState | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SheinState>;
    const orders = Array.isArray(parsed.orders) ? parsed.orders : [];
    const shipments = Array.isArray(parsed.shipments) ? parsed.shipments : [];
    if (!orders.length && !shipments.length) return null;
    return {
      fxRate: Number(parsed.fxRate) > 0 ? Number(parsed.fxRate) : 412,
      usdRate: Number(parsed.usdRate) > 0 ? Number(parsed.usdRate) : 3.83,
      displayCurrency: parsed.displayCurrency === "YER" ? "YER" : "SAR",
      notificationsEnabled: Boolean(parsed.notificationsEnabled),
      orders,
      shipments,
      activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
    };
  } catch {
    return null;
  }
}

// The original app's markup; public/shein-app.js drives it directly, so React never re-renders it.
const AppMarkup = memo(function AppMarkup() {
  return <div data-testid="shein-app" dangerouslySetInnerHTML={{ __html: markup }} />;
});

function AccountBar() {
  const { account } = Route.useRouteContext();
  const signOut = useSignOut();
  const pending = useQuery({
    ...pendingCountQuery,
    enabled: account.isAdmin,
    refetchInterval: 20000,
  });
  const waiting = pending.data ?? 0;

  return (
    <div className="account-bar">
      <span className="account-email" dir="ltr">
        {account.email}
      </span>
      <div className="account-actions">
        {account.isAdmin ? (
          <Link to="/admin" className="btn btn-sm btn-amber">
            إدارة حسابات التاجرات
            {waiting > 0 ? (
              <span className="account-count" data-testid="pending-count">
                {waiting}
              </span>
            ) : null}
          </Link>
        ) : null}
        <button type="button" className="btn btn-sm" onClick={() => void signOut()}>
          تسجيل الخروج
        </button>
      </div>
    </div>
  );
}

function Index() {
  const { account } = Route.useRouteContext();
  const userId = account.userId;
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const sync = createCloudSync(userId, (message) => window.showToast?.(message));

    async function pull() {
      if (cancelled || document.hidden) return;
      // Leave the screen alone while a window (order, shipment, viewer) is open.
      if (document.querySelector(".modal-backdrop.open")) return;
      try {
        const remote = await sync.refresh();
        if (remote && !cancelled && !document.querySelector(".modal-backdrop.open")) {
          window.sheinApplyRemote?.(remote);
        }
      } catch (error) {
        console.error(error);
      }
    }

    (async () => {
      try {
        const [loaded] = await Promise.all([sync.load(), loadScript()]);
        if (cancelled) return;
        let initial = loaded.state;
        const legacy = loaded.empty ? readLegacyState() : null;
        if (legacy) initial = legacy;
        window.sheinCloud = sync;
        window.initSheinApp?.(initial);
        if (legacy) {
          sync.save(legacy);
          await sync.idle();
          localStorage.removeItem(LEGACY_KEY);
        }
        if (!cancelled) setPhase("ready");
      } catch (error) {
        console.error(error);
        if (!cancelled) setPhase("error");
      }
    })();

    const timer = window.setInterval(pull, 20000);
    const onVisible = () => void pull();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      if (window.sheinCloud === sync) window.sheinCloud = undefined;
    };
  }, [userId, attempt]);

  return (
    <>
      <AccountBar />
      {account.access === "trial" && account.trialMsLeft !== null ? (
        <TrialBanner msLeft={account.trialMsLeft} />
      ) : null}
      {phase === "loading" ? <div className="account-loading">جاري تحميل بياناتك...</div> : null}
      {phase === "error" ? (
        <div className="account-loading">
          <p>تعذر تحميل بياناتك، تحققي من الاتصال بالإنترنت.</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setPhase("loading");
              setAttempt((n) => n + 1);
            }}
          >
            إعادة المحاولة
          </button>
        </div>
      ) : null}
      <div hidden={phase !== "ready"}>
        <AppMarkup />
      </div>
    </>
  );
}
