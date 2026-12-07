import { describe, expect, it, vi } from 'vitest';
import {
  classifyWebsite,
  classifyTransportFailure,
  EnrichmentError,
  HttpBusinessEnrichmentProvider,
  isReadyForHumanReview,
  hasVerifiedBusinessEmail,
  isBusinessEmailAddress,
  isPublicSourceLocator,
  type BusinessEnrichmentResult,
} from './index.js';

const base: BusinessEnrichmentResult = {
  identity: { confirmed: true, sourceType: 'PUBLIC_BUSINESS_SOURCE', sourceLocator: 'https://source.test/business', observedAt: new Date(), confidence: 0.95 },
  activity: { status: 'ACTIVE' as const, sourceType: 'PUBLIC_BUSINESS_SOURCE', sourceLocator: 'https://source.test/activity', observedAt: new Date(), confidence: 0.9 },
  website: { officialSiteFound: false, sourceType: 'PUBLIC_BUSINESS_SOURCE', sourceLocator: 'https://source.test/search', observedAt: new Date(), confidence: 0.95 },
  emails: [{ value: 'office@example.test', sourceType: 'PUBLIC_BUSINESS_SOURCE', sourceLocator: 'https://source.test/contact', observedAt: new Date(), businessAssociation: 'PASS' as const, inferred: false, confidence: 0.95 }],
};

