# Evidências de testes — 2026-12-06

| Alvo | Evidência | Resultado | Limite |
|---|---|---|---|
| Validador terminal e preflight do diagnóstico | PR #369 HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e` | revalidação no HEAD exato: 37 testes focados em três arquivos, build/lint/diff-check PASS; revisão independente focada 16/16 PASS; rejeita BLOCKED, failed, ambiguous, replay e contadores/motivos incoerentes | CI `47709211589` 6/6 PASS; smoke descartável `47709211580` PASS; PR Draft; Environment `hml-discovery` restringido a `main`; `DAILY6_API_RESULT=PASS` não prova envio, Gmail SENT nem ledger |
| Patch HML failed terminal | commits locais `4356582` + `0046e52` na branch `codex/hml-fail-closed-send-stop-20261206`, base `bec6b8a` | build/typecheck/lint PASS em `0046e52`; 81/81 testes Daily-6; PostgreSQL local 16.16: migrations baseline + duas passagens, runtime grants e `daily6-failed-terminal-outcomes` PASS | suíte completa 5.137 pass/8 skipped e cobertura 93,11% statements pertencem a `4356582`; não rerun no HEAD final; sem CI/PR/hosted migration/deploy |
| HML fail-closed send stop — revalidação | branch `codex/hml-fail-closed-send-stop-20261206`, HEAD `b70445ed249408abc160a626b007c2360ed442bd` | 21/21 testes focados, build, typecheck, lint e diff-check PASS nesta retomada | PR/CI/hosted migration/deploy NOT RUN; migration 0076 corrige linhas históricas específicas; exige revisão independente e prova de backup/escopo antes de HML |
| Harness PostgreSQL Windows | commit local `0046e52` | `test:runtime-grants-after-migrations` e integração da migration 0076 PASS em banco descartável UTF-8/local; nenhum batch/job sintético remanescente | instância foi parada; temp artifacts locais retidos; resultado não substitui CI ou HML |
| PR #377 | HEAD fd9d50fba3042f019848035a711fa570277ee7c9, run 47714347135 | CI 7/7 PASS; suíte completa 5.139 PASS/8 skipped; build/typecheck/lint/audit PASS; focados 53/53 | não prova causa histórica nem foi implantada |
| PR #378 | HEAD 763e07843642227d690368e7b8d4bef80ff7c9be; CI 47665397474 | sete checks bem-sucedidos, um skipped | review COMMENTED, não é aprovação nem prova hosted target |
| PR #369 | HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e`; CI `47709211589`, smoke `47709211580` | CI principal 6/6 PASS; smoke descartável PASS; validação local focada PASS e revisão independente | correções de allowlist API/DB alvo; PR ainda inclui workflow que usa providers, POST /collect e grava discovery; não executado; thread P2 aberta |
| PR #381 (documentação) | HEAD pré-atualização `65707a0c05f8afbab5cd907fa17346eab0e429e9`; CI `47715544074` | 6/6 jobs PASS no HEAD pré-atualização | esta atualização requer CI novo; documentos/CI não provam estado hospedado, envio ou prontidão operacional |
| Migration 0075 | CI HML/PG descartável | aplicação repetida e ACL test exercitados | não prova Supabase HML nem lock hosted |
| Daily6 slots 09:07/13:07/16:07 BRT | runs 47647465275, 47671067070 e 47689444110; `workflow_dispatch` por `lfb-daily6-hml-scheduler[bot]` | todos falharam no gate de pin | não foram eventos GitHub `schedule`; discovery/provider/Gmail foram pulados |
| Runs históricos com `DAILY6_NATIVE_SLOT=PASS` | 35509714246 (2026-09-20 09:07 BRT), 35886490177 (2026-09-23 13:07 BRT) | ambos chegaram ao run-slot e concluíram success; logs não contêm contagem de enviados, ledger nem prova de Gmail SENT | status antigo também permitia `BLOCKED`; emails enviados/zero enviados NOT_PROVEN, não inferir zero |
| Restore/concurrency/hosted ACL/no-send endpoint | — | NOT_RUN | continuam gates |

Nenhuma chamada real a provider, Gmail, WhatsApp, discovery ou migration hosted foi feita. CI e smoke #369 são para o HEAD exato mencionado acima, mas não provam HML. A cobertura 93,11% statements / 90,40% branches / 94,07% functions / 96,54% lines pertence ao commit local `4356582`, não ao main nem ao HEAD final `0046e52`. O PostgreSQL 16.16 usado para integração foi local, descartável e parado após os testes; não comprova Supabase HML.

## Propagação de falha do worker (HML source)

- Alvo: worktree `codex/hml-fail-closed-send-stop-20261206` em `b70445ed249408abc160a626b007c2360ed442bd`; `apps/worker/**` não difere do HML remoto `bec6b8a25f811338c62fe86562dfb1d3f5e551d6`.
- Comando: `npx vitest run apps/worker/src/oneshot.test.ts apps/worker/src/process-job-failure.test.ts --reporter=dot`.
- Resultado: 2 arquivos / 9 testes PASS. O código interrompe após falha de fonte e executa shutdown com exit code 1; o teste de failure telemetry também verifica sanitização e persistência terminal.
- Limite: prova local do source atual, não CI exato, não Render live e não reprodução/provider call histórico.
