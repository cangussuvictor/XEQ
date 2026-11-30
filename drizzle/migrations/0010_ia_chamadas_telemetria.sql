CREATE TABLE public.ia_chamadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  conta_id uuid,
  execucao_id uuid,
  etapa text,
  parte integer,
  operacao text NOT NULL,
  provedor text NOT NULL,
  modelo text NOT NULL,
  versao_prompt text NOT NULL,
  status text NOT NULL CHECK (status IN ('ok','invalida','incompleta','falha','recusada')),
  erro_codigo text,
  latencia_ms integer NOT NULL CHECK (latencia_ms >= 0),
  arquivos integer NOT NULL DEFAULT 0 CHECK (arquivos >= 0),
  bytes_entrada bigint NOT NULL DEFAULT 0 CHECK (bytes_entrada >= 0),
  tokens_entrada integer CHECK (tokens_entrada >= 0),
  tokens_saida integer CHECK (tokens_saida >= 0),
  tokens_raciocinio integer CHECK (tokens_raciocinio >= 0),
  custo_estimado_creditos numeric(12,6) CHECK (custo_estimado_creditos >= 0),
  gateway_request_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ia_chamadas TO authenticated;
GRANT ALL ON public.ia_chamadas TO service_role;
ALTER TABLE public.ia_chamadas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Dono lê suas chamadas de IA" ON public.ia_chamadas FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE INDEX ia_chamadas_user_created_idx ON public.ia_chamadas (user_id, created_at DESC);
CREATE INDEX ia_chamadas_execucao_idx ON public.ia_chamadas (execucao_id) WHERE execucao_id IS NOT NULL;

CREATE VIEW public.ia_monitoramento_diario WITH (security_invoker = true) AS
SELECT user_id, date_trunc('day', created_at) AS dia, operacao, modelo, versao_prompt,
  count(*) AS chamadas,
  count(*) FILTER (WHERE status = 'ok') AS ok,
  round(avg(CASE WHEN status <> 'ok' THEN 1 ELSE 0 END)::numeric, 4) AS taxa_falha,
  round(avg(latencia_ms))::integer AS latencia_media_ms,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY latencia_ms)::integer AS latencia_p95_ms,
  sum(arquivos) AS documentos,
  count(DISTINCT conta_id) AS contas,
  sum(custo_estimado_creditos) AS custo_creditos,
  round(sum(custo_estimado_creditos) / NULLIF(sum(arquivos), 0), 6) AS custo_por_documento,
  round(sum(custo_estimado_creditos) / NULLIF(count(DISTINCT conta_id), 0), 6) AS custo_por_conta
FROM public.ia_chamadas GROUP BY 1,2,3,4,5;
GRANT SELECT ON public.ia_monitoramento_diario TO authenticated;