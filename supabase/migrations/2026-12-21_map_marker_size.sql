-- How big a marker's name is drawn, so the DM can give the Great Market
-- more weight than a side alley without touching any code.
--
-- Run this in the SQL editor:
-- https://supabase.com/dashboard/project/bacxcmliegiyjkrtuqxo/sql
--
-- Safe to re-run. Run it after 2026-12-21_map_markers.sql.
--
-- Size and label answer different questions and both are the DM's:
--   label — is this name on the map at all, or only when pointed at?
--   size  — when it is shown, how loud is it?
--
-- The whole block is guarded on the column not existing rather than using
-- `add column if not exists` alone, because of the backfill below it: that
-- is a one-time correction, and re-running the file must not undo a size
-- the DM has since chosen by hand.

do $$
begin
  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'map_markers'
       and column_name = 'size'
  ) then

    alter table public.map_markers
      add column size text not null default 'medium'
        check (size in ('small', 'medium', 'large'));

    /*
     * The districts were drawn larger than everything else when the sizes
     * were still hard-coded in CSS. Carry that over, so turning this
     * column on changes nothing about how the map looks until the DM says
     * otherwise.
     */
    update public.map_markers set size = 'large' where kind = 'district';

  end if;
end $$;

comment on column public.map_markers.size is
  'How large the name is drawn: small, medium or large. The DM''s call.';
