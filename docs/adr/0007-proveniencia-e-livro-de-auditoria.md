# ADR-0007 — Proveniência de dados e livro de auditoria com cadeia de hashes

Status: aceito (30/11/2026)

## Problema
Reconstruir qualquer análise passada e responder: por que o achado existe, qual documento o sustenta, qual regra/versão,
qual modelo, o que o auditor decidiu e o que mudou entre duas auditorias. Antes: `pipeline_reprocessar` **apagava**
achados e resultados da execução anterior; achados não tinham regra nem evidência; revisão era um carimbo por execução.

## Cadeia de proveniência
```text
arquivos_conta (id estável, sha256 = versão do documento; imutável após gravado)
  → pipeline_execucoes (modelo, versao_prompt, versao_regras; reprocessa_execucao_id)
    → pipeline_tarefas (entrada/saída por etapa; hashes no livro)
      → normalização (resultado persistido) → regras (Alerta.regra / Falha.regra, VERSAO_REGRAS)
        → achados_auditoria (regra, versao_regras, modelo, versao_prompt, proveniencia{documentos[ordem,sha256], evidencias[arquivo,pagina,trecho], entradas})
          → decisoes_achados (append-only; revisor, justificativa, substitui_id)
            → revisao_final (livro)
```
Identificadores estáveis: UUID de arquivo/execução/tarefa/achado/decisão; `achados_auditoria.chave` determinística por regra+item permite comparar execuções.

## Append-only
- `livro_auditoria`, `decisoes_achados`, `achados_auditoria`: gatilhos bloqueiam UPDATE/DELETE (e TRUNCATE no livro) para **qualquer** papel; grants: só SELECT (nem service role insere direto).
- Escrita só por `livro_registrar` (SECURITY DEFINER), chamada dentro das transações da esteira (`pipeline_iniciar`, `pipeline_concluir`, `pipeline_reprocessar`, `pipeline_revisar`, `decidir_achado`) e pelo gatilho de versão de documento.
- Reprocessar cria **nova execução** (cópia exata das etapas anteriores) e marca a antiga `substituida`. Nada é apagado.
- Alteração legítima = novo registro que referencia o anterior (`substitui_id`, `reprocessa_execucao_id`), nunca edição.

## Hash chaining
Por usuário (`user_id`), sequência `seq` 1..n sem lacunas, serializada por advisory lock.
```
hash_n = hex(SHA-256(UTF-8("v1|seq|user_id|tipo|entidade_id|created_at UTC 'YYYY-MM-DDTHH:MI:SS.ffffffZ'|hash_{n-1} ou 'GENESIS'|carga::text")))
```
`carga::text` é a serialização canônica do jsonb do Postgres (chaves ordenadas, `", "` e `": "`). Cargas grandes (resultados de etapa, análise)
entram como SHA-256 do próprio jsonb, não por inteiro. Campos fora do hash: `id`, `conta_id`, `execucao_id`, `ator` (redundantes ou dentro da carga quando relevantes).

Validação: `livro_verificar(user)` no banco e `verificarCadeia` (src/modules/audit-evidence/domain/cadeia.ts) na aplicação, recomputando independentemente
(vetor de referência comum nos testes). Detecta: conteúdo alterado, registro removido/inserido no meio, reordenação, hash recalculado de um registro isolado.

## Limitações (hash chaining ≠ armazenamento imutável)
- Quem controla o banco (superusuário) pode desligar o gatilho e **reescrever a cadeia inteira** a partir de um ponto, recalculando todos os hashes. A cadeia sozinha não detecta isso nem o **truncamento do fim**.
- Mitigação: âncora externa — `verificarCadeia(registros, { seq, hash })` compara com um par (seq, último hash) guardado fora do banco. Pendente: publicar a âncora periodicamente em armazenamento independente (e-mail, bucket WORM/object lock de outro provedor, ou carimbo de tempo RFC 3161).
- Backups: a plataforma faz backups gerenciados do banco; não são independentes do mesmo provedor. Pendente: exportação periódica do livro para destino sob outra credencial.
- A proteção real vem de controles de acesso (grants mínimos, sem acesso direto do navegador ou do servidor às tabelas do livro) + detecção pela cadeia + âncora externa.

## Consequências
- Conta com decisões de auditor não pode ser excluída (as decisões referenciam os achados e são imutáveis) — retenção por desenho.
- `VERSAO_REGRAS` 2026-11-30.2 (regras ganharam identificador estável).
- Testes: `src/test/proveniencia.test.ts`; banco: `supabase/tests/historico.sql` (15/15) e bloco de decisões (6/6), não destrutivos.
