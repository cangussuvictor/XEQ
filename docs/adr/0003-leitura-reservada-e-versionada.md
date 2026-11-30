# ADR-0003: Reserva atômica da leitura e conferência versionada
**Contexto:** conta presa em "processando"; dois cliques iniciavam duas leituras; a conferência não registrava modelo nem regras.
**Decisão:** reserva por UPDATE condicional (`status <> processando OR updated_at < agora-10min`). Conferência grava `modelo`, `versaoPrompt` e `versaoRegras`, e o resultado é calculado no servidor.
**Alternativas:** fila externa (sem gargalo medido que justifique); tabela de execuções (próxima etapa).
**Consequências:** leituras concorrentes bloqueadas; resultado reproduzível. Ainda falta: histórico imutável de extrações e trava na conferência.
