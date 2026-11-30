-- 1. Ownership integrity: child rows must share the parent's owner
ALTER TABLE public.cirurgias ADD CONSTRAINT cirurgias_id_user_key UNIQUE (id, user_id);
ALTER TABLE public.registros ADD CONSTRAINT registros_id_user_key UNIQUE (id, user_id);
ALTER TABLE public.contas_enviadas ADD CONSTRAINT contas_enviadas_id_user_key UNIQUE (id, user_id);

ALTER TABLE public.registros ADD CONSTRAINT registros_cirurgia_dono_fkey
  FOREIGN KEY (cirurgia_id, user_id) REFERENCES public.cirurgias(id, user_id) ON DELETE CASCADE;
ALTER TABLE public.conferencias_etiqueta ADD CONSTRAINT conferencias_registro_dono_fkey
  FOREIGN KEY (registro_id, user_id) REFERENCES public.registros(id, user_id) ON DELETE CASCADE;
ALTER TABLE public.arquivos_conta ADD CONSTRAINT arquivos_conta_dono_fkey
  FOREIGN KEY (conta_id, user_id) REFERENCES public.contas_enviadas(id, user_id) ON DELETE CASCADE;

-- 2. Storage path must be <user_id>/<conta_id>/...
ALTER TABLE public.contas_enviadas ADD CONSTRAINT contas_enviadas_caminho_dono_check
  CHECK (split_part(caminho_arquivo, '/', 1) = user_id::text AND split_part(caminho_arquivo, '/', 2) = id::text);
ALTER TABLE public.arquivos_conta ADD CONSTRAINT arquivos_conta_caminho_dono_check
  CHECK (split_part(caminho_arquivo, '/', 1) = user_id::text AND split_part(caminho_arquivo, '/', 2) = conta_id::text);

-- 3. Money
ALTER TABLE public.contas_enviadas ADD COLUMN moeda text NOT NULL DEFAULT 'BRL';
ALTER TABLE public.contas_enviadas ADD CONSTRAINT contas_enviadas_moeda_check CHECK (moeda = 'BRL');
ALTER TABLE public.contas_enviadas ADD CONSTRAINT contas_enviadas_total_check
  CHECK (total_cobrado IS NULL OR (total_cobrado >= 0 AND total_cobrado = round(total_cobrado, 2) AND total_cobrado < 1000000000000));
ALTER TABLE public.registros ADD CONSTRAINT registros_preco_unit_check
  CHECK (preco_unit >= 0 AND preco_unit = round(preco_unit, 4) AND preco_unit < 10000000000);

-- 4. Domain checks
ALTER TABLE public.registros ADD CONSTRAINT registros_qtd_check CHECK (
  jsonb_typeof(qtd) = 'object'
  AND NOT jsonb_path_exists(qtd, '$.* ? (@.type() != "number" || @ < 0 || @ != @.floor())')
  AND (qtd - ARRAY['Descrição cirúrgica','Ficha anestésica','Farmácia','Ficha de enfermagem','OPME']) = '{}'::jsonb
);
ALTER TABLE public.registros ADD CONSTRAINT registros_esperado_check
  CHECK (esperado <@ ARRAY['Descrição cirúrgica','Ficha anestésica','Farmácia','Ficha de enfermagem','OPME']::text[]);

-- 5. Fencing token for account reading
ALTER TABLE public.contas_enviadas ADD COLUMN reserva_leitura uuid;

-- 6. Server-owned fields cannot be forged on insert by the browser
CREATE OR REPLACE FUNCTION public.contas_enviadas_insert_seguro()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'service_role' THEN
    NEW.user_id := auth.uid();
    NEW.status := 'enviado';
    NEW.analise := NULL; NEW.auditoria_documental := NULL; NEW.total_cobrado := NULL;
    NEW.numero_conta := NULL; NEW.paciente := NULL; NEW.convenio := NULL; NEW.procedimento := NULL;
    NEW.erro := NULL; NEW.reserva_leitura := NULL;
    NEW.created_at := now(); NEW.updated_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER contas_enviadas_insert_seguro BEFORE INSERT ON public.contas_enviadas
  FOR EACH ROW EXECUTE FUNCTION public.contas_enviadas_insert_seguro();

-- 7. Owner is immutable; updated_at set by the database clock
CREATE OR REPLACE FUNCTION public.dono_imutavel()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'o dono do registro não pode ser alterado' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cirurgias_dono_imutavel BEFORE UPDATE ON public.cirurgias FOR EACH ROW EXECUTE FUNCTION public.dono_imutavel();
CREATE TRIGGER registros_dono_imutavel BEFORE UPDATE ON public.registros FOR EACH ROW EXECUTE FUNCTION public.dono_imutavel();
CREATE TRIGGER contas_enviadas_dono_imutavel BEFORE UPDATE ON public.contas_enviadas FOR EACH ROW EXECUTE FUNCTION public.dono_imutavel();

CREATE OR REPLACE FUNCTION public.tocar_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER contas_enviadas_updated_at BEFORE UPDATE ON public.contas_enviadas FOR EACH ROW EXECUTE FUNCTION public.tocar_updated_at();

-- 8. Browser cannot update account state or evidence; only the server (service role, explicit owner filter)
REVOKE UPDATE ON public.contas_enviadas FROM authenticated, anon;
REVOKE UPDATE ON public.arquivos_conta FROM authenticated, anon;
DROP POLICY IF EXISTS "Usuário atualiza próprias contas" ON public.contas_enviadas;
DROP POLICY IF EXISTS "Usuário atualiza arquivos das próprias contas" ON public.arquivos_conta;
DROP POLICY IF EXISTS "Usuário atualiza próprios arquivos de contas" ON storage.objects;
GRANT ALL ON public.contas_enviadas TO service_role;
GRANT ALL ON public.arquivos_conta TO service_role;

-- 9. Atomic quantity change (no read-modify-write of the whole jsonb)
CREATE OR REPLACE FUNCTION public.definir_quantidade_registro(p_registro_id uuid, p_documento text, p_valor integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'não autenticado' USING ERRCODE = '42501'; END IF;
  IF p_valor IS NOT NULL AND p_valor < 0 THEN RAISE EXCEPTION 'quantidade inválida' USING ERRCODE = '22023'; END IF;
  UPDATE public.registros
     SET qtd = CASE WHEN p_valor IS NULL THEN qtd - p_documento ELSE jsonb_set(qtd, ARRAY[p_documento], to_jsonb(p_valor)) END
   WHERE id = p_registro_id AND user_id = auth.uid()
  RETURNING qtd INTO v;
  IF v IS NULL THEN RAISE EXCEPTION 'registro não encontrado' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END $$;
REVOKE EXECUTE ON FUNCTION public.definir_quantidade_registro(uuid, text, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.definir_quantidade_registro(uuid, text, integer) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.registrar_envio_conta(uuid, jsonb) FROM public, anon;

-- 10. Indexes: drop duplicates covered by unique constraints / composite FKs
DROP INDEX IF EXISTS public.arquivos_conta_conta_ordem_idx;
DROP INDEX IF EXISTS public.registros_cirurgia_id_idx;
CREATE INDEX registros_cirurgia_user_idx ON public.registros (cirurgia_id, user_id);