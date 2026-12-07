# Estado operacional consolidado

## Estado revalidado — 2026-12-07T17:07Z

Este bloco é a fonte atual. O snapshot de 2026-12-06 e os registros anteriores começam abaixo e não representam o runtime vigente.

| Item | Estado comprovado |
|---|---|
| Main | 59b1ba13202cf17a2646541e8f61350c0f96e07a |
| HML branch | 00edee1bde1ba815ae32920ecf12732fe2a2b098 |
| Linhagem de migrations | `main`: 28 arquivos SQL; HML: 77. Todos os 28 arquivos de `main` existem em HML com blob idêntico; HML contém 49 adicionais. As branches divergiram (HML +372/−131; merge base `4146842`). Prefixos `0027` e `0028` repetem-se com nomes distintos em HML. |
| Render HML live | `163b6aae13d749387c6834da100b1d149b7c01b6`, deploy `dep-db4esnrtqb8s73f1t710`, `LIVE`; serviço `free`, branch HML, `autoDeploy=no`, health-check configurado em `/health/ready` |
| Pin do scheduler em `main` | `EXPECTED_OPERATIONAL_SHA=5dcd58f33d47768259e95e5c289e2e1a8a72697d`; diverge do Render live `163b6aa`. PR #369 Draft separa o SHA do artefato operacional (`163b6aa`) do pin da branch HML (`00edee1`). O gate atual em `main` deve falhar fechado. |
| PR #377 | Mergeada somente no branch HML em `00edee1bde1ba815ae32920ecf12732fe2a2b098`; CI pós-merge `47781083234` success; não implantada no Render. |
| PR #369 | Draft, HEAD `e83d173309324eb76a0951ae203c7d6bb01ac70f`; CI exato `47858684455` com 7 checks success e 1 skipped; deployment smoke `47858684479` success. Continua bloqueada para promoção: revisão de segurança formal pendente e risco P2 de dispatch aceito que não inicia/cancela antes do runner, sem finalizador in-workflow. |
| PR #381 | Draft, HEAD `d4e6f97a58a2bb21c0137a5a2b422b1793aee70e`; CI desse HEAD tem 6/6 checks success. Este adendo exige nova CI após atualização documental. |
| PR #382 | Draft, HEAD `e6d0eaccb234a9e756e2d40ffadabcfda5db89d7`; CI `47851190794` success; helper LQI isolado, sem caller produtivo encontrado na main/HML revisadas. |
| Readiness | Probe mais recente: GET `/health/ready` sem status HTTP após 20,135 s (HTTP 000); depois, GET `/health` respondeu 200 em 408 ms, mas isso não comprova readiness. Uma amostra anterior de readiness aquecida retornou 200 em 1,562 s; a causa do timeout e a estabilidade a frio continuam NOT_PROVEN. Logs/eventos Render consultados não correlacionaram as chamadas e também omitiram um `/health` conhecido como 200, portanto ausência de log não prova não chegada. |
| Scheduler | A definição de `main` contém somente `workflow_dispatch` para o dispatcher (sem trigger `schedule`); a API do GitHub relata o workflow como active porque o dispatch manual continua registrado. O estado atual do cron/flag/settings Supabase não foi lido e permanece NOT_PROVEN. |
| Slot natural mais recente | Run `47816777319`, `workflow_dispatch`, actor `lfb-daily6-hml-scheduler[bot]`, tentativa 1, `2026-12-07 12:07:15Z` (09:07:15 BRT), main SHA `59b1ba1`; falhou no gate de branch/pin. Auth, readiness, discovery, worker e run-slot foram pulados. O finalizador rodou; o código mapeia job failure para `WORKFLOW_FAILED`, mas a linha do banco não foi relida. Provider/Gmail não rodaram neste slot. |
| Supabase migrations/ACL/scheduler | NOT_PROVEN: o workflow read-only observado falhou em `TARGET_CHECK / URL_OPTIONS_PRESENT` antes da conexão; não prova ausência de migrations nem configuração atual. Nenhuma consulta direta ao Supabase está disponível nesta sessão. |
| Reaper de dispatch órfão | Patch local não publicado na worktree HML `codex/daily6-accepted-reaper-20261207`, baseado em `00edee1`; migration candidata `0076` e reconciliador terminalizam somente `DISPATCH_ACCEPTED` expirado, sem redispatch. Testes PostgreSQL anteriores foram locais/históricos, não rerun nesta reconciliação; CI exato e revisão ainda não executados. Não aplicado em Supabase nem implantado. |
| Autorização comercial | Último timestamp conhecido expirou em `2026-09-25T17:22:29Z`; estado atual não foi lido nem renovado. Não habilitar execução por inferência. |
| Backup/restore | CI `restore-compose` cobre Postgres efêmero/migrations, não backup/restore real. O export custom grava direto no destino sem staging atômico/checksum; o import exige confirmação, mas não valida programaticamente banco vazio/descartável. Nenhum restore foi executado. |
| Deploy, migration hosted, provider, discovery ou Gmail nesta auditoria | NOT_RUN |
| Outreach real | NO-GO |

