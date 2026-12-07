import { describe, expect, it, vi } from 'vitest';
import {
  CnpjWsBusinessRegistryProvider,
  CompositeBusinessEnrichmentProvider,
  EnrichmentError,
  ProviderCallAccounting,
  hasVerifiedBusinessEmail,
  isValidCnpj,
  matchRegistryToLead,
  TavilyBusinessSearchProvider,
  type BusinessEnrichmentRequest,
  type BusinessRegistryRecord,
  type SearchEvidence,
} from './index.js';

const lead: BusinessEnrichmentRequest['lead'] = {
  osmType: 'node', osmId: '1', name: 'All Beauty', category: 'saloes-de-beleza',
  phone: '+55 19 3333-4444', whatsapp: null, email: null, website: null,
  instagram: null, facebook: null, address: 'Rua das Flores, 10', city: 'Campinas', state: 'SP',
  latitude: null, longitude: null, isClosed: false,
};

const record: BusinessRegistryRecord = {
  cnpj: '12345678000195', businessName: 'ALL BEAUTY LTDA', tradeName: 'All Beauty', registrationStatus: 'ACTIVE',
  registrationStatusDate: new Date('2024-01-01T00:00:00Z'), address: 'Rua das Flores, 10', city: 'Campinas', state: 'SP',
  postalCode: '13000000', phone: '+55 19 3333-4444', email: 'contato@allbeauty.example', website: null,
  activity: 'Cabeleireiros', sourceLocator: 'https://publica.cnpj.ws/cnpj/12345678000195', observedAt: new Date('2026-08-01T00:00:00Z'),
};

// Sanitized expected CNPJ.ws response contract; the historical failing body was not retained.
const nestedCnpjWsFixture = {
  cnpj_raiz: '12345678',
  razao_social: 'Empresa Exemplo LTDA',
  estabelecimento: {
    cnpj: '12345678000195',
    nome_fantasia: 'Empresa Exemplo',
    situacao_cadastral: 'ATIVA',
    data_situacao_cadastral: '2024-01-01',
    cidade: { nome: 'Campinas' },
    estado: { sigla: 'SP' },
  },
};

const searchEvidence: SearchEvidence = {
  plannedQueryCount: 6, queryCount: 6, resultCount: 6, sourceLocator: 'https://instagram.com/allbeauty',
  publicResultLocators: ['https://instagram.com/allbeauty'], officialSiteFound: false, officialSiteLocators: [],
  ambiguousDomainMatches: 0, cnpjCandidates: ['12345678000195'], emailCandidates: [],
  recentActivitySources: [{ sourceLocator: 'https://instagram.com/allbeauty', observedAt: new Date('2026-08-01T00:00:00Z'), confidence: 0.9 }],
};

describe('registry matching', () => {
  it('rejects same name in a different city', () => {
    expect(matchRegistryToLead(lead, { ...record, city: 'Santos' }).decision).toBe('REJECTED');
  });

  it('strengthens a match with phone and address', () => {
    const result = matchRegistryToLead(lead, record);
    expect(result.decision).toBe('CONFIRMED');
    expect(result.reasons).toEqual(expect.arrayContaining(['NAME_MATCH', 'CITY_MATCH', 'PHONE_MATCH', 'ADDRESS_MATCH']));
  });

  it('rejects an incompatible company identifier and treats a weak match as ambiguous', () => {
    expect(matchRegistryToLead(lead, { ...record, businessName: 'Different Company', tradeName: 'Different Company' }).decision).toBe('REJECTED');
    expect(matchRegistryToLead(lead, { ...record, phone: null, address: null, tradeName: 'All Beauty Campinas' }).decision).toBe('AMBIGUOUS');
  });

  it('keeps generic business wording available for registry identity matching', () => {
    const genericLead = { ...lead, name: 'Grupo Campinas Servicos' };
    const genericRecord = {
      ...record,
      businessName: 'GRUPO CAMPINAS SERVICOS LTDA',
      tradeName: null,
    };
    const result = matchRegistryToLead(genericLead, genericRecord);
    expect(result.decision).toBe('CONFIRMED');
    expect(result.reasons).toEqual(expect.arrayContaining(['NAME_MATCH', 'CITY_MATCH', 'PHONE_MATCH']));
  });
});

