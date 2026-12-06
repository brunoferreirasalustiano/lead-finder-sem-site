# Matriz de reconciliação de branches — 2026-12-06

## Refs

| Ref | SHA | Blobs/arquivos Git | Entradas da árvore GitHub | Migrations | Estado |
|---|---|---:|---:|---:|---|
| origin/main | ceca4649ce091c3bf0272b78faa296a8babd3102 | 363 | 409 | 28 | control plane atual |
| origin/hml/render-supabase-plan-b | bec6b8a25f811338c62fe86562dfb1d3f5e551d6 | 535 | 587 | 77 | runtime HML divergente |
| Render HML live | 163b6aae13d749387c6834da100b1d149b7c01b6 | n/a | n/a | n/a | deploy anterior ao HEAD HML |
| Scheduler pin antigo | 5dcd58f33d47768259e95e5c289e2e1a8a72697d | n/a | n/a | n/a | incompatível com os três refs |

Merge-base: 414684237f38b7e6d0131b37a50558db2cdcb6b7. Commits exclusivos: 130 main-only e 371 HML-only.

## Diferenças comprovadas

- `git diff --shortstat` entre as refs registradas mostra 315 caminhos alterados: 203 adicionados na HML e 112 modificados em caminhos comuns; total de +37.014/-1.143 linhas. Não há caminho removido nesse diff. Áreas com mais alterações: `packages/database` (67), `database/migrations` (50), `apps/api` (29), `packages/shared` (20) e `apps/worker` (15).
- Os 28 basenames de migration comuns possuem blobs idênticos.
- HML acrescenta 49 migrations, do namespace operator email 0027 até 0075.
- Prefixos 0027 e 0028 repetem, mas o runner usa nomes completos lexicográficos e registra o basename inteiro. Não há colisão de basename.
- HML contém Daily-6, scheduler Supabase, pipeline de coleta/enriquecimento, opportunities WhatsApp/CNPJ e controles de terminalização ausentes em main.
- A árvore HML adiciona workspaces packages/email e packages/enrichment, resolve nanoid 5.1.16 vs 3.3.20 em main e adiciona tldts/tldts-core. Major upgrade exige compatibilidade/SCA.
- PR #369 (HEAD `c4ba642`) separa `EXPECTED_OPERATIONAL_SHA` (Render live `163b6aa`) de `EXPECTED_HML_BRANCH_SHA` (`bec6b8a`), verifica ancestry pelo compare API, valida o resultado terminal antes de imprimir PASS e não registra mapa de motivos de rejeição. 39 testes focados, typecheck/lint PASS local; CI exato 6/6 PASS e smoke descartável PASS. A PR continua Draft, bloqueada por thread P2 aberta, não mergeada e não implantada; `main` ainda tem o gate antigo.
- Documentação das duas branches é histórica e incompatível; não usar snapshots como prova atual.

## Recomendação

Não mergear 130/371 commits em bloco. Estabelecer manifesto de release com SHA, checksum de artefatos e lista de migrations; classificar diffs por domínio; portar correções isoladas; validar em CI; só implantar HML com aprovação e revalidar; repinar scheduler somente ao SHA efetivamente live e aprovado. Esta matriz não autoriza deploy.

## Limites

Os blobs de `git ls-tree` não incluem diretórios; a árvore recursiva da API GitHub inclui entries adicionais. O inventário não é uma revisão linha a linha de 501 commits. Supabase hosted, checksums executados, estado atual de schema/ACL/cron/funções permanecem NOT_PROVEN.