Para evidências, riscos e sequência, consulte a [revalidação de 07/12/2026](audits/2026-12-07/AUDIT_UPDATE.md), a [auditoria de 06/12/2026](audits/2026-12-06/AUDIT_REPORT.md), o [registro de findings](audits/2026-12-06/FINDINGS_REGISTER.md) e [GO/NO-GO](audits/2026-12-06/GO_NO_GO_REPORT.md).

## Snapshot histórico — 2026-07-30

O texto abaixo é preservado para rastreabilidade; todos os estados operacionais nele descritos são históricos e não devem ser usados como prova atual.

**Última revisão:** 30 de julho de 2026  
**Repositório oficial:** `brunoferreirasalustiano/lead-finder-sem-site`  
**Baseline de runtime verificada:** `53fa744dd0cfdfaa43e6690e94c2697df9b55af9`  
**Gate de produção controlada:** issue #167  
**Estado técnico:** `READY_FOR_HOSTED_HOMOLOGATION`  
**Estado comercial:** `REAL_MANUAL_PILOT_BLOCKED=true`  
**Mensagens reais enviadas:** `0`

Este documento registra o baseline operacional verificável. Quando houver divergência, prevalecem o estado remoto live verificado, a `main` atual, a issue #167 e as issues específicas, nessa ordem.

## Veredito executivo

As PRs #164, #165 e #166 foram integradas. O código atingiu `READY_FOR_HOSTED_HOMOLOGATION`, com CI, smoke, revisão independente e hardening pós-merge aprovados, sem P0 ou P1 aberto conhecido.

A baseline de runtime contém:

- controles de privacidade persistente e projeções PII-safe;
- runtime PostgreSQL de privilégio mínimo;
- resolução estreita de exatamente um contato autorizado;
- replay histórico compatível;
- integridade do fingerprint da mensagem renderizada;
- EMAIL fail-closed enquanto não existe consumidor local restrito;
- vínculo composto entre autorização e revogação;
- normalização controlada do `pgcrypto` para o schema `extensions`;
- readiness exigindo a migration `0027_prospecting_city_metrics`.

Isso não autoriza deploy, DDL hospedado, alteração de roles ou credenciais hospedadas, habilitação de provider, uso de dados reais ou contato real. O ambiente de homologação ainda precisa ser reconciliado e atualizado de forma controlada.

Estados atuais:

- `CODEBASE_HEALTHY=true`;
- `CI_GREEN=true`;
- `SMOKE_GREEN=true`;
- `PR_164_MERGED=true`;
- `PR_165_MERGED=true`;
- `PR_166_MERGED=true`;
- `KNOWN_P0_OPEN=0`;
- `KNOWN_P1_OPEN=0`;
- `HOSTED_BASELINE_PARTIALLY_VERIFIED=true`;
- `HOSTED_MIGRATIONS_0021_TO_0027_PENDING=true`;
- `LEAD_FINDER_API_RUNTIME_ROLE_PENDING=true`;
- `LEAD_FINDER_CONTACT_RESOLVER_RUNTIME_ROLE_PENDING=true`;
- `RENDER_LIVE_SHA_NOT_REVALIDATED=true`;
- `REAL_PROVIDERS_ENABLED=false`;
- `REAL_SEND_ENABLED=false`;
- `REAL_MANUAL_PILOT_BLOCKED=true`.

## Baseline Git e PRs

