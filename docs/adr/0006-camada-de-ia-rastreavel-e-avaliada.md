# ADR-0006 — Camada de IA estruturada, rastreável e avaliada

Status: aceito (30/11/2026)

## Contexto
A IA lê contas e prontuários. Antes deste ADR: schemas estritos e Zod já existiam, mas sem evidência por campo, sem
telemetria persistida (latência/tokens/custo), sem defesa explícita contra instruções escritas em documentos, sem
medida empírica de qualidade e sem regressão ao trocar modelo/prompt.

## Decisão
Pipeline (dentro da esteira do ADR-0005):

| Componente | Onde |
| --- | --- |
| Classificação de documento, OCR/parsing, extração estruturada | `gateway.server.ts` (`lerParteDocumentos`, `lerParteConta`) — JSON schema estrito |
| Validação de schema no servidor | Zod em `chamarIA` + etapa `validacao_schema` |
| Respostas incompletas/inválidas/recusa | `chamarIA`: `incomplete` → FALHA_IA (retry da esteira), JSON/schema inválido → FALHA_IA, recusa → revisão manual |
| Evidence mapping | campo `evidencia {arquivo, pagina, trecho}` em cada item/registro |
| Entity resolution + normalização | `domain/qualidade.ts` (`resolverEntidades`, sinônimos marca→genérico) |
| Confidence assessment | `avaliarQualidade`: só sinais verificáveis (evidência, número no trecho, aritmética, campos, injeção). Confiança declarada pelo LLM não é pedida nem usada |
| Revisão humana | baixa confiança e injeção viram achados na etapa `normalizacao`; a execução termina em revisão humana |
| Avaliação offline | `avaliacao/` (dataset sintético, métricas, baseline) + `bun run avaliar:ia` (modelo real) + `src/test/avaliacao-ia.test.ts` (camada determinística) |
| Monitoramento em produção | tabela `ia_chamadas` + visão `ia_monitoramento_diario` (sem conteúdo documental) |

Segurança: instruções do sistema ficam em `instructions`; documentos vão delimitados como `<<<DOCUMENTO NAO CONFIAVEL>>>`;
texto que tenta instruir a IA é transcrito, sinalizado e vira achado de gravidade alta. Minimização: o provedor recebe
apenas o lote, rotulado `arquivo-N` (sem nome original); a telemetria não guarda conteúdo, paciente ou nome de arquivo.
Limites: 4 arquivos e 30 MB por chamada, `max_output_tokens` 32k (leitura) / 4k (etiqueta, aprazamento).
Retry: apenas pela esteira (`classificarFalha`), nunca dentro da chamada.

Decisões financeiras continuam nas regras determinísticas (`auditoria-documental.ts`, `alertas.ts`, `xeq.ts`) e na revisão humana.

## Alternativas
- Pedir “confidence” ao modelo — rejeitado: não é calibrado.
- Avaliação só manual — rejeitado: troca de prompt pioraria a qualidade em silêncio.
- Guardar prompts/respostas para auditoria — adiado: dado sensível; o gateway já tem os logs por `gateway_request_id`.

## Consequências
- `VERSAO_PROMPT` 2026-11-30.2 muda a chave de execução: contas antigas são relidas só se o usuário reprocessar.
- Custo em `ia_chamadas` é estimativa por token (calibrada nos logs); o custo real está nos logs do AI Gateway.
- Antes de mudar modelo/prompt: `bun run avaliar:ia`; sai com código 1 se cair abaixo de `baseline.json`.
- Dataset sintético é a única exceção à regra “sem dados fictícios” e não aparece em nenhuma tela.
- Pendente: ampliar o dataset com casos reais anonimizados rotulados pelo hospital; tela de monitoramento.
