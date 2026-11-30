REVOKE ALL ON public.livro_auditoria, public.decisoes_achados, public.eventos_seguranca FROM anon, authenticated, service_role;
GRANT SELECT ON public.livro_auditoria, public.decisoes_achados, public.eventos_seguranca TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.achados_auditoria FROM authenticated, anon;