import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { supabase } from "@/integrations/supabase/client";

/** Mounted only when the master opens an account's private notes. RLS enforces admin access. */
export function AccountNotes({ accountId }: { accountId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["account-notes", accountId];
  const [draft, setDraft] = useState<string | null>(null);
  const notes = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("account_notes")
        .select("notes")
        .eq("account_id", accountId)
        .maybeSingle();
      if (error) throw error;
      return data?.notes ?? "";
    },
  });
  const save = useMutation({
    mutationFn: async (text: string) => {
      const { error } = await supabase.from("account_notes").upsert({
        account_id: accountId,
        notes: text,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      return text;
    },
    onSuccess: (text) => {
      queryClient.setQueryData(queryKey, text);
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
    },
  });

  if (notes.isPending) return <p role="status">جارٍ تحميل الملاحظات…</p>;
  if (notes.isError) return (
    <div className="account-note error">
      تعذر تحميل الملاحظات.
      <button type="button" className="btn btn-sm" onClick={() => void notes.refetch()}>إعادة المحاولة</button>
    </div>
  );

  return (
    <form className="account-form" onSubmit={(event) => {
      event.preventDefault();
      save.mutate(draft ?? notes.data);
    }}>
      <div className="field">
        <label htmlFor={`notes-${accountId}`}>ملاحظات الحساب</label>
        <textarea
          id={`notes-${accountId}`}
          rows={4}
          value={draft ?? notes.data}
          disabled={save.isPending}
          onChange={(event) => { setDraft(event.target.value); save.reset(); }}
          placeholder="أضيفي أي ملاحظات جانبية تتعلق بهذا الحساب"
        />
      </div>
      <span className="account-item-meta">هذه الملاحظات خاصة بالماستر ولا تظهر للتاجرة.</span>
      <button type="submit" className="btn btn-sm btn-primary" disabled={save.isPending}>
        {save.isPending ? "جارٍ الحفظ…" : "حفظ الملاحظات"}
      </button>
      {save.isError ? <div role="alert" className="account-note error">تعذر حفظ الملاحظات، حاولي مرة أخرى.</div> : null}
      {save.isSuccess ? <div role="status" className="account-note ok">تم حفظ الملاحظات.</div> : null}
    </form>
  );
}