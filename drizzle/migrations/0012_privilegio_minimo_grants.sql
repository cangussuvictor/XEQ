DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['achados_auditoria','arquivos_conta','cirurgias','conferencias_etiqueta','contas_enviadas','eventos_seguranca','ia_chamadas','ia_monitoramento_diario','pipeline_eventos','pipeline_execucoes','pipeline_tarefas','registros'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, DELETE ON public.contas_enviadas, public.arquivos_conta, public.conferencias_etiqueta TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cirurgias, public.registros TO authenticated;
GRANT SELECT ON public.achados_auditoria, public.eventos_seguranca, public.ia_chamadas, public.ia_monitoramento_diario,
  public.pipeline_eventos, public.pipeline_execucoes, public.pipeline_tarefas TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;