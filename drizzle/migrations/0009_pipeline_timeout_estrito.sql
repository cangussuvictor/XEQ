CREATE OR REPLACE FUNCTION public.pipeline_concluir(p_user uuid, p_tarefa uuid, p_token uuid, p_resultado jsonb, p_proximas jsonb, p_achados jsonb, p_efeito_conta jsonb)
RETURNS text LANGUAGE plpgsql SET search_path = public AS $$
DECLARE t pipeline_tarefas; e pipeline_execucoes; v_n int;
BEGIN
  IF p_resultado IS NULL THEN RAISE EXCEPTION 'resultado obrigatório' USING ERRCODE = '22023'; END IF;
  SELECT x.* INTO e FROM pipeline_execucoes x JOIN pipeline_tarefas k ON k.execucao_id = x.id WHERE k.id = p_tarefa AND x.user_id = p_user FOR UPDATE OF x;
  IF NOT FOUND THEN RETURN 'obsoleta'; END IF;
  SELECT * INTO t FROM pipeline_tarefas WHERE id = p_tarefa AND lease_token = p_token AND status = 'executando' FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM pipeline_evento(e.id, p_tarefa, 'conclusao_obsoleta_descartada', '{}'::jsonb);
    RETURN 'obsoleta';
  END IF;
  IF t.lease_ate < now() THEN
    UPDATE pipeline_tarefas SET status = CASE WHEN tentativas < max_tentativas THEN 'falhou' ELSE 'morta' END,
      erro = 'tempo limite da etapa excedido', erro_tipo = 'timeout', lease_token = NULL, lease_ate = NULL, disponivel_em = now() WHERE id = t.id;
    IF t.tentativas >= t.max_tentativas THEN
      UPDATE pipeline_execucoes SET status = 'falhou', erro = 'Etapa ' || t.etapa || ' excedeu o tempo limite' WHERE id = e.id;
      UPDATE contas_enviadas SET status = 'erro', erro = 'Processamento parou na etapa ' || t.etapa || ' (tempo limite).' WHERE id = e.conta_id AND user_id = e.user_id;
    END IF;
    PERFORM pipeline_evento(e.id, t.id, 'resultado_atrasado_descartado', jsonb_build_object('etapa', t.etapa, 'parte', t.parte, 'tentativa', t.tentativas));
    RETURN 'obsoleta';
  END IF;
  IF e.cancelamento_solicitado OR e.status <> 'em_andamento' THEN
    UPDATE pipeline_tarefas SET status = 'cancelada', lease_token = NULL, lease_ate = NULL WHERE id = t.id;
    PERFORM pipeline_evento(e.id, t.id, 'resultado_descartado_cancelamento', '{}'::jsonb);
    RETURN 'cancelada';
  END IF;
  UPDATE pipeline_tarefas SET status = 'concluida', resultado = p_resultado, lease_token = NULL, lease_ate = NULL, erro = NULL, erro_tipo = NULL, concluida_em = now() WHERE id = t.id;

  IF p_achados IS NOT NULL AND jsonb_array_length(p_achados) > 0 THEN
    INSERT INTO achados_auditoria (execucao_id, user_id, conta_id, etapa, chave, gravidade, titulo, detalhe, valor)
    SELECT e.id, e.user_id, e.conta_id, t.etapa, a->>'chave', a->>'gravidade', a->>'titulo', coalesce(a->>'detalhe',''), round((a->>'valor')::numeric, 2)
    FROM jsonb_array_elements(p_achados) a
    ON CONFLICT (execucao_id, chave) DO NOTHING;
  END IF;

  IF p_efeito_conta IS NOT NULL THEN
    UPDATE contas_enviadas SET status = 'concluida', erro = NULL,
      analise = p_efeito_conta->'analise', auditoria_documental = p_efeito_conta->'auditoria_documental',
      total_cobrado = round((p_efeito_conta->>'total_cobrado')::numeric, 2),
      numero_conta = nullif(p_efeito_conta->>'numero_conta',''), paciente = nullif(p_efeito_conta->>'paciente',''),
      convenio = nullif(p_efeito_conta->>'convenio',''), procedimento = nullif(p_efeito_conta->>'procedimento','')
     WHERE id = e.conta_id AND user_id = e.user_id;
  END IF;

  SELECT count(*) INTO v_n FROM pipeline_tarefas WHERE execucao_id = e.id AND ordem = t.ordem AND status <> 'concluida';
  IF v_n = 0 THEN
    IF p_proximas IS NOT NULL AND jsonb_array_length(p_proximas) > 0 THEN
      INSERT INTO pipeline_tarefas (execucao_id, user_id, etapa, ordem, parte, max_tentativas, timeout_segundos, entrada)
      SELECT e.id, e.user_id, x->>'etapa', (x->>'ordem')::int, (x->>'parte')::int, (x->>'max_tentativas')::int, (x->>'timeout_segundos')::int, coalesce(x->'entrada','{}'::jsonb)
      FROM jsonb_array_elements(p_proximas) x
      ON CONFLICT (execucao_id, etapa, parte) DO NOTHING;
    ELSE
      UPDATE pipeline_execucoes SET status = 'aguardando_revisao', concluida_em = now() WHERE id = e.id;
      PERFORM pipeline_evento(e.id, NULL, 'aguardando_revisao_humana', '{}'::jsonb);
    END IF;
  END IF;
  PERFORM pipeline_evento(e.id, t.id, 'tarefa_concluida', jsonb_build_object('etapa', t.etapa, 'parte', t.parte, 'tentativa', t.tentativas));
  RETURN 'ok';
END $$;
REVOKE EXECUTE ON FUNCTION public.pipeline_concluir(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pipeline_concluir(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb) TO service_role;