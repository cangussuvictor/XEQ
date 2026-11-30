CREATE TABLE public.arquivos_conta (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conta_id UUID NOT NULL REFERENCES public.contas_enviadas(id) ON DELETE CASCADE,
  user_id UUID NOT NULL DEFAULT auth.uid(),
  nome_arquivo TEXT NOT NULL,
  caminho_arquivo TEXT NOT NULL UNIQUE,
  tipo_mime TEXT NOT NULL,
  tamanho_bytes INTEGER NOT NULL CHECK (tamanho_bytes > 0 AND tamanho_bytes <= 20971520),
  ordem INTEGER NOT NULL CHECK (ordem > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (conta_id, ordem)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.arquivos_conta TO authenticated;
GRANT ALL ON public.arquivos_conta TO service_role;

ALTER TABLE public.arquivos_conta ENABLE ROW LEVEL SECURITY;

CREATE INDEX arquivos_conta_user_idx ON public.arquivos_conta (user_id);
CREATE INDEX arquivos_conta_conta_ordem_idx ON public.arquivos_conta (conta_id, ordem);

CREATE POLICY "Usuário vê arquivos das próprias contas"
ON public.arquivos_conta FOR SELECT TO authenticated
USING (
  user_id = (select auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.contas_enviadas c
    WHERE c.id = conta_id AND c.user_id = (select auth.uid())
  )
);

CREATE POLICY "Usuário envia arquivos para próprias contas"
ON public.arquivos_conta FOR INSERT TO authenticated
WITH CHECK (
  user_id = (select auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.contas_enviadas c
    WHERE c.id = conta_id AND c.user_id = (select auth.uid())
  )
);

CREATE POLICY "Usuário atualiza arquivos das próprias contas"
ON public.arquivos_conta FOR UPDATE TO authenticated
USING (
  user_id = (select auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.contas_enviadas c
    WHERE c.id = conta_id AND c.user_id = (select auth.uid())
  )
)
WITH CHECK (
  user_id = (select auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.contas_enviadas c
    WHERE c.id = conta_id AND c.user_id = (select auth.uid())
  )
);

CREATE POLICY "Usuário exclui arquivos das próprias contas"
ON public.arquivos_conta FOR DELETE TO authenticated
USING (
  user_id = (select auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.contas_enviadas c
    WHERE c.id = conta_id AND c.user_id = (select auth.uid())
  )
);

INSERT INTO public.arquivos_conta (
  conta_id, user_id, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes, ordem, created_at
)
SELECT id, user_id, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes, 1, created_at
FROM public.contas_enviadas;