import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";

import { PendingScreen } from "@/components/PendingScreen";
import { fetchAccount } from "@/lib/account";

// Client-only: the session lives in the browser. Everything under this layout needs a signed-in,
// approved account or one still inside its free trial; the database enforces the same rule on every row and image.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const account = await fetchAccount();
    if (!account) throw redirect({ to: "/auth" });
    return { account };
  },
  component: AccountGate,
});

function AccountGate() {
  const { account } = Route.useRouteContext();
  const router = useRouter();
  useEffect(() => {
    const check = () => { if (!document.hidden) void router.invalidate(); };
    const timer = window.setInterval(check, 15000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);
  if (account.access !== "approved" && account.access !== "trial") return <PendingScreen account={account} />;
  return <Outlet />;
}
