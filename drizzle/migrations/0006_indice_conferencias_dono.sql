CREATE INDEX conferencias_etiqueta_registro_user_idx ON public.conferencias_etiqueta (registro_id, user_id);
DROP INDEX IF EXISTS public.conferencias_etiqueta_user_id_idx;
CREATE INDEX conferencias_etiqueta_user_created_idx ON public.conferencias_etiqueta (user_id, created_at DESC);