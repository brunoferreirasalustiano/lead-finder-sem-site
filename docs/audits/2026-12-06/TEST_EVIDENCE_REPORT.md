# Evidências de testes — 2026-12-06

| Alvo | Evidência | Resultado | Limite |
|---|---|---|---|
| Validador terminal e preflight do diagnóstico | PR #369 HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e` | revalidação no HEAD exato: 37 testes focados em três arquivos, build/lint/diff-check PASS; revisão independente focada 16/16 PASS; rejeita BLOCKED, failed, ambiguous, replay e contadores/motivos incoerentes | CI `47709211589` 6/6 PASS; smoke descartável `47709211580` PASS; PR Draft; Environment `hml-discovery` restringido a `main`; `DAILY6_API_RESULT=PASS` não prova envio, Gmail SENT nem ledger |
| Patch HML failed terminal (checkpoint histórico, supersedido pela revalidação final abaixo) | código branch `codex/hml-fail-closed-send-stop-20261206`, code HEAD `b70445ed249408abc160a626b007c2360ed442bd`; estado documental avançou até `dea27d8` | naquele checkpoint: 21/21 focados; suíte 5.138 PASS/8 skipped; cobertura 93,11% statements, 90,40% branches, 94,07% functions, 96,54% lines; typecheck/lint/build/diff-check PASS; `npm audit --audit-level=high` encontrou 0 vulnerabilidades | evidência histórica local; sem CI/PR/hosted migration/deploy; migration 0076 altera estados históricos e exige revisão/backup antes de HML |
| Integração PostgreSQL da migration 0076 (checkpoint histórico) | code HEAD `b70445ed249408abc160a626b007c2360ed442bd` | execução anterior em PostgreSQL descartável 16.16 aplicou migrations duas vezes e passou; este resultado cobre o conteúdo de migration daquele checkpoint, não as alterações posteriores do orquestrador | não repetida nesta retomada: `DATABASE_URL` ausente, `docker` e `psql` indisponíveis; porta local 5432 não foi usada por não estar comprovadamente descartável; não prova Supabase HML |
| Harness PostgreSQL Windows | commit local `0046e52` | `test:runtime-grants-after-migrations` e integração da migration 0076 PASS em banco descartável UTF-8/local; nenhum batch/job sintético remanescente | instância foi parada; temp artifacts locais retidos; resultado não substitui CI ou HML |
| PR #377 | HEAD fd9d50fba3042f019848035a711fa570277ee7c9, run 47714347135 | CI 7/7 PASS; suíte completa 5.139 PASS/8 skipped; build/typecheck/lint/audit PASS; focados 53/53 | não prova causa histórica nem foi implantada |
| PR #378 | HEAD 763e07843642227d690368e7b8d4bef80ff7c9be; CI 47665397474 | sete checks bem-sucedidos, um skipped | review COMMENTED, não é aprovação nem prova hosted target |
| PR #369 | HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e`; CI `47709211589`, smoke `47709211580` | CI principal 6/6 PASS; smoke descartável PASS; validação local focada PASS e revisão independente | correções de allowlist API/DB alvo; PR ainda inclui workflow que usa providers, POST /collect e grava discovery; não executado; thread P2 aberta |
| PR #381 (documentação, snapshot anterior) | HEAD `ec9d641b9697bc365c843e8c5c8fc2f705134daf`; CI `47718981744` | 6/6 jobs PASS no HEAD exato | histórico anterior, não o HEAD atual da PR |
| PR #381 (documentação, atualização anterior ao crosswalk) | HEAD `ad5284246e2bc026a2c74d6b4eb923d8b4fb2279`; CI `47721659637` | 6/6 jobs PASS no HEAD exato | precede o crosswalk e os updates documentais listados nesta continuação |
| Migration 0075 | CI HML/PG descartável | aplicação repetida e ACL test exercitados | não prova Supabase HML nem lock hosted |
| Daily6 slots 09:07/13:07/16:07 BRT | runs 47647465275, 47671067070 e 47689444110; `workflow_dispatch` por `lfb-daily6-hml-scheduler[bot]` | todos falharam no gate de pin | não foram eventos GitHub `schedule`; discovery/provider/Gmail foram pulados |
| Runs históricos com `DAILY6_NATIVE_SLOT=PASS` | 35509714246 (2026-09-20 09:07 BRT), 35886490177 (2026-09-23 13:07 BRT) | ambos chegaram ao run-slot e concluíram success; logs não contêm contagem de enviados, ledger nem prova de Gmail SENT | status antigo também permitia `BLOCKED`; emails enviados/zero enviados NOT_PROVEN, não inferir zero |
| Restore/concurrency/hosted ACL/no-send endpoint | — | NOT_RUN | continuam gates |

Nenhuma chamada real a provider, Gmail, WhatsApp, discovery ou migration hosted foi feita. CI e smoke #369 são para o HEAD exato mencionado acima, mas não provam HML. A cobertura 93,11% statements / 90,40% branches / 94,07% functions / 96,54% lines agora também foi reexecutada na árvore de código local de F-005/F-006; ainda não há CI do patch nem prova hosted. O PostgreSQL 16.16 usado para integração foi local, descartável e parado após os testes; não comprova Supabase HML.

