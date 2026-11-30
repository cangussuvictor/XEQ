-- 1. Livro append-only com cadeia de hashes
CREATE TABLE public.livro_auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  seq bigint NOT NULL,
  conta_id uuid,
  execucao_id uuid,
  tipo text NOT NULL,
  entidade_id text,
  ator uuid,
  carga jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  hash_anterior text,
  hash text NOT NULL,
  UNIQUE (user_id, seq)
);
GRANT SELECT ON public.livro_auditoria TO authenticated;
GRANT SELECT ON public.livro_auditoria TO service_role;
ALTER TABLE public.livro_auditoria ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Dono lê seu livro de auditoria" ON public.livro_auditoria FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE INDEX livro_auditoria_execucao_idx ON public.livro_auditoria (execucao_id, seq) WHERE execucao_id IS NOT NULL;
CREATE INDEX livro_auditoria_entidade_idx ON public.livro_auditoria (user_id, entidade_id);

-- Texto canônico do hash v1 (documentado em docs/adr/0007):
-- 'v1' | seq | user_id | tipo | entidade_id | created_at UTC ISO µs | hash_anterior ou 'GENESIS' | carga::text
CREATE OR REPLACE FUNCTION public.livro_texto_canonico(p_seq bigint, p_user uuid, p_tipo text, p_entidade text, p_em timestamptz, p_anterior text, p_carga jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT concat_ws('|', 'v1', p_seq::text, p_user::text, p_tipo, coalesce(p_entidade, ''),
    to_char(p_em AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), coalesce(p_anterior, 'GENESIS'), p_carga::text)
$$;

CREATE OR REPLACE FUNCTION public.livro_registrar(p_user uuid, p_conta uuid, p_exec uuid, p_tipo text, p_entidade text, p_carga jsonb, p_ator uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_seq bigint; v_ant text; v_em timestamptz := clock_timestamp(); v_hash text; v_carga jsonb := coalesce(p_carga, '{}'::jsonb);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('livro:' || p_user::text, 0));
  SELECT seq, hash INTO v_seq, v_ant FROM livro_auditoria WHERE user_id = p_user ORDER BY seq DESC LIMIT 1;
  v_seq := coalesce(v_seq, 0) + 1;
  v_hash := encode(sha256(convert_to(livro_texto_canonico(v_seq, p_user, p_tipo, p_entidade, v_em, v_ant, v_carga), 'UTF8')), 'hex');
  INSERT INTO livro_auditoria (user_id, seq, conta_id, execucao_id, tipo, entidade_id, ator, carga, created_at, hash_anterior, hash)
  VALUES (p_user, v_seq, p_conta, p_exec, p_tipo, p_entidade, p_ator, v_carga, v_em, v_ant, v_hash);
  RETURN v_hash;
END $$;
REVOKE EXECUTE ON FUNCTION public.livro_registrar(uuid,uuid,uuid,text,text,jsonb,uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.livro_registrar(uuid,uuid,uuid,text,text,jsonb,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.livro_bloquear_alteracao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'livro de auditoria é somente inclusão (% bloqueado)', TG_OP USING ERRCODE = '42501'; END $$;
CREATE TRIGGER livro_sem_update BEFORE UPDATE OR DELETE ON public.livro_auditoria FOR EACH ROW EXECUTE FUNCTION public.livro_bloquear_alteracao();
CREATE TRIGGER livro_sem_truncate BEFORE TRUNCATE ON public.livro_auditoria FOR EACH STATEMENT EXECUTE FUNCTION public.livro_bloquear_alteracao();

-- Verificação: recomputa cada hash e confere o encadeamento e a sequência sem buracos.
CREATE OR REPLACE FUNCTION public.livro_verificar(p_user uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r livro_auditoria; v_ant text := NULL; v_esp bigint := 1; v_n bigint := 0;
BEGIN
  FOR r IN SELECT * FROM livro_auditoria WHERE user_id = p_user ORDER BY seq LOOP
    v_n := v_n + 1;
    IF r.seq <> v_esp THEN RETURN jsonb_build_object('ok', false, 'seq', r.seq, 'motivo', 'sequência com lacuna (esperado ' || v_esp || ')', 'total', v_n); END IF;
    IF r.hash_anterior IS DISTINCT FROM v_ant THEN RETURN jsonb_build_object('ok', false, 'seq', r.seq, 'motivo', 'hash_anterior não aponta para o registro anterior', 'total', v_n); END IF;
    IF r.hash <> encode(sha256(convert_to(livro_texto_canonico(r.seq, r.user_id, r.tipo, r.entidade_id, r.created_at, r.hash_anterior, r.carga), 'UTF8')), 'hex') THEN
      RETURN jsonb_build_object('ok', false, 'seq', r.seq, 'motivo', 'conteúdo não confere com o hash', 'total', v_n);
    END IF;
    v_ant := r.hash; v_esp := v_esp + 1;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'total', v_n, 'ultimo_hash', v_ant);
END $$;
REVOKE EXECUTE ON FUNCTION public.livro_verificar(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.livro_verificar(uuid) TO service_role;

-- 2. Proveniência no achado
ALTER TABLE public.achados_auditoria
  ADD COLUMN regra text NOT NULL DEFAULT 'desconhecida',
  ADD COLUMN versao_regras text,
  ADD COLUMN modelo text,
  ADD COLUMN versao_prompt text,
  ADD COLUMN proveniencia jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 3. Decisões do auditor (append-only)
CREATE TABLE public.decisoes_achados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  achado_id uuid NOT NULL REFERENCES public.achados_auditoria(id),
  execucao_id uuid NOT NULL,
  user_id uuid NOT NULL,
  revisor uuid NOT NULL,
  decisao text NOT NULL CHECK (decisao IN ('confirmado','rejeitado','ajustado')),
  valor_final numeric(14,2) CHECK (valor_final IS NULL OR valor_final >= 0),
  justificativa text NOT NULL CHECK (length(justificativa) BETWEEN 3 AND 2000),
  substitui_id uuid REFERENCES public.decisoes_achados(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (decisao <> 'ajustado' OR valor_final IS NOT NULL)
);
GRANT SELECT ON public.decisoes_achados TO authenticated;
GRANT SELECT ON public.decisoes_achados TO service_role;
ALTER TABLE public.decisoes_achados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Dono lê suas decisões" ON public.decisoes_achados FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE INDEX decisoes_achados_achado_idx ON public.decisoes_achados (achado_id, created_at DESC);
CREATE INDEX decisoes_achados_user_idx ON public.decisoes_achados (user_id);
CREATE INDEX decisoes_achados_substitui_idx ON public.decisoes_achados (substitui_id);
CREATE TRIGGER decisoes_sem_update BEFORE UPDATE OR DELETE ON public.decisoes_achados FOR EACH ROW EXECUTE FUNCTION public.livro_bloquear_alteracao();
CREATE TRIGGER achados_sem_update BEFORE UPDATE ON public.achados_auditoria FOR EACH ROW EXECUTE FUNCTION public.livro_bloquear_alteracao();

CREATE OR REPLACE FUNCTION public.decidir_achado(p_user uuid, p_achado uuid, p_decisao text, p_valor numeric, p_justificativa text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a achados_auditoria; e pipeline_execucoes; v_ant uuid; v_id uuid;
BEGIN
  SELECT * INTO a FROM achados_auditoria WHERE id = p_achado AND user_id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'achado não encontrado' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO e FROM pipeline_execucoes WHERE id = a.execucao_id AND user_id = p_user FOR UPDATE;
  IF e.status NOT IN ('aguardando_revisao','revisada') THEN RAISE EXCEPTION 'execução não está em revisão (%)', e.status USING ERRCODE = '55P03'; END IF;
  SELECT id INTO v_ant FROM decisoes_achados WHERE achado_id = p_achado ORDER BY created_at DESC, id DESC LIMIT 1;
  INSERT INTO decisoes_achados (achado_id, execucao_id, user_id, revisor, decisao, valor_final, justificativa, substitui_id)
  VALUES (p_achado, a.execucao_id, p_user, p_user, p_decisao, round(p_valor, 2), btrim(p_justificativa), v_ant) RETURNING id INTO v_id;
  PERFORM livro_registrar(p_user, a.conta_id, a.execucao_id, 'decisao_auditor', v_id::text,
    jsonb_build_object('achado_id', p_achado, 'chave', a.chave, 'decisao', p_decisao, 'valor_final', round(p_valor, 2),
      'justificativa', btrim(p_justificativa), 'substitui_id', v_ant, 'revisor', p_user), p_user);
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.decidir_achado(uuid,uuid,text,numeric,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decidir_achado(uuid,uuid,text,numeric,text) TO service_role;

-- 4. Versão de documento: hash gravado uma vez, nunca trocado; registro no livro.
CREATE OR REPLACE FUNCTION public.arquivo_versao_documento() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.sha256 IS NOT NULL AND NEW.sha256 IS DISTINCT FROM OLD.sha256 THEN
    RAISE EXCEPTION 'versão do documento é imutável: envie um novo arquivo' USING ERRCODE = '42501';
  END IF;
  IF OLD.sha256 IS NULL AND NEW.sha256 IS NOT NULL THEN
    PERFORM livro_registrar(NEW.user_id, NEW.conta_id, NULL, 'documento_versao', NEW.id::text,
      jsonb_build_object('arquivo_id', NEW.id, 'ordem', NEW.ordem, 'sha256', NEW.sha256, 'tamanho_bytes', NEW.tamanho_bytes,
        'tipo_mime', NEW.tipo_mime, 'caminho', NEW.caminho_arquivo), auth.uid());
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.arquivo_versao_documento() FROM public, anon, authenticated;
CREATE TRIGGER arquivo_versao BEFORE UPDATE OF sha256 ON public.arquivos_conta FOR EACH ROW EXECUTE FUNCTION public.arquivo_versao_documento();

-- 5. Execuções: substituição em vez de apagar
ALTER TABLE public.pipeline_execucoes DROP CONSTRAINT pipeline_execucoes_status_check;
ALTER TABLE public.pipeline_execucoes ADD CONSTRAINT pipeline_execucoes_status_check
  CHECK (status = ANY (ARRAY['em_andamento','aguardando_revisao','revisada','falhou','cancelada','substituida']));
ALTER TABLE public.pipeline_execucoes ADD COLUMN reprocessa_execucao_id uuid REFERENCES public.pipeline_execucoes(id);
CREATE INDEX pipeline_execucoes_reprocessa_idx ON public.pipeline_execucoes (reprocessa_execucao_id);

CREATE OR REPLACE FUNCTION public.pipeline_iniciar(p_user uuid, p_conta uuid, p_chave text, p_modelo text, p_versao_prompt text, p_versao_regras text, p_tarefas jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_exec uuid; v_ativa uuid;
BEGIN
  PERFORM 1 FROM contas_enviadas WHERE id = p_conta AND user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'conta não encontrada' USING ERRCODE = 'P0002'; END IF;
  SELECT id INTO v_exec FROM pipeline_execucoes
   WHERE user_id = p_user AND conta_id = p_conta AND chave_idempotencia = p_chave AND status IN ('em_andamento','aguardando_revisao','revisada');
  IF v_exec IS NOT NULL THEN
    PERFORM pipeline_evento(v_exec, NULL, 'inicio_deduplicado', jsonb_build_object('chave', p_chave));
    RETURN jsonb_build_object('execucao_id', v_exec, 'nova', false);
  END IF;
  SELECT id INTO v_ativa FROM pipeline_execucoes WHERE conta_id = p_conta AND status = 'em_andamento';
  IF v_ativa IS NOT NULL THEN RAISE EXCEPTION 'já existe processamento ativo' USING ERRCODE = '55P03'; END IF;
  INSERT INTO pipeline_execucoes (user_id, conta_id, chave_idempotencia, modelo, versao_prompt, versao_regras)
  VALUES (p_user, p_conta, p_chave, p_modelo, p_versao_prompt, p_versao_regras) RETURNING id INTO v_exec;
  INSERT INTO pipeline_tarefas (execucao_id, user_id, etapa, ordem, parte, max_tentativas, timeout_segundos, entrada)
  SELECT v_exec, p_user, t->>'etapa', (t->>'ordem')::int, (t->>'parte')::int, (t->>'max_tentativas')::int, (t->>'timeout_segundos')::int, coalesce(t->'entrada', '{}'::jsonb)
  FROM jsonb_array_elements(p_tarefas) t;
  UPDATE contas_enviadas SET status = 'processando', erro = NULL WHERE id = p_conta AND user_id = p_user;
  PERFORM pipeline_evento(v_exec, NULL, 'execucao_criada', jsonb_build_object('chave', p_chave, 'tarefas', jsonb_array_length(p_tarefas)));
  PERFORM livro_registrar(p_user, p_conta, v_exec, 'execucao_iniciada', v_exec::text, jsonb_build_object(
    'chave', p_chave, 'modelo', p_modelo, 'versao_prompt', p_versao_prompt, 'versao_regras', p_versao_regras,
    'arquivos', (SELECT coalesce(jsonb_agg(jsonb_build_object('arquivo_id', id, 'ordem', ordem, 'sha256', sha256, 'tamanho_bytes', tamanho_bytes) ORDER BY ordem), '[]'::jsonb)
                 FROM arquivos_conta WHERE conta_id = p_conta AND user_id = p_user)), NULL);
  RETURN jsonb_build_object('execucao_id', v_exec, 'nova', true);
END $$;

CREATE OR REPLACE FUNCTION public.pipeline_concluir(p_user uuid, p_tarefa uuid, p_token uuid, p_resultado jsonb, p_proximas jsonb, p_achados jsonb, p_efeito_conta jsonb)
RETURNS text LANGUAGE plpgsql SET search_path = public AS $$
DECLARE t pipeline_tarefas; e pipeline_execucoes; v_n int; a record;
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
  PERFORM livro_registrar(e.user_id, e.conta_id, e.id, 'etapa_concluida', t.id::text, jsonb_build_object(
    'etapa', t.etapa, 'parte', t.parte, 'tentativa', t.tentativas,
    'entrada_sha256', encode(sha256(convert_to(t.entrada::text, 'UTF8')), 'hex'),
    'saida_sha256', encode(sha256(convert_to(p_resultado::text, 'UTF8')), 'hex')), NULL);

  IF p_achados IS NOT NULL AND jsonb_array_length(p_achados) > 0 THEN
    FOR a IN
      INSERT INTO achados_auditoria (execucao_id, user_id, conta_id, etapa, chave, gravidade, titulo, detalhe, valor, regra, versao_regras, modelo, versao_prompt, proveniencia)
      SELECT e.id, e.user_id, e.conta_id, t.etapa, x->>'chave', x->>'gravidade', x->>'titulo', coalesce(x->>'detalhe',''), round((x->>'valor')::numeric, 2),
        coalesce(x->>'regra', 'desconhecida'), e.versao_regras, e.modelo, e.versao_prompt, coalesce(x->'proveniencia', '{}'::jsonb)
      FROM jsonb_array_elements(p_achados) x
      ON CONFLICT (execucao_id, chave) DO NOTHING
      RETURNING *
    LOOP
      PERFORM livro_registrar(e.user_id, e.conta_id, e.id, 'achado', a.id::text, jsonb_build_object(
        'chave', a.chave, 'etapa', a.etapa, 'regra', a.regra, 'versao_regras', a.versao_regras, 'modelo', a.modelo, 'versao_prompt', a.versao_prompt,
        'gravidade', a.gravidade, 'titulo', a.titulo, 'detalhe', a.detalhe, 'valor', a.valor, 'proveniencia', a.proveniencia, 'tarefa_id', t.id), NULL);
    END LOOP;
  END IF;

  IF p_efeito_conta IS NOT NULL THEN
    UPDATE contas_enviadas SET status = 'concluida', erro = NULL,
      analise = p_efeito_conta->'analise', auditoria_documental = p_efeito_conta->'auditoria_documental',
      total_cobrado = round((p_efeito_conta->>'total_cobrado')::numeric, 2),
      numero_conta = nullif(p_efeito_conta->>'numero_conta',''), paciente = nullif(p_efeito_conta->>'paciente',''),
      convenio = nullif(p_efeito_conta->>'convenio',''), procedimento = nullif(p_efeito_conta->>'procedimento','')
     WHERE id = e.conta_id AND user_id = e.user_id;
    PERFORM livro_registrar(e.user_id, e.conta_id, e.id, 'resultado_conciliacao', e.id::text, jsonb_build_object(
      'total_cobrado', round((p_efeito_conta->>'total_cobrado')::numeric, 2),
      'analise_sha256', encode(sha256(convert_to((p_efeito_conta->'analise')::text, 'UTF8')), 'hex'),
      'auditoria_sha256', encode(sha256(convert_to((p_efeito_conta->'auditoria_documental')::text, 'UTF8')), 'hex')), NULL);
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

-- Reprocessar = nova execução. A anterior fica intacta (status 'substituida').
DROP FUNCTION public.pipeline_reprocessar(uuid, uuid, integer, boolean);
CREATE FUNCTION public.pipeline_reprocessar(p_user uuid, p_exec uuid, p_ordem integer, p_somente_falhas boolean)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e pipeline_execucoes; v_n int; v_nova uuid;
BEGIN
  SELECT * INTO e FROM pipeline_execucoes WHERE id = p_exec AND user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'execução não encontrada' USING ERRCODE = 'P0002'; END IF;
  IF e.status IN ('em_andamento','substituida') THEN RAISE EXCEPTION 'execução % não pode ser reprocessada', e.status USING ERRCODE = '55P03'; END IF;
  IF EXISTS (SELECT 1 FROM pipeline_execucoes WHERE conta_id = e.conta_id AND status = 'em_andamento') THEN
    RAISE EXCEPTION 'já existe processamento ativo' USING ERRCODE = '55P03';
  END IF;
  SELECT count(*) INTO v_n FROM pipeline_tarefas WHERE execucao_id = p_exec AND ordem = p_ordem;
  IF v_n = 0 THEN RAISE EXCEPTION 'etapa ainda não executada' USING ERRCODE = '22023'; END IF;
  UPDATE pipeline_execucoes SET status = 'substituida' WHERE id = p_exec;
  INSERT INTO pipeline_execucoes (user_id, conta_id, chave_idempotencia, modelo, versao_prompt, versao_regras, reprocessa_execucao_id)
  VALUES (p_user, e.conta_id, e.chave_idempotencia, e.modelo, e.versao_prompt, e.versao_regras, p_exec) RETURNING id INTO v_nova;
  -- etapas anteriores: cópia exata (mesma saída, mesmo hash) para não pagar de novo a leitura
  INSERT INTO pipeline_tarefas (execucao_id, user_id, etapa, ordem, parte, status, tentativas, max_tentativas, timeout_segundos, entrada, resultado, concluida_em)
  SELECT v_nova, user_id, etapa, ordem, parte, 'concluida', tentativas, max_tentativas, timeout_segundos, entrada, resultado, concluida_em
    FROM pipeline_tarefas WHERE execucao_id = p_exec AND status = 'concluida'
     AND (ordem < p_ordem OR (ordem = p_ordem AND p_somente_falhas));
  INSERT INTO pipeline_tarefas (execucao_id, user_id, etapa, ordem, parte, max_tentativas, timeout_segundos, entrada)
  SELECT v_nova, user_id, etapa, ordem, parte, max_tentativas, timeout_segundos, entrada
    FROM pipeline_tarefas WHERE execucao_id = p_exec AND ordem = p_ordem AND (NOT p_somente_falhas OR status <> 'concluida');
  INSERT INTO achados_auditoria (execucao_id, user_id, conta_id, etapa, chave, gravidade, titulo, detalhe, valor, regra, versao_regras, modelo, versao_prompt, proveniencia)
  SELECT v_nova, a.user_id, a.conta_id, a.etapa, a.chave, a.gravidade, a.titulo, a.detalhe, a.valor, a.regra, a.versao_regras, a.modelo, a.versao_prompt,
         a.proveniencia || jsonb_build_object('copiado_de', a.id)
    FROM achados_auditoria a WHERE a.execucao_id = p_exec
     AND a.etapa IN (SELECT DISTINCT etapa FROM pipeline_tarefas WHERE execucao_id = p_exec AND (ordem < p_ordem OR (ordem = p_ordem AND p_somente_falhas)));
  UPDATE contas_enviadas SET status = 'processando', erro = NULL WHERE id = e.conta_id AND user_id = p_user;
  PERFORM pipeline_evento(p_exec, NULL, 'substituida', jsonb_build_object('por', v_nova, 'ordem', p_ordem));
  PERFORM pipeline_evento(v_nova, NULL, 'reprocessamento', jsonb_build_object('de', p_exec, 'ordem', p_ordem, 'somente_falhas', p_somente_falhas));
  PERFORM livro_registrar(p_user, e.conta_id, v_nova, 'execucao_reprocessada', v_nova::text,
    jsonb_build_object('de', p_exec, 'ordem', p_ordem, 'somente_falhas', p_somente_falhas, 'modelo', e.modelo, 'versao_prompt', e.versao_prompt, 'versao_regras', e.versao_regras), p_user);
  RETURN v_nova;
END $$;

CREATE OR REPLACE FUNCTION public.pipeline_revisar(p_user uuid, p_exec uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e pipeline_execucoes;
BEGIN
  UPDATE pipeline_execucoes SET status = 'revisada', revisado_em = now() WHERE id = p_exec AND user_id = p_user AND status = 'aguardando_revisao' RETURNING * INTO e;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM pipeline_evento(p_exec, NULL, 'revisada', '{}'::jsonb);
  PERFORM livro_registrar(p_user, e.conta_id, p_exec, 'revisao_final', p_exec::text, (
    SELECT jsonb_build_object('revisor', p_user, 'achados', count(*),
      'decididos', count(d.id), 'confirmados', count(*) FILTER (WHERE d.decisao = 'confirmado'),
      'rejeitados', count(*) FILTER (WHERE d.decisao = 'rejeitado'), 'ajustados', count(*) FILTER (WHERE d.decisao = 'ajustado'))
    FROM achados_auditoria a
    LEFT JOIN LATERAL (SELECT id, decisao FROM decisoes_achados WHERE achado_id = a.id ORDER BY created_at DESC, id DESC LIMIT 1) d ON true
    WHERE a.execucao_id = p_exec), p_user);
  RETURN true;
END $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['pipeline_iniciar(uuid,uuid,text,text,text,text,jsonb)','pipeline_concluir(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb)',
    'pipeline_reprocessar(uuid,uuid,integer,boolean)','pipeline_revisar(uuid,uuid)'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM public, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;