# Falhas de provedores — 2026-12-06

ROOT_CAUSE_PROVIDER=NOT_PROVEN
ROOT_CAUSE_STAGE=NOT_PROVEN
ROOT_CAUSE_REASON=histórico não identifica provedor/contrato da resposta original
LIVE_PROVIDER_CALLS=0 nesta auditoria
GMAIL_CALLS=0

## Evidência estática e revisão independente

- No HML base `bec6b8a`, Tavily em `packages/enrichment/src/providers.ts` classifica HTTP e JSON/schema/campo; falha ao consumir o body podia cair no classificador externo genérico, sem provider/stage/httpStatus específico. A PR #377 agora mantém `*_RESPONSE` e status recebido, trata timeout e `TypeError` de rede como retryable e erro não reconhecido como `UNKNOWN` não retryable.
- No mesmo HML base, CNPJ.ws diferencia HTTP, JSON, schema/campo e CNPJ divergente; o body histórico não foi retido. A fixture representa o contrato esperado, não reproduz o payload histórico.
- Overpass classifica HTTP, JSON, schema/campo e falha de leitura do body; testes usam fetch fixtures sintéticas.
- A fixture CNPJ é contrato esperado, não reprodução histórica.
- A revisão da PR #377 encontrou que os três loops de retry ignoravam o campo diagnóstico `retryable`. O HEAD `fd9d50fba3042f019848035a711fa570277ee7c9` encerra erros não retryable antes do tratamento específico de rate limit; respostas transitórias timeout/rede continuam com retry limitado.
- Validação do HEAD #377: testes focados 53/53 PASS; suíte completa 5.139 PASS, 8 skipped; typecheck, lint, build e `npm audit --audit-level=high` PASS; CI `47714347135` PASS em 7/7 jobs. Draft, não mergeada nem implantada.
- Revisão estática independente confirmou que PR #377 não corrige incompatibilidade de JSON/schema nem determina qual adapter produziu os registros históricos.
- Logs dos runs `35725306813`, `35751966573` e `35771707056` (slots de 2026-09-22) contêm `INVALID_SOURCE_RESPONSE`; os campos estruturados de provider/stage/reason/status HTTP não estão presentes. O issue #365 descreve collection `FAILED` e classificação do worker como sucesso naquela versão. Os nomes Tavily/Overpass aparecem em outras partes dos logs, sem correlação suficiente para atribuí-los à falha.
- O HEAD HML atual `bec6b8a` já contém no one-shot a classificação `COLLECTION_SOURCE_FAILURE` e chama `shutdown(1)`; `oneshot.test.ts` e `process-job-failure.test.ts` passaram 9/9 no worktree local, cujos arquivos `apps/worker` não diferem do HEAD HML. Isso testa a correção de propagação atual, mas não demonstra runtime no Render nem substitui CI/deploy do SHA.
- Slots com `INVALID_SOURCE_RESPONSE` não bastam para atribuir Tavily ou CNPJ.ws sem provider/stage persistidos. Não foram feitas chamadas reais a providers nesta auditoria.

## PR #377

Aberta e Draft, HEAD `fd9d50fba3042f019848035a711fa570277ee7c9`, base HML `bec6b8a25f811338c62fe86562dfb1d3f5e551d6`. CI `47714347135` concluiu sucesso em sete jobs. Corrige classificação de body-read e faz os retry loops obedecerem ao diagnóstico: apenas timeout/rede reconhecidos são retryable; desconhecidos terminam com razão fechada e mensagem sanitizada. Não prova incompatibilidade histórica de JSON/schema nem qual provider gerou os registros. O código da PR não está no HML live.

## Próxima validação segura

Próxima prova para a causa histórica: diagnóstico persistido por enums fechados (`provider`, `failureStage`, `failureReason`, `httpStatus`, `retryable`), sem payload bruto ou PII, seguido por fixture offline sanitizada e reprodução controlada só depois dos gates HML. Não executar PR #369: ela ativa egress, `POST /collect` e mutação de descoberta.
