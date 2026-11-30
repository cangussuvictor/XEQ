-- Testes de autorização e isolamento multi-tenant (não destrutivos: toda escrita esperada é negada;
-- qualquer escrita que passasse dispara RAISE no próprio bloco e é desfeita). Rode via run_sql.
-- Usuário B é um UUID aleatório sem dados; A é um dono real de contas.
CREATE TEMP TABLE IF NOT EXISTS _r (teste text, ok boolean, obs text);
TRUNCATE _r;
GRANT ALL ON _r TO authenticated, anon;
DO $$
DECLARE a uuid; conta uuid; b uuid := gen_random_uuid(); n int; msg text;
BEGIN
  SELECT user_id, id INTO a, conta FROM contas_enviadas ORDER BY created_at DESC LIMIT 1;

  -- como B (authenticated)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  SELECT count(*) INTO n FROM contas_enviadas WHERE user_id = a;            INSERT INTO pg_temp._r VALUES ('B não lê contas de A', n = 0, n::text);
  SELECT count(*) INTO n FROM arquivos_conta WHERE user_id = a;             INSERT INTO pg_temp._r VALUES ('B não lê arquivos de A', n = 0, n::text);
  SELECT count(*) INTO n FROM pipeline_tarefas WHERE user_id = a;           INSERT INTO pg_temp._r VALUES ('B não lê tarefas de A', n = 0, n::text);
  SELECT count(*) INTO n FROM achados_auditoria WHERE user_id = a;          INSERT INTO pg_temp._r VALUES ('B não lê achados de A', n = 0, n::text);
  SELECT count(*) INTO n FROM ia_chamadas WHERE user_id = a;                INSERT INTO pg_temp._r VALUES ('B não lê telemetria de A', n = 0, n::text);
  SELECT count(*) INTO n FROM eventos_seguranca WHERE user_id = a;          INSERT INTO pg_temp._r VALUES ('B não lê eventos de A', n = 0, n::text);
  SELECT count(*) INTO n FROM storage.objects WHERE (storage.foldername(name))[1] = a::text; INSERT INTO pg_temp._r VALUES ('B não lê arquivos de A no storage', n = 0, n::text);

  BEGIN UPDATE contas_enviadas SET analise = '{}' WHERE id = conta; RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'VULN';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN INSERT INTO pg_temp._r VALUES ('B não altera análise (sem UPDATE)', false, 'escrita passou (desfeita)'); WHEN OTHERS THEN INSERT INTO pg_temp._r VALUES ('B não altera análise (sem UPDATE)', true, SQLERRM); END;

  BEGIN INSERT INTO arquivos_conta(conta_id, user_id, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes, ordem)
        VALUES (conta, b, 'x.pdf', b || '/' || conta || '/99-x.pdf', 'application/pdf', 10, 99);
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'VULN';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN INSERT INTO pg_temp._r VALUES ('IDOR: B não anexa arquivo à conta de A', false, 'escrita passou (desfeita)'); WHEN OTHERS THEN INSERT INTO pg_temp._r VALUES ('IDOR: B não anexa arquivo à conta de A', true, SQLSTATE); END;

  BEGIN INSERT INTO contas_enviadas(user_id, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes) VALUES (a, 'x', a || '/x', 'application/pdf', 1);
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'VULN';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN INSERT INTO pg_temp._r VALUES ('B não cria conta em nome de A', false, 'escrita passou (desfeita)'); WHEN OTHERS THEN INSERT INTO pg_temp._r VALUES ('B não cria conta em nome de A', true, SQLSTATE); END;

  BEGIN PERFORM pipeline_iniciar(a, conta, 'x', 'm', 'p', 'r', '[]'::jsonb); RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'VULN';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN INSERT INTO pg_temp._r VALUES ('Navegador não chama RPC da esteira', false, 'escrita passou (desfeita)'); WHEN OTHERS THEN INSERT INTO pg_temp._r VALUES ('Navegador não chama RPC da esteira', true, SQLSTATE); END;

  BEGIN PERFORM registrar_envio_conta(conta, '[]'::jsonb); RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'VULN';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN INSERT INTO pg_temp._r VALUES ('B não registra envio na conta de A', false, 'escrita passou (desfeita)'); WHEN OTHERS THEN INSERT INTO pg_temp._r VALUES ('B não registra envio na conta de A', true, SQLSTATE); END;

  BEGIN INSERT INTO eventos_seguranca(user_id, evento, recurso) VALUES (b, 'forjado', 'x'); RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'VULN';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN INSERT INTO pg_temp._r VALUES ('Log de segurança não aceita escrita do navegador', false, 'escrita passou (desfeita)'); WHEN OTHERS THEN INSERT INTO pg_temp._r VALUES ('Log de segurança não aceita escrita do navegador', true, SQLSTATE); END;

  BEGIN DELETE FROM pipeline_eventos WHERE user_id = a; GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'VULN'; END IF; INSERT INTO pg_temp._r VALUES ('Trilha da esteira imutável', true, '0 linhas');
  EXCEPTION WHEN SQLSTATE 'P0001' THEN INSERT INTO pg_temp._r VALUES ('Trilha da esteira imutável', false, 'apagou (desfeito)'); WHEN OTHERS THEN INSERT INTO pg_temp._r VALUES ('Trilha da esteira imutável', true, SQLSTATE); END;

  -- como anônimo
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('role', 'anon', true);
  BEGIN SELECT count(*) INTO n FROM contas_enviadas; INSERT INTO pg_temp._r VALUES ('Anônimo não lê contas', n = 0, n::text);
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO pg_temp._r VALUES ('Anônimo não lê contas', true, SQLSTATE); END;
  BEGIN SELECT count(*) INTO n FROM storage.objects WHERE bucket_id = 'contas-hospitalares'; INSERT INTO pg_temp._r VALUES ('Anônimo não lê storage', n = 0, n::text);
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO pg_temp._r VALUES ('Anônimo não lê storage', true, SQLSTATE); END;

  PERFORM set_config('role', 'postgres', true);
END $$;
SELECT * FROM _r;
