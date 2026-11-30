# ADR-0005: Esteira de processamento persistida, at-least-once com consumidores idempotentes

**Contexto:** a leitura era uma chamada longa e única. Uma queda no meio repetia todos os lotes, não havia retry, dead-letter, cancelamento nem rastreio, e achados podiam se repetir.

**Decisão:** uma fila sobre o próprio Postgres (`pipeline_execucoes`, `pipeline_tarefas`, `pipeline_eventos`, `achados_auditoria`), sem Redis nem Celery. O volume é de dezenas de contas, e o Postgres já dá transação, `SKIP LOCKED` e RLS.

Etapas: validação → armazenamento (sha256 e dedup por conteúdo) → identificação (por lote) → extração (por lote) → validação de schema → normalização → reconciliação → auditoria → revisão humana. INGESTION e STORAGE do arquivo já acontecem no envio (RPC transacional e arquivos imutáveis).

- **Semântica de entrega:** at-least-once. `pipeline_reivindicar` entrega a tarefa com lease (prazo = timeout da etapa) e token novo. Lease vencido = tarefa interrompida, entregue de novo. Uma tarefa pode rodar mais de uma vez; nunca se assume exactly-once.
- **Consistência no consumidor:** `pipeline_concluir` só aceita o token vigente e o lease no prazo (fencing). Resultado, achados (`ON CONFLICT (execucao_id, chave) DO NOTHING`), efeito na conta e criação da próxima etapa (`ON CONFLICT (execucao_id, etapa, parte) DO NOTHING`) acontecem numa única transação. A tarefa só fica "concluída" quando o resultado está gravado.
- **Outbox:** a tabela de tarefas é a própria outbox. A próxima tarefa nasce na mesma transação que conclui a anterior, então não há publicação externa para coordenar e um relay seria redundante. Ele passa a valer só se surgir um consumidor fora do banco.
- **Idempotência:** chave da execução = conta + manifesto dos arquivos (imutáveis) + versões de modelo, prompt e regras. A mesma chave devolve a mesma execução, e há uma única execução ativa por conta (índice único parcial).
- **Falhas:** transitórias (429, rede, 5xx, armazenamento, formato inválido) voltam com backoff exponencial e full jitter (base 2 s, teto 60 s). Permanentes (402, 403, 400, validação) vão direto para dead-letter (`status = morta`). Ao esgotar `max_tentativas`, a tarefa também vai para dead-letter.
- **Timeout:** é o lease. Um resultado que chega depois do prazo é descartado e a tarefa é tentada de novo. A chamada de IA não é abortada (o que já foi gerado é cobrado mesmo assim).
- **Recuperação e reprocessamento:** `pipeline_reprocessar(ordem, somente_falhas)` reabre uma etapa e mantém as anteriores. Cancelar marca a execução, e os resultados das tarefas em voo são descartados.
- **Rastreio:** `trace_id` por execução e eventos por tarefa. Os logs do servidor incluem etapa, parte, tentativa e resultado.
- **Worker:** uma server function com orçamento de 40 s por chamada. O navegador mantém 2 chamadas paralelas enquanto houver trabalho. Sem cron: a execução fica parada se ninguém estiver na página e continua de onde parou ao retomar. Um cron em `/api/public/*` é a evolução para quando houver processamento sem usuário na página.

**Consequências:** testes em `src/test/pipeline.test.ts` (fila em memória com a mesma semântica) e `supabase/tests/pipeline.sql` (funções reais, com rollback). `analisarConta` e `conferirDocumentosConta` continuam como caminho legado até serem removidos.
