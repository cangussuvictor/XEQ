# Operações críticas

Todas exigem sessão (`requireSupabaseAuth`) e rodam com o cliente do próprio usuário: a RLS é a autorização final (fail-safe). O teste `src/test/casos-de-uso-envio.test.ts` falha se alguma server function em `src/lib` ficar sem sessão.

## registrarEnvio (`registrarEnvioConta`)
- **Pré-condições:** 1–100 arquivos PDF/JPG/PNG/WebP de até 20 MB; `contaId` UUID novo.
- **Autorização:** usuário autenticado; todo caminho em `<auth.uid()>/<contaId>/` (validado no domínio e de novo na função `registrar_envio_conta` do banco).
- **Invariantes:** ordem 1..N única; envio e lista de arquivos existem juntos.
- **Efeitos:** cria `contas_enviadas` + `arquivos_conta` numa transação (RPC). Os bytes sobem depois, do navegador, para a pasta privada.
- **Falha:** validação → `VALIDACAO`, nada gravado; banco → `FALHA_BANCO`, transação desfeita. Falha no upload → o cliente remove os bytes e chama `cancelarEnvio`.
- **Resultado:** caminhos de destino de cada arquivo.

## cancelarEnvio (`cancelarEnvioConta`)
- **Pré:** envio visível para o usuário. **Efeito:** apaga envio e arquivos (cascade). **Falha:** `NAO_ENCONTRADO`.

## lerConta (`analisarConta`)
- **Pré-condições:** envio existe para o usuário e tem arquivos.
- **Autorização:** RLS em `contas_enviadas`, `arquivos_conta` e storage.
- **Invariantes:** uma leitura ativa por envio. Reserva por UPDATE condicional atômico; uma leitura parada há mais de 10 min pode ser retomada.
- **Efeitos:** IA em partes de 3 arquivos (2 por vez). `processando` → `concluida` com a análise consolidada.
- **Falha:** `EM_PROCESSAMENTO` sem tocar no estado; IA/armazenamento → status `erro` com mensagem segura, e os arquivos nunca são apagados. A causa técnica vai só para o log do servidor.
- **Resultado:** `AnaliseConta` validada por schema.

## conferirDocumentos (`lerDocumentosConta`)
- **Pré:** envio existe e tem arquivos.
- **Invariantes:** regras de documentos obrigatórios e valores a lançar são calculadas no servidor por função pura (`auditarDocumentos`).
- **Efeitos:** grava `{ leitura, resultado, modelo, versaoPrompt, versaoRegras, em }`, o que permite reproduzir o resultado.
- **Falha:** nada é sobrescrito; erro padronizado.
- **Limitação conhecida:** não tem trava própria; duas conferências simultâneas → vale a última (ADR-0003).

## lerEtiqueta / lerAprazamento
- **Pré:** sessão; imagem ≤ 8 MB / PDF ≤ 15 MB.
- **Efeito:** só leitura por IA, sem gravação.
- **Falha:** devolvem `{ erro }` recuperável, com log estruturado.
