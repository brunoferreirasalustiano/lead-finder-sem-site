# Plano de recuperação operacional — 2026-12-06

## Estado seguro

O slot natural das 13:07 BRT (2026-12-06 16:07:15Z) foi entregue como `workflow_dispatch` pelo bot `lfb-daily6-hml-scheduler[bot]` (run 47671067070), e parou no gate de SHA. Isso não foi um evento GitHub `schedule`. Não executar catch-up, requeue, reutilização de identidade ou dispatch humano para recuperar o slot perdido. Nenhuma etapa comercial foi executada nessa run.

## Sequência

1. Manter #369 Draft até revisão da thread de concorrência e revisão independente; o helper já rejeita BLOCKED, falha, ambiguidade, replay e contadores incoerentes, mas seu PASS é somente resultado terminal/API, não prova de envio.
2. A correção HML F-005/F-006 está local na branch `codex/hml-fail-closed-send-stop-20261206` (HEAD `b70445ed`): impede enviar aprovações anteriores a FAIL_CLOSED e para em IN_PROGRESS. Revalidação local focada 21/21, build/typecheck/lint PASS; requer revisão independente e reconciliação de lineage antes de PR.
3. Revisar migration 0076 e a alteração histórica `COMPLETED`→`BLOCKED` com contagem read-only, backup/restore isolado e prova de ACL antes de qualquer decisão de aplicação. Nenhum DDL hosted foi executado.
4. Reconciliar a fila de PRs funcionais (#369, #377, #378) antes de abrir outra; a regra local limita a duas PRs funcionais abertas.
5. Definir release unit compatível de API/worker/migrations/dependências; não mesclar 501 commits indiscriminadamente.
6. Ler registries/objects/ACL hosted antes de qualquer migration; comprovar backup/restore isolado.
7. Somente após gates externos, implantar HML e revalidar SHA, health e readiness. Nenhum deploy ocorreu.
8. Reconciliar scheduler pin apenas com SHA realmente live e aprovado; provar que não há dois schedulers ativos.
9. Autorização comercial conhecida expirou; não renovar ou ativar automaticamente.
10. Projetar diagnóstico no-send realmente read-only; #369 não serve.
11. Canary natural só depois de todas as validações. Nunca retry de Gmail ambíguo nem baixar qualidade.

## Backup e rollback

Backup, checksum, versão PG, restore e preservação de opt-outs/ledger não foram verificados. Antes de DDL/deploy futuro, exigir restore isolado, RTO/RPO e reconciliação contra reativação de contatos bloqueados.
