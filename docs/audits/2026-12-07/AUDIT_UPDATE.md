# Revalidação operacional — 2026-12-07

## Resultado executivo

**Estado: FAIL_CLOSED / NO-GO para qualquer execução comercial.** O estado do scheduler principal continua desalinhado com o HML: `main` ainda pinna o SHA operacional antigo `5dcd58f33d47768259e95e5c289e2e1a8a72697d`, enquanto o Render está no `163b6aae13d749387c6834da100b1d149b7c01b6` e a branch HML avançou para `00edee1bde1ba815ae32920ecf12732fe2a2b098`. O gate de linhagem do workflow principal deve falhar fechado até a PR #369 ser revista, aprovada, mergeada e os pins pós-merge forem confirmados.

Esta auditoria não executou workflow, discovery, provider, `/collect`, run-slot, Gmail ou WhatsApp; não leu nem alterou secrets; não alterou HML, Supabase ou Render. CI de PRs é evidência de código, não prova de prontidão hospedada.

## Revisões e evidências

| Superfície            | Evidência observada                                                                                                                                        | Limite                                                                                                                                                                                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`                | `59b1ba13202cf17a2646541e8f61350c0f96e07a`                                                                                                                 | O dispatcher em `main` ainda tem o pin operacional `5dcd58f...`; não deve passar a barreira de SHA contra o Render atual.                                                                                                                                                                                      |
| Branch HML            | `00edee1bde1ba815ae32920ecf12732fe2a2b098`                                                                                                                 | SHA de branch, não SHA implantado.                                                                                                                                                                                                                                                                             |
| Render HML            | `163b6aae13d749387c6834da100b1d149b7c01b6`, deploy `dep-db4esnrtqb8s73f1t710`, `live`, auto-deploy desativado                                              | Nenhum deploy foi iniciado. Uma leitura GET `/health/ready` neste turno expirou após 20 s (`HTTP_STATUS=0`); sem retry. A requisição chegar à aplicação e a prontidão atual permanecem NOT_PROVEN.                                                                                                          |
| PR #377               | Merge protegida no branch HML: `00edee1bde1ba815ae32920ecf12732fe2a2b098`; CI pós-merge `47781083234` concluído com sucesso                                | Mudança ainda não está no deploy Render. Ela ajusta classificação/retry de transporte; não prova a causa histórica de `INVALID_SOURCE_RESPONSE`.                                                                                                                                                               |
| PR #369               | Draft, HEAD `45cdb5602c5d2c67bc8261c23ed6ca00c042e535`; CI `47786241958` e deployment-smoke `47786241824` concluídos com sucesso                                               | Atualiza os pins separados, restringe secrets por etapa (inclusive tokens dos preflights), reconcilia estado diagnóstico em leitura e aposenta o workflow legado que podia usar identidade Daily-6 e concorrer fora do grupo comum. A nova rota continua stateful se alguém fizer dispatch; segue Draft até revisão independente da fila e reconciliação completa da linhagem HML/deploy/pin. |
| PR #382               | Draft, HEAD `721f4e4a765f80e0a9464b14b12c9b4dedf4a061`; CI `47783887708` concluído com sucesso                                                             | Corrige o contrato LQI, mas a busca de código não encontrou caller de produção; não prova mudança no Daily-6 ou em candidatos reais. Revisão semântica independente ainda necessária.                                                                                                                          |
| Supabase              | Migrations, ACLs, flags e scheduler não foram lidos nesta etapa                                                                                            | NOT_PROVEN; nenhum acesso de escrita foi feito.                                                                                                                                                                                                                                                                |
| Autorização comercial | Último timestamp conhecido: `2026-09-25T17:22:29Z`                                                                                                         | Esse timestamp está vencido; variáveis atuais não foram lidas nem renovadas.                                                                                                                                                                                                                                   |

## Falhas corrigidas em código e ainda sob validação

1. **Escopo de segredos (PR #369):** removidos tokens, URL de DB e chave Tavily do ambiente do job; cada segredo agora aparece apenas no ambiente das etapas consumidoras. Os dois preflights também mantêm bearer tokens somente no passo GET. Testes contratuais cobrem ausência de secrets no `job.env` e checkout/build sem credenciais.
2. **Estado parcial de diagnóstico (PR #369):** a verificação final roda após tentativa de enqueue e classifica apenas `NOT_FOUND`, `PARTIAL`, `FAILED`, `UNKNOWN` ou conclusão válida. Ela é read-only, tem timeout de conexão/statement e não tenta requeue nem reparar o job.
3. **Workflow legado (PR #369):** `discovery-pilot.yml` foi reduzido a um aviso de aposentadoria. A versão antiga permitia identidade `daily6-v1` por dispatch manual, usava grupo de concorrência distinto e não demonstrava estado terminal do job específico. Nenhum dispatch foi executado.
4. **Contrato de qualificação (PR #382):** ausência/formato desconhecido de `blockingReasons` falha fechado; evidências negativas explícitas tornam-se blockers que o score não pode compensar. A mudança é somente no helper LQI e permanece Draft até revisão da semântica comercial.

Validações locais observadas: PR #369, 34/34 testes focalizados, typecheck, ESLint direcionado e `git diff --check` passaram. O CI exato `47786241958` e deployment-smoke `47786241824` concluíram com sucesso. Isso não comprova prontidão hospedada. PR #369 permanece Draft segundo o gate do proprietário até revisão independente da fila e reconciliação completa da linhagem HML/deploy/pin. O thread P2 de fila está mitigado por `queue: max`, mas permanece aberto para confirmação. PR #382, 48/48 testes focalizados, typecheck do pacote, ESLint direcionado e `git diff --check` passaram; CI exato concluiu com sucesso, mas ainda requer revisão independente e continua Draft.

## Causa raiz e segurança

- O bloqueio atual do Daily-6 é o pin desatualizado em `main`; o próprio gate de SHA deve interromper antes do trabalho comercial.
- A causa histórica do `INVALID_SOURCE_RESPONSE` continua **NOT_PROVEN**. PR #377 melhora tratamento de falha de transporte/retry, mas não identifica qual resposta externa incompatível originou as falhas antigas.
- Nenhum envio real foi executado ou confirmado nesta auditoria. Não inferir contagem de Gmail SENT a partir do CI, de logs históricos incompletos ou do estado atual do pin.
- Não executar dispatch de PR #369: essa ação chama discovery/enrichment, usa providers e grava dados diagnósticos no HML, embora mantenha Gmail e envio comercial desligados.

## Próximos gates

1. Esperar CI completo nos HEADs exatos das PRs #369 e #382; examinar falhas antes de repetir qualquer pipeline.
2. Obter revisão independente para #369, em especial para o limite finito de fila (`queue: max`) e comportamento após estado parcial; para #382, confirmar que blockers derivados das evidências são apropriados a cada finalidade comercial.
3. Reconciliar e revisar o pin do scheduler em `main` após o merge HML aprovado; manter o gate fechado até o pin e a ancestralidade coincidirem com a implantação real.
4. Revalidar, somente leitura, Render, readiness, migrations/ACLs, flags e scheduler Supabase no momento de uma nova decisão.
5. Não fazer dispatch diagnóstico nem slot comercial sem uma autorização separada para escrita operacional, readiness atual comprovada e revisão de estado/idempotência.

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
