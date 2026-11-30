ALTER TABLE public.arquivos_conta ADD COLUMN sha256 text CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$');

CREATE TABLE public.pipeline_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  conta_id uuid NOT NULL,
  chave_idempotencia text NOT NULL,
  trace_id uuid NOT NULL DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'em_andamento' CHECK (status IN ('em_andamento','aguardando_revisao','revisada','falhou','cancelada')),
  cancelamento_solicitado boolean NOT NULL DEFAULT false,
  modelo text NOT NULL, versao_prompt text NOT NULL, versao_regras text NOT NULL,
  erro text,
  revisado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  concluida_em timestamptz,
  UNIQUE (id, user_id),
  FOREIGN KEY (conta_id, user_id) REFERENCES public.contas_enviadas(id, user_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX pipeline_execucoes_uma_ativa ON public.pipeline_execucoes (conta_id) WHERE status = 'em_andamento';
CREATE UNIQUE INDEX pipeline_execucoes_dedup ON public.pipeline_execucoes (user_id, conta_id, chave_idempotencia) WHERE status IN ('em_andamento','aguardando_revisao','revisada');
CREATE INDEX pipeline_execucoes_conta_idx ON public.pipeline_execucoes (conta_id, user_id, created_at DESC);
CREATE INDEX pipeline_execucoes_user_idx ON public.pipeline_execucoes (user_id, created_at DESC);

CREATE TABLE public.pipeline_tarefas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  execucao_id uuid NOT NULL,
  user_id uuid NOT NULL,
  etapa text NOT NULL,
  ordem integer NOT NULL CHECK (ordem >= 0),
  parte integer NOT NULL DEFAULT 0 CHECK (parte >= 0),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','executando','concluida','falhou','morta','cancelada')),
  tentativas integer NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
  max_tentativas integer NOT NULL DEFAULT 3 CHECK (max_tentativas BETWEEN 1 AND 10),
  timeout_segundos integer NOT NULL DEFAULT 60 CHECK (timeout_segundos BETWEEN 5 AND 900),
  disponivel_em timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_ate timestamptz,
  entrada jsonb NOT NULL DEFAULT '{}'::jsonb,
  resultado jsonb,
  erro text,
  erro_tipo text CHECK (erro_tipo IS NULL OR erro_tipo IN ('transitorio','permanente','timeout')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  concluida_em timestamptz,
  UNIQUE (execucao_id, etapa, parte),
  FOREIGN KEY (execucao_id, user_id) REFERENCES public.pipeline_execucoes(id, user_id) ON DELETE CASCADE,
  CHECK ((status = 'executando') = (lease_token IS NOT NULL AND lease_ate IS NOT NULL)),
  CHECK (status <> 'concluida' OR resultado IS NOT NULL)
);
CREATE INDEX pipeline_tarefas_fila_idx ON public.pipeline_tarefas (execucao_id, ordem, parte) WHERE status IN ('pendente','falhou','executando');
CREATE INDEX pipeline_tarefas_user_idx ON public.pipeline_tarefas (user_id);

CREATE TABLE public.pipeline_eventos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  execucao_id uuid NOT NULL,
  user_id uuid NOT NULL,
  trace_id uuid NOT NULL,
  tarefa_id uuid,
  evento text NOT NULL,
  detalhe jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (execucao_id, user_id) REFERENCES public.pipeline_execucoes(id, user_id) ON DELETE CASCADE
);
CREATE INDEX pipeline_eventos_exec_idx ON public.pipeline_eventos (execucao_id, user_id, id);
CREATE INDEX pipeline_eventos_user_idx ON public.pipeline_eventos (user_id);

