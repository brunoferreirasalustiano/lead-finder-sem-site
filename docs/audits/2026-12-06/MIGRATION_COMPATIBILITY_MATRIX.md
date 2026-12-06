# Compatibilidade de migrations — 2026-12-06

Inventário estático de main ceca4649 e HML bec6b8a. O runner registra basename completo em public.schema_migrations e consulta opcionalmente supabase_migrations.schema_migrations(version,name). Não foi encontrado checksum persistido pelo runner. Aplicação real e bytes executados no Supabase: NOT_PROVEN.

MAIN=28; HML=77; 28 basenames comuns com blobs idênticos; 49 exclusivos HML.

| MIGRATION | MAIN | HML | SUPABASE | CHECKSUM | DEPENDÊNCIAS | STATUS | RISCO |
|---|---|---|---|---|---|---|---|
| 0001_initial | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0002_lead_qualification | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0003_crm_pipeline | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0004_campaign_persistence | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0005_campaign_template_version_fk | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0006_campaign_outbox_leasing | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0007_campaign_execution_limits | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0008_campaign_dead_letter_recovery | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0009_campaign_dead_letter_error_codes | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0010_campaign_outbox_max_attempts_snapshot | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0011_internal_pilot | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0012_pilot_referential_integrity | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0013_dual_deployment_processing | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0014_batch_invocation_recovery | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0015_supabase_public_schema_hardening | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0016_restore_suppression_reconciliation | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0017_restore_suppression_security_hardening | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0018_service_role_least_privilege_reconciliation | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0019_manual_assisted_messaging | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0020_manual_messaging_append_only_acl | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0021_operator_channel_test | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0022_persisted_pii_audit_json | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0023_reference_only_campaign_payloads | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0024_crm_idempotency_safe_results | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0025_narrow_contact_resolution | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0026_narrow_contact_resolution_hardening | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0027_operator_email_test | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0027_prospecting_city_metrics | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0028_fix_operator_email_test_attempt_template | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0028_prospecting_runtime_deny_all_reconciliation | SIM | SIM | NOT_PROVEN | não mantido pelo runner | baseline comum; revisar dependências SQL | blob idêntico nas branches | aplicação e schema hosted desconhecidos |
| 0029_operator_email_gmail_api_audit | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0030_manual_email_delivery | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0031_manual_email_function_hardening | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0032_runtime_email_table_grants_reconciliation | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0033_manual_message_lifecycle | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0034_runtime_security_definer_execute_grants | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0035_whatsapp_cloud_delivery | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0036_whatsapp_cloud_delivery_returning_fix | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0037_whatsapp_cloud_error_metadata | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0038_whatsapp_cloud_hml_test_002_scope | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0039_whatsapp_cloud_scope_conflict_metadata | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0040_whatsapp_cloud_scope_status_read | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0041_email_delivery_suppression | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0042_restricted_manual_email_consumer | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0043_restricted_manual_email_hardening | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0044_manual_email_historical_snapshot_compatibility | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0045_restricted_manual_email_review_followups | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0046_restricted_manual_email_open_order | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0047_restricted_manual_email_final_review | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0048_precontact_email_delivery_suppression | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0049_precontact_email_existing_duplicate_hardening | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0050_hml_suppression_probe | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0051_discovery_enrichment_evidence | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0052_collection_job_leases | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0053_collection_request_idempotency | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0054_daily6_batch_ledger | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0055_daily6_atomic_reservations | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0056_daily6_automated_compliance | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0057_collection_enqueue_security_definer | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0058_collection_enqueue_fail_closed_hardening | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0059_collection_enqueue_city_normalization_parity | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0060_daily6_collection_terminal_reconciliation | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0061_daily6_progressive_discovery_pool | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0062_daily6_current_email_business_evidence | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0063_daily6_discovery_execution_terminalization | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0064_daily6_control_plane_identity_guard | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0065_daily6_whatsapp_opportunity_shadow | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0066_dailywhatsapp_registry_evidence | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0067_daily6_terminalization_status_qualification | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0068_daily6_stale_pending_terminalization | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0069_daily6_pre_send_failure_terminalization | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0070_daily6_supabase_scheduler | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0071_daily6_discovery_runtime_acl_recovery | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0072_daily6_latest_business_evidence | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0073_daily6_dispatch_preclaim_failure_terminalization | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0074_diagnostic_collection_mode | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |
| 0075_collection_source_failure_diagnostics | NÃO | SIM | NOT_PROVEN | não mantido pelo runner | ordem HML e predecessores do domínio | exclusiva HML | aplicação e schema hosted desconhecidos |

## Leitura e limites

- SIM/NÃO descreve árvore Git, não banco.
- “não mantido pelo runner” não prova ausência de checksum externo; indica que o runner pesquisado guarda versão/nome, sem hash por migration.
- Dependências indicadas por domínio/ordem são incompletas quando não houve revisão SQL específica; validar SQL antes de promover.
- Prefixos repetidos não colidem com o runner analisado, mas podem colidir em tooling que trunque a versão a quatro dígitos.
- Migration 0075 foi revisada: campos diagnósticos opcionais, enums fechados, sem body bruto, grant UPDATE por coluna. Seu rerun remove/recria constraints e pode bloquear/varrer tabela.
- CI com PostgreSQL descartável e migration aplicada duas vezes não prova HML.
- Não editar migration possivelmente aplicada; correção futura deve ser migration append-only após leitura hosted.

Nenhuma consulta Supabase foi executada nesta fase, mesmo com a leitura de HML autorizada, porque não havia conector Supabase disponível no ambiente.