describe('Tavily adapter', () => {
  it('fails closed when the credential is missing', async () => {
    const provider = new TavilyBusinessSearchProvider({ timeoutMs: 50, fetchFn: vi.fn() });
    await expect(provider.search({ lead })).rejects.toMatchObject({ code: 'ENRICHMENT_PROVIDER_DISABLED' } satisfies Partial<EnrichmentError>);
  });

  it('classifies malformed Tavily responses without retaining provider payloads', async () => {
    const invalidJson = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1,
      fetchFn: vi.fn().mockResolvedValue(new Response('{private-provider-payload', { status: 200 })),
    });
    await expect(invalidJson.search({ lead })).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE', provider: 'TAVILY', reason: 'INVALID_JSON', httpStatus: 200,
    });

    const invalidSchema = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: 'private-provider-payload' }), { status: 200 })),
    });
    await expect(invalidSchema.search({ lead })).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE', provider: 'TAVILY', reason: 'SCHEMA_MISMATCH', httpStatus: 200,
      failureStage: 'SEARCH_RESPONSE', retryable: false,
    });

    const missingResults = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 })),
    });
    await expect(missingResults.search({ lead })).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE', provider: 'TAVILY', reason: 'REQUIRED_FIELD_MISSING', httpStatus: 200,
      failureStage: 'SEARCH_RESPONSE', retryable: false,
    });

    const missingResultUrl = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{ title: 'sanitized fixture' }] }), { status: 200 })),
    });
    await expect(missingResultUrl.search({ lead })).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE', provider: 'TAVILY', reason: 'REQUIRED_FIELD_MISSING', httpStatus: 200,
      failureStage: 'SEARCH_RESPONSE', retryable: false,
    });

    for (const malformedResults of [null, { results: [null] }, { results: [{ url: 123 }] }]) {
      const malformedItem = new TavilyBusinessSearchProvider({
        apiKey: 'test', timeoutMs: 50, maxQueries: 1,
        fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify(malformedResults), { status: 200 })),
      });
      await expect(malformedItem.search({ lead })).rejects.toMatchObject({
        code: 'INVALID_SOURCE_RESPONSE', provider: 'TAVILY', httpStatus: 200,
        failureStage: 'SEARCH_RESPONSE', retryable: false,
      });
    }
  });

  it('does not retry an unclassified Tavily response-body failure', async () => {
    const response = new Response('', { status: 200 });
    vi.spyOn(response, 'json').mockRejectedValue(new Error('private opaque body-reader details'));
    const fetchFn = vi.fn().mockResolvedValue(response);
    const provider = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, maxRetries: 2,
      fetchFn, sleepFn: () => Promise.resolve(),
    });

    await expect(provider.search({ lead })).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'TAVILY', reason: 'UNKNOWN',
      failureStage: 'SEARCH_RESPONSE', httpStatus: 200, retryable: false,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('reports an empty Tavily result list as a valid empty result, not a malformed response', async () => {
    const provider = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [] }), { status: 200 })),
    });
    await expect(provider.search({ lead })).resolves.toMatchObject({ resultCount: 0, cnpjCandidates: [] });
  });

  it('classifies Tavily HTTP and transport failures with closed diagnostics', async () => {
    const unauthorized = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1,
      fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 401 })),
    });
    await expect(unauthorized.search({ lead })).rejects.toMatchObject({
      reason: 'HTTP_STATUS_UNEXPECTED', failureStage: 'SEARCH_REQUEST', httpStatus: 401, retryable: false,
    });

    const unavailable = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 500 })),
    });
    await expect(unavailable.search({ lead })).rejects.toMatchObject({
      reason: 'HTTP_STATUS_UNEXPECTED', failureStage: 'SEARCH_REQUEST', httpStatus: 500, retryable: true,
    });

    const networkFailure = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, maxRetries: 0,
      fetchFn: vi.fn().mockRejectedValue(Object.assign(new TypeError('private network details'), {
        cause: Object.assign(new Error('private network details'), { code: 'ECONNRESET' }),
      })),
    });
    await expect(networkFailure.search({ lead })).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', reason: 'NETWORK_ERROR', failureStage: 'SEARCH_REQUEST', retryable: true,
    });

    const bodyTimeoutResponse = new Response('', { status: 200 });
    vi.spyOn(bodyTimeoutResponse, 'json').mockRejectedValue(
      Object.assign(new Error('private timeout details'), { name: 'AbortError' }),
    );
    const bodyTimeout = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(bodyTimeoutResponse),
    });
    await expect(bodyTimeout.search({ lead })).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'TAVILY', reason: 'TIMEOUT', failureStage: 'SEARCH_RESPONSE', httpStatus: 200, retryable: true,
    });

    const bodyNetworkResponse = new Response('', { status: 200 });
    vi.spyOn(bodyNetworkResponse, 'json').mockRejectedValue(Object.assign(new TypeError('private response stream details'), {
      cause: Object.assign(new Error('private response stream details'), { code: 'UND_ERR_SOCKET' }),
    }));
    const bodyNetwork = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(bodyNetworkResponse),
    });
    const bodyNetworkFailure = await bodyNetwork.search({ lead }).catch((error: unknown) => error);
    expect(bodyNetworkFailure).toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'TAVILY', reason: 'NETWORK_ERROR',
      failureStage: 'SEARCH_RESPONSE', httpStatus: 200, retryable: true,
    });
    expect(bodyNetworkFailure).toBeInstanceOf(EnrichmentError);
    expect((bodyNetworkFailure as Error).message).not.toContain('private response stream details');
  });

  it('retries a transient response-body read failure within the configured bound', async () => {
    const firstResponse = new Response('', { status: 200 });
    vi.spyOn(firstResponse, 'json').mockRejectedValueOnce(
      Object.assign(new Error('private timeout details'), { name: 'AbortError' }),
    );
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(firstResponse)
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 }));
    const provider = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, maxRetries: 1,
      fetchFn, sleepFn: () => Promise.resolve(),
    });

    await expect(provider.search({ lead })).resolves.toMatchObject({ resultCount: 0, queryCount: 1 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('does not retry an unclassified Tavily response-body TypeError', async () => {
    const response = new Response('', { status: 200 });
    vi.spyOn(response, 'json').mockRejectedValue(new TypeError('Body is unusable: Body has already been read'));
    const fetchFn = vi.fn().mockResolvedValue(response);
    const provider = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, maxRetries: 2,
      fetchFn, sleepFn: () => Promise.resolve(),
    });

    await expect(provider.search({ lead })).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'TAVILY', reason: 'UNKNOWN',
      failureStage: 'SEARCH_RESPONSE', httpStatus: 200, retryable: false,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('bounds queries and classifies third-party-only results without an owned website', async () => {
    const fetchFn = vi.fn().mockImplementation(() => new Response(JSON.stringify({ results: [{ url: 'https://instagram.com/allbeauty', title: 'All Beauty Campinas', content: 'CNPJ 12.345.678/0001-95', published_date: '2026-08-01T00:00:00Z' }] }), { status: 200 }));
    const provider = new TavilyBusinessSearchProvider({ apiKey: 'test', timeoutMs: 50, maxQueries: 99, maxResultsPerQuery: 99, fetchFn, sleepFn: () => Promise.resolve(), now: () => new Date('2026-08-10T00:00:00Z') });
    const result = await provider.search({ lead });
    expect(fetchFn).toHaveBeenCalledTimes(6);
    expect(result.plannedQueryCount).toBe(6);
    expect(result.queryCount).toBe(6);
    expect(result.officialSiteFound).toBe(false);
    expect(result.cnpjCandidates).toEqual(['12345678000195']);
  });

  it('does not promote business directories or unrelated domains to official sites', async () => {
    const directoryFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [
      { url: 'https://www.econodata.com.br/consulta/all-beauty', title: 'All Beauty Campinas', content: 'Cadastro empresarial' },
      { url: 'https://br.linkedin.com/company/all-beauty', title: 'All Beauty', content: 'Campinas' },
    ] }), { status: 200 }));
    const directoryResult = await new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, fetchFn: directoryFetch,
    }).search({ lead });
    expect(directoryResult).toMatchObject({ officialSiteFound: false, ambiguousDomainMatches: 0 });

    const unrelatedFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [
      { url: 'https://example.org/lista-de-empresas', title: 'Empresas de Campinas', content: 'All Beauty' },
    ] }), { status: 200 }));
    const unrelatedResult = await new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, fetchFn: unrelatedFetch,
    }).search({ lead });
    expect(unrelatedResult).toMatchObject({ officialSiteFound: false, ambiguousDomainMatches: 1 });
  });

  it('requires a name-bound first-party domain plus corroborating identity text', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{
      url: 'https://allbeauty.com.br/', title: 'All Beauty', content: 'Atendimento em Campinas',
    }] }), { status: 200 }));
    const result = await new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, fetchFn,
    }).search({ lead });
    expect(result).toMatchObject({ officialSiteFound: true, ambiguousDomainMatches: 0 });
  });

  it('accepts an exact short business-name domain when a second identity signal corroborates it', async () => {
    const shortLead = { ...lead, name: 'Nina' };
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{
      url: 'https://nina.com.br/', title: 'Nina', content: 'Atendimento em Campinas',
    }] }), { status: 200 }));
    const result = await new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, fetchFn,
    }).search({ lead: shortLead });
    expect(result).toMatchObject({ officialSiteFound: true, ambiguousDomainMatches: 0 });
  });

  it('uses the public suffix list for Brazilian professional domains', async () => {
    const legalLead = { ...lead, name: 'Silva Advocacia' };
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{
      url: 'https://silva.adv.br/', title: 'Silva Advocacia', content: 'Atendimento em Campinas',
    }] }), { status: 200 }));
    const result = await new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, fetchFn,
    }).search({ lead: legalLead });
    expect(result).toMatchObject({ officialSiteFound: true, ambiguousDomainMatches: 0 });
  });

  it('does not treat a matching directory subdomain as the business registrable domain', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{
      url: 'https://allbeauty.diretorio-nao-listado.example/empresa',
      title: 'All Beauty',
      content: 'Atendimento em Campinas',
    }] }), { status: 200 }));
    const result = await new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, fetchFn,
    }).search({ lead });
    expect(result).toMatchObject({ officialSiteFound: false, ambiguousDomainMatches: 1 });
  });

  it('extracts valid alphanumeric CNPJ candidates and ignores invalid candidates', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{
      url: 'https://instagram.com/allbeauty', title: 'All Beauty Campinas',
      content: 'CNPJ 12.ABC.345/01DE-35 and CNPJ 12.ABC.345/01DE-36',
    }] }), { status: 200 }));
    const provider = new TavilyBusinessSearchProvider({ apiKey: 'test', timeoutMs: 50, maxQueries: 1, fetchFn, sleepFn: () => Promise.resolve() });
    await expect(provider.search({ lead })).resolves.toMatchObject({ cnpjCandidates: ['12ABC34501DE35'] });
    expect(isValidCnpj('12ABC34501DE35')).toBe(true);
    expect(isValidCnpj('12ABC34501DE36')).toBe(false);
  });

  it('identifies rate limiting and records a numeric retry-after without payload data', async () => {
    const accounting = new ProviderCallAccounting();
    const provider = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50,
      fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 429, headers: { 'retry-after': '12' } })),
      sleepFn: () => Promise.resolve(), onCall: (event) => accounting.record(event),
    });
    await expect(provider.search({ lead })).rejects.toMatchObject({ code: 'TAVILY_RATE_LIMITED', retryAfterSeconds: 12 });
    expect(accounting.snapshot()).toEqual(expect.arrayContaining([
      { provider: 'TAVILY', attemptedCalls: 1, successfulCalls: 0, rateLimited429Calls: 1, retryAfterSeconds: 12 },
    ]));
  });

  it('bounds Tavily retry-after handling to the discovery policy', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '60' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 }));
    const sleepFn = vi.fn().mockResolvedValue(undefined);
    const provider = new TavilyBusinessSearchProvider({
      apiKey: 'test', timeoutMs: 50, maxQueries: 1, maxRetries: 1,
      rateLimitRecoveryMaxWaitMs: 1_000, fetchFn, sleepFn,
    });
    await expect(provider.search({ lead })).resolves.toMatchObject({ queryCount: 1 });
    expect(sleepFn).toHaveBeenCalledWith(1_000);
  });
});