- baseline de runtime integrada na `main`: `53fa744dd0cfdfaa43e6690e94c2697df9b55af9`, merge da PR #166;
- a `main` pode avançar por sucessor exclusivamente documental sem alterar essa árvore de runtime;
- PR #164: integrada no commit `728b8748f1f9d0bf47a527cf0d744fa42ec99030`;
- PR #165: integrada no commit `d0018fcdbad01cec6369ef857ef7fd59d3b38aef`;
- PR #166: integrada no commit `53fa744dd0cfdfaa43e6690e94c2697df9b55af9`;
- CI #679: sucesso no HEAD final da PR #166;
- CI pós-Ready #680: sucesso no mesmo HEAD;
- Deployment smoke #351: sucesso;
- revisão final do Codex: nenhum problema relevante no HEAD final;
- threads P0/P1 abertas conhecidas: `0`;
- nenhuma alteração hospedada foi realizada para alcançar este baseline.

## Supabase de homologação

Projeto previamente verificado:

- projeto: `lead-finder-brasil-homologacao`;
- project ref: `ondvzdvlwntrnieodifi`;
- região: `sa-east-1`;
- estado anteriormente observado: `ACTIVE_HEALTHY`;
- PostgreSQL anteriormente observado: `17.6.1`.

Esses dados precisam ser revalidados imediatamente antes de qualquer escrita hospedada.

Registros de migrations anteriormente observados:

- `public.schema_migrations`: `0001` a `0018`;
- `supabase_migrations.schema_migrations`: contém as migrations importadas `0019_manual_assisted_messaging` e `0020_manual_messaging_append_only_acl`.

Regras obrigatórias:

- revalidar os dois registries antes de qualquer DDL;
- não reaplicar `0019` ou `0020`;
- não inserir versões artificialmente em nenhum registry;
- validar a paridade dos objetos e ACLs importados antes de avançar;
- aplicar `0021` a `0027` somente em ordem, após preflight completo;
- interromper diante de qualquer divergência de schema, grants, RLS, trigger, função, extensão ou registry;
- validar cada migration imediatamente após a aplicação;
- preservar backup, rollback e evidência do estado anterior.

## Sequência pendente de migrations

A sequência hospedada pendente deve ser tratada como uma unidade ordenada:

1. `0021_operator_channel_test`;
2. `0022_persisted_pii_audit_json`;
3. `0023_reference_only_campaign_payloads`;
4. `0024_crm_idempotency_safe_results`;
5. `0025_narrow_contact_resolution`;
6. `0026_narrow_contact_resolution_hardening`;
7. `0027_prospecting_city_metrics`.

Os identificadores acima são os basenames exatos registrados pelo migration runner.

Funções dos gates finais:

- `0024` protege resultados persistentes de idempotência CRM;
- `0025` adiciona resolução estreita, fingerprints opacos, revogações, locks e `resolve_narrow_contact`;
- `0026` normaliza `pgcrypto` e vincula revogações à tupla exata de autorização;
- `0027` persiste métricas e estado de prospecção por cidade e passa a ser a migration mínima exigida pelo readiness da aplicação.

A migration `0026` faz preflight de revogações históricas e falha fechado caso encontre uma tupla incompatível. Esse resultado exige reconciliação controlada; nunca deve ser contornado apagando histórico ou reduzindo constraints.

Nenhuma migration dessa sequência deve ser aplicada isoladamente sem conferir dependências, transação, reexecução, pós-validação e rollback.

## Roles PostgreSQL de privilégio mínimo

As roles abaixo ainda não foram comprovadas no ambiente hospedado após a migration 0026:

- `lead_finder_api_runtime`;
- `lead_finder_contact_resolver_runtime`.

Requisitos invariáveis:

- não ser owner, superuser ou possuir `BYPASSRLS`;
- não possuir `CREATEDB`, `CREATEROLE` ou `REPLICATION`;
- não receber DDL;
- receber `USAGE` somente nos schemas necessários;
- receber acesso somente às tabelas e funções allowlisted;
- a role de API não deve executar `resolve_narrow_contact`;
- somente a role de resolução deve receber `EXECUTE` em `resolve_narrow_contact`;
- nenhuma role de runtime deve escrever nos registries de migration;
- credenciais de runtime devem ser separadas das credenciais de migration e restore.

