# Falhas de provedores — 2026-12-06

ROOT_CAUSE_PROVIDER=NOT_PROVEN
ROOT_CAUSE_STAGE=NOT_PROVEN
ROOT_CAUSE_REASON=histórico não identifica provedor/contrato da resposta original
LIVE_PROVIDER_CALLS=0 nesta auditoria
GMAIL_CALLS=0

## Evidência estática e revisão independente

- No HML base `bec6b8a`, Tavily em `packages/enrichment/src/providers.ts` classifica HTTP e JSON/schema/campo; falha ao consumir o body podia cair no classificador externo genérico, sem provider/stage/httpStatus específico. A PR #377 altera esse caso para falha de transporte retryable com `*_RESPONSE`, reason sanitizada e status recebido quando disponível.
- No mesmo HML base, CNPJ.ws diferencia HTTP, JSON, schema/campo e CNPJ divergente; o body histórico não foi retido. A fixture representa o contrato esperado, não reproduz o payload histórico.
- Overpass classifica HTTP, JSON, schema/campo e falha de leitura do body; testes usam fetch fixtures sintéticas.
- A fixture CNPJ é contrato esperado, não reprodução histórica.
- PR #377 HEAD `d7d3b786c3f701350ba77449205f3209ef8fcb80` está Draft; CI `47656985784` passou em 7/7 jobs. Não está mergeada nem implantada.
- Revisão estática independente confirmou que PR #377 não corrige incompatibilidade de JSON/schema nem determina qual adapter produziu os registros históricos.
- Logs dos runs `35725306813`, `35751966573` e `35771707056` (slots de 2026-09-22) contêm `INVALID_SOURCE_RESPONSE`; os campos estruturados de provider/stage/reason/status HTTP não estão presentes. O issue #365 descreve collection `FAILED` e classificação do worker como sucesso naquela versão. Os nomes Tavily/Overpass aparecem em outras partes dos logs, sem correlação suficiente para atribuí-los à falha.
- O HEAD HML atual `bec6b8a` já contém no one-shot a classificação `COLLECTION_SOURCE_FAILURE` e chama `shutdown(1)`; `oneshot.test.ts` e `process-job-failure.test.ts` passaram 9/9 no worktree local, cujos arquivos `apps/worker` não diferem do HEAD HML. Isso testa a correção de propagação atual, mas não demonstra runtime no Render nem substitui CI/deploy do SHA.
- Slots com `INVALID_SOURCE_RESPONSE` não bastam para atribuir Tavily ou CNPJ.ws sem provider/stage persistidos. Não foram feitas chamadas reais a providers nesta auditoria.

## PR #377

Aberta e Draft, HEAD `d7d3b786c3f701350ba77449205f3209ef8fcb80`, base HML `bec6b8a25f811338c62fe86562dfb1d3f5e551d6`. CI `47656985784` concluiu sucesso em sete jobs. Corrige o diagnóstico de falha de transporte ao ler body, registrando estágio de resposta e status HTTP quando disponível; não prova incompatibilidade histórica de JSON/schema nem a corrige por antecipação. O código da PR não está no HML live.

## Próxima validação segura

Próxima prova para a causa histórica: diagnóstico persistido por enums fechados (`provider`, `failureStage`, `failureReason`, `httpStatus`, `retryable`), sem payload bruto ou PII, seguido por fixture offline sanitizada e reprodução controlada só depois dos gates HML. Não executar PR #369: ela ativa egress, `POST /collect` e mutação de descoberta.
