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
| PR #369               | Draft, HEAD `a1d5ba9438f6116835b8a20ea9b3c85a3e79abab`; CI `47798655388` e deployment-smoke `47798655239` concluídos com sucesso                                  | A revisão independente deste HEAD confirmou estruturalmente a correção do nonce do finalizador quando o envelope confiável passou, mas o gate de prazo falha antes de gerar os outputs do slot. Ainda falta validar a semântica/idempotência da função SQL `finalize_daily6_scheduler_dispatch` da migration 0073. Há risco P2 de fila finita (100 pendências), overflow e cancelamento antes do início sem finalização comprovada; PR permanece Draft. |
| PR #382               | Draft, HEAD `721f4e4a765f80e0a9464b14b12c9b4dedf4a061`; CI `47783887708` concluído com sucesso                                                             | Corrige o contrato LQI, mas a busca de código não encontrou caller de produção; não prova mudança no Daily-6 ou em candidatos reais. Revisão semântica independente ainda necessária.                                                                                                                          |
| Supabase              | Migrations, ACLs, flags e scheduler não foram lidos nesta etapa                                                                                            | NOT_PROVEN; nenhum acesso de escrita foi feito.                                                                                                                                                                                                                                                                |
| Autorização comercial | Último timestamp conhecido: `2026-09-25T17:22:29Z`                                                                                                         | Esse timestamp está vencido; variáveis atuais não foram lidas nem renovadas.                                                                                                                                                                                                                                   |

## Falhas corrigidas em código e ainda sob validação