Antes de qualquer troca no Render, os scripts de criação e rollback e os testes positivos e negativos devem passar em PostgreSQL descartável ou ambiente equivalente controlado.

## Segurança e fronteira de dados

Continuam obrigatórios:

- RLS habilitado nas tabelas internas sensíveis;
- ausência de policies permissivas para `anon` e `authenticated`;
- `service_role` limitado aos privilégios explicitamente necessários;
- histórico manual e revogações append-only;
- revogação vinculada à mesma autorização, contato, lead e propósito;
- opt-out, `DO_NOT_CONTACT` e `NAO_CONTATAR` preservados;
- kill switches mantidos;
- PII não publicada em logs, issues, PRs ou documentação;
- contato resolvido somente no fluxo estreito, auditado e autorizado;
- conteúdo local renderizado validado pelo fingerprint antes do registro `OPENED` e da abertura do WhatsApp;
- EMAIL bloqueado com `EMAIL_CONSUMER_UNAVAILABLE` enquanto não existir consumidor local restrito;
- nenhuma fallback automática de contato ou canal.

Avisos `RLS_ENABLED_NO_POLICY` do Supabase Advisor são compatíveis com o desenho deny-all para tabelas internas, desde que `anon` e `authenticated` permaneçam sem privilégios e nenhuma policy permissiva seja introduzida.

## Render de homologação

Estado previamente conhecido, ainda exigindo revalidação autenticada:

- workspace: `Bruno's workspace`;
- serviço esperado: `lead-finder-api-hml`;
- auto-deploy esperado: `off`;
- health check esperado: `/health/ready`;
- `REAL_SEND_ENABLED=false`;
- `REAL_PROVIDERS_ENABLED=false`;
- `REAL_PROVIDER_CONFIGURED=false`;
- `COLLECTION_EGRESS_ENABLED=false`.

O SHA live, a branch implantada, as variáveis efetivas, os grants usados pelo runtime e o estado de readiness devem ser comprovados antes e depois de qualquer deploy controlado.

## Gate de homologação hospedada

Antes de qualquer escrita hospedada, comprovar:

1. baseline de runtime aprovada: `53fa744dd0cfdfaa43e6690e94c2697df9b55af9`, ou sucessor exclusivamente documental sem mudança da árvore de runtime;
2. CI e smoke verdes no SHA/árvore de código alvo;
3. backup e procedimento de restore;
4. registries de migration reconciliados;
5. matriz `0021–0027` com dependências, preflight, pós-validação e rollback;
6. estado e schema efetivo do `pgcrypto`;
7. ausência de revogações históricas com tupla incompatível;
8. scripts das roles com testes positivos e negativos;
9. Render com auto-deploy desligado e SHA live conhecido;
10. providers e envio real desligados;
11. ausência de egress não autorizado;
12. stop conditions registradas.

Qualquer falha preserva `REAL_MANUAL_PILOT_BLOCKED=true`.

## Preparação do piloto manual

Somente após a homologação hospedada aprovada:

- validar health, readiness, SHA live e logs;
- validar grants reais das roles;
- validar restart e rollback;
- executar teste fechado somente com dados pertencentes ao operador;
- confirmar ausência de provider e envio automático;
- emitir GO/NO-GO separado para o primeiro contato manual real.

Mesmo com homologação aprovada, nenhum lead real pode ser contatado sem revisão humana individual, canal permitido, autorização aplicável, opt-out verificado e gate explícito `REAL_MANUAL_PILOT_READY`.

## Regras invariáveis

Continuam desligados:

- WhatsApp Cloud API;
- SMTP/provider de e-mail para campanhas;
- webhooks de envio;
- follow-ups automáticos;
- n8n para campanhas reais;
- automação de WhatsApp Web;
- qualquer envio comercial automático.

Nunca publicar:

- tokens, senhas ou connection strings;
- telefone ou e-mail de lead;
- mensagem integral associada a lead real;
- payload bruto ou snapshots com PII;
- prints com PII;
- chaves HMAC ou valores de secrets.

Toda mudança de arquitetura, ambiente, segurança, provider, piloto ou estado operacional deve atualizar este documento, a issue #167 e as issues específicas.
