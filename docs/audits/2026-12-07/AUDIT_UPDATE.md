# Revalidação operacional — 2026-12-07

## Resultado executivo

**Estado: FAIL_CLOSED / NO-GO para qualquer execução comercial.** O estado do scheduler principal continua desalinhado com o HML: `main` ainda pinna o SHA operacional antigo `5dcd58f33d47768259e95e5c289e2e1a8a72697d`, enquanto o Render está no `163b6aae13d749387c6834da100b1d149b7c01b6` e a branch HML avançou para `00edee1bde1ba815ae32920ecf12732fe2a2b098`. O gate de linhagem do workflow principal deve falhar fechado até a PR #369 ser revista, aprovada, mergeada e os pins pós-merge forem confirmados.

Esta auditoria não executou workflow, discovery, provider, `/collect`, run-slot, Gmail ou WhatsApp; não leu nem alterou secrets; não alterou HML, Supabase ou Render. CI de PRs é evidência de código, não prova de prontidão hospedada.

## Revisões e evidências

| Superfície            | Evidência observada                                                                                                                                        | Limite                                                                                                                                                                                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`                | `59b1ba13202cf17a2646541e8f61350c0f96e07a`                                                                                                                 | O dispatcher em `main` ainda tem o pin operacional `5dcd58f...`; não deve passar a barreira de SHA contra o Render atual.                                                                                                                                                                                      |
| Branch HML            | `00edee1bde1ba815ae32920ecf12732fe2a2b098`                                                                                                                 | SHA de branch, não SHA implantado.                                                                                                                                                                                                                                                                             |
| Render HML            | `163b6aae13d749387c6834da100b1d149b7c01b6`, deploy `dep-db4esnrtqb8s73f1t710`, `live`, auto-deploy desativado                                              | Nenhum deploy foi iniciado. Duas leituras isoladas de GET `/health/ready` expiraram sem resposta: amostra anterior em 20 s e nova amostra única em 25 s (`HTTP_STATUS=000`); não houve retry automático. A consulta de request logs do serviço entre 10:37–10:40Z retornou zero registros correlacionados. Não é possível concluir se a requisição chegou à aplicação. Readiness permanece NOT_PROVEN. |
| PR #377               | Merge protegida no branch HML: `00edee1bde1ba815ae32920ecf12732fe2a2b098`; CI pós-merge `47781083234` concluído com sucesso                                | Mudança ainda não está no deploy Render. Ela ajusta classificação/retry de transporte; não prova a causa histórica de `INVALID_SOURCE_RESPONSE`.                                                                                                                                                               |
| PR #369               | Draft, HEAD `2d4c117a945e2425ad31f4c74e9794b83efd4381`; CI `47812373338` e Deployment smoke `47812373306` concluídos com sucesso                                      | Inclui correção estreita do guard de URL do audit read-only do Supabase. A revisão independente do HEAD exato não encontrou problemas maiores. Ainda falta validar a semântica/idempotência da função SQL `finalize_daily6_scheduler_dispatch` da migration 0073 em PostgreSQL. Há risco P2 documentado de fila finita (100 pendências), overflow e cancelamento antes do início sem finalização comprovada; PR permanece Draft. |
| PR #382               | Draft, HEAD `721f4e4a765f80e0a9464b14b12c9b4dedf4a061`; CI `47783887708` concluído com sucesso                                                             | Revisão independente do HEAD exato concluída sem findings; corrige o contrato LQI, mas a busca de código não encontrou caller de produção, então não prova mudança no Daily-6 ou em candidatos reais.                                                                                                            |
| Supabase              | Migrations, ACLs, flags e scheduler não foram lidos nesta etapa                                                                                            | NOT_PROVEN; nenhum acesso de escrita foi feito.                                                                                                                                                                                                                                                                |
| Autorização comercial | Último timestamp conhecido: `2026-09-25T17:22:29Z`                                                                                                         | Esse timestamp está vencido; variáveis atuais não foram lidas nem renovadas.                                                                                                                                                                                                                                   |

## Falhas corrigidas em código e ainda sob validação

1. **Escopo de segredos (PR #369):** removidos tokens, URL de DB e chave Tavily do ambiente do job; cada segredo agora aparece apenas no ambiente das etapas consumidoras. Os dois preflights também mantêm bearer tokens somente no passo GET. Testes contratuais cobrem ausência de secrets no `job.env` e checkout/build sem credenciais.
2. **Estado parcial de diagnóstico (PR #369):** a verificação final roda após tentativa de enqueue e classifica apenas `NOT_FOUND`, `PARTIAL`, `FAILED`, `UNKNOWN` ou conclusão válida. Ela é read-only, tem timeout de conexão/statement e não tenta requeue nem reparar o job.
3. **Workflow legado (PR #369):** `discovery-pilot.yml` foi reduzido a um aviso de aposentadoria. A versão antiga permitia identidade `daily6-v1` por dispatch manual, usava grupo de concorrência distinto e não demonstrava estado terminal do job específico. Nenhum dispatch foi executado.
4. **Contrato de qualificação (PR #382):** ausência/formato desconhecido de `blockingReasons` falha fechado; evidências negativas explícitas tornam-se blockers que o score não pode compensar. A mudança é somente no helper LQI e permanece Draft até revisão da semântica comercial.

No HEAD combinado atual da PR #369, os 19 testes focalizados do guard read-only, typecheck, lint, build e `git diff --check` passaram localmente. O CI exato `47812373338`, o Deployment smoke `47812373306` e a revisão independente do HEAD `2d4c117a945e2425ad31f4c74e9794b83efd4381` concluíram com sucesso; isso não prova prontidão hospedada nem a semântica SQL da migration 0073. A PR permanece Draft porque o risco P2 de fila finita/reconciliação continua aberto. PR #382 mantém HEAD `721f4e4a765f80e0a9464b14b12c9b4dedf4a061`; CI e revisão independente passaram sem findings relevantes, mas o helper ainda não tem caller produtivo conhecido.

## Causa raiz e segurança

- O bloqueio atual do Daily-6 é o pin desatualizado em `main`; o próprio gate de SHA deve interromper antes do trabalho comercial.
- A causa histórica do `INVALID_SOURCE_RESPONSE` continua **NOT_PROVEN**. PR #377 melhora tratamento de falha de transporte/retry, mas não identifica qual resposta externa incompatível originou as falhas antigas.
- Nenhum envio real foi executado ou confirmado nesta auditoria. Não inferir contagem de Gmail SENT a partir do CI, de logs históricos incompletos ou do estado atual do pin.
- Não executar dispatch de PR #369: essa ação chama discovery/enrichment, usa providers e grava dados diagnósticos no HML, embora mantenha Gmail e envio comercial desligados.

## Próximos gates

1. Para #369, a revisão independente do HEAD exato foi concluída sem problemas maiores. Ainda é necessário validar em PostgreSQL a função `finalize_daily6_scheduler_dispatch`/migration 0073 e resolver a lacuna de cancelamento/rejeição antes do início; manter Draft enquanto esses findings P2 estiverem abertos.
2. Para #382, confirmar semanticamente os blockers e reconhecer que o helper não tem caller produtivo conhecido; não usar essa PR como evidência de mais candidatos no Daily-6.
3. Reconciliar o pin do scheduler em `main` somente após a linhagem HML aprovada e implantação exata serem comprovadas; preservar o fail-closed enquanto houver divergência.
4. Revalidar, somente leitura, Render, readiness, migrations/ACLs, flags e scheduler Supabase numa decisão futura. O estado atual de readiness não foi comprovado.
5. Não fazer dispatch diagnóstico nem slot comercial: isso exigiria autorização operacional de escrita, readiness atual comprovada e auditoria de estado/idempotência, fora do escopo HML somente leitura desta missão.

## Revalidação posterior da PR #377 e dos HEADs exatos

- PR #377 foi mergeada na branch `hml/render-supabase-plan-b` em `00edee1bde1ba815ae32920ecf12732fe2a2b098`; o CI pós-merge `47781083234` passou. Ela não foi mergeada em `main` e não foi implantada no Render.
- A leitura Render mais recente continua apontando deploy LIVE `163b6aae13d749387c6834da100b1d149b7c01b6` (`dep-db4esnrtqb8s73f1t710`) e `autoDeploy=no`, anterior ao merge #377. Não foi iniciado deploy, restart ou alteração de configuração.
- PR #369 permanece Draft no HEAD `2d4c117a945e2425ad31f4c74e9794b83efd4381`; CI `47812373338`, Deployment smoke `47812373306` e revisão independente do HEAD exato passaram. Ainda não há execução PostgreSQL da função SQL 0073 nem prova de privilégios, idempotência ou transição real; fila finita continua risco P2.
- PR #382 permanece Draft no HEAD `721f4e4a765f80e0a9464b14b12c9b4dedf4a061`, CI `47783887708` e revisão independente concluídos sem findings relevantes. O escopo continua limitado ao helper LQI sem caller de produção conhecido.
- Esta PR documental #381 continua Draft; cada atualização precisa de CI no HEAD exato. Sucesso de um SHA anterior não é evidência para o novo HEAD.
- A branch `main` observada continua em `59b1ba13202cf17a2646541e8f61350c0f96e07a` e o pin operacional antigo permanece. A nova leitura única de `/health/ready` às `2026-12-07 10:38 UTC` também expirou após 25 s, sem bytes (`curl (28)`, `HTTP_STATUS=000`); nenhum retry foi feito. Prontidão atual: **NOT PROVEN**.
- A consulta read-only aos request logs do Render filtrada pelo serviço e janela `10:37–10:40 UTC` não retornou linhas. Isso não prova que a chamada não chegou ao processo, nem identifica uma causa de infraestrutura/aplicação; correlação do timeout: **NOT PROVEN**.
- Leitura estática adicional da migration 0073 na branch HML encontrou `finalize_daily6_scheduler_dispatch` como `SECURITY DEFINER`, `search_path` fixo, `REVOKE ... FROM PUBLIC` e grant condicional `EXECUTE` ao role `lead_finder_discovery_runtime`. A função permite `DISPATCH_ACCEPTED -> WORKFLOW_FAILED`, exige nonce e status terminal permitido, e retorna true se uma linha foi atualizada. O YAML exige retorno `t` e falha fechado caso contrário. Não houve PostgreSQL descartável nesta revisão, e o registro de migration/ACL efetivo do Supabase HML não foi consultado; compatibilidade em runtime continua **NOT PROVEN**.
- O CI documental `47801696523` do HEAD `38f16bf301138aa2d0c776dae015bc9b17555196` concluiu com sucesso em 6/6 jobs. Ele não valida o patch funcional local 0077, ausente desta PR, nem prova prontidão HML.
- Nenhum workflow foi disparado; nenhum provider, Gmail, banco hosted, migration, secret, configuração HML ou envio comercial foi alterado.

**Prova de sucesso:** não estabelecida. CI local/remoto não equivale a readiness hosted; readiness não equivale a execução; execução sem Gmail SENT + ledger exatamente uma vez não equivale a envio provado.

## Adendo — F-023/F-024, evidência vinculada ao contato

Em 2026-12-07, a worktree `codex/hml-fail-closed-send-stop-20261206` contém uma implementação local ainda não publicada para os findings estruturais F-023/F-024:

- A migration candidata `0077_daily6_contact_business_evidence.sql` liga novas observações BUSINESS_EMAIL ao `contact_id`, não faz backfill heurístico de fingerprints históricos, exige evidência VERIFIED/PASS com confiança mínima 0.850 e preserva decisões humanas como veto.
- O enriquecimento grava a observação e só materializa decisão automatizada para o mesmo contato validado; seleção e preparação verificam que a decisão vigente referencia a evidência atual do contato selecionado.
- A função de materialização é `SECURITY DEFINER`, com `search_path` fixo; o runtime recebe EXECUTE específico, sem grants diretos na tabela de decisões.
- A worktree passou 15/15 testes estáticos focalizados e a suíte unitária completa (`134` arquivos, `5.154` testes PASS, `8` skipped), além de `npm run typecheck`, `npm run build`, ESLint focalizado e `git diff --check`.
- A integração PostgreSQL ficou **NOT RUN**: `DATABASE_URL` não estava configurada e Docker não estava disponível. Nenhuma instância local/remota foi tocada; portanto aplicação dupla, locks, upgrade e privilégios reais continuam sem prova.
- O código está em worktree suja, baseada no commit local `9fdef9a`; ela está 8 commits à frente e 1 atrás da branch HML remota. O remoto observado é `00edee1` e termina em migration `0075`; não contém `0076`/`0077`. Um `git merge-tree --write-tree` dos commits já registrados não apontou conflito textual, mas os arquivos não commitados não fizeram parte da simulação e compatibilidade semântica continua pendente.

O patch não foi copiado, commitado, publicado ou aplicado. A migration `0077` depende da reconciliação da sequência HML, de testes PostgreSQL descartáveis aplicando-a duas vezes, revisão independente de SECURITY DEFINER/ordem de locks e CI no HEAD exato. Não remover o bloqueio atual de elegibilidade nem habilitar envio para compensar F-023.

## Adendo — replay de batch terminal

Uma revisão independente adicional encontrou que o wrapper `prepare_daily6_pilot_context` bloqueava a reutilização de `pilot_runs` terminais para novas associações, mas ainda podia aceitar replay idêntico de uma lead já associada mesmo quando `daily6_batches.status` estava terminal. Isso violava o contrato de identidade imutável da preparação; a consequência em envio dependia do caminho chamador, mas o guard SQL próprio era insuficiente.

Correção local, ainda não publicada:

- Após bloquear e validar a identidade do batch, o wrapper aceita somente `PENDING`/`RUNNING`; `COMPLETED`/`FAILED`/`BLOCKED` retorna `DAILY6_BATCH_ALREADY_TERMINAL`, e status inesperado falha fechado.
- O teste estático verifica a ordem do guard antes de qualquer lookup de `pilot_runs`.
- O teste de integração rollback-only prepara e reproduz uma lead, marca o batch `COMPLETED` e exige rejeição do replay; também cria batches `FAILED`/`BLOCKED` e verifica rejeição antes de qualquer novo `pilot_run`. Os fixtures só serão provados quando o teste executar em PostgreSQL.
- O guard do harness local normaliza os colchetes IPv6 retornados por `URL.hostname`, permitindo `::1` sem ampliar a allowlist além de loopback.
- Revalidação local após a correção: build, typecheck, lint, 15/15 testes focados, suíte completa (134 arquivos; 5.154 PASS; 8 skipped), Prettier nos dois arquivos TypeScript e teste direto do guard IPv6 passaram.
- PostgreSQL integration permanece **NOT RUN** (sem `DATABASE_URL` local e sem Docker). A regressão SQL real, aplicação dupla, privilégios efetivos e concorrência não estão provados.
- A correção permanece apenas na worktree local suja baseada em `9fdef9a`; não foi commitada, aberta em PR, enviada ao CI, aplicada em HML nem implantada. Nenhum banco hospedado, provider, Gmail, discovery ou envio foi acionado.

Esse finding reforça a decisão **NO-GO**: não promover 0077 nem habilitar o caminho até reconciliar a linhagem 0076→0077 e executar integração em PostgreSQL descartável com duas aplicações da migration, ACL e rollback verificados.

## Adendo — revalidação read-only após o HEAD mais recente

Esta seção supersede referências anteriores, no mesmo relatório, ao HEAD atual da PR #369 e ao último resultado de readiness. Os registros anteriores permanecem como histórico.

- Refs confirmadas: `main=59b1ba13202cf17a2646541e8f61350c0f96e07a`; HML `00edee1bde1ba815ae32920ecf12732fe2a2b098`; Render LIVE `163b6aae13d749387c6834da100b1d149b7c01b6`, deploy `dep-db4esnrtqb8s73f1t710`; serviço HML `free`, branch `hml/render-supabase-plan-b`, `autoDeploy=no`.
- O `EXPECTED_OPERATIONAL_SHA` em `main` continua `5dcd58f33d47768259e95e5c289e2e1a8a72697d`, diferente do Render live. O gate deve falhar fechado. A branch HML contém o SHA live como ancestral, mas avançou além dele; não promover a branch inteira sem reconciliação.
- PR #369 está Draft e aberta no HEAD `e5eea0e4bffb5d89563ba506043dec9c386d529f`; CI exato `47819253758` (6/6 jobs PASS) e deployment-smoke `47819253709` PASS. O CI valida código/harness, não deploy ou HML. A revisão P2 de concorrência segue não resolvida: a fila `queue: max` é finita; overflow/cancelamento antes do início pode deixar dispatch aceita sem finalizador. Não há evidência de ocorrência; manter Draft.
- Readiness: uma chamada GET `/health/ready` expirou aos 15,006 s, HTTP 000/sem bytes; em seguida GET `/health` retornou 200 em 0,436 s e GET `/health/ready` retornou 200 em 1,562 s. Isso prova readiness somente na amostra posterior ao liveness; não identifica a causa do timeout, não prova comportamento cold-start reproduzível e não informa o SHA servido.
- Consultas de request logs do serviço para `/health` e `/health/ready` nas janelas consultadas retornaram zero linhas. Isso não demonstra que as requisições não chegaram ao processo nem permite atribuir timeout a Render, rede, banco ou aplicação.
- Lineage: HML está 372 commits à frente e 131 atrás de `main` (merge-base `414684237f38b7e6d0131b37a50558db2cdcb6b7`). `main` tem 28 migrations e HML 77; as 28 de `main` aparecem em HML com blobs idênticos, mais 49 HML-only. Os prefixos `0027` e `0028` se repetem em arquivos diferentes; o runner registra nome completo sem `.sql`, então colisão de chave não foi demonstrada. Não fazer merge ou renumeração automática. `schema.ts` contém 33 chamadas `pgTable(` em `main` e 35 em HML; isso é uma contagem do arquivo, não o inventário completo do schema SQL.
- Supabase: nenhum conector de leitura está disponível nesta sessão. O workflow `hml-readonly-database-audit` observado anteriormente parou no guard `TARGET_CHECK / URL_OPTIONS_PRESENT`, antes de conectar. Migrations registradas, ACLs, flags, cron e autorização atuais permanecem NOT_PROVEN; esse erro não prova ausência nem falha de credenciais.
- Issue #225 continua aberta. `main` não contém o gate de supressão global pré-contato observado apenas nas migrations HML `0048`/`0049`; `upsertContact` em `main` não consulta ledger global. A implementação HML não prova estado hospedado e não pode ser copiada cegamente devido à divergência de migrations.
- Issue #365 permanece aberta embora as correções #366/#367 estejam na linhagem HML; o Render continua no ancestral `163b6aa`, então a correção não está live. Issue #134 continua aberta; o snapshot antigo de FKs sem índice não substitui `EXPLAIN` atual.
- Backup/restore: o CI `restore-compose` testa PostgreSQL efêmero/migrations, não recuperação de backup real. O export custom grava diretamente no destino sem staging atômico/checksum; o import exige confirmação, mas não valida por código que o destino é descartável/vazio. O restore da stack usa `pg_restore --clean --if-exists` e exige confirmação; nenhum restore foi executado.
- Slot natural de `09:07 BRT`: run `47816777319`, `event=workflow_dispatch`, `run_attempt=1`, actor e triggering actor `lfb-daily6-hml-scheduler[bot]`, main SHA `59b1ba13202cf17a2646541e8f61350c0f96e07a`, iniciado em `2026-12-07T12:07:15Z`. O job falhou em `Verify HML branch remains pinned to approved SHA`; auth/readiness, discovery preflight, claim, enqueue, worker e run-slot ficaram skipped. O step `Finalize Supabase scheduler dispatch` concluiu success; o código do workflow mapeia job failure para `WORKFLOW_FAILED` e exige retorno `t`. A linha final do banco não foi reconsultada, portanto registrar a transição como resultado inferido do código + step, não como leitura direta. Não houve provider nem Gmail neste run; isso não prova ausência de envios em outros runs/histórico.
- Não iniciamos dispatch manual; o evento natural do scheduler descrito acima ocorreu sem intervenção. Nenhuma chamada de provider/Gmail, escrita comercial, deploy, restart ou migration hosted foi iniciada por esta auditoria.

## Bloqueios seguintes

1. Manter outreach em NO-GO até corrigir o pin em `main`; PR #369 ainda requer revisão independente do HEAD atual e decisão arquitetural sobre fila finita e dispatches que nunca iniciam.
2. Corrigir o guard do workflow de auditoria read-only por allowlist explícita de opções TLS seguras, sem remover validação de projeto/host/role; depois executar somente leitura de catálogo.
3. Reconciliar migrations por conteúdo e registry, não por prefixo. Não promover/aplicar migrations sem sequência revisada, backup validado, aplicação dupla, ACL e rollback testados.
4. Resolver #225 antes de outreach no runtime `main`, preservando os gates de opt-out/bounce e validando ACL/trigger em PostgreSQL descartável.
5. Reforçar export/import/restore com staging atômico, checksum, validação de alvo descartável e teste integral de restauração, sem tocar banco hospedado.

## Adendo — bloqueio do harness de auditoria read-only do Supabase

Em 2026-12-07, a leitura dos metadados do workflow `hml-readonly-database-audit.yml` confirmou que ele é manual (`workflow_dispatch`), limita-se à branch `main`, pede apenas `contents: read` e usa o secret `HML_DATABASE_URL` somente na etapa de auditoria. Não foi disparado um novo workflow nesta investigação.

A execução mais recente visível, run `47769014727` no SHA `59b1ba13202cf17a2646541e8f61350c0f96e07a`, falhou na etapa de auditoria. O resultado sanitizado foi `failureStage=TARGET_CHECK`, `failureClass=TARGET_NOT_CONFIRMED`, `targetFailureReason=URL_OPTIONS_PRESENT`, `databaseMutations=0`, `providerCalls=0` e `gmailCalls=0`. O código faz a validação do destino antes de abrir a conexão; portanto essa tentativa não chegou ao PostgreSQL nem leu catálogo ou registros. `URL_OPTIONS_PRESENT` não distingue query string de fragmento; por segurança, nenhum nome ou valor de parâmetro, URL ou credencial foi exibido. Não é evidência de falha de credencial, banco ou runtime.

Foi preparada uma correção mínima e incorporada à branch da PR #369 em `2d4c117a945e2425ad31f4c74e9794b83efd4381`:

- aceita no máximo um `sslmode=require` ou `sslmode=verify-full`;
- continua forçando `ssl: 'verify-full'` diretamente no cliente PostgreSQL;
- rejeita qualquer outra opção de URL, repetição de `sslmode`, modo TLS inseguro e fragmento, com códigos sanitizados distintos;
- adiciona regressões positivas e negativas sem valores reais de secret.

Validação local do HEAD combinado: 19/19 testes focalizados, typecheck, build, lint e `git diff --check` passaram. CI `47812373338`, Deployment smoke `47812373306` e revisão independente do HEAD exato passaram; a suíte completa não foi rerun localmente e a auditoria real de migrations/ACLs continua **NOT RUN / NOT PROVEN**. O commit foi enviado à PR #369 existente para respeitar o limite de PRs funcionais; não houve criação de uma terceira PR.

Não houve leitura, alteração ou exposição do secret; nenhum workflow foi disparado, nenhuma conexão ao banco ocorreu, e não houve deploy, restart, migração, provider ou envio. Após merge protegido e gates do repositório, uma execução única do workflow read-only poderá testar o contrato; se a URL real contiver opções fora da allowlist, o resultado permanecerá fail-closed com classe sanitizada.

## Adendo — revisão de replay terminal da migration 0077

Uma revisão independente adicional encontrou que o wrapper `prepare_daily6_pilot_context` bloqueava a reutilização de `pilot_runs` terminais para novas associações, mas ainda podia aceitar replay idêntico de uma lead já associada mesmo quando `daily6_batches.status` estava terminal. Isso violava o contrato de identidade imutável da preparação; a consequência em envio dependia do caminho chamador, mas o guard SQL próprio era insuficiente.

Correção local, ainda não publicada:

- Após bloquear e validar a identidade do batch, o wrapper aceita somente `PENDING`/`RUNNING`; `COMPLETED`/`FAILED`/`BLOCKED` retorna `DAILY6_BATCH_ALREADY_TERMINAL`, e status inesperado falha fechado.
- O teste estático verifica a ordem do guard antes de qualquer lookup de `pilot_runs`.
- O teste de integração rollback-only agora prepara e reproduz uma lead, marca o batch `COMPLETED`, exige rejeição do replay e confere que run/review permanecem únicos e sem ledger/tentativa de envio.
- O guard do harness local também normaliza os colchetes IPv6 retornados por `URL.hostname`, permitindo `::1` sem ampliar a allowlist além de loopback.
- Revalidação local após a correção: build, typecheck, lint, 15/15 testes focados, suíte completa (134 arquivos; 5.154 PASS; 8 skipped), Prettier nos dois arquivos TypeScript e teste direto do guard IPv6 passaram.
- PostgreSQL integration permanece **NOT RUN** (sem `DATABASE_URL` local e sem Docker). A regressão SQL real, aplicação dupla, privilégios efetivos e concorrência não estão provados.
- A correção permanece apenas na worktree local suja baseada em `9fdef9a`; não foi commitada, aberta em PR, enviada ao CI, aplicada em HML nem implantada. Nenhum banco hospedado, provider, Gmail, discovery ou envio foi acionado.

Esse finding reforça a decisão **NO-GO**: não promover 0077 nem habilitar o caminho até reconciliar a linhagem 0076→0077 e executar integração em PostgreSQL descartável com duas aplicações da migration, ACL e rollback verificados.

## Revalidação read-only — 2026-12-07T17:07Z

Esta seção supersede os valores anteriores de PR #369, readiness e estado do Render quando divergirem. A autorização do proprietário nesta etapa foi somente para leitura do HML; não se iniciou deploy, restart, alteração de configuração, migration hospedada, workflow, discovery, provider ou envio.

- GitHub confirmou `main=59b1ba13202cf17a2646541e8f61350c0f96e07a` e HML `00edee1bde1ba815ae32920ecf12732fe2a2b098`. O pin operacional em `main` continua `5dcd58f33d47768259e95e5c289e2e1a8a72697d`, portanto não corresponde ao Render live.
- Render read-only confirmou o serviço `lead-finder-api-hml` não suspenso, plano `free`, branch `hml/render-supabase-plan-b` e `autoDeploy=no`. O deploy mais recente listado continua LIVE em `163b6aae13d749387c6834da100b1d149b7c01b6` (`dep-db4esnrtqb8s73f1t710`); não foi acionado novo deploy.
- A definição de `.github/workflows/daily6-dispatcher.yml` em `main` usa apenas `workflow_dispatch`, sem trigger `schedule`. A API do GitHub ainda classifica o workflow como `active`, o que não significa que haja cron GitHub. Flag, settings e cron do Supabase não puderam ser revalidados: não há conector Supabase disponível nesta sessão; continuam **NOT_PROVEN**.
- Nova leitura de `/health/ready` não recebeu status HTTP após 20,135 s (`HTTP_STATUS=0`). Uma chamada separada a `/health` respondeu `200` em 408 ms. Isso comprova liveness naquela amostra, não readiness. A revisão do handler em `163b6aae` mostra consulta/transação PostgreSQL e resposta limitada por timeout; os logs e eventos filtrados não continham registros correlacionados, mas também não registraram uma chamada `/health` conhecida como bem-sucedida. Causa do timeout, cold start e chegada da requisição ao processo permanecem **NOT_PROVEN**; não se recomenda elevar timeout por inferência.
- PR #369 continua Draft no HEAD `e83d173309324eb76a0951ae203c7d6bb01ac70f`. O CI exato `47858684455` tem sete checks `success` e um `skipped`; deployment-smoke `47858684479` concluiu success. Isso valida o HEAD em CI, não o runtime. A revisão de segurança formal e a decisão sobre o risco P2 de despacho aceito que não inicia/cancela antes de obter runner ainda são gates pendentes.
- A mitigação do despacho órfão está apenas como patch local não commitado na worktree HML `codex/daily6-accepted-reaper-20261207`, base `00edee1`, com migration candidata `0076`. O patch não redispatcha nem reabre identidade; ainda requer CI do HEAD exato, integração PostgreSQL descartável nesta sequência, revisão de migration/ACL e reconciliação da capacidade de PRs. Não foi enviado, aplicado ou implantado. Ele só consegue reconciliar a linha após um novo evento natural do scheduler, não é um cron autônomo já comprovado.
- Antes deste adendo, a PR documental #381 estava Draft no HEAD `d4e6f97a58a2bb21c0137a5a2b422b1793aee70e`, com seis checks success; a atualização documental requer nova CI no HEAD resultante. Nenhuma PR foi marcada Ready ou mergeada.
- O slot natural `47816777319` falhou no gate de branch/pin antes de readiness, discovery, worker ou run-slot; o estado final do registro Supabase não foi lido diretamente. Nenhum provider ou Gmail foi executado nesse slot. A causa histórica de `INVALID_SOURCE_RESPONSE` continua não comprovada; as mudanças de classificação de transporte não demonstram qual provider/contrato falhou.

**Veredito atualizado:** `HML_SHA_MATCH=FAIL`; `RENDER_READINESS=NOT_PROVEN`; `SUPABASE_SCHEDULER=NOT_PROVEN`; `PR_369=OPEN_DRAFT_WITH_GATES`; `ORPHAN_REAPER=LOCAL_ONLY`; `DAILY6_READY=NOT_PROVEN`; `REAL_OUTREACH=NO_GO`. Não houve side effect comercial nesta etapa.
