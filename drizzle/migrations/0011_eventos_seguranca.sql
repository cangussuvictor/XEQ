CREATE TABLE public.eventos_seguranca (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  ator uuid,
  evento text NOT NULL,
  recurso text NOT NULL,
  recurso_id uuid,
  detalhe jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.eventos_seguranca TO authenticated;
GRANT SELECT, INSERT ON public.eventos_seguranca TO service_role;
ALTER TABLE public.eventos_seguranca ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Dono lê seus eventos de segurança" ON public.eventos_seguranca FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE INDEX eventos_seguranca_user_idx ON public.eventos_seguranca (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.registrar_evento_seguranca() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; ev text;
BEGIN
  r := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  IF TG_TABLE_NAME = 'contas_enviadas' THEN
    ev := CASE TG_OP WHEN 'INSERT' THEN 'conta_enviada' ELSE 'conta_excluida' END;
    INSERT INTO eventos_seguranca(user_id, ator, evento, recurso, recurso_id, detalhe)
      VALUES (r.user_id, auth.uid(), ev, 'contas_enviadas', r.id, jsonb_build_object('status', r.status));
  ELSIF TG_TABLE_NAME = 'arquivos_conta' THEN
    INSERT INTO eventos_seguranca(user_id, ator, evento, recurso, recurso_id, detalhe)
      VALUES (r.user_id, auth.uid(), 'arquivo_excluido', 'arquivos_conta', r.id, jsonb_build_object('conta_id', r.conta_id, 'ordem', r.ordem, 'sha256', r.sha256));
  ELSIF TG_TABLE_NAME = 'pipeline_execucoes' THEN
    IF NEW.revisado_em IS DISTINCT FROM OLD.revisado_em AND NEW.revisado_em IS NOT NULL THEN
      INSERT INTO eventos_seguranca(user_id, ator, evento, recurso, recurso_id) VALUES (NEW.user_id, auth.uid(), 'revisao_humana', 'pipeline_execucoes', NEW.id);
    END IF;
    IF NEW.cancelamento_solicitado AND NOT OLD.cancelamento_solicitado THEN
      INSERT INTO eventos_seguranca(user_id, ator, evento, recurso, recurso_id) VALUES (NEW.user_id, auth.uid(), 'leitura_cancelada', 'pipeline_execucoes', NEW.id);
    END IF;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_evento_seguranca() FROM public, anon, authenticated;

CREATE TRIGGER seg_contas AFTER INSERT OR DELETE ON public.contas_enviadas FOR EACH ROW EXECUTE FUNCTION public.registrar_evento_seguranca();
CREATE TRIGGER seg_arquivos AFTER DELETE ON public.arquivos_conta FOR EACH ROW EXECUTE FUNCTION public.registrar_evento_seguranca();
CREATE TRIGGER seg_execucoes AFTER UPDATE ON public.pipeline_execucoes FOR EACH ROW EXECUTE FUNCTION public.registrar_evento_seguranca();