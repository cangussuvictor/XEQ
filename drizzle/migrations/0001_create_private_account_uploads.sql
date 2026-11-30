CREATE TABLE public.contas_enviadas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid(),
  nome_arquivo TEXT NOT NULL,
  caminho_arquivo TEXT NOT NULL UNIQUE,
  tipo_mime TEXT NOT NULL,
  tamanho_bytes INTEGER NOT NULL CHECK (tamanho_bytes > 0 AND tamanho_bytes <= 20971520),
  status TEXT NOT NULL DEFAULT 'enviado' CHECK (status IN ('enviado', 'processando', 'concluida', 'erro')),
  numero_conta TEXT,
  paciente TEXT,
  convenio TEXT,
  procedimento TEXT,
  total_cobrado NUMERIC(14,2),
  analise JSONB,
  erro TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.contas_enviadas TO authenticated;
GRANT ALL ON public.contas_enviadas TO service_role;

ALTER TABLE public.contas_enviadas ENABLE ROW LEVEL SECURITY;

CREATE INDEX contas_enviadas_user_created_idx ON public.contas_enviadas (user_id, created_at DESC);

CREATE POLICY "Usuário vê próprias contas enviadas"
ON public.contas_enviadas FOR SELECT TO authenticated
USING (user_id = (select auth.uid()));

CREATE POLICY "Usuário envia próprias contas"
ON public.contas_enviadas FOR INSERT TO authenticated
WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "Usuário atualiza próprias contas"
ON public.contas_enviadas FOR UPDATE TO authenticated
USING (user_id = (select auth.uid()))
WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "Usuário exclui próprias contas"
ON public.contas_enviadas FOR DELETE TO authenticated
USING (user_id = (select auth.uid()));

CREATE POLICY "Usuário lê próprios arquivos de contas"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'contas-hospitalares' AND (storage.foldername(name))[1] = ((select auth.uid())::text));

CREATE POLICY "Usuário envia próprios arquivos de contas"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'contas-hospitalares' AND (storage.foldername(name))[1] = ((select auth.uid())::text));

CREATE POLICY "Usuário atualiza próprios arquivos de contas"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'contas-hospitalares' AND (storage.foldername(name))[1] = ((select auth.uid())::text))
WITH CHECK (bucket_id = 'contas-hospitalares' AND (storage.foldername(name))[1] = ((select auth.uid())::text));

CREATE POLICY "Usuário exclui próprios arquivos de contas"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'contas-hospitalares' AND (storage.foldername(name))[1] = ((select auth.uid())::text));