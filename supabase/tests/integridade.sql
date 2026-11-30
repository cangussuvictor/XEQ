-- Testes reais de integridade, isolamento e concorrência da XEQ.
-- Rodam dentro de um único bloco que termina com RAISE: tudo é desfeito (rollback) e o relatório
-- vem na mensagem de erro. Cada caso roda em subtransação (BEGIN/EXCEPTION).
DO $$
DECLARE
  a uuid := '00000000-0000-4000-8000-00000000000a';
  b uuid := '00000000-0000-4000-8000-00000000000b';
  cir uuid; reg uuid; conta uuid := gen_random_uuid(); n int; r text := ''; v jsonb; t1 uuid; t2 uuid;
BEGIN
  -- helpers inline: "como(x)" = papel authenticated com sub x
  PERFORM set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  INSERT INTO cirurgias (codigo, paciente, procedimento) VALUES ('T1','P','Proc') RETURNING id INTO cir;
  INSERT INTO registros (cirurgia_id, descricao, categoria, preco_unit) VALUES (cir,'Fio','Fios',10.5) RETURNING id INTO reg;
  r := r || E'\nOK  A cria cirurgia e item';

  -- 1 money
  BEGIN INSERT INTO registros (cirurgia_id, descricao, categoria, preco_unit) VALUES (cir,'x','x',-1); r := r || E'\nFAIL preço negativo aceito';
  EXCEPTION WHEN check_violation THEN r := r || E'\nOK  preço negativo rejeitado'; END;
  BEGIN INSERT INTO registros (cirurgia_id, descricao, categoria, preco_unit) VALUES (cir,'x','x',1.123456); r := r || E'\nFAIL preço com 6 casas aceito';
  EXCEPTION WHEN check_violation THEN r := r || E'\nOK  preço com mais de 4 casas rejeitado'; END;
  -- 2 domain
  BEGIN UPDATE registros SET qtd = '{"Farmácia": -2}' WHERE id = reg; r := r || E'\nFAIL qtd negativa aceita';
  EXCEPTION WHEN check_violation THEN r := r || E'\nOK  quantidade negativa rejeitada'; END;
  BEGIN UPDATE registros SET qtd = '{"Farmácia": 1.5}' WHERE id = reg; r := r || E'\nFAIL qtd fracionada aceita';
  EXCEPTION WHEN check_violation THEN r := r || E'\nOK  quantidade fracionada rejeitada'; END;
  BEGIN UPDATE registros SET qtd = '{"Inventado": 1}' WHERE id = reg; r := r || E'\nFAIL documento inválido aceito';
  EXCEPTION WHEN check_violation THEN r := r || E'\nOK  documento inexistente rejeitado'; END;
  -- 3 atomic quantity (two "tabs" editing different documents)
  PERFORM definir_quantidade_registro(reg, 'Farmácia', 2);
  v := definir_quantidade_registro(reg, 'Ficha anestésica', 1);
  r := r || CASE WHEN v = '{"Farmácia": 2, "Ficha anestésica": 1}' THEN E'\nOK  edições simultâneas preservadas: ' ELSE E'\nFAIL lost update: ' END || v::text;
  -- 4 owner immutable
  BEGIN UPDATE cirurgias SET user_id = b WHERE id = cir; r := r || E'\nFAIL dono alterado';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN r := r || E'\nOK  troca de dono bloqueada'; END;
  -- 5 account: browser cannot forge server-owned fields
  PERFORM registrar_envio_conta(conta, jsonb_build_array(jsonb_build_object('nome_arquivo','f.jpg','caminho_arquivo',a||'/'||conta||'/01.jpg','tipo_mime','image/jpeg','tamanho_bytes',100,'ordem',1)));
  SELECT count(*) INTO n FROM contas_enviadas WHERE id = conta AND status = 'enviado';
  r := r || CASE WHEN n = 1 THEN E'\nOK  envio registrado em transação' ELSE E'\nFAIL envio' END;
  BEGIN UPDATE contas_enviadas SET status = 'concluida', total_cobrado = 1 WHERE id = conta; r := r || E'\nFAIL navegador alterou status';
  EXCEPTION WHEN insufficient_privilege THEN r := r || E'\nOK  navegador não altera status/análise'; END;
  BEGIN INSERT INTO contas_enviadas (id, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes, status, total_cobrado, analise)
        VALUES (gen_random_uuid(), 'x', 'x', 'image/jpeg', 1, 'concluida', 999, '{}'); r := r || E'\nFAIL insert forjado aceito';
  EXCEPTION WHEN check_violation THEN r := r || E'\nOK  insert com caminho fora da pasta rejeitado'; END;
  DECLARE c2 uuid := gen_random_uuid(); BEGIN
    INSERT INTO contas_enviadas (id, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes, status, total_cobrado, analise)
      VALUES (c2, 'x', a||'/'||c2||'/x', 'image/jpeg', 1, 'concluida', 999, '{}');
    SELECT count(*) INTO n FROM contas_enviadas WHERE id = c2 AND status = 'enviado' AND total_cobrado IS NULL AND analise IS NULL;
    r := r || CASE WHEN n = 1 THEN E'\nOK  insert forjado neutralizado (status/total/análise zerados)' ELSE E'\nFAIL insert forjado gravou análise' END;
  END;
  BEGIN UPDATE arquivos_conta SET caminho_arquivo = 'outro' WHERE conta_id = conta; r := r || E'\nFAIL evidência alterada';
  EXCEPTION WHEN insufficient_privilege THEN r := r || E'\nOK  arquivo de evidência imutável'; END;
  BEGIN PERFORM registrar_envio_conta(gen_random_uuid(), jsonb_build_array(jsonb_build_object('nome_arquivo','f','caminho_arquivo',b||'/x/01','tipo_mime','image/jpeg','tamanho_bytes',1,'ordem',1))); r := r || E'\nFAIL caminho de outro usuário aceito';
  EXCEPTION WHEN insufficient_privilege THEN r := r || E'\nOK  envio na pasta de outro usuário rejeitado'; END;

  -- 6 cross-tenant as B
  PERFORM set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM cirurgias WHERE id = cir; r := r || CASE WHEN n = 0 THEN E'\nOK  B não vê cirurgia de A' ELSE E'\nFAIL B vê A' END;
  SELECT count(*) INTO n FROM contas_enviadas WHERE id = conta; r := r || CASE WHEN n = 0 THEN E'\nOK  B não vê conta de A' ELSE E'\nFAIL B vê conta' END;
  UPDATE registros SET qtd = '{}' WHERE id = reg; GET DIAGNOSTICS n = ROW_COUNT; r := r || CASE WHEN n = 0 THEN E'\nOK  B não altera item de A' ELSE E'\nFAIL B alterou' END;
  DELETE FROM contas_enviadas WHERE id = conta; GET DIAGNOSTICS n = ROW_COUNT; r := r || CASE WHEN n = 0 THEN E'\nOK  B não exclui conta de A' ELSE E'\nFAIL B excluiu' END;
  BEGIN PERFORM definir_quantidade_registro(reg, 'Farmácia', 9); r := r || E'\nFAIL B usou RPC no item de A';
  EXCEPTION WHEN no_data_found THEN r := r || E'\nOK  RPC de quantidade respeita o dono'; END;
  BEGIN INSERT INTO registros (cirurgia_id, descricao, categoria) VALUES (cir,'invasor','x'); r := r || E'\nFAIL B inseriu item na cirurgia de A';
  EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN r := r || E'\nOK  B não insere item na cirurgia de A'; END;

  -- 7 privileged path (service role): composite FK blocks cross-owner child even bypassing RLS
  EXECUTE 'SET LOCAL ROLE service_role';
  BEGIN INSERT INTO registros (cirurgia_id, user_id, descricao, categoria) VALUES (cir, b, 'x', 'x'); r := r || E'\nFAIL service role misturou donos';
  EXCEPTION WHEN foreign_key_violation THEN r := r || E'\nOK  mesmo o servidor não liga item de B à cirurgia de A'; END;
  -- total_cobrado é NUMERIC(14,2): o banco arredonda meio centavo para cima, igual a arredondarCentavos()
  UPDATE contas_enviadas SET total_cobrado = 10.005 WHERE id = conta;
  SELECT count(*) INTO n FROM contas_enviadas WHERE id = conta AND total_cobrado = 10.01;
  r := r || CASE WHEN n=1 THEN E'\nOK  10,005 gravado como 10,01 (half-up)' ELSE E'\nFAIL arredondamento' END;
  BEGIN UPDATE contas_enviadas SET total_cobrado = -1 WHERE id = conta; r := r || E'\nFAIL total negativo';
  EXCEPTION WHEN check_violation THEN r := r || E'\nOK  total negativo rejeitado'; END;

  -- 8 concurrency: reservation + fencing token (same statements the server runs)
  t1 := gen_random_uuid(); t2 := gen_random_uuid();
  UPDATE contas_enviadas SET status='processando', reserva_leitura=t1 WHERE id=conta AND (status<>'processando' OR updated_at < now()-interval '10 min'); GET DIAGNOSTICS n = ROW_COUNT;
  r := r || CASE WHEN n=1 THEN E'\nOK  1ª reserva obtida' ELSE E'\nFAIL 1ª reserva' END;
  UPDATE contas_enviadas SET status='processando', reserva_leitura=t2 WHERE id=conta AND (status<>'processando' OR updated_at < now()-interval '10 min'); GET DIAGNOSTICS n = ROW_COUNT;
  r := r || CASE WHEN n=0 THEN E'\nOK  2ª reserva simultânea recusada' ELSE E'\nFAIL duas reservas' END;
  UPDATE contas_enviadas SET reserva_leitura=t2 WHERE id=conta; -- simula reserva expirada e retomada
  UPDATE contas_enviadas SET status='concluida', total_cobrado=1 WHERE id=conta AND status='processando' AND reserva_leitura=t1; GET DIAGNOSTICS n = ROW_COUNT;
  r := r || CASE WHEN n=0 THEN E'\nOK  leitura antiga (token vencido) não sobrescreve a nova' ELSE E'\nFAIL leitura antiga gravou' END;

  -- 9 cascade
  DELETE FROM cirurgias WHERE id = cir; SELECT count(*) INTO n FROM registros WHERE id = reg;
  r := r || CASE WHEN n=0 THEN E'\nOK  excluir cirurgia remove itens (cascata)' ELSE E'\nFAIL órfão' END;

  RAISE EXCEPTION 'RELATORIO (tudo desfeito):%', r;
END $$;
