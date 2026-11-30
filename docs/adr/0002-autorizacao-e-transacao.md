# ADR-0002: Sessão obrigatória em toda server function e transação no registro de envio
**Contexto:** `lerEtiqueta` e `lerAprazamento` estavam abertas. O envio era gravado em 2 inserts do navegador, com rollback manual.
**Decisão:** `requireSupabaseAuth` em todas as server functions, verificada por teste estático. Registro de envio via função `registrar_envio_conta` (SECURITY INVOKER, valida pasta do usuário) chamada pelo caso de uso.
**Alternativas:** service role no servidor (rejeitada: ignora a RLS).
**Consequências:** a RLS continua sendo a última barreira; o banco rejeita caminhos fora da pasta mesmo se o código errar.
