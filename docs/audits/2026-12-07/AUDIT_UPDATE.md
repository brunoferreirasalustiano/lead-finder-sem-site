# Revalidação operacional — 2026-12-07

## Resultado executivo

**Estado: FAIL_CLOSED / NO-GO para qualquer execução comercial.** O estado do scheduler principal continua desalinhado com o HML: `main` ainda pinna o SHA operacional antigo `5dcd58f33d47768259e95e5c289e2e1a8a72697d`, enquanto o Render está no `163b6aae13d749387c6834da100b1d149b7c01b6` e a branch HML avançou para `00edee1bde1ba815ae32920ecf12732fe2a2b098`. O gate de linhagem do workflow principal deve falhar fechado até a PR #369 ser revista, aprovada, mergeada e os pins pós-merge forem confirmados.

Esta auditoria não executou workflow, discovery, provider, `/collect`, run-slot, Gmail ou WhatsApp; não leu nem alterou secrets; não alterou HML, Supabase ou Render. CI de PRs é evidência de código, não prova de prontidão hospedada.

## Revisões e evidências

| Superfície            | Evidência observada                                                                                                                                        | Limite                                                                                                                                                                                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`                | `59b1ba13202cf17a2646541e8f61350c0f96e07a`                                                                                                                 | O dispatcher em `main` ainda tem o pin operacional `5dcd58f...`; não deve passar a barreira de SHA contra o Render atual.                                                                                                                                                                                      |
| Branch HML            | `00edee1bde1ba815ae32920ecf12732fe2a2b098`                                                                                                                 | SHA de branch, não SHA implantado.                                                                                                                                                                                                                                                                             |
| Render HML            | `163b6aae13d749387c6834da100b1d149b7c01b6`, deploy `dep-db4esnrtqb8s73f1t710`, `live`, auto-deploy desativado                                              | Nenhum deploy foi iniciado. Um GET `/health/ready` anterior expirou após 20 s; não foi repetido nesta verificação. Requisição ingressando na aplicação e prontidão atual permanecem NOT_PROVEN.                                                                                                                |
| PR #377               | Merge protegida no branch HML: `00edee1bde1ba815ae32920ecf12732fe2a2b098`; CI pós-merge `47781083234` concluído com sucesso                                | Mudança ainda não está no deploy Render. Ela ajusta classificação/retry de transporte; não prova a causa histórica de `INVALID_SOURCE_RESPONSE`.                                                                                                                                                               |
| PR #369               | Draft, HEAD `d6857a4fdc951aa298a243f4f03c291cc57d75d0`; CI `47784858978` estava `queued` e deployment-smoke `47784859075` `in_progress` na última consulta | Atualiza os pins separados, restringe secrets por etapa, reconcilia estado diagnóstico em leitura e aposenta o workflow legado que podia usar identidade Daily-6 e concorrer fora do grupo comum. A nova rota continua stateful se alguém fizer dispatch; não executar sem todos os gates e janela controlada. |
| PR #382               | Draft, HEAD `721f4e4a765f80e0a9464b14b12c9b4dedf4a061`; CI `47783887708` concluído com sucesso                                                             | Corrige o contrato LQI, mas a busca de código não encontrou caller de produção; não prova mudança no Daily-6 ou em candidatos reais. Revisão semântica independente ainda necessária.                                                                                                                          |
| Supabase              | Migrations, ACLs, flags e scheduler não foram lidos nesta etapa                                                                                            | NOT_PROVEN; nenhum acesso de escrita foi feito.                                                                                                                                                                                                                                                                |
| Autorização comercial | Último timestamp conhecido: `2026-09-25T17:22:29Z`                                                                                                         | Esse timestamp está vencido; variáveis atuais não foram lidas nem renovadas.                                                                                                                                                                                                                                   |

## Falhas corrigidas em código e ainda sob validação

1. **Escopo de segredos (PR #369):** removidos tokens, URL de DB e chave Tavily do ambiente do job; cada segredo agora aparece apenas no ambiente das etapas consumidoras. Testes contratuais cobrem ausência de secrets no `job.env` e checkout/build sem credenciais.
2. **Estado parcial de diagnóstico (PR #369):** a verificação final roda após tentativa de enqueue e classifica apenas `NOT_FOUND`, `PARTIAL`, `FAILED`, `UNKNOWN` ou conclusão válida. Ela é read-only, tem timeout de conexão/statement e não tenta requeue nem reparar o job.
3. **Workflow legado (PR #369):** `discovery-pilot.yml` foi reduzido a um aviso de aposentadoria. A versão antiga permitia identidade `daily6-v1` por dispatch manual, usava grupo de concorrência distinto e não demonstrava estado terminal do job específico. Nenhum dispatch foi executado.
4. **Contrato de qualificação (PR #382):** ausência/formato desconhecido de `blockingReasons` falha fechado; evidências negativas explícitas tornam-se blockers que o score não pode compensar. A mudança é somente no helper LQI e permanece Draft até revisão da semântica comercial.

Validações locais observadas: PR #369, 23/23 testes focalizados, typecheck, ESLint direcionado e `git diff --check` passaram após os últimos ajustes. O CI e deployment-smoke do HEAD exato estavam pendentes/em andamento na última consulta. PR #382, 48/48 testes focalizados, typecheck do pacote, ESLint direcionado e `git diff --check` passaram; CI exato concluiu com sucesso. PR #382 ainda requer revisão independente. Ambas permanecem Draft.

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
