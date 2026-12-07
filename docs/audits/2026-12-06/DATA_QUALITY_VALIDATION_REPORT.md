# Validação de qualidade de dados — 2026-12-06

## Achados

1. LQI main deixa `blockingReasons` opcional. `noSuppressionOrBounce` vale 15 pontos; o score pode atingir o limiar apesar de sinal negativo se o chamador não enviar blocker. O helper também pontua `apparentActivity=false` em 80. Revisão independente não localizou caller de produção em main/HML; risco estrutural confirmado, bypass do Daily-6 NOT_PROVEN.
2. HML selector conserva aprovados antes de FAIL_CLOSED; o laço posterior pode enviar sem consultar stopReason. O evaluator atual só fornece APPROVED/REJECTED, então ocorrência real não provada.
3. Delivery IN_PROGRESS pode não parar o slot; não avançar para outro destinatário nem retryar.
4. Consulta Overpass efetiva filtra por nome da cidade; UF/país aparecem apenas em comentário e a consulta não desambigua homônimos. Nenhuma ocorrência de lead em região errada foi demonstrada.
5. Mapeamento de nichos inclui `shop=hairdresser` em barbearias, `shop=car_repair` em autoelétrica e `craft` genérico em prestadores. Falsos positivos não foram medidos.
6. Sem site cadastrado no OSM não equivale a SEM_SITE_CONFIRMADO; timeout/resultado vazio deve ser INCONCLUSIVO/UNKNOWN.
7. HML filtra website antes do limite; main não reproduz esse filtro no adapter inicial.

## Recomendações

- Gates de opt-out, supressão, bounce, duplicidade e atividade negativa bloqueiam independentemente do score.
- FAIL_CLOSED/IN_PROGRESS preserva auditoria mas interrompe qualquer início de envio.
- Usar relação administrativa/IBGE ou city+UF+country e rejeitar mismatch.
- Separar tags estritas e fallback de baixa confiança, medir precisão com amostra rotulada sem contato.
- Tornar bloqueios determinísticos independentes da pontuação antes de integrar o LQI; não presumir uso pelo Daily-6 sem localizar callsite.
- BUSINESS_IDENTITY_PRECISION, ACTIVE_BUSINESS_PRECISION, NO_SITE_PRECISION, EMAIL_PRECISION, CATEGORY_PRECISION e CITY_PRECISION=NOT_RUN.
