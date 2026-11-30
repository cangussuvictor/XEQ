CREATE OR REPLACE FUNCTION public.registrar_envio_conta(p_conta_id uuid, p_arquivos jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_primeiro jsonb;
  v_qtd integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'não autenticado' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_arquivos) <> 'array' THEN
    RAISE EXCEPTION 'arquivos inválidos' USING ERRCODE = '22023';
  END IF;
  v_qtd := jsonb_array_length(p_arquivos);
  IF v_qtd < 1 OR v_qtd > 20 THEN
    RAISE EXCEPTION 'quantidade de arquivos inválida' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_arquivos) a
    WHERE split_part(a->>'caminho_arquivo', '/', 1) <> auth.uid()::text
       OR split_part(a->>'caminho_arquivo', '/', 2) <> p_conta_id::text
  ) THEN
    RAISE EXCEPTION 'caminho fora da pasta do usuário' USING ERRCODE = '42501';
  END IF;
  SELECT a INTO v_primeiro FROM jsonb_array_elements(p_arquivos) a ORDER BY (a->>'ordem')::int LIMIT 1;

  INSERT INTO public.contas_enviadas (id, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes)
  VALUES (p_conta_id, v_primeiro->>'nome_arquivo', v_primeiro->>'caminho_arquivo', v_primeiro->>'tipo_mime', (v_primeiro->>'tamanho_bytes')::int);

  INSERT INTO public.arquivos_conta (conta_id, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes, ordem)
  SELECT p_conta_id, a->>'nome_arquivo', a->>'caminho_arquivo', a->>'tipo_mime', (a->>'tamanho_bytes')::int, (a->>'ordem')::int
  FROM jsonb_array_elements(p_arquivos) a;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.registrar_envio_conta(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.registrar_envio_conta(uuid, jsonb) TO authenticated, service_role;