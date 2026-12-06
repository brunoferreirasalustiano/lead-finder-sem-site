# Matriz de reconciliação de branches — 2026-12-06

## Refs

| Ref | SHA | Arquivos na árvore | Migrations | Estado |
|---|---|---:|---:|---|
| origin/main | ceca4649ce091c3bf0272b78faa296a8babd3102 | 363 | 28 | control plane atual |
| origin/hml/render-supabase-plan-b | bec6b8a25f811338c62fe86562dfb1d3f5e551d6 | 535 | 77 | runtime HML divergente |
| Render HML live | 163b6aae13d749387c6834da100b1d149b7c01b6 | n/a | n/a | deploy anterior ao HEAD HML |
| Scheduler pin | 5dcd58f33d47768259e95e5c289e2e1a8a72697d | n/a | n/a | incompatível com HML |

Merge-base: 414684237f38b7e6d0131b37a50558db2cdcb6b7. Commits exclusivos: 130 main-only e 371 HML-only.

## Diferenças comprovadas

- Os 28 basenames de migration comuns possuem blobs idênticos.
- HML acrescenta 49 migrations, do namespace operator email 0027 até 0075.
- Prefixos 0027 e 0028 repetem, mas o runner usa nomes completos lexicográficos e registra o basename inteiro. Não há colisão de basename.
- HML contém Daily-6, scheduler Supabase, pipeline de coleta/enriquecimento, opportunities WhatsApp/CNPJ e controles de terminalização ausentes em main.
- A árvore HML adiciona workspaces packages/email e packages/enrichment, resolve nanoid 5.1.16 vs 3.3.20 em main e adiciona tldts/tldts-core. Major upgrade exige compatibilidade/SCA.
- Documentação das duas branches é histórica e incompatível; não usar snapshots como prova atual.

## Recomendação

Não mergear 130/371 commits em bloco. Estabelecer manifesto de release com SHA, checksum de artefatos e lista de migrations; classificar diffs por domínio; portar correções isoladas; validar em CI; só implantar HML com aprovação e revalidar; repinar scheduler somente ao SHA efetivamente live e aprovado. Esta matriz não autoriza deploy.

## Limites

O inventário não é uma revisão linha a linha de 501 commits. Supabase hosted, checksums executados, estado atual de schema/ACL/cron/funções permanecem NOT_PROVEN.
