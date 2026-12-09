-- Run once in the SQL Editor of the Supabase project used by Sketch Bloom.
create table public.art_lessons (
    id uuid primary key,
    owner_id uuid not null references auth.users(id) on delete cascade,
    title text not null check (char_length(title) between 1 and 80),
    payload jsonb not null check (
        jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 12582912
    ),
    revision uuid not null,
    updated_at timestamptz not null default now()
);

alter table public.art_lessons enable row level security;
revoke all on public.art_lessons from anon, authenticated;
grant select, insert on public.art_lessons to authenticated;
grant update (title, payload, revision) on public.art_lessons to authenticated;

create policy "Read own art lessons" on public.art_lessons
for select to authenticated using ((select auth.uid()) = owner_id);

create policy "Insert own art lessons" on public.art_lessons
for insert to authenticated with check ((select auth.uid()) = owner_id);

create policy "Update own art lessons" on public.art_lessons
for update to authenticated using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

create index art_lessons_owner_updated on public.art_lessons (owner_id, updated_at desc);

create function public.touch_art_lesson() returns trigger
language plpgsql set search_path = '' as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

create trigger art_lesson_updated before update on public.art_lessons
for each row execute function public.touch_art_lesson();

