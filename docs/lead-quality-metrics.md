# Métricas de qualidade

Limiar é hipótese inicial, não resultado. Calcular por período, segmento, região, score e origem, usando agregados/pseudônimos.

| Métrica | Fórmula | Fonte/frequência | Limiar | Distorção e ação abaixo |
|---|---|---|---|---|
| Total captado | únicos criados | captação/DB, diária | n/a | reprocessamento; deduplicar |
| Sem site | confirmadas/revisadas | revisão, semanal | ≥85% | viés; revisar evidência/score |
| Presença inadequada | inadequadas/revisadas | revisão, semanal | por segmento | subjetividade; rubricar |
| Contato válido | com contato validado/qualificados | contatos, diária | ≥70% | fonte; priorizar validação |
| Telefone válido | validados/avaliados | contatos, semanal | ≥70% | formato; normalizar/amostrar |
| WhatsApp provável | prováveis/telefones válidos | qualificação, semanal | informativo | não confirma; nunca enviar |
| WhatsApp confirmado | confirmações auditáveis/telefones válidos | CRM, semanal | informativo | consentimento; registrar origem |
| E-mail válido | validados/avaliados | contatos, semanal | ≥60% | falha de verificador; amostrar |
| Duplicidade | detectados/captados | dedupe, diária | ≤5% | chaves; normalizar |
| Empresa bloqueada | bloqueados/avaliados | bloqueio, diária | informativo | subregistro; auditar |
| Opt-out | opt-outs/abordados | CRM, semanal | ≤5% | baixo volume; pausar/revisar |
| Falso positivo | rejeitados/revisados | revisão, semanal | ≤15% | viés; recalibrar |
| Score por segmento | distribuição e precisão por faixa | score+revisão, semanal | monotônico | não generaliza; recalibrar |
| Cobertura geográfica | regiões com amostra/regiões do escopo | captação, semanal | 100% | densidade; limitar alegação |
| Precisão | confirmações/revisões conclusivas | revisão, semanal | ≥85% | revisores; dupla revisão |
| Oportunidade | oportunidades/qualificados revisados | CRM, quinzenal | por oferta | oferta/coorte; comparar |

## Separação entre pontuação e elegibilidade

O score mede sinais de qualidade e o limiar define a qualificação. `evaluateLeadQualification` exige `blockingReasons` explicitamente; `[]` só deve ser informado depois de executar os controles independentes. O runtime rejeita resultado ausente, malformado ou desconhecido como `AMBIGUOUS_RESULT`.

Cada evidência booleana é uma afirmação positiva e compõe o score. `false` reduz a pontuação; não é, por si só, prova de que uma empresa está inativa ou de que há um bloqueio de contato. `apparentActivity` continua sendo somente um sinal de score; a elegibilidade também exige o campo independente `businessActivityStatus`. Somente `ACTIVE_CONFIRMED` permite passar esse gate; `INACTIVE` e `UNKNOWN` geram `INACTIVE_OR_UNCERTAIN_ACTIVITY`, e campo ausente/malformado gera `AMBIGUOUS_RESULT`. Portanto, ausência do sinal aparente pode atingir o limiar exato (80), mas nunca substitui a confirmação explícita de atividade. Contato anterior e supressão/bounce continuam bloqueios derivados absolutos; opt-out, DNC, duplicidade e demais gates devem ser informados em `blockingReasons`. Assim, evidência de qualidade não substitui nem compensa os gates de segurança.

No limiar atual, ausência de domínio oficial ou de e-mail empresarial reduz o score para 75 e não qualifica; esses sinais também podem ser promovidos a gates duros por política específica da campanha, informando a razão correspondente. Sinal inválido/desconhecido nunca deve ser convertido em `true`.

`technicalEmail` é um gate técnico adicional, não autorização de canal, identidade, conformidade ou elegibilidade comercial. O LQI não possui caller de produção conhecido; a correção do helper não prova que o pipeline operacional o utilize.

## Amostragem humana

Revisar score alto, intermediário, rejeitados, falsos positivos, contatos duvidosos e amostras por região/segmento. Mínimo: 30 conclusivos por estrato; se menor, revisar toda a população e registrar limitação. Revisor comercial treinado; 10% recebe segunda revisão. Aprovação exige evidência sanitizada; rejeição usa motivo codificado. Atualizar score somente após análise de coorte aprovada; sortear dentro de estratos para reduzir viés.