describe('CNPJ.ws adapter and composite', () => {
  it('accepts the official legacy numeric and alphanumeric CNPJ examples', () => {
    expect(isValidCnpj('12.345.678/0001-95')).toBe(true);
    expect(isValidCnpj('12ABC34501DE35')).toBe(true);
  });

  it('rejects invalid check digits before making a registry request', async () => {
    const fetchFn = vi.fn();
    const provider = new CnpjWsBusinessRegistryProvider({ timeoutMs: 50, maxRpm: 60, fetchFn, sleepFn: () => Promise.resolve() });
    await expect(provider.lookup('12.345.678/0001-96')).rejects.toMatchObject({ code: 'REGISTRY_CANDIDATE_REJECTED' });
    await expect(provider.lookup('12ABC34501DE36')).rejects.toMatchObject({ code: 'REGISTRY_CANDIDATE_REJECTED' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('extracts only the required public registry fields', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ razao_social: 'ALL BEAUTY LTDA', estabelecimento: { cnpj: '12345678000195', nome_fantasia: 'All Beauty', situacao_cadastral: 'ATIVA', cidade: { nome: 'Campinas' }, estado: { sigla: 'SP' }, logradouro: 'Rua das Flores', numero: '10', cep: '13000000', telefone1: '+55 19 3333-4444', email: 'contato@allbeauty.example', atividade_principal: { descricao: 'Cabeleireiros' } } }), { status: 200 }));
    const provider = new CnpjWsBusinessRegistryProvider({ timeoutMs: 50, maxRpm: 60, fetchFn, sleepFn: () => Promise.resolve(), now: () => new Date('2026-08-10T00:00:00Z') });
    await expect(provider.lookup('12.345.678/0001-95')).resolves.toMatchObject({ cnpj: '12345678000195', city: 'Campinas', state: 'SP', registrationStatus: 'ACTIVE', email: 'contato@allbeauty.example' });
    expect(fetchFn.mock.calls[0]?.[0]).toBe('https://publica.cnpj.ws/cnpj/12345678000195');
  });

  it('accepts a valid alphanumeric CNPJ through the registry adapter', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      razao_social: 'ALPHA BEAUTY LTDA',
      estabelecimento: { cnpj: '12ABC34501DE35', situacao_cadastral: 'ATIVA', cidade: { nome: 'Campinas' }, estado: { sigla: 'SP' } },
    }), { status: 200 }));
    const provider = new CnpjWsBusinessRegistryProvider({ timeoutMs: 50, maxRpm: 60, fetchFn, sleepFn: () => Promise.resolve() });
    await expect(provider.lookup('12.ABC.345/01DE-35')).resolves.toMatchObject({ cnpj: '12ABC34501DE35', registrationStatus: 'ACTIVE' });
    expect(fetchFn.mock.calls[0]?.[0]).toBe('https://publica.cnpj.ws/cnpj/12ABC34501DE35');
  });

  it('extracts a valid whitespace-separated numeric CNPJ from public results', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{
      url: 'https://public.example/all-beauty', title: 'All Beauty', content: 'CNPJ 12 345 678 0001 95',
    }] }), { status: 200 }));
    const provider = new TavilyBusinessSearchProvider({
      apiKey: 'test-key', timeoutMs: 50, maxQueries: 1,
      fetchFn,
    });
    const evidence = await provider.search({ lead });
    expect(evidence.cnpjCandidates).toEqual(['12345678000195']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('keeps registry rate limits and missing records explicit', async () => {
    const accounting = new ProviderCallAccounting();
    const rateLimited = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60,
      fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 429, headers: { 'retry-after': '60' } })),
      sleepFn: () => Promise.resolve(), onCall: (event) => accounting.record(event),
    });
    await expect(rateLimited.lookup('12345678000195')).rejects.toMatchObject({
      code: 'CNPJ_WS_RATE_LIMITED',
      provider: 'CNPJ_WS',
      retryAfterSeconds: 60,
    });
    expect(accounting.snapshot()).toEqual(expect.arrayContaining([
      { provider: 'CNPJ_WS', attemptedCalls: 1, successfulCalls: 0, rateLimited429Calls: 1, retryAfterSeconds: 60 },
    ]));
    const missing = new CnpjWsBusinessRegistryProvider({ timeoutMs: 50, maxRpm: 60, fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 404 })), sleepFn: () => Promise.resolve() });
    await expect(missing.lookup('12345678000195')).rejects.toMatchObject({
      code: 'REGISTRY_NOT_FOUND',
      reason: 'EMPTY_RESULT',
      failureStage: 'REGISTRY_RESPONSE',
      httpStatus: 404,
      retryable: false,
    });
  });

  it('parses a sanitized nested CNPJ.ws fixture without weakening required fields', async () => {
    const provider = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50,
      maxRpm: 60,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify(nestedCnpjWsFixture), { status: 200 })),
      sleepFn: () => Promise.resolve(),
    });
    await expect(provider.lookup('12345678000195')).resolves.toMatchObject({
      cnpj: '12345678000195',
      businessName: 'Empresa Exemplo LTDA',
      tradeName: 'Empresa Exemplo',
      registrationStatus: 'ACTIVE',
      city: 'Campinas',
      state: 'SP',
    });
  });

  it('isolates candidate-specific incomplete records but fails closed for malformed provider responses', async () => {
    const rejected = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 400 })), sleepFn: () => Promise.resolve(),
    });
    await expect(rejected.lookup('12345678000195')).rejects.toMatchObject({ code: 'REGISTRY_CANDIDATE_REJECTED' });

    const malformed = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, fetchFn: vi.fn().mockResolvedValue(new Response('{', { status: 200 })), sleepFn: () => Promise.resolve(),
    });
    await expect(malformed.lookup('12345678000195')).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE',
      provider: 'CNPJ_WS',
      reason: 'INVALID_JSON',
      failureStage: 'REGISTRY_RESPONSE',
      httpStatus: 200,
      retryable: false,
    });

    const incompatible = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify({ razao_social: 'ALL BEAUTY LTDA', estabelecimento: { cnpj: '12345678000195' } }), { status: 200 })),
      sleepFn: () => Promise.resolve(),
    });
    await expect(incompatible.lookup('12345678000195')).rejects.toMatchObject({
      code: 'REGISTRY_CANDIDATE_REJECTED',
      provider: 'CNPJ_WS',
      reason: 'REQUIRED_FIELD_MISSING',
      failureStage: 'REGISTRY_RESPONSE',
      retryable: false,
    });

    const schemaMismatch = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify({ unexpected: 'sanitized-fixture' }), { status: 200 })),
      sleepFn: () => Promise.resolve(),
    });
    await expect(schemaMismatch.lookup('12345678000195')).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE',
      provider: 'CNPJ_WS',
      reason: 'SCHEMA_MISMATCH',
      failureStage: 'REGISTRY_RESPONSE',
      httpStatus: 200,
      retryable: false,
    });

    const unauthorized = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 401 })), sleepFn: () => Promise.resolve(),
    });
    await expect(unauthorized.lookup('12345678000195')).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE',
      provider: 'CNPJ_WS',
      reason: 'HTTP_STATUS_UNEXPECTED',
      failureStage: 'REGISTRY_REQUEST',
      httpStatus: 401,
      retryable: false,
    });

    const mismatch = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60,
      fetchFn: vi.fn().mockResolvedValue(new Response(JSON.stringify({ razao_social: 'ALL BEAUTY LTDA', estabelecimento: { cnpj: '04252011000110', situacao_cadastral: 'ATIVA' } }), { status: 200 })),
      sleepFn: () => Promise.resolve(),
    });
    await expect(mismatch.lookup('12345678000195')).rejects.toMatchObject({
      code: 'INVALID_SOURCE_RESPONSE', reason: 'CNPJ_MISMATCH', failureStage: 'REGISTRY_RESPONSE', httpStatus: 200, retryable: false,
    });
  });

  it('classifies CNPJ.ws timeout, network and retryable HTTP failures without payload data', async () => {
    const timeout = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, maxRetries: 0,
      fetchFn: vi.fn().mockRejectedValue(Object.assign(new Error('private timeout details'), { name: 'AbortError' })),
      sleepFn: () => Promise.resolve(),
    });
    await expect(timeout.lookup('12345678000195')).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'CNPJ_WS', reason: 'TIMEOUT',
      failureStage: 'REGISTRY_REQUEST', retryable: true,
    });

    const network = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, maxRetries: 0,
      fetchFn: vi.fn().mockRejectedValue(Object.assign(new TypeError('private network details'), {
        cause: Object.assign(new Error('private network details'), { code: 'ECONNRESET' }),
      })),
      sleepFn: () => Promise.resolve(),
    });
    await expect(network.lookup('12345678000195')).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'CNPJ_WS', reason: 'NETWORK_ERROR',
      failureStage: 'REGISTRY_REQUEST', retryable: true,
    });

    const unavailable = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(new Response('', { status: 503 })),
      sleepFn: () => Promise.resolve(),
    });
    await expect(unavailable.lookup('12345678000195')).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'CNPJ_WS', reason: 'HTTP_STATUS_UNEXPECTED',
      failureStage: 'REGISTRY_REQUEST', httpStatus: 503, retryable: true,
    });

    const bodyTimeoutResponse = new Response('', { status: 200 });
    vi.spyOn(bodyTimeoutResponse, 'json').mockRejectedValue(
      Object.assign(new Error('private response stream details'), { name: 'AbortError' }),
    );
    const bodyTimeout = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(bodyTimeoutResponse),
      sleepFn: () => Promise.resolve(),
    });
    const bodyTimeoutFailure = await bodyTimeout.lookup('12345678000195').catch((error: unknown) => error);
    expect(bodyTimeoutFailure).toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'CNPJ_WS', reason: 'TIMEOUT',
      failureStage: 'REGISTRY_RESPONSE', httpStatus: 200, retryable: true,
    });
    expect(bodyTimeoutFailure).toBeInstanceOf(EnrichmentError);
    expect((bodyTimeoutFailure as Error).message).not.toContain('private response stream details');

    const bodyNetworkResponse = new Response('', { status: 200 });
    vi.spyOn(bodyNetworkResponse, 'json').mockRejectedValue(Object.assign(new TypeError('private response stream details'), {
      cause: Object.assign(new Error('private response stream details'), { code: 'UND_ERR_SOCKET' }),
    }));
    const bodyNetwork = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, maxRetries: 0,
      fetchFn: vi.fn().mockResolvedValue(bodyNetworkResponse),
      sleepFn: () => Promise.resolve(),
    });
    const bodyNetworkFailure = await bodyNetwork.lookup('12345678000195').catch((error: unknown) => error);
    expect(bodyNetworkFailure).toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'CNPJ_WS', reason: 'NETWORK_ERROR',
      failureStage: 'REGISTRY_RESPONSE', httpStatus: 200, retryable: true,
    });
    expect(bodyNetworkFailure).toBeInstanceOf(EnrichmentError);
    expect((bodyNetworkFailure as Error).message).not.toContain('private response stream details');
  });

  it('does not retry an unclassified CNPJ.ws response-body failure', async () => {
    const response = new Response('', { status: 200 });
    vi.spyOn(response, 'json').mockRejectedValue(new TypeError('Body is unusable: Body has already been read'));
    const fetchFn = vi.fn().mockResolvedValue(response);
    const provider = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, maxRetries: 2,
      fetchFn, sleepFn: () => Promise.resolve(),
    });

    await expect(provider.lookup('12345678000195')).rejects.toMatchObject({
      code: 'SOURCE_TEMPORARILY_UNAVAILABLE', provider: 'CNPJ_WS', reason: 'UNKNOWN',
      failureStage: 'REGISTRY_RESPONSE', httpStatus: 200, retryable: false,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('retries a transient CNPJ.ws response-body read failure within the configured bound', async () => {
    const firstResponse = new Response('', { status: 200 });
    vi.spyOn(firstResponse, 'json').mockRejectedValueOnce(
      Object.assign(new Error('private timeout details'), { name: 'AbortError' }),
    );
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(firstResponse)
      .mockResolvedValueOnce(new Response(JSON.stringify(nestedCnpjWsFixture), { status: 200 }));
    const provider = new CnpjWsBusinessRegistryProvider({
      timeoutMs: 50, maxRpm: 60, maxRetries: 1, fetchFn,
      sleepFn: () => Promise.resolve(), now: () => new Date('2026-08-10T00:00:00Z'),
    });

    await expect(provider.lookup('12345678000195')).resolves.toMatchObject({ cnpj: '12345678000195' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('composes confirmed registry, recent activity and no-site evidence', async () => {
    const searchProvider = { name: 'search', search: vi.fn().mockResolvedValue(searchEvidence) };
    const registryProvider = { name: 'registry', lookup: vi.fn().mockResolvedValue(record) };
    const provider = new CompositeBusinessEnrichmentProvider({ searchProvider, registryProvider });
    const result = await provider.enrich({ lead });
    expect(result.identity.confirmed).toBe(true);
    expect(result.activity.status).toBe('ACTIVE');
    expect(result.website.officialSiteFound).toBe(false);
    expect(result.website.confidence).toBeGreaterThanOrEqual(0.85);
    expect(result.emails[0]).toMatchObject({ businessAssociation: 'PASS', inferred: false });
  });

  it('accepts complete five-query coverage when one optional identity query does not exist', async () => {
    const searchProvider = { name: 'search', search: vi.fn().mockResolvedValue({ ...searchEvidence, plannedQueryCount: 5, queryCount: 5 }) };
    const registryProvider = { name: 'registry', lookup: vi.fn().mockResolvedValue(record) };
    const result = await new CompositeBusinessEnrichmentProvider({ searchProvider, registryProvider }).enrich({ lead: { ...lead, address: null } });
    expect(result.website).toMatchObject({ officialSiteFound: false, confidence: 0.95 });
  });

  it('keeps no-site evidence unverified for insufficient or incomplete search coverage', async () => {
    const registryProvider = { name: 'registry', lookup: vi.fn().mockResolvedValue(record) };
    for (const search of [
      { ...searchEvidence, plannedQueryCount: 4, queryCount: 4 },
      { ...searchEvidence, plannedQueryCount: 5, queryCount: 4 },
    ]) {
      const searchProvider = { name: 'search', search: vi.fn().mockResolvedValue(search) };
      const result = await new CompositeBusinessEnrichmentProvider({ searchProvider, registryProvider }).enrich({ lead });
      expect(result.website).toMatchObject({ officialSiteFound: false, confidence: 0.4 });
    }
  });

  it('accepts a current ACTIVE registry status without requiring a dated web result', async () => {
    const searchProvider = { name: 'search', search: vi.fn().mockResolvedValue({ ...searchEvidence, recentActivitySources: [] }) };
    const registryProvider = { name: 'registry', lookup: vi.fn().mockResolvedValue(record) };
    const result = await new CompositeBusinessEnrichmentProvider({ searchProvider, registryProvider }).enrich({ lead });

    expect(result.activity).toMatchObject({
      status: 'ACTIVE',
      sourceType: 'CNPJ_WS_REGISTRY',
      sourceLocator: record.sourceLocator,
      confidence: 0.95,
    });
  });

  it('accepts a free-provider registry email only with public commercial evidence', async () => {
    const searchProvider = { name: 'search', search: vi.fn().mockResolvedValue(searchEvidence) };
    const registryProvider = { name: 'registry', lookup: vi.fn().mockResolvedValue({ ...record, email: 'owner@gmail.com' }) };
    const result = await new CompositeBusinessEnrichmentProvider({ searchProvider, registryProvider }).enrich({ lead });
    expect(result.emails[0]).toMatchObject({ value: 'owner@gmail.com', businessAssociation: 'PASS', inferred: false, sourceLocator: record.sourceLocator });
    expect(hasVerifiedBusinessEmail(result)).toBe(true);
  });

  it('does not qualify ambiguous multiple registry matches', async () => {
    const searchProvider = { name: 'search', search: vi.fn().mockResolvedValue({ ...searchEvidence, cnpjCandidates: ['12345678000195', '04252011000110'] }) };
    const registryProvider = { name: 'registry', lookup: vi.fn().mockResolvedValue(record) };
    const result = await new CompositeBusinessEnrichmentProvider({ searchProvider, registryProvider }).enrich({ lead });
    expect(result.identity.confirmed).toBe(false);
    expect(result.website.confidence).toBeLessThan(0.85);
  });

  it('isolates unusable registry candidates without accepting their identity evidence', async () => {
    const notFound = { name: 'registry', lookup: vi.fn().mockRejectedValue(new EnrichmentError('not found', 'REGISTRY_NOT_FOUND')) };
    await expect(new CompositeBusinessEnrichmentProvider({ searchProvider: { name: 'search', search: vi.fn().mockResolvedValue(searchEvidence) }, registryProvider: notFound }).enrich({ lead })).resolves.toMatchObject({ identity: { confirmed: false } });

    const rejectedCandidate = { name: 'registry', lookup: vi.fn().mockRejectedValue(new EnrichmentError('bad candidate', 'REGISTRY_CANDIDATE_REJECTED')) };
    await expect(new CompositeBusinessEnrichmentProvider({ searchProvider: { name: 'search', search: vi.fn().mockResolvedValue(searchEvidence) }, registryProvider: rejectedCandidate }).enrich({ lead })).resolves.toMatchObject({
      identity: { confirmed: false },
      activity: { status: 'UNCERTAIN' },
      website: { confidence: 0.4 },
    });
  });

  it('still fails closed when the registry provider response is invalid', async () => {
    const sourceFailure = { name: 'registry', lookup: vi.fn().mockRejectedValue(new EnrichmentError('bad source', 'INVALID_SOURCE_RESPONSE')) };

    await expect(new CompositeBusinessEnrichmentProvider({ searchProvider: { name: 'search', search: vi.fn().mockResolvedValue(searchEvidence) }, registryProvider: sourceFailure }).enrich({ lead }))
      .rejects.toMatchObject({ code: 'INVALID_SOURCE_RESPONSE' });
  });

  it('still fails closed when the search provider response is invalid', async () => {
    const invalidSearch = { name: 'search', search: vi.fn().mockRejectedValue(new EnrichmentError('bad source', 'INVALID_SOURCE_RESPONSE')) };
    const registryProvider = { name: 'registry', lookup: vi.fn() };

    await expect(new CompositeBusinessEnrichmentProvider({ searchProvider: invalidSearch, registryProvider }).enrich({ lead }))
      .rejects.toMatchObject({ code: 'INVALID_SOURCE_RESPONSE' });
    expect(registryProvider.lookup).not.toHaveBeenCalled();
  });
});
