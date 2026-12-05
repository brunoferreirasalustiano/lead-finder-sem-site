import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EnrichmentError, type BusinessContactEnrichmentProvider } from '@lead-finder/enrichment';

const database = vi.hoisted(() => ({
  claimCollection: vi.fn(),
  claimLegacyWebsiteRecheck: vi.fn(),
  finishCollection: vi.fn(),
  fillMissingLeadCollectionLocation: vi.fn(),
  getLeadByOsmIdentity: vi.fn(),
  listLeadEnrichmentStates: vi.fn(),
  recordLeadEnrichment: vi.fn(),
  insertLeads: vi.fn(),
  renewCollectionLease: vi.fn(),
}));

vi.mock('@lead-finder/database', () => database);

import { processNextJob } from './process-job.js';

const lead = {
  osmType: 'node' as const,
  osmId: '123',
  name: 'Empresa Teste',
  category: 'clinicas',
  phone: null,
  whatsapp: null,
  email: null,
  website: null,
  websiteStatus: 'UNKNOWN' as const,
  instagram: null,
  facebook: null,
  address: null,
  city: 'Campinas',
  state: 'SP',
  latitude: null,
  longitude: null,
  isClosed: false,
};

describe('collection source failure propagation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    database.claimCollection.mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000001',
      leaseToken: '00000000-0000-4000-8000-000000000002',
      payload: { city: 'Campinas', state: 'SP', country: 'Brasil', category: 'clinicas', limit: 40 },
    });
    database.listLeadEnrichmentStates.mockResolvedValue([{
      osmType: 'node',
      osmId: '123',
      websiteStatus: 'UNKNOWN',
      isBlocked: false,
      doNotContact: false,
      isClosed: false,
      crmStage: 'NOVO',
      lastEnrichedAt: null,
      latestWebsiteEvidenceSource: null,
    }]);
    database.getLeadByOsmIdentity.mockResolvedValue({ id: '00000000-0000-4000-8000-000000000003' });
    database.renewCollectionLease.mockResolvedValue(true);
  });

  it('persists the terminal failure and reports the underlying provider without PII', async () => {
    const overpass = { collect: vi.fn().mockResolvedValue([lead]) };
    const enrichmentProvider: BusinessContactEnrichmentProvider = {
      name: 'composite-public-enrichment',
      enrich: vi.fn().mockRejectedValue(new EnrichmentError(
        'provider response included private details',
        'INVALID_SOURCE_RESPONSE',
        undefined,
        'TAVILY',
        { failureStage: 'SEARCH_RESPONSE', failureReason: 'SCHEMA_MISMATCH', httpStatus: 200, retryable: false },
      )),
    };
    const onFailure = vi.fn();

    await expect(processNextJob(
      {} as never,
      overpass as never,
      enrichmentProvider,
      10,
      50,
      onFailure,
      '2026-09-22|09|campinas-sp|daily6-v1',
    )).resolves.toBe(true);

    expect(database.finishCollection).toHaveBeenCalledWith(
      {},
      '00000000-0000-4000-8000-000000000001',
      'INVALID_SOURCE_RESPONSE',
      '00000000-0000-4000-8000-000000000002',
      {
        provider: 'TAVILY',
        failureStage: 'SEARCH_RESPONSE',
        failureReason: 'SCHEMA_MISMATCH',
        httpStatus: 200,
        retryable: false,
      },
    );
    expect(onFailure).toHaveBeenCalledWith({
      code: 'INVALID_SOURCE_RESPONSE',
      diagnostic: {
        provider: 'TAVILY',
        failureStage: 'SEARCH_RESPONSE',
        failureReason: 'SCHEMA_MISMATCH',
        httpStatus: 200,
        retryable: false,
      },
    });
    expect(JSON.stringify(onFailure.mock.calls)).not.toContain('private details');
  });

  it('drops untrusted error codes and unexpected diagnostic properties', async () => {
    const maliciousFailure = Object.assign(new Error('private address and email details'), {
      code: 'owner@example.invalid',
      diagnostic: {
        provider: 'TAVILY',
        failureStage: 'SEARCH_RESPONSE',
        failureReason: 'SCHEMA_MISMATCH',
        retryable: false,
        rawBody: 'private address and email details',
      },
    });
    const overpass = { collect: vi.fn().mockResolvedValue([lead]) };
    const enrichmentProvider: BusinessContactEnrichmentProvider = {
      name: 'composite-public-enrichment',
      enrich: vi.fn().mockRejectedValue(maliciousFailure),
    };
    const onFailure = vi.fn();

    await expect(processNextJob(
      {} as never,
      overpass as never,
      enrichmentProvider,
      10,
      50,
      onFailure,
      '2026-09-22|09|campinas-sp|daily6-v1',
    )).resolves.toBe(true);

    expect(database.finishCollection).toHaveBeenCalledWith(
      {},
      '00000000-0000-4000-8000-000000000001',
      'COLLECTION_FAILED',
      '00000000-0000-4000-8000-000000000002',
      {
        provider: 'UNKNOWN',
        failureStage: 'UNKNOWN',
        failureReason: 'UNKNOWN',
        retryable: false,
      },
    );
    expect(onFailure).toHaveBeenCalledWith({
      code: 'COLLECTION_FAILED',
      diagnostic: {
        provider: 'UNKNOWN',
        failureStage: 'UNKNOWN',
        failureReason: 'UNKNOWN',
        retryable: false,
      },
    });
    expect(JSON.stringify(onFailure.mock.calls)).not.toContain('owner@example.invalid');
    expect(JSON.stringify(onFailure.mock.calls)).not.toContain('private address');
  });
});
