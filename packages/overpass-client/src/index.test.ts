import { describe, expect, it, vi } from 'vitest';
import {
  buildOverpassQuery,
  hasRegisteredWebsite,
  normalizeElement,
  OverpassClient,
  OverpassError,
} from './index.js';
describe('website detection', () =>
  it('checks all supported keys', () => {
    expect(hasRegisteredWebsite({ 'contact:website': 'https://x.test' })).toBe(true);
    expect(hasRegisteredWebsite({ name: 'X' })).toBe(false);
  }));
describe('normalization', () =>
  it('maps contact, address and center', () =>
    expect(
      normalizeElement(
        {
          type: 'way',
          id: 42,
          center: { lat: -22.9, lon: -47.1 },
          tags: {
            name: 'Oficina X',
            'contact:phone': '123',
            'addr:street': 'Rua A',
            'addr:housenumber': '10',
          },
        },
        'oficinas',
      ),
    ).toMatchObject({
      osmType: 'way',
      osmId: '42',
      name: 'Oficina X',
      phone: '123',
      address: 'Rua A, 10',
      latitude: -22.9,
    })));
describe('query', () => {
  it('filters registered sites before the server-side result limit', () => {
    const query = buildOverpassQuery({
        city: 'Campinas',
        state: 'SP',
        country: 'Brasil',
        category: 'restaurantes',
        limit: 50,
      });
    expect(query).toContain('["amenity"="restaurant"][!"website"][!"contact:website"][!"url"]');
    expect(query.indexOf('[!"website"]')).toBeLessThan(query.indexOf('out center tags 50'));
  });
});
describe('retry', () =>
  it('retries 429 then succeeds', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ elements: [] }), { status: 200 }));
    const client = new OverpassClient({
      endpoint: 'https://x.test',
      timeoutMs: 100,
      maxRetries: 1,
      fetchFn,
    });
    await expect(
      client.collect({
        city: 'Campinas',
        state: 'SP',
        country: 'Brasil',
        category: 'oficinas',
        limit: 1,
      }),
    ).resolves.toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  }, 2000));

describe('source failures', () => {
  it('classifies a bounded 504 failure as temporary unavailability', async () => {
    const client = new OverpassClient({
      endpoint: 'https://x.test', timeoutMs: 100, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 504 })),
    });
    await expect(client.collect({ city: 'Campinas', state: 'SP', country: 'Brasil', category: 'oficinas', limit: 1 }))
      .rejects.toMatchObject({
        code: 'SOURCE_TEMPORARILY_UNAVAILABLE',
        diagnostic: {
          provider: 'OVERPASS',
          failureStage: 'COLLECTION_REQUEST',
          failureReason: 'HTTP_STATUS_UNEXPECTED',
          httpStatus: 504,
          retryable: true,
        },
      } satisfies Partial<OverpassError>);
  });
  it('classifies malformed responses and transport failures without raw details', async () => {
    const collect = (fetchFn: typeof fetch) => new OverpassClient({
      endpoint: 'https://x.test', timeoutMs: 50, maxRetries: 0, fetchFn,
    }).collect({ city: 'Campinas', state: 'SP', country: 'Brasil', category: 'oficinas', limit: 1 });

    await expect(collect(vi.fn().mockResolvedValue(new Response('{private-body', { status: 200 }))))
      .rejects.toMatchObject({ diagnostic: { failureReason: 'INVALID_JSON', failureStage: 'COLLECTION_RESPONSE', retryable: false } });
    await expect(collect(vi.fn().mockResolvedValue(new Response(JSON.stringify({ private: 'ignored' }), { status: 200 }))))
      .rejects.toMatchObject({ diagnostic: { failureReason: 'REQUIRED_FIELD_MISSING', failureStage: 'COLLECTION_RESPONSE', retryable: false } });
    await expect(collect(vi.fn().mockResolvedValue(new Response(JSON.stringify({ elements: [{ type: 'bad', id: 'private' }] }), { status: 200 }))))
      .rejects.toMatchObject({ diagnostic: { failureReason: 'SCHEMA_MISMATCH', failureStage: 'COLLECTION_RESPONSE', retryable: false } });
    await expect(collect(vi.fn().mockRejectedValue(Object.assign(new Error('private timeout'), { name: 'AbortError' }))))
      .rejects.toMatchObject({ diagnostic: { failureReason: 'TIMEOUT', failureStage: 'COLLECTION_REQUEST', retryable: true } });
    await expect(collect(vi.fn().mockRejectedValue(new TypeError('private network details'))))
      .rejects.toMatchObject({ diagnostic: { failureReason: 'NETWORK_ERROR', failureStage: 'COLLECTION_REQUEST', retryable: true } });
  });
});
