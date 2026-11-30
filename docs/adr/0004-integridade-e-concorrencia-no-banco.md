# ADR-0004: Integridade, isolamento e concorrência garantidos no banco

**Contexto:** a RLS isolava usuários, mas havia caminhos alternativos: o navegador podia dar UPDATE em `contas_enviadas` (forjar status/análise/total) e em `arquivos_conta`/storage (trocar evidência); filhos podiam apontar para pai de outro dono via service role; `qtd` era gravado por read-modify-write (lost update); uma leitura expirada podia sobrescrever a nova.

**Decisão (migrations 0005–0007):**
- Tenant atual = usuário (`user_id`). FKs compostas `(pai_id, user_id)` garantem que filho e pai têm o mesmo dono, inclusive em operações privilegiadas. Dono imutável por trigger. Caminho de arquivo `<user_id>/<conta_id>/` por CHECK.
- Estado da conta é server-owned: `authenticated` não tem UPDATE em `contas_enviadas`/`arquivos_conta`; trigger de INSERT zera campos de servidor; o servidor grava com service role filtrando sempre `id + user_id`.
- Evidência imutável: sem UPDATE em arquivos (tabela e storage).
- Dinheiro: `total_cobrado NUMERIC(14,2)`, `preco_unit` com CHECK de escala 4 e ≥ 0, `moeda = 'BRL'`. Regra de arredondamento: half-up (igual ao `round()` do PostgreSQL), em `src/modules/shared/dinheiro.ts`.
- Concorrência: reserva por UPDATE condicional + token de fencing (`reserva_leitura`); conclusão só grava se o token ainda vale. Quantidade por documento via RPC `definir_quantidade_registro` (jsonb_set atômico).
- Índices: removidos duplicados (`arquivos_conta_conta_ordem_idx`, `registros_cirurgia_id_idx`, `conferencias_etiqueta_user_id_idx`); FKs compostas cobertas por índices com a coluna do pai na frente; listas por dono usam `(user_id, created_at desc)`.

**Alternativas:** tabela `hospitais` + membros agora (sem caso de uso nem convite definidos — fica para quando houver compartilhamento); `NUMERIC` → centavos inteiros (troca de tipo quebraria o app publicado; NUMERIC com escala fixa é exato); locks pessimistas (`SELECT … FOR UPDATE`) — desnecessários, pois todas as escritas concorrentes são um único UPDATE condicional.

**Consequências:** testes reais em `supabase/tests/integridade.sql` (27 casos, executados em transação desfeita). EXPLAIN ANALYZE com o volume atual (≈10 contas) sempre escolhe seq scan; reavaliar índices e paginação por cursor (`created_at, id`) quando houver volume real. Rollback: cada migration é aditiva ou remove só restrições/índices; reverter = nova migration inversa.
