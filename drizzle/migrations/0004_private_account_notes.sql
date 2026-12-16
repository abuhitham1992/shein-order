CREATE TABLE public.account_notes (
 account_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 notes text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.account_notes TO authenticated;
GRANT ALL ON public.account_notes TO service_role;
ALTER TABLE public.account_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads account notes" ON public.account_notes FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin creates account notes" ON public.account_notes FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin edits account notes" ON public.account_notes FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));