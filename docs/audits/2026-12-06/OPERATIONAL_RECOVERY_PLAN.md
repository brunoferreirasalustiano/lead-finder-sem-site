# Plano de recuperação operacional — 2026-12-06

## Estado seguro

O slot natural das 13:07 BRT (2026-12-06 16:07:15Z) foi entregue como `workflow_dispatch` pelo bot `lfb-daily6-hml-scheduler[bot]` (run 47671067070), e parou no gate de SHA. Isso não foi um evento GitHub `schedule`. Não executar catch-up, requeue, reutilização de identidade ou dispatch humano para recuperar o slot perdido. Nenhuma etapa comercial foi executada nessa run.

## Sequência

1. Corrigir COMPLETED/BLOCKED e adicionar testes de estados terminais; CI exato e revisão independente.
2. Corrigir FAIL_CLOSED após aprovações anteriores e IN_PROGRESS no orchestrator HML; testes provam zero próximo envio/retry.
3. Definir release unit compatível de API/worker/migrations/dependências; não mesclar 501 commits indiscriminadamente.
4. Ler registries/objects/ACL hosted antes de qualquer migration; comprovar backup/restore isolado.
5. Somente após gates externos, implantar HML e revalidar SHA, health e readiness. Nenhum deploy ocorreu.
6. Reconciliar scheduler pin apenas com SHA realmente live e aprovado; provar que não há dois schedulers ativos.
7. Autorização comercial conhecida expirou; não renovar ou ativar automaticamente.
8. Projetar diagnóstico no-send realmente read-only; #369 não serve.
9. Canary natural só depois de todas as validações. Nunca retry de Gmail ambíguo nem baixar qualidade.

## Backup e rollback

Backup, checksum, versão PG, restore e preservação de opt-outs/ledger não foram verificados. Antes de DDL/deploy futuro, exigir restore isolado, RTO/RPO e reconciliação contra reativação de contatos bloqueados.
