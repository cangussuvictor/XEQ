# XEQ — Modelo de ameaças e matriz de riscos (30/11/2026)

Referências: OWASP Top 10 2021 (A01–A10) e ASVS 4.0.3 (V1 arquitetura, V2/V3 autenticação/sessão, V4 acesso, V5 validação, V7 logs, V8 dados, V12 arquivos, V13 API).
Escopo: código em `src/`, banco Lovable Cloud (tabelas, RLS, grants, RPCs, storage), chamadas ao AI Gateway. Não há Edge Functions nem endpoints públicos (`src/routes/api` inexistente) nem exportação de relatórios implementada.

## Fluxos e fronteiras de confiança
```text
Navegador ──(sessão Supabase, JWT)──► Data API (RLS) ──► Postgres
    │                                     ▲
    └─► server functions (requireSupabaseAuth + Zod) ──(service role, sempre id+user_id)──┘
                     └─► AI Gateway (documento = dado não confiável)
Storage privado "contas-hospitalares": caminho <user_id>/<conta>/..., 20 MB, PDF/JPEG/PNG/WebP
```

## Matriz
Probabilidade/impacto: A alto, M médio, B baixo. Risco residual após as mitigações existentes + desta rodada.

| # | Ativo | Ameaça (OWASP) | Vulnerabilidade encontrada | Imp. | Prob. | Mitigação | Residual |
|---|---|---|---|---|---|---|---|
| 1 | Contas/prontuários | Broken Access Control / vazamento entre tenants (A01) | Nenhuma: RLS por `auth.uid()` em todas as tabelas; testado (supabase/tests/seguranca.sql) | A | B | RLS + FKs compostas (parent,user_id) + `user_id` imutável | B |
| 2 | Tabelas do app | Privilégio excessivo (A01/A05, ASVS 4.1.3) | **Encontrada**: `anon` tinha SELECT/INSERT/DELETE/TRUNCATE em todas as tabelas e `authenticated` tinha TRUNCATE (ignora RLS) — protegido só por RLS | A | B | **Corrigido** (migração 0012): anon sem acesso; authenticated só o que o app usa; sem TRUNCATE | B |
| 3 | Conta de outro usuário | IDOR em anexos/envio | Nenhuma: anexar arquivo / registrar envio em conta alheia é negado (42501/22023) | A | B | RLS + RPC `registrar_envio_conta` valida dono e caminho | B |
| 4 | Análise/total | Manipulação de evidência / forjar análise (A04) | Já corrigida (ADR-0004): browser sem UPDATE em contas/arquivos | A | B | Escritas só no servidor, cercadas por token | B |
| 5 | Trilha da esteira/achados | Manipulação de evidência | Nenhuma: só leitura para o dono | M | B | Grants só SELECT; escrita via RPC service role | B |
| 6 | Arquivo enviado | Upload malicioso (A04, ASVS 12.2) | **Encontrada**: MIME validado só pelo declarado pelo navegador; PDF com JavaScript aceito | A | M | **Corrigido**: magic bytes + tipo real = declarado + recusa PDF com /JS, /OpenAction, /Launch, anexos (`assinatura-arquivo.ts`), na esteira e no caminho legado | B |
| 7 | Arquivo enviado | Exclusão de evidência pelo próprio dono | Dono pode apagar o objeto no storage direto pela API | M | B | Exclusões de conta/arquivo agora ficam no log imutável; hash SHA-256 de cada arquivo guardado | M |
| 8 | Funções de servidor | Chamada sem autenticação / abuso de API (A01/A07) | Nenhuma: todas usam `requireSupabaseAuth` (teste automatizado) | A | B | Middleware + Zod em todas | M (sem rate limiting) |
| 9 | Créditos de IA | Abuso/consumo (A04) | Sem limite de taxa por usuário | M | M | Idempotência da esteira (mesma conta+versões não relê), limites por chamada | M — plataforma ainda sem rate limiting padrão |
| 10 | Leitura por IA | Prompt injection (LLM01) | Mitigada no ADR-0006 | A | M | Documento delimitado como não confiável; detecção + achado alto; IA não decide valores | M |
| 11 | Dados do paciente | Exfiltração ao provedor de IA (LLM06) | Envio necessário ao modelo | A | B | Modelo permitido pela política de retenção do workspace; nome de arquivo não enviado; telemetria sem conteúdo | M |
| 12 | Banco | SQL Injection (A03) | Nenhuma: só cliente Supabase parametrizado e RPCs com parâmetros | A | B | — | B |
| 13 | Interface | XSS (A03) | Nenhuma: React escapa; único `dangerouslySetInnerHTML` é CSS estático do gráfico | M | B | — | B |
| 14 | Sessão | CSRF | Não aplicável: autenticação por bearer token, não cookie | — | — | — | B |
| 15 | Rede | SSRF | Não aplicável: servidor não busca URLs fornecidas pelo usuário (imagens vão como data URL) | — | — | — | B |
| 16 | Segredos | Exposição de credenciais (A02/A05) | Nenhuma no código: só chave publicável no cliente; service role e chave de IA só no servidor | A | B | — | B |
| 17 | Operações | Replay | Mitigada: conclusão de tarefa exige token de lease; envio idempotente; reprocessamento por chave | M | B | — | B |
| 18 | Eventos sensíveis | Ausência de log (A09, ASVS 7.1) | **Encontrada**: exclusões e revisões humanas não eram registradas | M | M | **Corrigido** (migração 0011): `eventos_seguranca` gravado por gatilho, só leitura, sem conteúdo clínico | B |
| 19 | Autenticação | Credential stuffing / conta compartilhada (A07) | Sem MFA; política de senha padrão | A | M | Google/Lovable disponíveis | M |
| 20 | Multi-tenant hospitalar | Compartilhamento indevido | Isolamento é por usuário, não por hospital; não há papéis | A | B (hoje) | Bloqueado por design até haver organizações | M — exige projeto de organizações e papéis |
| 21 | Dados em repouso/trânsito | Interceptação (A02) | Nenhuma: HTTPS/TLS e criptografia em repouso da plataforma | A | B | — | B |
| 22 | Retenção | Guarda indefinida de dados sensíveis (LGPD) | Não há política de expurgo | M | M | — | M — precisa de decisão do negócio (prazo) |

## Testes executados (30/11/2026)
- `supabase/tests/seguranca.sql` (não destrutivo, toda escrita que passasse seria desfeita): 16/16 — outro usuário não lê contas, arquivos, tarefas, achados, telemetria, eventos nem objetos do storage de A; não altera análise; não anexa arquivo nem registra envio na conta de A; não cria conta em nome de A; navegador não chama RPCs da esteira; não forja log; não apaga trilha; anônimo não lê contas nem storage. Dono continua lendo seus dados após o ajuste de grants.
- `src/test/seguranca-arquivos.test.ts`: executável disfarçado, SVG/HTML como imagem, tipo trocado, PDF com JavaScript.
- `src/test/casos-de-uso-envio.test.ts`: todas as server functions exigem sessão.
- Varredura de segurança básica: sem achados. Varredura profunda: em execução.

## Pendências
Rate limiting (aguarda primitiva da plataforma), MFA, prazo de retenção/expurgo, organizações e papéis por hospital, impedir exclusão direta de objetos já processados (hoje só auditada), exportação de relatórios (quando existir: servidor, marca d'água, log).
