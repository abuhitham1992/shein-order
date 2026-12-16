import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AccountNotes } from "@/components/AccountNotes";

const store = vi.hoisted(() => ({ rows: new Map<string, string>(), fail: false }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: (_key: string, id: string) => ({
        maybeSingle: async () => ({ data: { notes: store.rows.get(id) ?? "" }, error: null }),
      }) }),
      upsert: async (row: { account_id: string; notes: string }) => {
        if (store.fail) return { error: new Error("denied") };
        store.rows.set(row.account_id, row.notes);
        return { error: null };
      },
    }),
  },
}));

function open(id: string) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AccountNotes accountId={id} />
  </QueryClientProvider>);
}

afterEach(() => { cleanup(); store.rows.clear(); store.fail = false; });

describe("private account notes", () => {
  it("saves notes to the selected account and reloads them without changing another account", async () => {
    store.rows.set("other", "ملاحظات حساب آخر");
    const view = open("selected");
    fireEvent.change(await screen.findByLabelText("ملاحظات الحساب"), { target: { value: "تم التواصل مع صاحبة الحساب" } });
    fireEvent.click(screen.getByRole("button", { name: /^حفظ الملاحظات$/ }));
    await screen.findByText("تم حفظ الملاحظات.");
    expect(store.rows.get("selected")).toBe("تم التواصل مع صاحبة الحساب");
    expect(store.rows.get("other")).toBe("ملاحظات حساب آخر");
    view.unmount();
    open("selected");
    expect(await screen.findByLabelText("ملاحظات الحساب")).toHaveValue("تم التواصل مع صاحبة الحساب");
  });

  it("can edit or clear existing notes", async () => {
    store.rows.set("selected", "ملاحظة قديمة");
    open("selected");
    fireEvent.change(await screen.findByLabelText("ملاحظات الحساب"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /^حفظ الملاحظات$/ }));
    await screen.findByText("تم حفظ الملاحظات.");
    expect(store.rows.get("selected")).toBe("");
  });

  it("does not claim success when a save is refused", async () => {
    store.fail = true;
    open("selected");
    fireEvent.change(await screen.findByLabelText("ملاحظات الحساب"), { target: { value: "ملاحظة" } });
    fireEvent.click(screen.getByRole("button", { name: /^حفظ الملاحظات$/ }));
    await screen.findByRole("alert");
    expect(screen.queryByText("تم حفظ الملاحظات.")).not.toBeInTheDocument();
    expect(store.rows.has("selected")).toBe(false);
  });
});