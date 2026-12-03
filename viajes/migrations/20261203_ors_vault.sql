-- Requiere Supabase Vault habilitado. Ejecutar mediante una migración revisada.
begin;
create schema if not exists au_ido_private;
revoke all on schema au_ido_private from public, anon, authenticated;
create table if not exists au_ido_private.ors_credentials (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 secret_id uuid unique not null references vault.secrets(id)
);
alter table au_ido_private.ors_credentials enable row level security;
revoke all on au_ido_private.ors_credentials from public, anon, authenticated;
create or replace function public.au_ido_ors_guardar(clave text) returns void
language plpgsql security definer set search_path = pg_catalog, public, vault, au_ido_private as $$
declare uid uuid := auth.uid(); sid uuid;
begin
 if uid is null then raise exception 'Se requiere una sesión'; end if;
 if clave is null or length(btrim(clave))<10 or length(clave)>500 then raise exception 'Clave no válida'; end if;
 select secret_id into sid from au_ido_private.ors_credentials where owner_id=uid for update;
 if sid is null then
  sid:=vault.create_secret(btrim(clave));
  insert into au_ido_private.ors_credentials(owner_id,secret_id) values(uid,sid);
 else perform vault.update_secret(sid,btrim(clave));
 end if;
end $$;
create or replace function public.au_ido_ors_existe() returns boolean
language sql stable security definer set search_path = pg_catalog, public, au_ido_private as $$
 select auth.uid() is not null and exists(select 1 from au_ido_private.ors_credentials where owner_id=auth.uid())
$$;
create or replace function public.au_ido_ors_borrar() returns void
language plpgsql security definer set search_path = pg_catalog, public, vault, au_ido_private as $$
declare uid uuid := auth.uid(); sid uuid;
begin
 if uid is null then raise exception 'Se requiere una sesión'; end if;
 delete from au_ido_private.ors_credentials where owner_id=uid returning secret_id into sid;
 if sid is not null then delete from vault.secrets where id=sid; end if;
end $$;
create or replace function public.au_ido_ors_secreto_servidor(usuario uuid) returns text
language plpgsql security definer set search_path = pg_catalog, public, vault, au_ido_private as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Acceso denegado'; end if;
 return (select s.decrypted_secret from au_ido_private.ors_credentials c join vault.decrypted_secrets s on s.id=c.secret_id where c.owner_id=usuario);
end $$;
revoke all on function public.au_ido_ors_guardar(text) from public, anon;
revoke all on function public.au_ido_ors_existe() from public, anon;
revoke all on function public.au_ido_ors_borrar() from public, anon;
revoke all on function public.au_ido_ors_secreto_servidor(uuid) from public, anon, authenticated;
grant execute on function public.au_ido_ors_guardar(text), public.au_ido_ors_existe(), public.au_ido_ors_borrar() to authenticated;
grant execute on function public.au_ido_ors_secreto_servidor(uuid) to service_role;
commit;
