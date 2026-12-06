# Falhas de provedores — 2026-12-06

ROOT_CAUSE_PROVIDER=NOT_PROVEN
ROOT_CAUSE_STAGE=NOT_PROVEN
ROOT_CAUSE_REASON=histórico não identifica provedor/contrato da resposta original
LIVE_PROVIDER_CALLS=0 nesta auditoria
GMAIL_CALLS=0

## Evidência estática

- No HML base `bec6b8a`, Tavily em packages/enrichment/src/providers.ts classifica HTTP e JSON/schema/campo; falha ao consumir o body ainda pode cair no classificador externo genérico, sem provider-stage/httpStatus específico. A PR #377 propõe distinguir resposta malformada (`*_RESPONSE`) e persistir `httpStatus`; ela não está mergeada nem live.
- No mesmo HML base, CNPJ.ws diferencia HTTP, JSON, schema/campo e CNPJ divergente; o body histórico não foi retido. A fixture representa o contrato esperado, não reproduz o payload histórico.
- Overpass classifica HTTP, JSON, schema/campo e falha de leitura do body; testes usam fetch fixtures sintéticas.
- A fixture CNPJ é contrato esperado, não reprodução histórica.
- Slots recentes com INVALID_SOURCE_RESPONSE não bastam para atribuir Tavily ou CNPJ.ws sem provider/stage persistidos.

## PR #377

Aberta e Draft, HEAD d7d3b786c3f701350ba77449205f3209ef8fcb80, base HML bec6b8a25f811338c62fe86562dfb1d3f5e551d6. CI 47656985784 concluiu sucesso em sete jobs. Corrige o diagnóstico da falha de transporte ao ler body, registrando estágio de resposta e status HTTP quando disponível; não prova uma incompatibilidade histórica de JSON/schema nem a corrige por antecipação. O código da PR não está no HML live.

## Próxima validação segura

Só depois do SHA/HML coerente e sem envio, registrar enums fechados failure_provider, failure_stage, failure_reason, http_status e retryable. Nunca persistir body, endereço, telefone, email ou conteúdo do lead. Não executar PR #369: ela ativa egress, POST /collect e mutação de descoberta.