## Continuação: regressões de send e LQI

| Alvo | HEAD/worktree | Resultado | Limite |
|---|---|---|---|
| Orquestrador Daily-6, F-005/F-006/F-021/F-022 (checkpoint histórico, supersedido pela revalidação final abaixo) | `codex/hml-fail-closed-send-stop-20261206`, código-base `b70445ed`; alteração adicional local ainda não commitada naquele checkpoint | naquele checkpoint: regressão pós-sender impede segundo destinatário; teste focal 18/18; suíte HML 5.139 PASS/8 skipped; lint/typecheck/build/diff-check PASS | snapshot histórico; sem deploy/CI/DB hosted |
| Helper LQI | `codex/lqi-deterministic-blocks-20261206`, base `ceca4649`; mudanças locais | testes focados 48/48; suíte completa 4771 PASS/7 skipped; typecheck/lint/build/diff-check PASS; bloqueios derivados de evidência negativa e entrada `blockingReasons` obrigatória | helper sem caller de produção conhecido; alteração local sem PR/CI; não modifica filtros comerciais nem autorização |
| Reprodutibilidade PostgreSQL 0076 | código-base da branch HML | integração PostgreSQL 16 descartável e migration aplicada duas vezes haviam passado em execução anterior documentada | não repetida nesta retomada; nenhum acesso hosted nem mutation Supabase |

No teste de regressão F-021, o erro é sintético e injetado na fronteira do sender; prova o stop fail-closed do orquestrador, não reproduz uma chamada externa nem prova ocorrência histórica.

## Propagação de falha do worker (HML source)

- Alvo: worktree `codex/hml-fail-closed-send-stop-20261206` em `b70445ed249408abc160a626b007c2360ed442bd`; `apps/worker/**` não difere do HML remoto `bec6b8a25f811338c62fe86562dfb1d3f5e551d6`.
- Comando: `npx vitest run apps/worker/src/oneshot.test.ts apps/worker/src/process-job-failure.test.ts --reporter=dot`.
- Resultado: 2 arquivos / 9 testes PASS. O código interrompe após falha de fonte e executa shutdown com exit code 1; o teste de failure telemetry também verifica sanitização e persistência terminal.
- Limite: prova local do source atual, não CI exato, não Render live e não reprodução/provider call histórico.

## Revalidação final local — 2026-12-06

Estes resultados substituem as contagens locais anteriores para os worktrees em questão:

| Alvo | Resultado exato | Limite |
|---|---|---|
| Orquestrador Daily-6 F-021/F-022 (checkpoint anterior, supersedido pela linha final abaixo) | `npx vitest run packages/database/src/daily6-orchestrator.test.ts --reporter=dot`: 19/19 PASS; `npm test -- --reporter=dot`: 5.140 PASS / 8 skipped; `npm run build`, `npm run typecheck`, `npm run lint`, `git diff --check`: PASS | local; nenhum CI/PR/deploy/DB/provider/Gmail. Teste sintético não informa número de chamadas provider numa falha real após invocação |
| Helper LQI | testes focados: 48/48 PASS; suíte: 4.771 PASS / 7 skipped; build/typecheck/lint: PASS | local; sem caller de produção identificado, sem PR/CI; não comprova gate no Daily-6 |
| Render HML, somente leitura | serviço Free, auto-deploy off; um GET `/health/ready` respondeu HTTP 200 com 57 bytes | uma amostra sem SHA; não prova disponibilidade sustentada, deploy do código atual ou estado Supabase |

## Revalidação — classificação de compliance e caminho de evidência

- HML worktree HEAD `9fdef9a0d95c2f2208cb2f53604f15d708bc900b`: `npx vitest run packages/database/src/daily6-orchestrator.test.ts --reporter=dot` = 22/22 PASS; suíte `npx vitest run --reporter=dot` = 5.143 PASS / 8 skipped; `npm run build`, `npm run typecheck`, `npm run lint`, `git diff --check` = PASS.
- Commit local `9fdef9a` altera apenas `packages/database/src/daily6-orchestrator.ts` e teste: outcomes de compliance sem prova aparecem como `UNKNOWN`, bloqueios duros como `BLOCKED`, rejeições explícitas como `REJECTED`; gate `readyToSend` não foi relaxado. O teste de integração sintética confirma zero preparação, chamada sender ou Gmail quando falta prova.
- Inspeção estática encontrou ciclo de gate: resolver exige `contact_email_business_evidence` específico do contato; enriquecimento normal não grava esse ledger; a função automatizada só o grava depois da aprovação. Também há falta de `contact_id` na busca de evidência em `prepare_daily6_pilot_context`. Sem DB read, não foi medida a quantidade de candidatos afetada.
- Resultado é local apenas: HML branch está oito commits à frente do remote; sem PR/CI/deploy/migration hosted. Nenhuma execução de provider, Gmail, discovery comercial ou mutação DB.
