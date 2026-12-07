# Crosswalk dos 25 problemas da missão — 2026-12-06

Este quadro fecha a rastreabilidade entre cada problema listado na missão, os findings existentes e a evidência disponível. `CONFIRMED` significa defeito estrutural observado; não prova envio ou dano comercial. `PARTIAL`, `NOT_ASSESSED`, `NOT_RUN` e `NOT_PROVEN` são limitações explícitas, não resultados negativos.

| # | Problema | Finding(s) | Estado da avaliação | Evidência/relatório | Limitação e próximo passo |
|---:|---|---|---|---|---|
| 01 | Divergência crítica entre main e HML | F-001 | `CONFIRMED`; reconciliação incompleta | `BRANCH_RECONCILIATION_MATRIX.md` registra SHAs e divergência de 130 commits main-only / 371 HML-only no snapshot | Não houve revisão semântica de todos os commits/contratos; estabelecer ancestry e plano de release antes de convergir branches |
| 02 | SHA do scheduler incompatível com HML | F-001, F-003 | `CONFIRMED`; correção `FIX_IN_PROGRESS` | Scheduler pin, Render live e HML branch divergiam; PR #369 altera o gate e CI do HEAD passou | PR #369 Draft, sem merge/deploy; revalidar os três SHAs antes de qualquer promoção |
| 03 | Autorização operacional expirada | F-015 | `BLOCKED` / estado atual `NOT_PROVEN` | Último timestamp conhecido expirou em 2026-09-25T17:22:29Z | Valor atual não foi relido; não renovar nem usar expiração como correção de código |
| 04 | Migrations e estado Supabase | F-002 | `BLOCKED`, hosted `NOT_PROVEN` | Sem consulta atual ao registry, funções, ACL/RLS e grants do projeto | Ler registry/objetos/grants em modo somente leitura antes de propor DDL |
| 05 | Backup, restore e rollback | F-016 | `NOT_RUN` / `BLOCKED` | Nenhum restore isolado executado nesta auditoria | Preparar ambiente descartável, medir RTO/RPO e reconciliar ledger/supressões; não testar em HML produtiva |
| 06 | Instabilidade de provedores externos | F-004 | Causa histórica `NOT_PROVEN` | Falhas antigas persistiram motivo genérico sem stage/provider/status suficientes | PR #377 melhora classificação/retry de transporte; precisa fixture da incompatibilidade histórica e não autoriza envio |
| 07 | PR #377 e falhas de transporte HTTP | F-020 | `FIX_IN_PROGRESS`; CI local/remoto do HEAD informado `PASS` | PR #377 `fd9d50f`, CI `47714347135` 7/7 | PR aberta e não live; teste de body-read não identifica automaticamente o provider/stage da falha histórica |
| 08 | Issue #365 e falhas terminais da descoberta | F-017 | `TESTED_LOCAL_NOT_RELEASED` | Testes one-shot/process-job passaram no código HML analisado; issue #365 permanece aberta | SHA em execução/Render não prova essa correção; requer promoção e teste não comercial gated |
| 09 | Lotes `BLOCKED` interpretados como sucesso | F-003, F-018 | Defeito `CONFIRMED`; correção `FIX_IN_PROGRESS` | Runs antigos davam `PASS` apesar de `BLOCKED`; validador da PR #369 separa status terminal | PR #369 ainda Draft; marcador API não comprova Gmail SENT/ledger |
| 10 | Delimitação geográfica do Overpass | F-008 | `CONFIRMED`, falsos positivos não medidos | Query usa nome de município sem resolver/propagar identificador administrativo inequívoco | Adicionar código administrativo/limites e fixtures de homônimos; medir amostra rotulada offline |
| 11 | Classificação de segmentos comerciais | F-009 | `CONFIRMED`, precisão `NOT_RUN` | Há fallbacks amplos em categorias comerciais | Separar match estrito de fallback e medir precisão/recall; não afrouxar regras de envio para compensar volume |
| 12 | Confirmação insuficiente de empresa sem site | — | `PARTIAL` / ocorrências `NOT_PROVEN` | Relatório de qualidade registra a diferença entre sinal OSM e ausência confirmada apenas como recomendação | Criar finding com callsites/testes e estados `SITE_UNKNOWN` vs `NO_SITE_CONFIRMED`; não afirmar ocorrência sem prova |
| 13 | Fragilidade do Lead Quality Index | F-007 | `CONFIRMED`; correção validada localmente nesta retomada | Contrato anterior permitia omitir `blockingReasons`; novo worktree exige blockers e deriva falhas de evidências booleanas; testes 48/48, typecheck e lint passaram | Sem caller de produção comprovado; patch local ainda sem PR/CI; rever semântica com revisão independente antes de integrar |
| 14 | Três mecanismos de scoring sem distinção suficiente | — | `NOT_ASSESSED` | Relatórios atuais não estabelecem contrato entre Data Quality, Eligibility, Opportunity e Contact Quality | Definir modelo/ownership e evitar que score compense gates; avaliar em trabalho separado |
| 15 | Qualidade e validação de e-mails | — | `NOT_ASSESSED`; issue #225 `OPEN` | Issue #225 exige supressão global pré-contato; a auditoria não examinou integralmente origem, vínculo, sintaxe/MX, frescor e redescoberta | Revalidar issue/implementação e testes cross-lead sem expor endereços reais |
| 16 | Deduplicação e identidade empresarial | — | `NOT_ASSESSED` | Não há análise documentada abrangente de CNPJ, matriz/filial, aliases, contatos compartilhados e resolução entre fontes | Mapear identidade canônica, dedupe e preservação de histórico/supressões; medir duplicidade em amostra anonimizada |
| 17 | Observabilidade e monitoramento | F-004, F-014, F-017, F-018 | `PARTIAL` | Existem findings sobre provider, readiness, exit code e insuficiência do marcador de envio | Não foi demonstrada cobertura ponta a ponta de duração, custo/latência/rate limits, motivos de rejeição e alertas de ausência de elegíveis |
| 18 | Render, cold start e disponibilidade | F-014 | `BLOCKED`; causa `NOT_PROVEN` | Readiness alternou 200 e timeout; logs/eventos não correlacionaram a requisição com causa | Não aumentar timeout por palpite; obter request-id/latências correlacionadas e SHA servido |
| 19 | Performance PostgreSQL | F-012, F-013 | `PARTIAL`; issue #134 `OPEN` | F-012 registra possível lock/scan no rerun da migration 0075; harness de integração escreve em DB e exige guard | EXPLAIN, FK/índices, N+1, pool, leases e benchmark não foram auditados; validar guard do harness |
| 20 | Segurança e privacidade | F-010, F-013 | `PARTIAL`; `SECURITY_VALIDATED=NOT_PROVEN` | #369 contém egress/POST/persistência; harness pode escrever; relatório lista verificações ainda não executadas | Não despachar diagnóstico; concluir revisão de SSRF, secrets, retenção/LGPD, ACL/RLS e workflows |
| 21 | Documentação desatualizada/contraditória | F-001 | `PARTIAL` | Snapshot main/HML é incompatível e documentos existentes anotam a divergência | Este crosswalk melhora rastreabilidade; ainda falta inventário canônico das divergências e proprietário/automação de atualização |
| 22 | Dashboard operacional/comercial | — | `NOT_ASSESSED` | Não houve inventário de dashboards ou métricas hospedadas | Mapear fontes, permissões e métricas antes de criar painel; evitar nova funcionalidade redundante |
| 23 | Inteligência artificial subutilizada | — | `NOT_ASSESSED` | Não foi feito inventário de usos/custos nem decisão formal de adiamento | Classificar `DEFERRED_WITH_JUSTIFICATION` somente depois de avaliar risco, valor e custo |
| 24 | Complexidade antes da validação comercial | — | `NOT_ASSESSED` | Não houve análise quantitativa das execuções Actions, workflows redundantes, chamadas/tokens ou custos | Medir a partir de APIs/faturas autorizadas; sem ampliar volume comercial como substituto de qualidade |
| 25 | Precisão comercial | F-008, F-009, F-007 | `PARTIAL`; métricas `NOT_RUN` | O report cobre identidade, atividade, sem-site, e-mail, categoria e cidade como `NOT_RUN` | Faltam duplicidade, falso positivo/negativo, custo por aprovado e plano de rotulagem; não inferir precisão do score |

