# Readiness de release — 2026-12-06

## PRs funcionais abertas

- #369 Draft, HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e`, base main ceca464; valida resultado terminal, allowlista API e DB target, renomeia marcador para `DAILY6_API_RESULT=PASS` e separa pin Render live 163b6aa do HEAD HML bec6b8a. Revalidação no HEAD exato: 37 testes focados em três arquivos, build/lint/diff-check PASS; CI `47709211589` 6/6 PASS, smoke `47709211580` PASS e revisão independente concluída. Environment `hml-discovery` agora permite somente `main`. Continua Draft com thread P2 de concorrência aberta; diagnostic usa egress/enqueue/worker, não é read-only e não foi executado.
- #377 Draft, HEAD fd9d50fba3042f019848035a711fa570277ee7c9, base HML bec6b8a; CI 47714347135, 7/7 jobs success; alteração adicional fecha retries não retryable; sem merge ou deploy.
- #378 Draft, HEAD 763e078, base main ceca464; CI 47665397474, 7 checks success e 1 skipped; review COMMENTED no SHA exato, não é aprovação, e target hosted NOT_PROVEN.

## PR documental

- #381 Draft, base main `ceca4649ce091c3bf0272b78faa296a8babd3102`; HEAD remoto atual antes desta edição `d9eb4a368126a42e434f699b4aa74c830402c5ce`, CI `47727400468` concluído com sucesso (6/6 jobs). Esta atualização documental exige CI próprio no novo HEAD. O workflow exercita build/testes e integração PostgreSQL descartável; não altera nem comprova runtime hospedado, scheduler ou autorização comercial.

## HML somente leitura

- Render HML service `lead-finder-api-hml` está configurado com auto-deploy desligado; deploy live observado `163b6aae13d749387c6834da100b1d149b7c01b6` (`dep-db4esnrtqb8s73f1t710`), branch configurada `hml/render-supabase-plan-b`.
- Probes de `GET /health/ready` excederam 20–25 s; um probe por volta de 2026-12-06T23:19Z respondeu HTTP 200, sem SHA; a tentativa mais recente (aprox. 23:36Z) expirou em 20 s, HTTP 0 e sem body. Logs/eventos Render e métricas consultados não correlacionam request; uma nova instância surgiu perto de 23:33–23:34Z, mas isso não prova cold start como causa. Causa e SHA runtime permanecem NOT_PROVEN.
- O serviço está no plano Free; o Render documenta suspensão após 15 minutos sem tráfego e wake-up de aproximadamente um minuto ([limites Free](https://render.com/docs/free)). No SHA live, readiness limita query/conexão a 2,5–3 s, então cold start/ingress é hipótese compatível com o timeout de 25 s, não causa provada.
- Nenhuma variável, secret, migration, deploy, restart, provider ou envio foi alterado/executado nesta fase. A policy do GitHub Environment `hml-discovery` foi restringida a `main`; Supabase hosted segue NOT_PROVEN.

Correções F-005/F-006/F-021/F-022/F-025: branch `codex/hml-fail-closed-send-stop-20261206` HEAD `9fdef9a0d95c2f2208cb2f53604f15d708bc900b`, oito commits além do remoto HML. Revalidação local atual: build/typecheck/lint, 22 testes focados e suíte completa 5.143 PASS/8 skipped. Registro anterior de PostgreSQL 16.16 descartável não prova Supabase HML. Migration 0076 altera status histórico específico `COMPLETED`→`BLOCKED` e exige revisão do escopo e prova de backup antes de qualquer aplicação hosted. Sem PR/CI remoto/merge/prova hosted; o lineage ainda precisa ser reconciliado com `main` antes de promoção.

#276 e #221 são PRs documentais históricas abertas. Limite AGENTS: no máximo duas PRs funcionais simultâneas; já existem três Drafts funcionais (#369, #377, #378), acima do limite. Não abrir outra PR funcional até reconciliar a fila. O validador terminal está dentro de #369; CI do HEAD atual passou, mas falta resolver a thread P2 de concorrência. #377 recebeu a correção do contrato de retry; permanece Draft. F-005/F-006 seguem em branch local separada, sem PR; não foram misturadas em #369/#377.

## Promoção

RELEASE_READY=NO. Nenhuma PR foi marcada Ready/merged nesta fase. Nenhum deploy, restart, migration, variável ou secret foi alterado. O SHA a promover precisa ser escolhido/provado após revisão de lineage.
