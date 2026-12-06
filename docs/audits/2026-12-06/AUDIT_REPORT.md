# Auditoria de estabilização — 2026-12-06

## Estado executivo

STATUS=IN_PROGRESS
ESCOPO=Fase A com revisões independentes de migrations, release gates, provedores, qualidade/geografia e workflows
HML_WRITE=NOT_RUN
DEPLOY=NOT_RUN
DISCOVERY_PROVIDER=NOT_RUN
GMAIL_SEND=0 observado nos runs examinados; nenhum run comercial foi iniciado nesta auditoria
SUPABASE_LIVE_MIGRATIONS=NOT_PROVEN

O slot natural das 13:07 BRT (2026-12-06 16:07:15Z) foi entregue ao GitHub Actions como `workflow_dispatch` pelo bot `lfb-daily6-hml-scheduler[bot]` (run 47671067070; não foi um evento GitHub `schedule`). A execução terminou fail-closed no gate de pin: o SHA autorizado pelo scheduler era 5dcd58f33d47768259e95e5c289e2e1a8a72697d, enquanto a branch HML estava em bec6b8a25f811338c62fe86562dfb1d3f5e551d6. As etapas posteriores de autorização, readiness, coleta, worker, lote e Gmail foram puladas. Não houve processamento comercial nesse run.

## Baseline revalidada

| Superfície | Valor observado | Leitura |
|---|---|---|
| main | ceca4649ce091c3bf0272b78faa296a8babd3102 | Ref durante esta auditoria |
| Branch HML | bec6b8a25f811338c62fe86562dfb1d3f5e551d6 | 535 arquivos; 371 commits exclusivos após o merge-base |
| Render HML live | 163b6aae13d749387c6834da100b1d149b7c01b6 | não é HEAD da branch HML |
| Pin dispatcher | 5dcd58f33d47768259e95e5c289e2e1a8a72697d | não corresponde à branch nem ao live Render |
| Merge-base | 414684237f38b7e6d0131b37a50558db2cdcb6b7 | 130 commits main-only / 371 HML-only |
| Migrations | main 28; HML 77 | 28 basenames comuns idênticos; 49 exclusivos HML |
| Readiness | GET único em 2026-12-06T18:23Z expirou em 20 s sem body; query de request logs para `/health/ready` entre 18:15–18:25Z não retornou linhas; issue #380 registra HTTP 200 em probe anterior | ingresso e causa NOT_PROVEN |
| Autorização comercial | último timestamp conhecido 2026-09-25T17:22:29Z | timestamp expirado; configuração atual não lida/renovada |

Fontes: refs Git atualizadas; run 47671067070; issue #380; consulta Render do serviço/deploys; probe único de readiness e consulta de logs filtrados nesta auditoria; auditorias independentes nesta pasta. O timeout sem linha correlacionada não demonstra se a requisição chegou à aplicação. A resposta 200 anterior não demonstra disponibilidade sustentada nem resolve o gate de SHA.

## Findings prioritários

- F-001/P1: SHA main/HML/Render/scheduler desalinhado; o dispatcher parou antes dos efeitos comerciais.
- F-002/P1: migration/schema hosted não reconciliado; aplicação, grants, funções e cron Supabase continuam NOT_PROVEN.
- F-003/P1: workflow principal ainda pode classificar batch BLOCKED como daily6_native_slot=PASS; correção local não está em PR/CI do SHA exato.
- F-004/P1: a causa histórica de INVALID_SOURCE_RESPONSE não foi identificada empiricamente.
- F-005/P1: correção local impede envio de aprovados após FAIL_CLOSED; PostgreSQL 16.16 descartável confirmou migration 0076 repetida e terminalização. Sem PR/CI/HML.
- F-006/P1: correção local para em IN_PROGRESS sem retry/próximo destinatário; integração PostgreSQL local PASS. Sem PR/CI/HML.
- F-007/P1 condicional: contrato LQI aceita blockingReasons opcional; caller de produção não localizado.
- F-008/P2: consulta Overpass usa somente nome da cidade; UF/país e homônimos não são comprovados.
- F-009/P2: fallback de nichos amplo sem precisão medida.
- F-010/F-011/P2: PR #369 habilita egress/enqueue/persistência e compartilha concurrency group.
- F-012/F-013/P2: migration 0075 pode revalidar constraints no rerun; harness de integração existente aceita DATABASE_URL arbitrária.
- F-014/P1: readiness teve timeout e resposta posterior; causa não comprovada.
- F-015/P1: última autorização conhecida expirou; valor atual não consultado nem renovado.
- F-016/P1: backup/restore e preservação de supressões sem prova nesta auditoria.

Detalhes: FINDINGS_REGISTER.md.

## Progresso das fases

| Fase | Status | Evidência/limite |
|---|---|---|
| A — auditoria e reconciliação | IN_PROGRESS | branches, migrations Git, PRs e falha do scheduler revalidados; Supabase/backup ainda sem prova |
| B — correções de código | IN_PROGRESS | patch de terminalização local validado por 81 testes Daily-6 e PostgreSQL 16.16; ainda sem PR/CI/HML; LQI/geografia continuam separados |
| C — banco e infraestrutura | BLOCKED | sem prova hosted atual de migrations/ACL; restore controlado não executado |
| D — validação integral | IN_PROGRESS | CI de PRs existentes e testes locais parciais; concorrência, restore e hosted smoke não executados |
| E — recuperação operacional | BLOCKED | nenhum SHA comum aprovado; autorização comercial não renovada |
| F — precisão comercial | NOT_RUN | sem amostra humana independente autorizada |
| G — prontidão comercial | NO-GO | não realizar envios; gates e alinhamento não comprovados |

## Ações não realizadas

Esta auditoria não iniciou deploy/restart, migration hosted, alteração de configuração/segredo, workflow operacional/dispatch, run-slot, requeue/catch-up, provider, consulta comercial, Gmail ou WhatsApp. Os CI runs pré-existentes das PRs foram apenas consultados. O run 47671067070 foi uma execução pré-existente do slot pelo bot, não foi iniciado por esta auditoria.

## Próximos passos

1. Corrigir e testar status terminal do dispatcher; CI no HEAD exato e revisão independente.
2. Corrigir no orchestrator HML: FAIL_CLOSED não pode enviar aprovados anteriores; IN_PROGRESS deve parar o slot sem retry.
3. Adicionar regressão do LQI para bloqueios ausentes, sem presumir uso no Daily-6.
4. Manter PR #369 Draft e não executar; substituí-la por diagnóstico realmente read-only ou isolar operações.
5. Obter leitura atual dos registries, funções, ACL/RLS e scheduler Supabase antes de qualquer DDL.
6. Reconciliar uma unidade pequena de promoção; não mesclar 130/371 commits.
7. Manter autorização comercial sem renovação até autorização separada.
