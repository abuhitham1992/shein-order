ALTER TABLE public.profiles ADD COLUMN trial_started_at timestamptz;

-- Access = approved for good, or still inside the 48-hour trial while waiting for the admin's decision.
CREATE OR REPLACE FUNCTION public.is_approved(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.profiles
     where id = _user_id
       and (status = 'approved'
            or (status = 'pending'
                and trial_started_at is not null
                and now() < trial_started_at + interval '48 hours'))
  )
$function$;

-- The signed-in account's own access, read against the database clock. Starts the trial on the first sign-in.
CREATE FUNCTION public.account_access()
 RETURNS TABLE(status text, trial_started_at timestamptz, trial_ends_at timestamptz, server_now timestamptz, approval_requested_at timestamptz)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  update public.profiles p
     set trial_started_at = now(),
         approval_requested_at = coalesce(p.approval_requested_at, now()),
         updated_at = now()
   where p.id = auth.uid() and p.status = 'pending' and p.trial_started_at is null;
  return query
    select p.status, p.trial_started_at, p.trial_started_at + interval '48 hours', now(), p.approval_requested_at
      from public.profiles p where p.id = auth.uid();
end;
$function$;

REVOKE EXECUTE ON FUNCTION public.account_access() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.account_access() TO authenticated, service_role;