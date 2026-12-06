# Evidências de testes — 2026-12-06

| Alvo | Evidência | Resultado | Limite |
|---|---|---|---|
| Patch terminal dispatcher | SHA 05ac9708745159b677737b5af998ba950bdc7eec, publicada em `origin/codex/daily6-terminal-status-gate-20261206` | 28/28 focados; 4.779 pass, 7 skipped; build/typecheck/lint/npm audit PASS | sem PR associada e sem check-runs remotos |
| Patch HML failed terminal | commit local `4356582` na branch `codex/hml-fail-closed-send-stop-20261206`, base bec6b8a | build/typecheck/lint PASS; suíte completa 5.137 pass, 8 skipped; npm audit 0 vulnerabilidades | migration 0076 e teste PostgreSQL adicionados; integração NOT_RUN (sem psql/Docker/DATABASE_URL); sem push/PR/CI/deploy |
| PR #377 | HEAD d7d3b786c3f701350ba77449205f3209ef8fcb80, run 47656985784 | sete jobs PASS | não prova causa histórica |
| PR #378 | HEAD 763e07843642227d690368e7b8d4bef80ff7c9be; CI 47665397474 | sete checks bem-sucedidos, um skipped | review COMMENTED, não é aprovação nem prova hosted target |
| PR #369 | HEAD bd0c93c0affc8c0bd14c7ba08eb1c64747dad5ab; run 37978177109 | CI PASS | workflow pode gravar discovery; não executar |
| Migration 0075 | CI HML/PG descartável | aplicação repetida e ACL test exercitados | não prova Supabase HML nem lock hosted |
| Daily6 slot 13:07 BRT | run 47671067070 iniciado 16:07:15Z, `workflow_dispatch` por `lfb-daily6-hml-scheduler[bot]` | falha no gate de pin | não foi event=schedule; discovery/provider/Gmail skipped |
| Restore/concurrency/hosted ACL/no-send endpoint | — | NOT_RUN | continuam gates |

Nenhuma chamada real a provider, Gmail, WhatsApp, discovery ou migration hosted foi feita. A cobertura 91,90% statements / 86,95% branches / 94,11% functions / 96,08% lines pertence apenas ao patch terminal local, não ao main.
