-- Resultados acumulados numa variável (não é desfeita pelo rollback dos blocos).
-- Integridade histórica e detecção de adulteração. Não destrutivo: cada bloco termina em RAISE e é desfeito.
CREATE TEMP TABLE IF NOT EXISTS _h (teste text, ok boolean, obs text);
TRUNCATE _h;
DO $$
DECLARE res jsonb := '[]'; u uuid := gen_random_uuid(); v jsonb; n int; e record; v_nova uuid; v_tarefas_antes int; v_achados_antes int;
BEGIN
  -- 1. cadeia íntegra
  BEGIN
    PERFORM livro_registrar(u, NULL, NULL, 'teste', 'a', '{"x":1}', NULL);
    PERFORM livro_registrar(u, NULL, NULL, 'teste', 'b', '{"x":2}', NULL);
    PERFORM livro_registrar(u, NULL, NULL, 'teste', 'c', '{"x":3}', NULL);
    v := livro_verificar(u);
    res := res || jsonb_build_array(jsonb_build_array('cadeia íntegra verifica', (v->>'ok')::boolean AND (v->>'total')::int = 3, v::text));
    -- 2. UPDATE e DELETE bloqueados mesmo para o dono do banco
    BEGIN UPDATE livro_auditoria SET carga = '{"x":9}' WHERE user_id = u AND seq = 2; res := res || jsonb_build_array(jsonb_build_array('UPDATE no livro bloqueado', false, 'passou'));
    EXCEPTION WHEN insufficient_privilege THEN res := res || jsonb_build_array(jsonb_build_array('UPDATE no livro bloqueado', true, SQLERRM)); END;
    BEGIN DELETE FROM livro_auditoria WHERE user_id = u AND seq = 2; res := res || jsonb_build_array(jsonb_build_array('DELETE no livro bloqueado', false, 'passou'));
    EXCEPTION WHEN insufficient_privilege THEN res := res || jsonb_build_array(jsonb_build_array('DELETE no livro bloqueado', true, SQLERRM)); END;
    -- 3. adulteração por quem desliga o gatilho (superusuário): detectada pela verificação
    BEGIN
      ALTER TABLE livro_auditoria DISABLE TRIGGER livro_sem_update;
      UPDATE livro_auditoria SET carga = '{"x":9}' WHERE user_id = u AND seq = 2;
      v := livro_verificar(u);
      res := res || jsonb_build_array(jsonb_build_array('conteúdo adulterado é detectado', NOT (v->>'ok')::boolean AND (v->>'seq')::int = 2, v::text));
      DELETE FROM livro_auditoria WHERE user_id = u AND seq = 2;
      v := livro_verificar(u);
      res := res || jsonb_build_array(jsonb_build_array('registro apagado é detectado', NOT (v->>'ok')::boolean AND (v->>'seq')::int = 3, v::text));
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'desfazer';
    EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL; END;
    v := livro_verificar(u);
    res := res || jsonb_build_array(jsonb_build_array('gatilho restaurado e cadeia íntegra após desfazer', (v->>'ok')::boolean, v::text));
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'desfazer';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL; END;

  -- 4. papéis: navegador não lê livro alheio nem escreve
  BEGIN
    PERFORM livro_registrar(u, NULL, NULL, 'teste', 'a', '{}', NULL);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    SELECT count(*) INTO n FROM livro_auditoria WHERE user_id = u;
    PERFORM set_config('role', 'postgres', true);
    res := res || jsonb_build_array(jsonb_build_array('outro usuário não lê o livro', n = 0, n::text));
    PERFORM set_config('role', 'authenticated', true);
    BEGIN PERFORM livro_registrar(u, NULL, NULL, 'forjado', 'x', '{}', NULL); PERFORM set_config('role', 'postgres', true); res := res || jsonb_build_array(jsonb_build_array('navegador não registra no livro', false, 'passou'));
    EXCEPTION WHEN insufficient_privilege THEN PERFORM set_config('role', 'postgres', true); res := res || jsonb_build_array(jsonb_build_array('navegador não registra no livro', true, SQLSTATE)); END;
    PERFORM set_config('role', 'service_role', true);
    BEGIN INSERT INTO livro_auditoria(user_id, seq, tipo, hash) VALUES (u, 99, 'x', 'x'); PERFORM set_config('role', 'postgres', true); res := res || jsonb_build_array(jsonb_build_array('nem o servidor insere fora da função', false, 'passou'));
    EXCEPTION WHEN insufficient_privilege THEN PERFORM set_config('role', 'postgres', true); res := res || jsonb_build_array(jsonb_build_array('nem o servidor insere fora da função', true, SQLSTATE)); END;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'desfazer';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN PERFORM set_config('role', 'postgres', true); END;

  -- 5. reprocessar não apaga a execução anterior
  SELECT x.* INTO e FROM pipeline_execucoes x WHERE status IN ('aguardando_revisao','revisada') AND EXISTS (SELECT 1 FROM pipeline_tarefas t WHERE t.execucao_id = x.id) ORDER BY created_at DESC LIMIT 1;
  IF e.id IS NOT NULL THEN
    BEGIN
      SELECT count(*) INTO v_tarefas_antes FROM pipeline_tarefas WHERE execucao_id = e.id;
      SELECT count(*) INTO v_achados_antes FROM achados_auditoria WHERE execucao_id = e.id;
      v_nova := pipeline_reprocessar(e.user_id, e.id, 4, false);
      SELECT count(*) INTO n FROM pipeline_tarefas WHERE execucao_id = e.id;
      res := res || jsonb_build_array(jsonb_build_array('reprocessar preserva tarefas da execução anterior', n = v_tarefas_antes, n || '/' || v_tarefas_antes));
      SELECT count(*) INTO n FROM achados_auditoria WHERE execucao_id = e.id;
      res := res || jsonb_build_array(jsonb_build_array('reprocessar preserva achados da execução anterior', n = v_achados_antes, n || '/' || v_achados_antes));
      res := res || jsonb_build_array(jsonb_build_array('anterior marcada substituída e ligada à nova',
        (SELECT status FROM pipeline_execucoes WHERE id = e.id) = 'substituida' AND (SELECT reprocessa_execucao_id FROM pipeline_execucoes WHERE id = v_nova) = e.id, v_nova::text));
      res := res || jsonb_build_array(jsonb_build_array('reprocessamento registrado no livro',
        EXISTS (SELECT 1 FROM livro_auditoria WHERE execucao_id = v_nova AND tipo = 'execucao_reprocessada'), ''));
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'desfazer';
    EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL; END;
  ELSE
    res := res || jsonb_build_array(jsonb_build_array('reprocessar preserva execução anterior', NULL, 'sem execução concluída para testar'));
  END IF;

  -- 6. versão de documento imutável
  BEGIN
    UPDATE arquivos_conta SET sha256 = repeat('0', 64) WHERE sha256 IS NOT NULL AND id = (SELECT id FROM arquivos_conta WHERE sha256 IS NOT NULL LIMIT 1);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN res := res || jsonb_build_array(jsonb_build_array('hash do documento imutável', NULL, 'sem arquivo com hash')); ELSE res := res || jsonb_build_array(jsonb_build_array('hash do documento imutável', false, 'passou')); END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'desfazer';
  EXCEPTION WHEN insufficient_privilege THEN res := res || jsonb_build_array(jsonb_build_array('hash do documento imutável', true, SQLERRM));
            WHEN SQLSTATE 'P0001' THEN NULL; END;

  -- 7. achados e decisões não podem ser editados
  BEGIN
    UPDATE achados_auditoria SET detalhe = 'x' WHERE id = (SELECT id FROM achados_auditoria LIMIT 1);
    GET DIAGNOSTICS n = ROW_COUNT;
    res := res || jsonb_build_array(jsonb_build_array('achado não pode ser editado', n = 0, 'linhas ' || n));
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'desfazer';
  EXCEPTION WHEN insufficient_privilege THEN res := res || jsonb_build_array(jsonb_build_array('achado não pode ser editado', true, SQLERRM));
            WHEN SQLSTATE 'P0001' THEN NULL; END;
  INSERT INTO pg_temp._h SELECT x->>0, (x->>1)::boolean, x->>2 FROM jsonb_array_elements(res) x;
END $$;
SELECT * FROM _h;

-- 8. Decisões do auditor: append-only, encadeadas, no livro, só o dono (rodado em 30/11/2026: 6/6).
-- Ver bloco equivalente no histórico do ADR-0007 (decidir_achado duas vezes → substitui_id, arredondamento, livro íntegro, P0002 para outro usuário).
