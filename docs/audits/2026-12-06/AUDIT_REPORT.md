# Auditoria de estabilização — 2026-12-06

## Estado executivo

STATUS=IN_PROGRESS
ESCOPO=Fase A com revisões independentes de migrations, release gates, provedores, qualidade/geografia e workflows
HML_WRITE=NOT_RUN
DEPLOY=NOT_RUN
DISCOVERY_PROVIDER=NOT_RUN
GMAIL_CALLS_BY_AUDITOR=0
HISTORICAL_REAL_EMAILS_SENT=NOT_PROVEN (dois runs antigos alcançaram run-slot, sem logs com sent-count/Gmail SENT/ledger)
SUPABASE_LIVE_MIGRATIONS=NOT_PROVEN

Os slots naturais de 09:07, 13:07 e 16:07 BRT (runs 47647465275, 47671067070 e 47689444110) chegaram ao GitHub Actions como `workflow_dispatch` do bot; não eram eventos GitHub `schedule`. Todos pararam fail-closed no gate de pin antes de coleta, worker, lote ou Gmail. O pin esperado era 5dcd58f33d47768259e95e5c289e2e1a8a72697d, mas a branch HML estava em bec6b8a25f811338c62fe86562dfb1d3f5e551d6. Portanto esses runs não demonstram uma falha de provider nem de envio e não tiveram processamento comercial.

Dois runs anteriores, 35509714246 (2026-09-20 09:07 BRT) e 35886490177 (2026-09-23 13:07 BRT), concluíram `success`, chegaram à chamada `/internal/daily6/run-slot` e registraram `DAILY6_NATIVE_SLOT=PASS`. No `main` então executado, esse PASS também podia representar batch `BLOCKED`; os logs não fornecem contagens de enviados, ledger nem busca Gmail SENT. Como não há acesso a Gmail/Supabase históricos nesta auditoria, **não está provado se algum email saiu nesses dois runs**. Ausência de contadores no log não equivale a zero envios.

## Baseline revalidada

| Superfície | Valor observado | Leitura |
|---|---|---|
| main | ceca4649ce091c3bf0272b78faa296a8babd3102 | Ref durante esta auditoria |
| Branch HML | bec6b8a25f811338c62fe86562dfb1d3f5e551d6 | 535 blobs Git; 587 entradas na árvore GitHub; 371 commits exclusivos após o merge-base |
| Render HML live | 163b6aae13d749387c6834da100b1d149b7c01b6 | não é HEAD da branch HML |
| Pin dispatcher | 5dcd58f33d47768259e95e5c289e2e1a8a72697d | não corresponde à branch nem ao live Render |
| Merge-base | 414684237f38b7e6d0131b37a50558db2cdcb6b7 | 130 commits main-only / 371 HML-only |
| Migrations | main 28; HML 77 | 28 basenames comuns idênticos; 49 exclusivos HML |
| Readiness | GET em 2026-12-06T18:23Z expirou em 20 s sem body; probes posteriores excederam até 25 s; novo GET `/health/ready` por volta de 23:19Z respondeu HTTP 200, sem SHA. A inspeção Render não correlacionou os timeouts a request/evento | um sucesso não prova readiness consistente/cold start; ingress, routing, aplicação e SHA runtime continuam NOT_PROVEN |
| Sends históricos | runs 35509714246 e 35886490177 chegaram ao endpoint nativo e registraram status genérico PASS, sem contadores nem confirmação Gmail/ledger acessível | quantidade enviada e side effects históricos NOT_PROVEN |
| Autorização comercial | último timestamp conhecido 2026-09-25T17:22:29Z | timestamp expirado; configuração atual não lida/renovada |

Fontes: refs Git atualizadas; runs 47647465275, 47671067070 e 47689444110; issue #380; consulta Render do serviço/deploys; probes de readiness; logs, eventos e métricas Render consultados nesta auditoria; auditorias independentes nesta pasta. O último timeout sem evidência correlacionada não demonstra se a requisição chegou à aplicação. A resposta 200 intermediária prova somente aquela resposta, não disponibilidade sustentada nem SHA operacional.

