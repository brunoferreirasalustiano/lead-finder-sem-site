import { z } from 'zod';

export const sourceFailureProviders = [
  'OVERPASS',
  'TAVILY',
  'CNPJ_WS',
  'ENRICHMENT_HTTP',
  'UNKNOWN',
] as const;
export type SourceFailureProvider = (typeof sourceFailureProviders)[number];

export const sourceFailureStages = [
  'COLLECTION_REQUEST',
  'COLLECTION_RESPONSE',
  'SEARCH_REQUEST',
  'SEARCH_RESPONSE',
  'REGISTRY_REQUEST',
  'REGISTRY_RESPONSE',
  'ENRICHMENT_REQUEST',
  'ENRICHMENT_RESPONSE',
  'UNKNOWN',
] as const;
export type SourceFailureStage = (typeof sourceFailureStages)[number];

export const sourceFailureReasons = [
  'HTTP_STATUS_UNEXPECTED',
  'INVALID_JSON',
  'SCHEMA_MISMATCH',
  'REQUIRED_FIELD_MISSING',
  'CNPJ_MISMATCH',
  'EMPTY_RESULT',
  'TIMEOUT',
  'NETWORK_ERROR',
  'RATE_LIMITED',
  'UNKNOWN',
] as const;
export type SourceFailureReason = (typeof sourceFailureReasons)[number];

export const sourceFailureDiagnosticSchema = z.object({
  provider: z.enum(sourceFailureProviders),
  failureStage: z.enum(sourceFailureStages),
  failureReason: z.enum(sourceFailureReasons),
  httpStatus: z.number().int().min(100).max(599).optional(),
  retryable: z.boolean(),
}).strict();
export type SourceFailureDiagnostic = z.infer<typeof sourceFailureDiagnosticSchema>;
export type SourceFailureDiagnosticInput = Omit<SourceFailureDiagnostic, 'provider'>;
export const sourceFailureDiagnosticInputSchema = sourceFailureDiagnosticSchema.omit({ provider: true });

export const unknownSourceFailureDiagnostic: SourceFailureDiagnostic = {
  provider: 'UNKNOWN',
  failureStage: 'UNKNOWN',
  failureReason: 'UNKNOWN',
  retryable: false,
};

/** Only the bounded diagnostic contract is allowed to cross persistence/log boundaries. */
export const sanitizeSourceFailureDiagnostic = (value: unknown): SourceFailureDiagnostic => {
  const parsed = sourceFailureDiagnosticSchema.safeParse(value);
  return parsed.success ? parsed.data : { ...unknownSourceFailureDiagnostic };
};

export const collectionFailureCodes = [
  'COLLECTION_FAILED',
  'COLLECTION_LEASE_LOST',
  'ENRICHMENT_EGRESS_DISABLED',
  'ENRICHMENT_PROVIDER_DISABLED',
  'SOURCE_TEMPORARILY_UNAVAILABLE',
  'TAVILY_RATE_LIMITED',
  'CNPJ_WS_RATE_LIMITED',
  'SOURCE_RATE_LIMITED',
  'REGISTRY_NOT_FOUND',
  'REGISTRY_CANDIDATE_REJECTED',
  'INVALID_SOURCE_RESPONSE',
] as const;
export const collectionFailureCodeSchema = z.enum(collectionFailureCodes);
export type CollectionFailureCode = z.infer<typeof collectionFailureCodeSchema>;
