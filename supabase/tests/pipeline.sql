-- Testes reais da esteira (funções SQL). Tudo é desfeito no fim (RAISE); o relatório vem na mensagem.
DO $$
DECLARE
  a uuid := '00000000-0000-4000-8000-00000000000a'; b uuid := '00000000-0000-4000-8000-00000000000b';
  conta uuid := gen_random_uuid(); r text := ''; j jsonb; ex uuid; t1 pipeline_tarefas; t2 pipeline_tarefas; s text; n int;
  plano jsonb := '[{"etapa":"validacao","ordem":0,"parte":0,"max_tentativas":2,"timeout_segundos":30}]';
  prox jsonb := '[{"etapa":"extracao","ordem":1,"parte":0,"max_tentativas":2,"timeout_segundos":30},{"etapa":"extracao","ordem":1,"parte":1,"max_tentativas":2,"timeout_segundos":30}]';
  ach jsonb := '[{"chave":"k1","gravidade":"alta","titulo":"Total não bate","detalhe":"x","valor":10.005}]';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM registrar_envio_conta(conta, jsonb_build_array(jsonb_build_object('nome_arquivo','f.jpg','caminho_arquivo',a||'/'||conta||'/01.jpg','tipo_mime','image/jpeg','tamanho_bytes',100,'ordem',1)));
  BEGIN PERFORM pipeline_iniciar(a, conta, 'k', 'm', 'p', 'r', plano); r := r || E'\nFAIL navegador chamou a esteira';
  EXCEPTION WHEN insufficient_privilege THEN r := r || E'\nOK  navegador não chama funções da esteira'; END;

  EXECUTE 'SET LOCAL ROLE service_role';
  BEGIN PERFORM pipeline_iniciar(b, conta, 'k', 'm', 'p', 'r', plano); r := r || E'\nFAIL B iniciou conta de A';
  EXCEPTION WHEN no_data_found THEN r := r || E'\nOK  servidor não processa conta de outro dono'; END;
  j := pipeline_iniciar(a, conta, 'k', 'm', 'p', 'r', plano); ex := (j->>'execucao_id')::uuid;
  j := pipeline_iniciar(a, conta, 'k', 'm', 'p', 'r', plano);
  r := r || CASE WHEN (j->>'nova')::boolean = false AND (j->>'execucao_id')::uuid = ex THEN E'\nOK  início idempotente (mesma chave = mesma execução)' ELSE E'\nFAIL dedup' END;
  BEGIN PERFORM pipeline_iniciar(a, conta, 'outra', 'm', 'p', 'r', plano); r := r || E'\nFAIL duas execuções ativas';
  EXCEPTION WHEN lock_not_available THEN r := r || E'\nOK  uma execução ativa por conta'; END;

  SELECT * INTO t1 FROM pipeline_reivindicar(a, ex);
  SELECT count(*) INTO n FROM pipeline_reivindicar(a, ex);
  r := r || CASE WHEN n = 0 THEN E'\nOK  tarefa com lease válido não é entregue a outro worker' ELSE E'\nFAIL entrega dupla' END;
  -- INTERRUPÇÃO: o worker 1 morre. Simula o lease vencido.
  UPDATE pipeline_tarefas SET lease_ate = now() - interval '1 second' WHERE id = t1.id;
  SELECT * INTO t2 FROM pipeline_reivindicar(a, ex);
  r := r || CASE WHEN t2.id = t1.id AND t2.tentativas = 2 AND t2.lease_token <> t1.lease_token THEN E'\nOK  tarefa interrompida recuperada por outro worker (tentativa 2, token novo)' ELSE E'\nFAIL recuperação' END;
  s := pipeline_concluir(a, t2.id, t2.lease_token, '{"ok":true}', prox, ach, NULL);
  r := r || CASE WHEN s = 'ok' THEN E'\nOK  worker 2 concluiu e gravou o resultado' ELSE E'\nFAIL conclusão ' || s END;
  s := pipeline_concluir(a, t1.id, t1.lease_token, '{"atrasado":true}', prox, '[{"chave":"zumbi","gravidade":"alta","titulo":"z","valor":1}]', NULL);
  r := r || CASE WHEN s = 'obsoleta' THEN E'\nOK  worker 1 "volta" e o resultado atrasado é descartado (fencing)' ELSE E'\nFAIL zumbi gravou' END;
  SELECT count(*) INTO n FROM achados_auditoria WHERE execucao_id = ex;
  r := r || CASE WHEN n = 1 THEN E'\nOK  sem achado duplicado nem zumbi (1 achado)' ELSE E'\nFAIL achados=' || n END;
  SELECT count(*) INTO n FROM achados_auditoria WHERE execucao_id = ex AND valor = 10.01;
  r := r || CASE WHEN n = 1 THEN E'\nOK  valor do achado arredondado half-up (10,01)' ELSE E'\nFAIL valor' END;
  SELECT count(*) INTO n FROM pipeline_tarefas WHERE execucao_id = ex AND etapa = 'extracao';
  r := r || CASE WHEN n = 2 THEN E'\nOK  próxima etapa criada uma vez (2 lotes), na mesma transação' ELSE E'\nFAIL próximas=' || n END;

  -- Lote 0 conclui; lote 1 falha transitória → retry com backoff; depois permanente → dead-letter.
  SELECT * INTO t1 FROM pipeline_reivindicar(a, ex);
  PERFORM pipeline_concluir(a, t1.id, t1.lease_token, '{"lote":0}', '[]', ach, NULL);
  SELECT * INTO t2 FROM pipeline_reivindicar(a, ex);
  s := pipeline_falhar(a, t2.id, t2.lease_token, 'limite de taxa', 'transitorio', 5000);
  SELECT count(*) INTO n FROM pipeline_reivindicar(a, ex);
  r := r || CASE WHEN s = 'retry' AND n = 0 THEN E'\nOK  falha transitória agenda retry e respeita o backoff' ELSE E'\nFAIL retry' END;
  UPDATE pipeline_tarefas SET disponivel_em = now() WHERE id = t2.id;
  SELECT * INTO t2 FROM pipeline_reivindicar(a, ex);
  s := pipeline_falhar(a, t2.id, t2.lease_token, 'requisição rejeitada', 'transitorio', 0);
  SELECT status INTO s FROM pipeline_execucoes WHERE id = ex;
  r := r || CASE WHEN s = 'falhou' THEN E'\nOK  limite de tentativas esgotado → dead-letter, execução falhou' ELSE E'\nFAIL dead-letter' END;
  SELECT status INTO s FROM pipeline_tarefas WHERE execucao_id = ex AND etapa = 'extracao' AND parte = 0;
  r := r || CASE WHEN s = 'concluida' THEN E'\nOK  lote que deu certo continua salvo' ELSE E'\nFAIL lote perdido' END;

  -- Reprocessamento seletivo: só a tarefa morta volta; validação e lote 0 não repetem.
  PERFORM pipeline_reprocessar(a, ex, 1, true);
  SELECT count(*) INTO n FROM pipeline_tarefas WHERE execucao_id = ex AND status = 'pendente';
  r := r || CASE WHEN n = 1 THEN E'\nOK  reprocessamento seletivo reabre só a tarefa que falhou' ELSE E'\nFAIL seletivo=' || n END;
  SELECT * INTO t2 FROM pipeline_reivindicar(a, ex);
  -- Cancelamento controlado com tarefa em execução: o resultado posterior é descartado.
  PERFORM pipeline_cancelar(a, ex);
  s := pipeline_concluir(a, t2.id, t2.lease_token, '{"tarde":true}', '[]', '[]', NULL);
  r := r || CASE WHEN s = 'cancelada' THEN E'\nOK  cancelamento: resultado de tarefa em voo é descartado' ELSE E'\nFAIL cancelamento ' || s END;
  SELECT status INTO s FROM contas_enviadas WHERE id = conta;
  r := r || CASE WHEN s = 'enviado' THEN E'\nOK  conta volta a "enviado" após cancelar' ELSE E'\nFAIL conta ' || s END;

  -- Timeout estrito: resultado depois do lease vencido não é aceito.
  PERFORM pipeline_reprocessar(a, ex, 1, true);
  SELECT * INTO t2 FROM pipeline_reivindicar(a, ex);
  UPDATE pipeline_tarefas SET lease_ate = now() - interval '1 second' WHERE id = t2.id;
  s := pipeline_concluir(a, t2.id, t2.lease_token, '{"lento":true}', '[]', '[]', NULL);
  r := r || CASE WHEN s = 'obsoleta' THEN E'\nOK  timeout: resultado após o prazo é descartado' ELSE E'\nFAIL timeout' END;

  -- Fim: lote concluído dentro do prazo fecha a execução e grava o efeito na conta uma vez.
  UPDATE pipeline_tarefas SET disponivel_em = now() WHERE execucao_id = ex AND status = 'falhou';
  SELECT * INTO t2 FROM pipeline_reivindicar(a, ex);
  s := pipeline_concluir(a, t2.id, t2.lease_token, '{"lote":1}', '[]', ach, '{"analise":{"itens":[]},"auditoria_documental":{},"total_cobrado":208.025,"paciente":"P"}');
  SELECT status INTO s FROM pipeline_execucoes WHERE id = ex;
  SELECT count(*) INTO n FROM contas_enviadas WHERE id = conta AND status = 'concluida' AND total_cobrado = 208.03;
  r := r || CASE WHEN s = 'aguardando_revisao' AND n = 1 THEN E'\nOK  execução recuperada termina em revisão humana; conta gravada (208,03)' ELSE E'\nFAIL fim ' || s END;
  SELECT count(*) INTO n FROM achados_auditoria WHERE execucao_id = ex;
  r := r || CASE WHEN n = 1 THEN E'\nOK  achado repetido em 3 conclusões gravado 1 vez' ELSE E'\nFAIL achados=' || n END;
  SELECT count(*) INTO n FROM pipeline_eventos WHERE execucao_id = ex;
  r := r || E'\nOK  ' || n || ' eventos de rastreio gravados';

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM pipeline_tarefas WHERE execucao_id = ex;
  r := r || CASE WHEN n = 0 THEN E'\nOK  B não vê tarefas de A' ELSE E'\nFAIL isolamento' END;
  RAISE EXCEPTION 'RELATORIO (tudo desfeito):%', r;
END $$;