### Leitura técnica do readiness e cold start

No SHA Render live `163b6aae`, `/health/ready` executa uma transação de readiness e de migration; o handler usa `statement_timeout=2500ms` e `Promise.race` de 3 s (`apps/api/src/app.ts`). A criação do pool da API usa `connectTimeoutSeconds=3` (`apps/api/src/index.ts`). Portanto, com processo e event loop atendendo normalmente, uma dependência DB lenta deveria produzir resposta fail-closed em poucos segundos; isso não explica sozinho o timeout cliente de 25 s. O serviço está no plano Render Free, cujo comportamento documentado é suspender após 15 minutos sem tráfego e levar cerca de um minuto para acordar na próxima requisição ([Render Free web services](https://render.com/docs/free)). Cold start/ingress são hipóteses compatíveis com 25 s, mas não foram provados para o probe específico: logs, eventos e métricas não forneceram correlação/request id. Não aumentar timeout nem repetir probes para mascarar isso.

## Findings prioritários

- F-001/P1: três slots pararam antes de discovery por pin incompatível. PR #369 separa o SHA do artifact Render (`163b6aa`) do SHA atual da branch HML (`bec6b8a`); HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e` valida o terminal, allowlista o API origin e valida o projeto/role do DB antes do acesso. 28 testes focados, typecheck/lint/build/diff-check local PASS; CI exato `47709211589` 6/6 PASS e smoke descartável `47709211580` PASS. Revisão independente confirmou as correções de código. Continua Draft, não mergeada nem implantada.
- F-002/P1: migration/schema hosted não reconciliado; aplicação, grants, funções e cron Supabase continuam NOT_PROVEN.
- F-003/P1: o workflow antigo classificou dois runs como `daily6_native_slot=PASS` sem distinguir batch COMPLETED de BLOCKED; validador fail-closed agora está integrado à PR #369 HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e`; o marcador foi renomeado para `DAILY6_API_RESULT=PASS` para não alegar prova de envio exato-uma-vez. CI exato `47709211589` 6/6 PASS. A PR permanece Draft.
- F-004/P1: a causa histórica de INVALID_SOURCE_RESPONSE não foi identificada empiricamente. PR #377 HEAD `fd9d50fba3042f019848035a711fa570277ee7c9` corrige classificação de body-read e respeita `retryable=false`; CI `47714347135` 7/7 PASS, sem provider call ou deploy.
- F-020/P2: os loops Tavily/CNPJ.ws/HTTP genérico ignoravam diagnóstico não retryable; correção e regressões estão no mesmo HEAD #377; status FIX_IN_PROGRESS enquanto Draft/não live.
- F-017/P1: falha de fonte foi mascarada por exit code zero em setembro; código HML atual tem tratamento não-zero testado 9/9, mas Render live não prova conter essa correção.
- F-005/P1: correção local impede envio de aprovados após FAIL_CLOSED; PostgreSQL 16.16 descartável confirmou migration 0076 repetida e terminalização. Sem PR/CI/HML.
- F-006/P1: correção local para em IN_PROGRESS sem retry/próximo destinatário; integração PostgreSQL local PASS. Sem PR/CI/HML.
- F-007/P1 condicional: contrato LQI permite omitir `blockingReasons`; revisão independente não encontrou caller de produção em main/HML, então bypass ativo no Daily-6 não está provado.
- F-008/P2: consulta Overpass efetiva filtra por nome da cidade; UF/país só aparecem em comentário. Seleção errada de homônimo é risco estrutural, não ocorrência observada.
- F-009/P2: fallbacks amplos incluem `shop=hairdresser` em barbearias, `shop=car_repair` em autoelétrica e `craft` genérico em prestadores; precisão real não foi medida.
- F-010/P2: PR #369 habilita egress/enqueue/persistência e não é read-only; nenhum dispatch foi executado. F-011/P2: `queue: max` preserva mais execuções pendentes, mas a thread independente permanece aberta devido ao limite documentado de 100 itens.
- F-012/F-013/P2: migration 0075 pode revalidar constraints no rerun; harness de integração existente aceita DATABASE_URL arbitrária.
- F-014/P1: readiness teve dois timeouts observados (20 s e 25 s) e uma resposta HTTP 200 entre eles; a causa e a correlação do último probe não foram comprovadas.
- F-015/P1: última autorização conhecida expirou; valor atual não consultado nem renovado.
- F-016/P1: backup/restore e preservação de supressões sem prova nesta auditoria.
- F-018/P1: dois runs históricos chegaram ao endpoint nativo mas o log não prova emails enviados nem zero envios; Gmail SENT/ledger históricos não estão acessíveis nesta auditoria.

Detalhes: FINDINGS_REGISTER.md.

## Progresso das fases

| Fase | Status | Evidência/limite |
|---|---|---|
| A — auditoria e reconciliação | IN_PROGRESS | branches, migrations Git, PRs, três falhas de pin, provider e qualidade/geografia revalidados; Supabase/backup ainda sem prova |
| B — correções de código | IN_PROGRESS | patches locais F-005/F-006 validados; F-017 no HML source atual testado 9/9; PR #377 HEAD `fd9d50fba3042f019848035a711fa570277ee7c9` corrige classificação/retry, CI `47714347135` 7/7 PASS, mas não prova a causa histórica; PR #369 HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e` tem revisão independente e CI exato `47709211589` 6/6 PASS, mas segue Draft devido à thread P2 aberta. LQI/geografia sem promoção; nenhum patch foi implantado |
| C — banco e infraestrutura | BLOCKED | sem prova hosted atual de migrations/ACL; restore controlado não executado |
| D — validação integral | IN_PROGRESS | CI #369 `47709211589` 6/6 PASS no HEAD exato e smoke descartável `47709211580` PASS; revisão independente concluída. PR #377 HEAD `fd9d50fba3042f019848035a711fa570277ee7c9`, CI `47714347135` 7/7 PASS; #378 conforme HEAD documentado. PR documental #381 HEAD anterior a esta atualização `273f15e16a68f77ba7cf0247b2d3f4e9f70f0a29`, CI `47711407329` 6/6 PASS. Concorrência hosted, restore hospedado e hosted smoke não executados |
| E — recuperação operacional | BLOCKED | nenhum SHA comum aprovado; autorização comercial não renovada |
| F — precisão comercial | IN_PROGRESS | auditoria estática confirmou riscos geográficos e fallbacks amplos; métricas e amostra rotulada não executadas |
| G — prontidão comercial | NO-GO | não realizar envios; gates e alinhamento não comprovados |

## Ações não realizadas

Esta auditoria não iniciou deploy/restart, migration hosted, alteração de configuração/segredo, workflow operacional/dispatch, run-slot, requeue/catch-up, provider, consulta comercial, Gmail ou WhatsApp. Os CI runs pré-existentes das PRs foram apenas consultados. O run 47671067070 foi uma execução pré-existente do slot pelo bot, não foi iniciado por esta auditoria.

## Próximos passos

1. Manter a PR #369 Draft: revisão independente e CI do HEAD `b3a73f33a52f9c0172d7b127775cabc29527ad0e` concluíram, mas permanece thread P2 de concorrência e a proteção de branch principal não exige revisão obrigatória.
2. Corrigir no orchestrator HML: FAIL_CLOSED não pode enviar aprovados anteriores; IN_PROGRESS deve parar o slot sem retry.
3. Adicionar regressão do LQI para bloqueios ausentes, sem presumir uso no Daily-6.
4. Manter PR #369 sem dispatch. A Environment `hml-discovery` foi restringida e verificada para `main` apenas; isso impede workflow refs alternativas, mas não transforma o diagnostic launcher em read-only (usa providers, `POST /collect` e gravações HML).
5. Obter leitura atual dos registries, funções, ACL/RLS e scheduler Supabase antes de qualquer DDL.
6. Reconciliar uma unidade pequena de promoção; não mesclar 130/371 commits.
7. Manter autorização comercial sem renovação até autorização separada.
