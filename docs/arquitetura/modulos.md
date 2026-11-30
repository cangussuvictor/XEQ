# Módulos do backend (monólito modular)

Um único app TanStack Start + Lovable Cloud. Domínios ficam em `src/modules/<contexto>/` com três camadas:

| Camada | Pasta | Pode importar | Não pode |
|---|---|---|---|
| Domínio | `domain/` | outros domínios puros (`src/lib/*.ts` puros), `shared/erros` | React, Supabase, AI Gateway |
| Aplicação (casos de uso) | `application/` | domínio, `ports.ts`, `shared` | Supabase, AI Gateway (só via portas) |
| Infraestrutura | `infrastructure/*.server.ts` | Supabase, Storage, AI Gateway | ser importada por componentes |
| Fronteira HTTP | `src/lib/*.functions.ts` | caso de uso + infraestrutura | regras de negócio |

Componentes React chamam só as server functions (fronteira) e exibem DTOs.

## Contextos implementados (com código real)
- **Document Management** (`src/modules/document-management`): registrar/cancelar envio, ler conta, conferir documentos.
- **AI Processing** (`src/modules/ai-processing`): única porta para o AI Gateway; prompts versionados (`VERSAO_PROMPT`), saída validada por Zod.
- **Shared** (`src/modules/shared`): erros padronizados (`ErroAplicacao`) e fronteira com log estruturado.

## Contextos ainda em `src/lib` (regras puras, migram por etapas)
- Revenue Audit / Reconciliation Engine: `auditoria-documental.ts`, `cruzamento.ts`, `enfermaria.ts`, `alertas.ts`.
- Billing and Account / Reporting: `conta-real.ts`, `xeq.ts`.

## Contextos ainda não existentes (não criar pasta vazia)
Identity and Access (além do login), Hospital and Organization, Patient and Encounter, Contract and Pricing, Audit Evidence and Traceability, Clinical Data Normalization. Cada um nasce quando houver o primeiro caso de uso real.