describe('enrichment contracts', () => {
  it('marks only recognized transport causes as retryable network failures', () => {
    const bodyConsumed = new TypeError('Body is unusable: Body has already been read');
    const socketFailure = Object.assign(new TypeError('private transport details'), {
      cause: Object.assign(new Error('private transport details'), { code: 'ECONNRESET' }),
    });
    const abortedConnection = Object.assign(new TypeError('private transport details'), {
      cause: Object.assign(new Error('private transport details'), { code: 'ECONNABORTED' }),
    });
    const timeoutFailure = Object.assign(new TypeError('private transport details'), {
      cause: Object.assign(new Error('private transport details'), { code: 'UND_ERR_HEADERS_TIMEOUT' }),
    });

    expect(classifyTransportFailure(bodyConsumed, 'ENRICHMENT_RESPONSE')).toEqual({
      failureStage: 'ENRICHMENT_RESPONSE', failureReason: 'UNKNOWN', retryable: false,
    });
    expect(classifyTransportFailure(socketFailure, 'ENRICHMENT_RESPONSE')).toEqual({
      failureStage: 'ENRICHMENT_RESPONSE', failureReason: 'NETWORK_ERROR', retryable: true,
    });
    expect(classifyTransportFailure(abortedConnection, 'ENRICHMENT_RESPONSE')).toEqual({
      failureStage: 'ENRICHMENT_RESPONSE', failureReason: 'NETWORK_ERROR', retryable: true,
    });
    expect(classifyTransportFailure(timeoutFailure, 'ENRICHMENT_RESPONSE')).toEqual({
      failureStage: 'ENRICHMENT_RESPONSE', failureReason: 'TIMEOUT', retryable: true,
    });
  });

  it('does not classify missing/uncertain website evidence as no-site confirmed', () => {
    expect(classifyWebsite({ website: { ...base.website, confidence: 0.5 } })).toBe('UNKNOWN');
  });

  it('requires public non-inferred business email and active no-site evidence', () => {
    expect(hasVerifiedBusinessEmail(base)).toBe(true);
    expect(isReadyForHumanReview(base)).toBe(true);
    expect(isReadyForHumanReview({ ...base, activity: { ...base.activity, status: 'UNCERTAIN' } })).toBe(false);
    expect(isReadyForHumanReview({ ...base, emails: [{ ...base.emails[0]!, inferred: true }] })).toBe(false);
  });

  it('maps an official domain to a rejection state', () => {
    expect(classifyWebsite({ website: { ...base.website, officialSiteFound: true } })).toBe('OFFICIAL_SITE_FOUND');
  });

  it('requires public association evidence and protects inferred or private contacts', () => {
    expect(isPublicSourceLocator('https://source.test/contact')).toBe(true);
    expect(isPublicSourceLocator('file:///tmp/private')).toBe(false);
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, sourceLocator: 'file:///tmp/private' }] })).toBe(false);
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, businessAssociation: 'UNKNOWN' }] })).toBe(false);
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, inferred: true }] })).toBe(false);
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, businessAssociation: 'UNKNOWN', sourceLocator: 'https://ambiguous.example/contact' }] })).toBe(false);
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, value: 'owner@gmail.com', businessAssociation: 'UNKNOWN' }] })).toBe(false);
    expect(isPublicSourceLocator('http://127.0.0.1/internal')).toBe(false);
    expect(isPublicSourceLocator('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isPublicSourceLocator('http://localhost:8080/internal')).toBe(false);
    expect(isBusinessEmailAddress('contato@business.example')).toBe(true);
    expect(isBusinessEmailAddress('owner@gmail.com')).toBe(true);
    expect(isBusinessEmailAddress('owner@hotmail.com')).toBe(true);
    expect(isBusinessEmailAddress('owner@yahoo.com')).toBe(true);
  });

  it('qualifies free-provider addresses only when public commercial association is explicit', () => {
    for (const value of ['owner@gmail.com', 'owner@hotmail.com', 'owner@yahoo.com']) {
      expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, value, businessAssociation: 'PASS' }] })).toBe(true);
    }
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, value: 'owner@gmail.com', businessAssociation: 'UNKNOWN' }] })).toBe(false);
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, value: 'owner@gmail.com', inferred: true }] })).toBe(false);
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, value: 'owner@gmail.com', businessAssociation: 'PASS', sourceLocator: 'file:///tmp/private' }] })).toBe(false);
    expect(hasVerifiedBusinessEmail({ emails: [{ ...base.emails[0]!, value: 'owner@company.example', businessAssociation: 'UNKNOWN' }] })).toBe(false);
  });

  it('requires high-confidence evidence before human review', () => {
    expect(isReadyForHumanReview({ ...base, identity: { ...base.identity, confidence: 0.5 } })).toBe(false);
    expect(isReadyForHumanReview({ ...base, activity: { ...base.activity, confidence: 0.5 } })).toBe(false);
    expect(isReadyForHumanReview({ ...base, emails: [{ ...base.emails[0]!, confidence: 0.5 }] })).toBe(false);
  });

  it('classifies 504 as temporary source unavailability without treating it as empty', async () => {
    const provider = new HttpBusinessEnrichmentProvider({
      endpoint: 'https://enrichment.test', timeoutMs: 100, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 504 })),
    });
    await expect(provider.enrich({ lead: { osmType: 'node', osmId: '1', name: 'X', category: 'saloes-de-beleza', phone: null, whatsapp: null, email: null, website: null, instagram: null, facebook: null, address: null, city: 'Campinas', state: 'SP', latitude: null, longitude: null, isClosed: false } })).rejects.toMatchObject({ code: 'SOURCE_TEMPORARILY_UNAVAILABLE', reason: 'HTTP_STATUS_UNEXPECTED', failureStage: 'ENRICHMENT_REQUEST', httpStatus: 504, retryable: true } satisfies Partial<EnrichmentError>);
  });

  it('classifies malformed successful responses as invalid source data', async () => {
    const provider = new HttpBusinessEnrichmentProvider({
      endpoint: 'https://enrichment.test', timeoutMs: 100, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(new Response('{', { status: 200, headers: { 'content-type': 'application/json' } })),
    });
    await expect(provider.enrich({ lead: { osmType: 'node', osmId: '2', name: 'X', category: 'saloes-de-beleza', phone: null, whatsapp: null, email: null, website: null, instagram: null, facebook: null, address: null, city: 'Campinas', state: 'SP', latitude: null, longitude: null, isClosed: false } })).rejects.toMatchObject({ code: 'INVALID_SOURCE_RESPONSE', reason: 'INVALID_JSON', httpStatus: 200 });
  });

  it('classifies a response-body timeout at the response stage without exposing the transport error', async () => {
    const response = new Response('', { status: 200 });
    vi.spyOn(response, 'json').mockRejectedValue(
      Object.assign(new Error('private response stream details'), { name: 'AbortError' }),
    );
    const provider = new HttpBusinessEnrichmentProvider({
      endpoint: 'https://enrichment.test', timeoutMs: 100, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(response),
    });
    const failure = await provider.enrich({
      lead: {
        osmType: 'node', osmId: 'body-timeout', name: 'X', category: 'saloes-de-beleza',
        phone: null, whatsapp: null, email: null, website: null, instagram: null, facebook: null,
        address: null, city: 'Campinas', state: 'SP', latitude: null, longitude: null, isClosed: false,
      },
    }).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'ENRICHMENT_HTTP', reason: 'TIMEOUT',
      failureStage: 'ENRICHMENT_RESPONSE', httpStatus: 200, retryable: true,
    });
    expect(failure).toBeInstanceOf(EnrichmentError);
    expect((failure as Error).message).not.toContain('private response stream details');
  });

  it('does not retry an unclassified TypeError while reading a response body', async () => {
    const response = new Response('', { status: 200 });
    vi.spyOn(response, 'json').mockRejectedValue(new TypeError('Body is unusable: Body has already been read'));
    const fetchFn = vi.fn().mockResolvedValue(response);
    const provider = new HttpBusinessEnrichmentProvider({
      endpoint: 'https://enrichment.test', timeoutMs: 100, maxRetries: 2,
      fetchFn,
    });
    const failure = await provider.enrich({
      lead: {
        osmType: 'node', osmId: 'body-network-error', name: 'X', category: 'saloes-de-beleza',
        phone: null, whatsapp: null, email: null, website: null, instagram: null, facebook: null,
        address: null, city: 'Campinas', state: 'SP', latitude: null, longitude: null, isClosed: false,
      },
    }).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'ENRICHMENT_HTTP', reason: 'UNKNOWN',
      failureStage: 'ENRICHMENT_RESPONSE', httpStatus: 200, retryable: false,
    });
    expect(failure).toBeInstanceOf(EnrichmentError);
    expect((failure as Error).message).not.toContain('Body is unusable');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('retries a transient enrichment response-body read failure within the configured bound', async () => {
    const firstResponse = new Response('', { status: 200 });
    vi.spyOn(firstResponse, 'json').mockRejectedValueOnce(
      Object.assign(new Error('private timeout details'), { name: 'AbortError' }),
    );
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(firstResponse)
      .mockResolvedValueOnce(new Response(JSON.stringify(base), { status: 200 }));
    const provider = new HttpBusinessEnrichmentProvider({
      endpoint: 'https://enrichment.test', timeoutMs: 100, maxRetries: 1,
      fetchFn, sleepFn: () => Promise.resolve(),
    });

    await expect(provider.enrich({
      lead: {
        osmType: 'node', osmId: 'body-timeout-retry', name: 'X', category: 'saloes-de-beleza',
        phone: null, whatsapp: null, email: null, website: null, instagram: null, facebook: null,
        address: null, city: 'Campinas', state: 'SP', latitude: null, longitude: null, isClosed: false,
      },
    })).resolves.toMatchObject({ identity: { confirmed: true } });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('does not retry an unclassified enrichment response-body failure', async () => {
    const response = new Response('', { status: 200 });
    vi.spyOn(response, 'json').mockRejectedValue(new Error('private opaque body-reader details'));
    const fetchFn = vi.fn().mockResolvedValue(response);
    const provider = new HttpBusinessEnrichmentProvider({
      endpoint: 'https://enrichment.test', timeoutMs: 100, maxRetries: 2,
      fetchFn, sleepFn: () => Promise.resolve(),
    });

    await expect(provider.enrich({
      lead: {
        osmType: 'node', osmId: 'body-unknown-failure', name: 'X', category: 'saloes-de-beleza',
        phone: null, whatsapp: null, email: null, website: null, instagram: null, facebook: null,
        address: null, city: 'Campinas', state: 'SP', latitude: null, longitude: null, isClosed: false,
      },
    })).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', reason: 'UNKNOWN', retryable: false,
      failureStage: 'ENRICHMENT_RESPONSE', httpStatus: 200,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('rejects a successful HTTP response that violates the enrichment result schema', async () => {
    const provider = new HttpBusinessEnrichmentProvider({
      endpoint: 'https://enrichment.test', timeoutMs: 100, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify({ identity: { email: 'private@example.invalid' } }), { status: 200 })),
    });
    await expect(provider.enrich({ lead: { osmType: 'node', osmId: '3', name: 'X', category: 'saloes-de-beleza', phone: null, whatsapp: null, email: null, website: null, instagram: null, facebook: null, address: null, city: 'Campinas', state: 'SP', latitude: null, longitude: null, isClosed: false } })).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE',
      diagnostic: {
        provider: 'ENRICHMENT_HTTP',
        failureStage: 'ENRICHMENT_RESPONSE',
        failureReason: 'SCHEMA_MISMATCH',
        httpStatus: 200,
        retryable: false,
      },
    });
  });

  it('drops invalid diagnostic fields and reports only the closed fallback', () => {
    const error = new EnrichmentError(
      'private details', 'INVALID_SOURCE_RESPONSE', undefined, 'TAVILY',
      { failureStage: 'SEARCH_RESPONSE', failureReason: 'SCHEMA_MISMATCH', retryable: false, rawBody: 'private payload' } as never,
    );
    expect(error).toMatchObject({
      reason: 'UNKNOWN',
      diagnostic: { provider: 'TAVILY', failureStage: 'UNKNOWN', failureReason: 'UNKNOWN', retryable: false },
    });
    expect(error.httpStatus).toBeUndefined();
    expect(JSON.stringify(error.diagnostic)).not.toContain('private payload');
  });
});
