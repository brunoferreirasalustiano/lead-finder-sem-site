# Validação de qualidade de dados — 2026-12-06

## Achados

1. LQI main deixa blockingReasons opcional. noSuppressionOrBounce vale 15 pontos; score >=80 pode ainda passar com uma evidência negativa se o chamador não fornecer blocker. O teste também permite apparentActivity=false com score 80. Não foi localizado caller de produção para evaluateLeadQualification: risco de contrato confirmado, bypass no Daily-6 NOT_PROVEN.
2. HML selector conserva aprovados antes de FAIL_CLOSED; o laço posterior pode enviar sem consultar stopReason. O evaluator atual só fornece APPROVED/REJECTED, então ocorrência real não provada.
3. Delivery IN_PROGRESS pode não parar o slot; não avançar para outro destinatário nem retryar.
4. Consulta Overpass não restringe UF/país e não desambigua homônimos; ocorrência de lead em outra região não comprovada.
5. Tags de autoelétrica incluem car_repair; prestadores incluem office=company e craft genérico. Falsos positivos não foram medidos.
6. Sem site cadastrado no OSM não equivale a SEM_SITE_CONFIRMADO; timeout/resultado vazio deve ser INCONCLUSIVO/UNKNOWN.
7. HML filtra website antes do limite; main não reproduz esse filtro no adapter inicial.

## Recomendações

- Gates de opt-out, supressão, bounce, duplicidade e atividade negativa bloqueiam independentemente do score.
- FAIL_CLOSED/IN_PROGRESS preserva auditoria mas interrompe qualquer início de envio.
- Usar relação administrativa/IBGE ou city+UF+country e rejeitar mismatch.
- Separar tags estritas e fallback de baixa confiança, medir precisão com amostra rotulada sem contato.
- BUSINESS_IDENTITY_PRECISION, ACTIVE_BUSINESS_PRECISION, NO_SITE_PRECISION, EMAIL_PRECISION, CATEGORY_PRECISION e CITY_PRECISION=NOT_RUN.
