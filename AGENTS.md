<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Billing/cost logic lives in src/lib/xeq.ts (pure functions, tested in src/test/xeq.test.ts); cost averages use quantity USED, not billed, so package pricing reflects real consumption.
- Document cross-check (Descrição cirúrgica × ficha anestésica × farmácia × enfermagem × OPME) lives in src/lib/cruzamento.ts, tested in src/test/cruzamento.test.ts; the highest quantity among documents is the reference and each required document registering less is a divergence.
- OPME label photos are read by a server fn (src/lib/etiqueta.functions.ts, AI Gateway openai/gpt-6.1-terra — allowed by workspace retention policy) and compared by conferirEtiqueta in src/lib/cruzamento.ts.

## Project rules
- Data lives in Lovable Cloud; every app table is owned per user (user_id + RLS by auth.uid()) — patient data must never be readable by other accounts until hospital/team sharing is designed.
- Signed-in pages live under src/routes/_authenticated/ (client-only gate); sign-in is /auth (email, Google, Lovable).
- Only three screens: Início, Contas (all per-patient checks), Custos (src/lib/pacotes.ts, costs only, no margin) — why: minimal front.
- Surgical cross-check data access is in src/lib/cirurgias.ts (browser client + React Query key ["cirurgias"]); no demo seeding.
- Ward (enfermaria) cross-check logic lives in src/lib/enfermaria.ts (pure, tested in src/test/enfermaria.test.ts): prescription dose × schedule is the reference quantity; only administrations checked in the printed chart with the technician's stamp are billable.
- Multi-file account reading (src/lib/contas.functions.ts) runs in batches of ARQUIVOS_POR_LOTE files merged by consolidarLeituras; one AI call with 13 photos was killed mid-run.
- Pricing fallback: auditarDocumentos(leitura, precos) prices items missing a printed price from the owner's other saved accounts (precosSupabase, marked origemPreco "banco"); Gasto de sala counts as Farmácia and Evolução as Ficha de enfermagem (documentosEquivalentes) — why: hospital rules for ficha de sala and daily nursing evolution.
- Painel, auditoria, custos e enfermaria read a real uploaded account chosen in ComContaBase (contasListaQuery light list + contaQuery(id), keys under ["conta-base"]; default = most files, choice in localStorage) — why: loading every analysis JSON at once was slow; no fictitious data anywhere.
- Document audit (src/lib/auditoria-documental.ts, pure, tested in src/test/auditoria-documental.test.ts): AI (lerDocumentosConta) classifies each uploaded page by document type and lists what each records; auditarDocumentos cross-checks required documents, flags missing descriptions/labels and lists what must be charged. Saved in contas_enviadas.auditoria_documental.
- Backend layering (docs/arquitetura/modulos.md, ADRs in docs/adr): domains in src/modules/<context>/{domain,application,infrastructure}; src/lib/*.functions.ts are thin boundaries (auth + Zod DTO + use case via executarNaFronteira); components never write tables or run financial rules — why: testable use cases and one place for authorization.
- Every createServerFn uses requireSupabaseAuth (enforced by src/test/casos-de-uso-envio.test.ts); use cases throw ErroAplicacao (src/modules/shared/erros.ts) with user-safe messages.
- AI Gateway calls live only in src/modules/ai-processing/infrastructure/gateway.server.ts; bump VERSAO_PROMPT when a prompt changes and VERSAO_REGRAS (auditoria-documental.ts) when audit rules change.
- Envio registration is transactional via the registrar_envio_conta RPC. Account processing runs through the persisted pipeline (src/modules/processing-pipeline, ADR-0005): at-least-once tasks with lease + token fencing; every side effect goes inside pipeline_concluir (idempotent keys). Never write results outside it. Legacy analisarConta is kept only until removed.
- Do not create folders for bounded contexts without a real use case.
- Account state (status, analysis, conference, totals) is server-owned: browser role has no UPDATE on contas_enviadas/arquivos_conta; server writes use supabaseAdmin always filtered by id + user_id — why: RLS alone let the browser forge an analysis (ADR-0004).
- Child rows use composite FKs (parent_id, user_id) so owners can never mix, even via service role; user_id is immutable by trigger.
- Money: NUMERIC with fixed scale (totals 2, unit price 4), half-up rounding via src/modules/shared/dinheiro.ts before writing.
- Concurrent writes are single conditional UPDATEs or atomic RPCs (reading fencing token reserva_leitura, definir_quantidade_registro); DB tests live in supabase/tests/integridade.sql (run via run_sql, self-rolling-back).

- AI layer (ADR-0006): every extracted item carries evidencia {arquivo,pagina,trecho}; confidence comes only from deterministic signals in src/modules/ai-processing/domain/qualidade.ts, never from the model; documents are sent delimited as untrusted data labelled arquivo-N; each call is logged to ia_chamadas (no document content) — why: traceable, measurable AI that never decides money.
- Before changing model or prompt run `bun run avaliar:ia` (synthetic dataset in src/modules/ai-processing/avaliacao, fails below baseline.json); synthetic data lives only there, never in the UI.
- Security (docs/seguranca/modelo-de-ameacas.md): grants are least-privilege per table (anon has none; authenticated only what the app uses, never TRUNCATE); uploaded bytes are checked by magic number in src/modules/shared/assinatura-arquivo.ts before any AI read; sensitive events go to eventos_seguranca via DB triggers; run supabase/tests/seguranca.sql after policy/grant changes — why: RLS alone is not proof of isolation.
- Lineage (ADR-0007): never update or delete history — reprocessing creates a new execution (reprocessa_execucao_id), decisions are new rows (substitui_id); livro_auditoria/decisoes_achados/achados_auditoria are append-only by trigger and written only via SECURITY DEFINER livro_registrar inside pipeline RPCs; every Achado carries a stable regra id + proveniencia — why: any past analysis must be reconstructible and tampering detectable.
- Public hackathon demo is /demo, reading only src/demo/contas-anonimas.json (anonymized snapshot: no patient name, account number, evidence excerpts or images) — why: patient data must never be public; regenerate the snapshot instead of querying the database from /demo.