## Revalidação de referências prioritárias

Consulta GitHub somente leitura em 2026-12-06: as issues #365, #252, #243, #228, #227, #225, #222, #214, #211, #194, #167, #134 e #117 estão abertas. “Aberta” não significa que o defeito esteja presente no runtime atual; cada uma requer leitura de acceptance criteria e evidência do código/ambiente antes de qualquer conclusão.

Também abertas: PR #369 (`main`, Draft, diagnóstico com egress e persistência; não despachar), PR #377 (`hml/render-supabase-plan-b`, Draft), PR #378 (`main`, Draft), PR #276 (`hml/render-supabase-plan-b`, documento antigo) e PR #221 (`main`, skill antiga). PR #381 está aberta como Draft de documentação, HEAD `ad5284246e2bc026a2c74d6b4eb923d8b4fb2279`, com CI `47721659637` 6/6 PASS. PRs abertas/obsoletas não foram fechadas automaticamente.

## Findings adicionais da investigação obrigatória

- **F-021 (P1, risco estrutural):** uma exceção `NOT_FOUND`/`INVALID_STATE` dentro de `sendPreparedManualEmail` podia ser tratada como rejeição pré-send. Como o sender pode chamar provider antes de uma falha de persistência terminal, o resultado pode ser ambíguo. A correção local separa o estágio: exceções após invocar sender tornam o batch `AMBIGUOUS_SEND` e encerram o slot. Regression sintética verifica que não há segundo destinatário. Não prova que houve um segundo envio histórico.
- **F-022 (P2, contrato):** o finalizador SQL pode devolver um status terminal `FAILED`, omitido pela união TypeScript. A tipagem local foi alinhada; typecheck/build passaram.
- **Estado dos patches locais:** worktree HML `codex/hml-fail-closed-send-stop-20261206` tem 18 testes focados e suíte completa 5139 PASS/8 skipped, lint/typecheck/build PASS; worktree LQI `codex/lqi-deterministic-blocks-20261206` tem suíte completa 4771 PASS/7 skipped e lint/typecheck/build PASS. Nenhum dos dois está em PR/CI ou foi implantado.

## Resumo de cobertura

- Todos os 25 problemas estão ligados a finding, relatório ou status explícito de `NOT_ASSESSED`/`NOT_PROVEN`.
- F-021/F-022 são findings adicionais da seção de investigação obrigatória; ficam fora da contagem de 25.
- Contagem por avaliação principal: `INVESTIGATED=25`, `CONFIRMED_STRUCTURAL=6`, `FIX_IN_PROGRESS=1`, `TESTED_LOCAL_NOT_RELEASED=1`, `PARTIAL=6`, `BLOCKED_OR_NOT_PROVEN=5`, `NOT_ASSESSED=6`, `FALSE_POSITIVE=0`. Essas categorias somam 25; `CONFIRMED_STRUCTURAL` não significa ocorrência/envio comercial.
- Findings adicionais: `F-021=P1` e `F-022=P2`, ambos com correção local/testes; sem PR/CI/hosted proof.
- Gaps de cobertura documental não são contados como bugs confirmados.
- Issues e PRs são apenas inventariadas; estado aberto não substitui revisão dos critérios.
- Não houve deploy, migration hosted, mudança de configuração, provider, Gmail, envio comercial ou mutação em Supabase nesta auditoria.