CREATE TABLE public.achados_auditoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  execucao_id uuid NOT NULL,
  user_id uuid NOT NULL,
  conta_id uuid NOT NULL,
  etapa text NOT NULL,
  chave text NOT NULL,
  gravidade text NOT NULL CHECK (gravidade IN ('alta','media','baixa')),
  titulo text NOT NULL,
  detalhe text NOT NULL DEFAULT '',
  valor numeric(14,2) CHECK (valor IS NULL OR valor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (execucao_id, chave),
  FOREIGN KEY (execucao_id, user_id) REFERENCES public.pipeline_execucoes(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (conta_id, user_id) REFERENCES public.contas_enviadas(id, user_id) ON DELETE CASCADE
);
CREATE INDEX achados_auditoria_exec_user_idx ON public.achados_auditoria (execucao_id, user_id);
CREATE INDEX achados_auditoria_conta_idx ON public.achados_auditoria (conta_id, user_id);
CREATE INDEX achados_auditoria_user_idx ON public.achados_auditoria (user_id);

GRANT SELECT ON public.pipeline_execucoes, public.pipeline_tarefas, public.pipeline_eventos, public.achados_auditoria TO authenticated;
GRANT ALL ON public.pipeline_execucoes, public.pipeline_tarefas, public.pipeline_eventos, public.achados_auditoria TO service_role;

ALTER TABLE public.pipeline_execucoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_tarefas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achados_auditoria ENABLE ROW LEVEL SECURITY;
CREATE POLICY "dono le" ON public.pipeline_execucoes FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "dono le" ON public.pipeline_tarefas FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "dono le" ON public.pipeline_eventos FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "dono le" ON public.achados_auditoria FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE TRIGGER pipeline_execucoes_updated_at BEFORE UPDATE ON public.pipeline_execucoes FOR EACH ROW EXECUTE FUNCTION public.tocar_updated_at();
CREATE TRIGGER pipeline_tarefas_updated_at BEFORE UPDATE ON public.pipeline_tarefas FOR EACH ROW EXECUTE FUNCTION public.tocar_updated_at();
CREATE TRIGGER pipeline_execucoes_dono_imutavel BEFORE UPDATE ON public.pipeline_execucoes FOR EACH ROW EXECUTE FUNCTION public.dono_imutavel();

-- ===== Operations (called only by the server with service role; ownership checked explicitly) =====
CREATE OR REPLACE FUNCTION public.pipeline_evento(p_exec uuid, p_tarefa uuid, p_evento text, p_detalhe jsonb)
RETURNS void LANGUAGE sql SET search_path = public AS $$
  INSERT INTO pipeline_eventos (execucao_id, user_id, trace_id, tarefa_id, evento, detalhe)
  SELECT e.id, e.user_id, e.trace_id, p_tarefa, p_evento, coalesce(p_detalhe, '{}'::jsonb) FROM pipeline_execucoes e WHERE e.id = p_exec;
$$;

-- Start: execution + first tasks in ONE transaction (the task table is the outbox/queue).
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
  RETURN jsonb_build_object('execucao_id', v_exec, 'nova', true);
END $$;

-- Claim: next ready task (pending, retry due, or lease expired = interrupted). SKIP LOCKED for concurrent workers.
CREATE OR REPLACE FUNCTION public.pipeline_reivindicar(p_user uuid, p_exec uuid)
RETURNS SETOF public.pipeline_tarefas LANGUAGE plpgsql SET search_path = public AS $$
DECLARE t pipeline_tarefas; v_recuperada boolean;
BEGIN
  LOOP
    SELECT tk.* INTO t FROM pipeline_tarefas tk JOIN pipeline_execucoes e ON e.id = tk.execucao_id
     WHERE tk.execucao_id = p_exec AND e.user_id = p_user AND e.status = 'em_andamento' AND NOT e.cancelamento_solicitado
       AND ((tk.status IN ('pendente','falhou') AND tk.disponivel_em <= now()) OR (tk.status = 'executando' AND tk.lease_ate < now()))
     ORDER BY tk.ordem, tk.parte
     FOR UPDATE OF tk SKIP LOCKED LIMIT 1;
    IF NOT FOUND THEN RETURN; END IF;
    v_recuperada := t.status = 'executando';
    IF t.tentativas >= t.max_tentativas THEN
      UPDATE pipeline_tarefas SET status = 'morta', lease_token = NULL, lease_ate = NULL,
        erro = coalesce(CASE WHEN v_recuperada THEN 'tempo esgotado (timeout) em todas as tentativas' END, erro),
        erro_tipo = CASE WHEN v_recuperada THEN 'timeout' ELSE erro_tipo END
       WHERE id = t.id;
      UPDATE pipeline_execucoes SET status = 'falhou', erro = 'Etapa ' || t.etapa || ' esgotou as tentativas' WHERE id = p_exec;
      UPDATE contas_enviadas c SET status = 'erro', erro = 'Processamento parou na etapa ' || t.etapa || '. Os arquivos e as etapas concluídas continuam salvos.'
        FROM pipeline_execucoes e WHERE e.id = p_exec AND c.id = e.conta_id AND c.user_id = p_user;
      PERFORM pipeline_evento(p_exec, t.id, 'dead_letter', jsonb_build_object('etapa', t.etapa, 'parte', t.parte, 'tentativas', t.tentativas));
      RETURN;
    END IF;
    UPDATE pipeline_tarefas SET status = 'executando', tentativas = tentativas + 1, lease_token = gen_random_uuid(),
      lease_ate = now() + make_interval(secs => timeout_segundos)
     WHERE id = t.id RETURNING * INTO t;
    PERFORM pipeline_evento(p_exec, t.id, CASE WHEN v_recuperada THEN 'tarefa_recuperada' ELSE 'tarefa_iniciada' END,
      jsonb_build_object('etapa', t.etapa, 'parte', t.parte, 'tentativa', t.tentativas));
    RETURN NEXT t; RETURN;
  END LOOP;
END $$;

-- Complete: result + findings + account side effect + next stage, atomically; fenced by lease token.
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

-- Fail: transient → retry later (backoff chosen by the app); permanent or exhausted → dead letter.
CREATE OR REPLACE FUNCTION public.pipeline_falhar(p_user uuid, p_tarefa uuid, p_token uuid, p_erro text, p_tipo text, p_atraso_ms integer)
RETURNS text LANGUAGE plpgsql SET search_path = public AS $$
DECLARE t pipeline_tarefas; e pipeline_execucoes;
BEGIN
  SELECT x.* INTO e FROM pipeline_execucoes x JOIN pipeline_tarefas k ON k.execucao_id = x.id WHERE k.id = p_tarefa AND x.user_id = p_user FOR UPDATE OF x;
  IF NOT FOUND THEN RETURN 'obsoleta'; END IF;
  SELECT * INTO t FROM pipeline_tarefas WHERE id = p_tarefa AND lease_token = p_token AND status = 'executando' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'obsoleta'; END IF;
  IF p_tipo IN ('transitorio','timeout') AND t.tentativas < t.max_tentativas AND NOT e.cancelamento_solicitado THEN
    UPDATE pipeline_tarefas SET status = 'falhou', erro = left(p_erro, 500), erro_tipo = p_tipo, lease_token = NULL, lease_ate = NULL,
      disponivel_em = now() + make_interval(secs => greatest(p_atraso_ms, 0) / 1000.0) WHERE id = t.id;
    PERFORM pipeline_evento(e.id, t.id, 'retry_agendado', jsonb_build_object('etapa', t.etapa, 'parte', t.parte, 'tentativa', t.tentativas, 'atraso_ms', p_atraso_ms, 'tipo', p_tipo));
    RETURN 'retry';
  END IF;
  UPDATE pipeline_tarefas SET status = 'morta', erro = left(p_erro, 500), erro_tipo = p_tipo, lease_token = NULL, lease_ate = NULL WHERE id = t.id;
  UPDATE pipeline_execucoes SET status = 'falhou', erro = left(p_erro, 500) WHERE id = e.id AND status = 'em_andamento';
  UPDATE contas_enviadas SET status = 'erro', erro = left(p_erro, 500) WHERE id = e.conta_id AND user_id = e.user_id;
  PERFORM pipeline_evento(e.id, t.id, 'dead_letter', jsonb_build_object('etapa', t.etapa, 'parte', t.parte, 'tentativa', t.tentativas, 'tipo', p_tipo));
  RETURN 'morta';
END $$;

CREATE OR REPLACE FUNCTION public.pipeline_cancelar(p_user uuid, p_exec uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e pipeline_execucoes;
BEGIN
  UPDATE pipeline_execucoes SET cancelamento_solicitado = true, status = 'cancelada'
   WHERE id = p_exec AND user_id = p_user AND status = 'em_andamento' RETURNING * INTO e;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE pipeline_tarefas SET status = 'cancelada' WHERE execucao_id = p_exec AND status IN ('pendente','falhou');
  UPDATE contas_enviadas SET status = CASE WHEN analise IS NULL THEN 'enviado' ELSE 'concluida' END, erro = NULL
   WHERE id = e.conta_id AND user_id = p_user AND status = 'processando';
  PERFORM pipeline_evento(p_exec, NULL, 'cancelada', '{}'::jsonb);
  RETURN true;
END $$;

-- Selective reprocessing: reset one stage (or only its dead tasks); earlier stages keep their saved results.
CREATE OR REPLACE FUNCTION public.pipeline_reprocessar(p_user uuid, p_exec uuid, p_ordem integer, p_somente_falhas boolean)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e pipeline_execucoes; v_n int;
BEGIN
  SELECT * INTO e FROM pipeline_execucoes WHERE id = p_exec AND user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'execução não encontrada' USING ERRCODE = 'P0002'; END IF;
  IF e.status = 'em_andamento' THEN RAISE EXCEPTION 'execução em andamento' USING ERRCODE = '55P03'; END IF;
  IF EXISTS (SELECT 1 FROM pipeline_execucoes WHERE conta_id = e.conta_id AND status = 'em_andamento') THEN
    RAISE EXCEPTION 'já existe processamento ativo' USING ERRCODE = '55P03';
  END IF;
  SELECT count(*) INTO v_n FROM pipeline_tarefas WHERE execucao_id = p_exec AND ordem = p_ordem;
  IF v_n = 0 THEN RAISE EXCEPTION 'etapa ainda não executada' USING ERRCODE = '22023'; END IF;
  DELETE FROM achados_auditoria a USING pipeline_tarefas k
   WHERE a.execucao_id = p_exec AND k.execucao_id = p_exec AND k.etapa = a.etapa AND k.ordem >= p_ordem;
  DELETE FROM pipeline_tarefas WHERE execucao_id = p_exec AND ordem > p_ordem;
  UPDATE pipeline_tarefas SET status = 'pendente', tentativas = 0, erro = NULL, erro_tipo = NULL, resultado = NULL,
    lease_token = NULL, lease_ate = NULL, disponivel_em = now(), concluida_em = NULL
   WHERE execucao_id = p_exec AND ordem = p_ordem AND (NOT p_somente_falhas OR status IN ('morta','cancelada','falhou'));
  UPDATE pipeline_execucoes SET status = 'em_andamento', cancelamento_solicitado = false, erro = NULL, concluida_em = NULL, revisado_em = NULL WHERE id = p_exec;
  UPDATE contas_enviadas SET status = 'processando', erro = NULL WHERE id = e.conta_id AND user_id = p_user;
  PERFORM pipeline_evento(p_exec, NULL, 'reprocessamento', jsonb_build_object('ordem', p_ordem, 'somente_falhas', p_somente_falhas));
END $$;

CREATE OR REPLACE FUNCTION public.pipeline_revisar(p_user uuid, p_exec uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE pipeline_execucoes SET status = 'revisada', revisado_em = now() WHERE id = p_exec AND user_id = p_user AND status = 'aguardando_revisao';
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM pipeline_evento(p_exec, NULL, 'revisada', '{}'::jsonb);
  RETURN true;
END $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY[
    'pipeline_evento(uuid,uuid,text,jsonb)','pipeline_iniciar(uuid,uuid,text,text,text,text,jsonb)','pipeline_reivindicar(uuid,uuid)',
    'pipeline_concluir(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb)','pipeline_falhar(uuid,uuid,uuid,text,text,integer)',
    'pipeline_cancelar(uuid,uuid)','pipeline_reprocessar(uuid,uuid,integer,boolean)','pipeline_revisar(uuid,uuid)'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM public, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;