import { describe, expect, it } from 'vitest';
import {
  sanitizeSourceFailureDiagnostic,
  sourceFailureDiagnosticSchema,
  sourceFailureReasons,
  unknownSourceFailureDiagnostic,
} from './source-failure.js';

describe('sanitized source failure diagnostics', () => {
  it('uses the closed failure reason vocabulary requested by operations', () => {
    expect(sourceFailureReasons).toEqual(expect.arrayContaining([
      'HTTP_STATUS_UNEXPECTED',
      'INVALID_JSON',
      'SCHEMA_MISMATCH',
      'REQUIRED_FIELD_MISSING',
      'CNPJ_MISMATCH',
      'EMPTY_RESULT',
      'TIMEOUT',
      'NETWORK_ERROR',
    ]));
  });

  it('accepts only enumerated, bounded metadata and rejects payload/PII fields', () => {
    const valid = {
      provider: 'CNPJ_WS',
      failureStage: 'REGISTRY_RESPONSE',
      failureReason: 'SCHEMA_MISMATCH',
      httpStatus: 200,
      retryable: false,
    };
    expect(sourceFailureDiagnosticSchema.safeParse(valid).success).toBe(true);
    expect(sourceFailureDiagnosticSchema.safeParse({ ...valid, rawBody: 'email@example.invalid' }).success).toBe(false);
    expect(sourceFailureDiagnosticSchema.safeParse({ ...valid, provider: 'email@example.invalid' }).success).toBe(false);
    expect(sourceFailureDiagnosticSchema.safeParse({ ...valid, httpStatus: 600 }).success).toBe(false);
  });

  it('fails closed to an unknown diagnostic when untrusted metadata is malformed', () => {
    const sanitized = sanitizeSourceFailureDiagnostic({
      provider: 'TAVILY',
      failureStage: 'SEARCH_RESPONSE',
      failureReason: 'SCHEMA_MISMATCH',
      retryable: false,
      address: 'private address',
    });
    expect(sanitized).toEqual(unknownSourceFailureDiagnostic);
    expect(JSON.stringify(sanitized)).not.toContain('private address');
  });
});
