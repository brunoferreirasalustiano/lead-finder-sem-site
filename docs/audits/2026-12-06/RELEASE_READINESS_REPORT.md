# Readiness de release — 2026-12-06

## PRs funcionais abertas

- #369 Draft, HEAD `c4ba642ce6117ec795aa7ed5f2c56bac35364a71`, base main ceca464; valida o resultado terminal, omite mapa de rejeições dos logs e separa pin Render live 163b6aa do HEAD HML bec6b8a. 39 testes focados, typecheck/lint PASS local; CI `47702874855` 6/6 PASS e smoke descartável `47702874901` PASS. Continua Draft, com thread P2 aberta; workflow diagnóstico inclui egress/enqueue/worker, não é read-only e não foi executado.
- #377 Draft, HEAD d7d3b78, base HML bec6b8a; CI 47656985784, 7/7 checks success; review independente ausente.
- #378 Draft, HEAD 763e078, base main ceca464; CI 47665397474, 7 checks success e 1 skipped; review COMMENTED no SHA exato, não é aprovação, e target hosted NOT_PROVEN.

## HML somente leitura

- Render HML service `lead-finder-api-hml` está configurado com auto-deploy desligado; deploy live observado `163b6aae13d749387c6834da100b1d149b7c01b6` (`dep-db4esnrtqb8s73f1t710`), branch configurada `hml/render-supabase-plan-b`.
- Uma leitura posterior de `GET /health/ready` respondeu HTTP 200 com `status=ready`; o endpoint não devolveu SHA. Isso não comprova que o runtime executa o HEAD HML nem readiness sustentada/cold-start.
- Nenhuma variável, secret, migration, deploy, restart, provider ou envio foi alterado/executado nesta fase. Supabase hosted segue NOT_PROVEN.

Correções F-005/F-006: branch `codex/hml-fail-closed-send-stop-20261206` HEAD `b70445ed`, três commits locais além do HML base `bec6b8a`. Build/typecheck/lint e testes Daily-6 81/81 PASS; migration/ACL integration PostgreSQL 16.16 local PASS após aplicar migrations duas vezes. Além disso, one-shot/process-job-failure do HML atual passou 9/9; esses arquivos não diferem do HML base. Sem PR, CI remoto, merge ou prova hosted para F-005/F-006; branch precisa reconciliar lineage com `main` antes de qualquer promoção.

#276 e #221 são PRs documentais históricas abertas. Limite AGENTS: no máximo duas PRs funcionais simultâneas; há três Drafts funcionais (#369, #377, #378). Não abrir nova PR funcional até reconciliar a fila. O patch terminal anteriormente separado foi integrado à #369; ainda falta CI/revisão para o HEAD atualizado.

## Promoção

RELEASE_READY=NO. Nenhuma PR foi marcada Ready/merged nesta fase. Nenhum deploy, restart, migration, variável ou secret foi alterado. O SHA a promover precisa ser escolhido/provado após revisão de lineage.