1. **Escopo de segredos (PR #369):** removidos tokens, URL de DB e chave Tavily do ambiente do job; cada segredo agora aparece apenas no ambiente das etapas consumidoras. Os dois preflights também mantêm bearer tokens somente no passo GET. Testes contratuais cobrem ausência de secrets no `job.env` e checkout/build sem credenciais.
2. **Estado parcial de diagnóstico (PR #369):** a verificação final roda após tentativa de enqueue e classifica apenas `NOT_FOUND`, `PARTIAL`, `FAILED`, `UNKNOWN` ou conclusão válida. Ela é read-only, tem timeout de conexão/statement e não tenta requeue nem reparar o job.
3. **Workflow legado (PR #369):** `discovery-pilot.yml` foi reduzido a um aviso de aposentadoria. A versão antiga permitia identidade `daily6-v1` por dispatch manual, usava grupo de concorrência distinto e não demonstrava estado terminal do job específico. Nenhum dispatch foi executado.
4. **Contrato de qualificação (PR #382):** ausência/formato desconhecido de `blockingReasons` falha fechado; evidências negativas explícitas tornam-se blockers que o score não pode compensar. A mudança é somente no helper LQI e permanece Draft até revisão da semântica comercial.

Validações locais registradas para PR #369 no HEAD atual: 30/30 testes focados; suíte completa com 4.789 testes passados e 7 skipped; typecheck, lint, build e `git diff --check` PASS. CI exato `47798655388` e deployment-smoke `47798655239` concluíram com sucesso. Isso não comprova prontidão hospedada nem a semântica da função SQL chamada pelo finalizador. PR #369 permanece Draft; a fila finita continua risco P2 e não há prova de reconciliação caso o workflow seja cancelado antes de iniciar. PR #382, 48/48 testes focados, typecheck do pacote, ESLint direcionado e `git diff --check` passaram; CI exato `47783887708` concluiu com sucesso, mas a alteração não tem caller produtivo conhecido e continua Draft.

## Causa raiz e segurança

- O bloqueio atual do Daily-6 é o pin desatualizado em `main`; o próprio gate de SHA deve interromper antes do trabalho comercial.
- A causa histórica do `INVALID_SOURCE_RESPONSE` continua **NOT_PROVEN**. PR #377 melhora tratamento de falha de transporte/retry, mas não identifica qual resposta externa incompatível originou as falhas antigas.
- Nenhum envio real foi executado ou confirmado nesta auditoria. Não inferir contagem de Gmail SENT a partir do CI, de logs históricos incompletos ou do estado atual do pin.
- Não executar dispatch de PR #369: essa ação chama discovery/enrichment, usa providers e grava dados diagnósticos no HML, embora mantenha Gmail e envio comercial desligados.

## Próximos gates

1. Para #369, obter revisão independente registrada no GitHub para o HEAD exato, examinar a função `finalize_daily6_scheduler_dispatch`/migration 0073 em código e teste de integração, e tratar o caso de cancelamento/rejeição antes do início; manter Draft enquanto houver findings P2 válidos sem decisão documentada.
2. Para #382, confirmar semanticamente os blockers e reconhecer que o helper não tem caller produtivo conhecido; não usar essa PR como evidência de mais candidatos no Daily-6.
3. Reconciliar o pin do scheduler em `main` somente após a linhagem HML aprovada e implantação exata serem comprovadas; preservar o fail-closed enquanto houver divergência.
4. Revalidar, somente leitura, Render, readiness, migrations/ACLs, flags e scheduler Supabase numa decisão futura. O estado atual de readiness não foi comprovado.
5. Não fazer dispatch diagnóstico nem slot comercial: isso exigiria autorização operacional de escrita, readiness atual comprovada e auditoria de estado/idempotência, fora do escopo HML somente leitura desta missão.

## Revalidação posterior da PR #377 e dos HEADs exatos

- PR #377 foi mergeada na branch `hml/render-supabase-plan-b` em `00edee1bde1ba815ae32920ecf12732fe2a2b098`; o CI pós-merge `47781083234` passou. Ela não foi mergeada em `main` e não foi implantada no Render.
- A leitura Render mais recente continua apontando deploy LIVE `163b6aae13d749387c6834da100b1d149b7c01b6` (`dep-db4esnrtqb8s73f1t710`) e `autoDeploy=no`, anterior ao merge #377. Não foi iniciado deploy, restart ou alteração de configuração.
- PR #369 permanece Draft, HEAD `a1d5ba9438f6116835b8a20ea9b3c85a3e79abab`; CI e deployment-smoke exatos passaram. A re-revisão independente verificou o caminho YAML de nonce/finalização quando o envelope foi aceito, mas não executou a função SQL 0073 em PostgreSQL nem provou seus privilégios, idempotência ou transição real.
- PR #382 permanece Draft no HEAD `721f4e4a765f80e0a9464b14b12c9b4dedf4a061`, CI exato `47783887708` passou. O escopo continua limitado ao helper LQI sem caller de produção conhecido.
- Esta própria PR documental #381 está no HEAD `146dfba00dbe8b2651a48e0e874c8b9d0e8ac42e`; CI exato `47795439168` passou antes desta atualização. O push da atualização exigirá CI novo no novo HEAD.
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

## Adendo — bloqueio do harness de auditoria read-only do Supabase

Em 2026-12-07, a leitura dos metadados do workflow `hml-readonly-database-audit.yml` confirmou que ele é manual (`workflow_dispatch`), limita-se à branch `main`, pede apenas `contents: read` e usa o secret `HML_DATABASE_URL` somente na etapa de auditoria. Não foi disparado um novo workflow nesta investigação.

A execução mais recente visível, run `47769014727` no SHA `59b1ba13202cf17a2646541e8f61350c0f96e07a`, falhou na etapa de auditoria. O resultado sanitizado foi `failureStage=TARGET_CHECK`, `failureClass=TARGET_NOT_CONFIRMED`, `targetFailureReason=URL_OPTIONS_PRESENT`, `databaseMutations=0`, `providerCalls=0` e `gmailCalls=0`. O código faz a validação do destino antes de abrir a conexão; portanto essa tentativa não chegou ao PostgreSQL nem leu catálogo ou registros. `URL_OPTIONS_PRESENT` não distingue query string de fragmento; por segurança, nenhum nome ou valor de parâmetro, URL ou credencial foi exibido. Não é evidência de falha de credencial, banco ou runtime.

Foi preparada uma correção local e isolada na branch `codex/hml-readonly-url-options-20261207`, commit `4f1f628254202ade498fdd230ae5e8b6d131e940`:

- aceita no máximo um `sslmode=require` ou `sslmode=verify-full`;
- continua forçando `ssl: 'verify-full'` diretamente no cliente PostgreSQL;
- rejeita qualquer outra opção de URL, repetição de `sslmode`, modo TLS inseguro e fragmento, com códigos sanitizados distintos;
- adiciona regressões positivas e negativas sem valores reais de secret.

Validação local no código final: suíte completa `4768 PASS / 7 skipped` em 75 arquivos (1 arquivo skipped), typecheck, build, lint e `git diff --check` passaram; `npm audit --audit-level=high` informou zero vulnerabilidades. Isso é evidência local, não CI nem prova de acesso HML. O código permanece local, sem push ou PR funcional: #369 e #382 continuam abertas como as duas PRs funcionais permitidas pela política do repositório. A auditoria real de migrations/ACLs do Supabase segue **NOT RUN / NOT PROVEN**.

Não houve leitura, alteração ou exposição do secret; nenhum novo workflow, conexão ao banco, deploy, restart, migração, provider ou envio foi executado. Após revisão e publicação permitida do guard, uma única execução manual poderá testar o contrato read-only; se o URL continuar fora da allowlist, o resultado deverá permanecer fail-closed com somente a classe sanitizada correspondente.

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
