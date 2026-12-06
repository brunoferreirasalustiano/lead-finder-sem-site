# Validação de segurança — 2026-12-06

## Escopo e resultado

Revisão parcial de main ceca4649, HML bec6b8a, workflow/PR #369 e migration 0075. Nenhum segredo foi lido ou exposto. Nesta auditoria nenhum workflow operacional/dispatch foi iniciado; CI das PRs preexistentes foi consultado. Nenhum provider, Gmail, query hosted de escrita ou mudança de ambiente foi executada.

## Findings

- P1 corrigido no código da PR, ainda não promovido: o main workflow não aceitará `BLOCKED` como PASS após a #369 HEAD `c4ba642`; um validador fechado verifica identidade, contadores, replay, ambiguidade e razão terminal, e o resumo não imprime mapa de rejeições. Testes focados/typecheck/lint passaram; CI `47702874855` 6/6 PASS e smoke `47702874901` PASS. O problema continua operacionalmente aberto até revisão independente, merge protegido e promoção autorizada.
- P2: PR #369 é workflow_dispatch, mas não read-only: COLLECTION_EGRESS_ENABLED e ENRICHMENT_EGRESS_ENABLED true, Tavily key fornecida, POST /collect, worker e gravações de collection/leads/enrichment. REAL_SEND_ENABLED e REAL_PROVIDERS_ENABLED false; nenhum run observado.
- P2 em correção: PR #369 compartilha o concurrency group `daily6-dispatcher`; seu HEAD atual adiciona `queue: max`, `cancel-in-progress: false` e teste de contrato para preservar execuções pendentes. Thread P2 de revisão continua aberta; a alteração não foi merged nem validada em execução hosted.
- P1: os runs históricos 35509714246 e 35886490177 chegaram ao run-slot e registraram status genérico PASS. Os logs não provam Gmail SENT/ledger nem ausência de envio; side effect histórico NOT_PROVEN.
- P1 operacional: grants/RLS efetivos hosted não foram consultados. HML CI usa PostgreSQL descartável.
- P2: security-privacy-audit.md e threat model são snapshots antigos, sem alinhar o SHA atual e workflows com egress.
- P2: migration 0075 limita UPDATE por coluna em SQL de provisioning, mas CI não prova grants atuais do Supabase.
- NOT_RUN: secret scan Git history, restore, verificação completa SSRF, retenção/expurgo, LGPD/base legal e auditoria de todos os workflows.

P0=0 encontrado no escopo revisado; não representa auditoria global completa.

## GO/NO-GO

NO-GO para executar PR #369, deploy HML, alterar secrets/flags, discovery real ou envio. GO para auditoria estática, testes sintéticos e consultas HML somente leitura dentro do escopo autorizado.
