# Readiness de release — 2026-12-06

## PRs funcionais abertas

- #369 Draft, HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e`, base main ceca464; valida resultado terminal, allowlista API e DB target, renomeia marcador para `DAILY6_API_RESULT=PASS` e separa pin Render live 163b6aa do HEAD HML bec6b8a. 28 testes focados e validações locais PASS; CI `47709211589` 6/6 PASS, smoke `47709211580` PASS e revisão independente do HEAD concluída. Environment `hml-discovery` agora permite somente `main`. Continua Draft com thread P2 de concorrência aberta; diagnostic usa egress/enqueue/worker, não é read-only e não foi executado.
- #377 Draft, HEAD fd9d50fba3042f019848035a711fa570277ee7c9, base HML bec6b8a; CI 47714347135, 7/7 jobs success; alteração adicional fecha retries não retryable; sem merge ou deploy.
- #378 Draft, HEAD 763e078, base main ceca464; CI 47665397474, 7 checks success e 1 skipped; review COMMENTED no SHA exato, não é aprovação, e target hosted NOT_PROVEN.

## PR documental

- #381 Draft; checkpoint anterior à presente reconciliação: HEAD `273f15e16a68f77ba7cf0247b2d3f4e9f70f0a29`, base main `ceca4649ce091c3bf0272b78faa296a8babd3102`; CI `47711407329` concluiu com sucesso (6/6 jobs). Esta atualização documental exige CI próprio no novo HEAD. O workflow exercita build/testes e integração PostgreSQL descartável; não altera nem comprova runtime hospedado, scheduler ou autorização comercial.

## HML somente leitura

- Render HML service `lead-finder-api-hml` está configurado com auto-deploy desligado; deploy live observado `163b6aae13d749387c6834da100b1d149b7c01b6` (`dep-db4esnrtqb8s73f1t710`), branch configurada `hml/render-supabase-plan-b`.
- Probes anteriores de `GET /health/ready` excederam 20–25 s; um probe por volta de 2026-12-06T23:19Z respondeu HTTP 200, sem SHA. Um único sucesso não prova readiness sustentada; logs/eventos Render e métricas consultados não correlacionaram os timeouts. Causa e SHA runtime permanecem NOT_PROVEN.
- O serviço está no plano Free; o Render documenta suspensão após 15 minutos sem tráfego e wake-up de aproximadamente um minuto ([limites Free](https://render.com/docs/free)). No SHA live, readiness limita query/conexão a 2,5–3 s, então cold start/ingress é hipótese compatível com o timeout de 25 s, não causa provada.
- Nenhuma variável, secret, migration, deploy, restart, provider ou envio foi alterado/executado nesta fase. A policy do GitHub Environment `hml-discovery` foi restringida a `main`; Supabase hosted segue NOT_PROVEN.

Correções F-005/F-006: branch `codex/hml-fail-closed-send-stop-20261206` HEAD `b70445ed`, três commits locais além do HML base `bec6b8a`. Build/typecheck/lint e testes Daily-6 81/81 PASS; migration/ACL integration PostgreSQL 16.16 local PASS após aplicar migrations duas vezes. Além disso, one-shot/process-job-failure do HML atual passou 9/9; esses arquivos não diferem do HML base. Sem PR, CI remoto, merge ou prova hosted para F-005/F-006; branch precisa reconciliar lineage com `main` antes de qualquer promoção.

#276 e #221 são PRs documentais históricas abertas. Limite AGENTS: no máximo duas PRs funcionais simultâneas; há três Drafts funcionais (#369, #377, #378). Não abrir nova PR funcional até reconciliar a fila. O patch terminal anteriormente separado foi integrado à #369; CI do HEAD atual passou, mas falta revisão independente e a thread P2 permanece aberta. #377 recebeu a correção do contrato de retry; aguarda supervisão/revisão e permanece Draft.

## Promoção

RELEASE_READY=NO. Nenhuma PR foi marcada Ready/merged nesta fase. Nenhum deploy, restart, migration, variável ou secret foi alterado. O SHA a promover precisa ser escolhido/provado após revisão de lineage.
