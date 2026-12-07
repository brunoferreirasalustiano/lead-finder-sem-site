# Validação de segurança — 2026-12-06

## Escopo e resultado

Revisão parcial de main ceca4649, HML bec6b8a, workflow/PR #369 e migration 0075. Nenhum segredo foi lido ou exposto. Nenhum workflow operacional/dispatch foi iniciado; CI das PRs foi consultado. Nenhum provider, Gmail, query hosted de escrita ou mudança no Render/Supabase foi executada. Como hardening do control plane, o GitHub Environment `hml-discovery` foi restringido à branch `main` e verificado por readback; secrets não foram acessados.

## Findings

- P1 corrigido no código da PR, ainda não promovido: #369 HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e` valida identidade/terminal, allowlista API/DB e usa `DAILY6_API_RESULT=PASS` sem alegar prova Gmail/ledger. CI `47709211589` 6/6 PASS; smoke descartável `47709211580` PASS; revisão independente do HEAD concluída. O problema permanece operacionalmente aberto até gates de PR e promoção autorizada.
- P2: PR #369 é workflow_dispatch, mas não read-only: COLLECTION_EGRESS_ENABLED e ENRICHMENT_EGRESS_ENABLED true, Tavily key fornecida, POST /collect, worker e gravações de collection/leads/enrichment. REAL_SEND_ENABLED e REAL_PROVIDERS_ENABLED false; nenhum run observado.
- P2 ainda aberto: PR #369 compartilha o concurrency group `daily6-dispatcher` e adiciona `queue: max`, `cancel-in-progress: false`; a fila é finita e a thread independente continua aberta. Não houve validação de concorrência hospedada.
- P1 mitigado no control plane: antes da correção, o Environment não tinha branch policy nem protection rules; agora a única deployment branch policy é `main`. Nenhum reviewer foi adicionado para não bloquear schedulers automáticos; a branch `main` tem required status checks/enforce-admins, mas a leitura atual mostra `required_pull_request_reviews=null`. O repositório reporta apenas o proprietário como colaborador direto; a policy não protege contra comprometimento da conta proprietária.
- P1: os runs históricos 35509714246 e 35886490177 chegaram ao run-slot e registraram status genérico PASS. Os logs não provam Gmail SENT/ledger nem ausência de envio; side effect histórico NOT_PROVEN.
- P1 operacional: grants/RLS efetivos hosted não foram consultados. HML CI usa PostgreSQL descartável.
- P2: security-privacy-audit.md e threat model são snapshots antigos, sem alinhar o SHA atual e workflows com egress.
- P2: migration 0075 limita UPDATE por coluna em SQL de provisioning, mas CI não prova grants atuais do Supabase.
- NOT_RUN: secret scan Git history, restore, verificação completa SSRF, retenção/expurgo, LGPD/base legal e auditoria de todos os workflows.

P0=0 encontrado no escopo revisado; não representa auditoria global completa.

## GO/NO-GO

NO-GO para executar PR #369, deploy HML, alterar secrets/flags, discovery real ou envio. GO para auditoria estática, testes sintéticos, consultas HML somente leitura e control-plane hardening já aplicado.
