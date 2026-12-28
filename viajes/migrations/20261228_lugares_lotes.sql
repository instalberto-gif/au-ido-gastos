-- Metadatos de importación. Conserva los lugares y las políticas RLS actuales.
begin;
alter table public.au_ido_lugares
 add column if not exists lote_id uuid,
 add column if not exists lote_nombre varchar(120),
 add column if not exists lote_archivo varchar(255);
notify pgrst, 'reload schema';
commit;
-- Recuperación si se requiere: revertir solo la aplicación; las columnas nullable
-- no afectan versiones anteriores. No eliminar columnas con datos de origen.
