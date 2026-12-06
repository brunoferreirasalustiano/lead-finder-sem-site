# Readiness de release — 2026-12-06

## PRs funcionais abertas

- #369 Draft, HEAD bd0c93c, base main antiga 38c6fa3, mergeable=false; 6 checks success; workflow egress/enqueue/worker, não read-only.
- #377 Draft, HEAD d7d3b78, base HML bec6b8a; CI 47656985784, 7/7 checks success; review independente ausente.
- #378 Draft, HEAD 763e078, base main ceca464; CI 47665397474, 7 checks success e 1 skipped; review COMMENTED no SHA exato, não é aprovação, e target hosted NOT_PROVEN.

Correção local F-005/F-006: branch `codex/hml-fail-closed-send-stop-20261206` HEAD `0046e527`, dois commits locais além do HML base `bec6b8a`. Build/typecheck/lint e testes Daily-6 81/81 PASS; migration/ACL integration PostgreSQL 16.16 local PASS após aplicar migrations duas vezes. Sem PR, CI remoto, merge ou prova hosted; branch ainda precisa reconciliar lineage com `main` antes de qualquer promoção.

#276 e #221 são PRs documentais históricas abertas. Limite AGENTS: no máximo duas PRs funcionais simultâneas; há três Drafts funcionais. Não abrir nova PR funcional até reconciliar a fila. Patch terminal 05ac970 não tem PR nem CI remoto.

## Promoção

RELEASE_READY=NO. Nenhuma PR foi marcada Ready/merged nesta fase. Nenhum deploy, restart, migration, variável ou secret foi alterado. O SHA a promover precisa ser escolhido/provado após revisão de lineage.
