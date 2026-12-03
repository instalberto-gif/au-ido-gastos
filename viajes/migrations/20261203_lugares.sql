-- Biblioteca personal de lugares. No modifica viajes existentes.
begin;
create table if not exists public.au_ido_lugares (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 nombre text not null check (length(btrim(nombre)) between 1 and 150),
 categoria text not null default 'Otro' check (length(categoria)<=100),
 descripcion text not null default '' check (length(descripcion)<=5000),
 lat double precision not null check (lat between -90 and 90),
 lon double precision not null check (lon between -180 and 180),
 visitado boolean not null default false,
 fecha_visita date,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (visitado or fecha_visita is null)
);
alter table public.au_ido_lugares enable row level security;
revoke all on public.au_ido_lugares from anon;
grant select,insert,update,delete on public.au_ido_lugares to authenticated;
create policy "Los propietarios consultan sus lugares" on public.au_ido_lugares for select to authenticated using ((select auth.uid())=owner_id);
create policy "Los propietarios crean sus lugares" on public.au_ido_lugares for insert to authenticated with check ((select auth.uid())=owner_id);
create policy "Los propietarios editan sus lugares" on public.au_ido_lugares for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
create policy "Los propietarios eliminan sus lugares" on public.au_ido_lugares for delete to authenticated using ((select auth.uid())=owner_id);
commit;
